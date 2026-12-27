// Inkling 2 Mini watcher (user request 2026-11-22: "wait for the ollama version ... set a watch so we grab it when it's announced and ready").
// Readiness is PROVEN, not read from release notes: Ollama v0.40.17's notes already announce Inkling 2 Mini, but that is the MLX library
// build, which cannot run on this Windows / 16 GB machine (ollama#19817, closed 2026-11-21: GGUF waits on a llama.cpp merge).
// Run by the scheduled task Natively-inkling-watch (twice a day). Each run:
//   1. CANDIDATE: the newest stable Ollama release published after CUTOFF (2026-11-21T12:00Z, after #19817 closed). None -> "waiting", exit.
//      (No downloads at all before a candidate exists.)
//   2. SAFETY: refuse to touch Ollama while any Natively-* task runs, electron.exe runs, or a Natively flight/smoke/precheck/warm task is
//      due within 3 h (an Ollama restart under a flight breaks the Qwen shadow) -> "deferred", exit; the next run retries.
//   3. UPDATE: if installed Ollama is older than the candidate, download its official OllamaSetup.exe asset and install silently.
//   4. GRAB: ollama pull hf.co/unsloth/Inkling-2-Mini-GGUF:UD-Q3_K_XL (13.6 GB, the user's pick; a re-uploaded quant is re-fetched).
//   5. PROVE: tiny prompt (17+25 -> 42) on Inkling, then on the flights' Qwen (the update must not break it). Load error -> "waiting".
//   6. Both correct -> STATUS READY, the task disables itself. The offline replay vs Qwen + pipeline is then a Claude session's job.
// Appends one line per run to watch.log; STATUS.md holds the latest state. Uses no secrets.
//   node watch-inkling.cjs [--check-only]   (steps 1-2 only, nothing installed or pulled; for calibration)
const { spawnSync } = require('child_process'), fs = require('fs'), path = require('path'), https = require('https'), http = require('http');
const DIR = __dirname, LOG = path.join(DIR, 'watch.log'), STATUS = path.join(DIR, 'STATUS.md');
const MODEL = 'hf.co/unsloth/Inkling-2-Mini-GGUF:UD-Q3_K_XL', QWEN = 'qwen3.8-27b:ud-q3_k_xl', TASK = 'Natively-inkling-watch';
const CUTOFF = Date.parse(process.env.WATCH_CUTOFF || '2026-11-21T12:00:00Z');   // WATCH_CUTOFF only for calibration runs
const CHECK_ONLY = process.argv.includes('--check-only');
const now = () => new Date().toISOString();
const log = (s) => { const l = `${now()} ${s}`; console.log(l); fs.appendFileSync(LOG, l + '\n'); };
const status = (state, body) => { if (!CHECK_ONLY) fs.writeFileSync(STATUS, `# Inkling 2 Mini watch\n\nState: **${state}** (${now()})\n\n${body}\n`); };
const get = (url) => new Promise((res, rej) => {
  https.get(url, { headers: { 'User-Agent': 'local-release-watcher', Accept: 'application/vnd.github+json' } }, (r) => {
    if (r.statusCode !== 200) { r.resume(); return rej(new Error(`HTTP ${r.statusCode} ${url}`)); }
    const c = []; r.on('data', (d) => c.push(d)); r.on('end', () => res(JSON.parse(Buffer.concat(c).toString('utf8'))));
  }).on('error', rej);
});
const download = (url, file) => new Promise((res, rej) => {
  https.get(url, { headers: { 'User-Agent': 'local-release-watcher' } }, (r) => {
    if (r.statusCode >= 300 && r.statusCode < 400 && r.headers.location) return download(r.headers.location, file).then(res, rej);
    if (r.statusCode !== 200) { r.resume(); return rej(new Error(`HTTP ${r.statusCode}`)); }
    const w = fs.createWriteStream(file); r.pipe(w); w.on('finish', () => w.close(res)); w.on('error', rej);
  }).on('error', rej);
});
const ps = (cmd) => (spawnSync('powershell.exe', ['-NoProfile', '-Command', cmd], { encoding: 'utf8', timeout: 120000 }).stdout || '').trim();
const ver = (s) => (String(s).match(/(\d+)\.(\d+)\.(\d+)/) || [0, 0, 0, 0]).slice(1).map(Number);
const older = (a, b) => { for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] < b[i]; return false; };
const ollama = (args, timeout = 600000) => spawnSync('ollama', args, { encoding: 'utf8', timeout, maxBuffer: 1 << 26 });
const installedVer = () => { const r = ollama(['--version'], 120000); return ver(`${r.stdout} ${r.stderr}`.replace(/client version is /, '')); };
const ask = (model) => new Promise((res) => {
  const t = Date.now();
  const body = JSON.stringify({ model, stream: false, think: false, keep_alive: 0, options: { temperature: 0 },
    messages: [{ role: 'user', content: 'Reply with only the number: what is 17 + 25?' }] });
  const req = http.request({ host: '127.0.0.1', port: 11434, path: '/api/chat', method: 'POST', headers: { 'Content-Type': 'application/json' }, timeout: 900000 }, (r) => {
    const c = []; r.on('data', (d) => c.push(d)); r.on('end', () => {
      const text = Buffer.concat(c).toString('utf8'); let content = ''; try { content = JSON.parse(text).message?.content || ''; } catch {}
      res({ http: r.statusCode, ok: r.statusCode === 200 && /\b42\b/.test(content), ms: Date.now() - t, chars: content.length, err: r.statusCode !== 200 ? text.slice(0, 200) : '' }); });
  });
  req.on('error', (e) => res({ ok: false, err: e.message, ms: Date.now() - t })); req.on('timeout', () => req.destroy(new Error('timeout')));
  req.end(body);
});
const SAFETY_PS = "Get-ScheduledTask | ? TaskName -like 'Natively-*' | % { $i = $_ | Get-ScheduledTaskInfo; $n = if ($i.NextRunTime) { $i.NextRunTime.ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ') } else { '-' }; '{0}|{1}|{2}' -f $_.TaskName,$_.State,$n }";

(async () => {
  let rels;
  try { rels = await get('https://api.github.com/repos/ollama/ollama/releases?per_page=30'); } catch (e) { log(`ERROR releases fetch: ${e.message}`); return; }
  const installed = installedVer();
  const cand = rels.filter((r) => !r.draft && !r.prerelease && Date.parse(r.published_at) > CUTOFF).sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at))[0];
  if (!cand) {
    log(`waiting: no stable Ollama release after ${new Date(CUTOFF).toISOString()} (newest ${rels[0]?.tag_name} ${rels[0]?.published_at}); installed ${installed.join('.')}`);
    status('WAITING', `No Ollama release since #19817 closed (newest ${rels[0]?.tag_name}, ${rels[0]?.published_at}). Installed ${installed.join('.')}. Nothing downloaded.`);
    return;
  }
  log(`candidate ${cand.tag_name} (${cand.published_at}); installed ${installed.join('.')}`);
  const tasks = ps(SAFETY_PS).split(/\r?\n/).filter(Boolean).map((l) => l.split('|'));
  const running = tasks.filter(([n, st]) => st === 'Running' && n !== TASK).map(([n]) => n);
  const soon = tasks.filter(([n, st, nr]) => st !== 'Disabled' && /flight|smoke|precheck|qwen-warm/i.test(n) && nr !== '-' && Date.parse(nr) > Date.now() && Date.parse(nr) - Date.now() < 3 * 3600_000).map(([n]) => n);
  const electron = Number(ps('(Get-Process electron -ErrorAction SilentlyContinue | Measure-Object).Count')) || 0;
  if (running.length || soon.length || electron > 0) {
    log(`deferred: running ${running.join(',') || '-'}; due within 3 h ${soon.join(',') || '-'}; electron ${electron}`);
    status('DEFERRED', `Candidate Ollama ${cand.tag_name}; a flight/app was running or due within 3 h, so nothing was touched. The next run retries.`);
    return;
  }
  if (CHECK_ONLY) { log('check-only: would update/pull/prove now'); return; }
  if (older(installed, ver(cand.tag_name))) {
    const asset = (cand.assets || []).find((a) => a.name === 'OllamaSetup.exe');
    if (!asset) { log(`ERROR ${cand.tag_name} has no OllamaSetup.exe`); status('ERROR', `Release ${cand.tag_name} has no OllamaSetup.exe asset.`); return; }
    const exe = path.join(DIR, `OllamaSetup-${cand.tag_name}.exe`);
    log(`downloading ${asset.browser_download_url} (${Math.round(asset.size / 1e6)} MB)`);
    try { await download(asset.browser_download_url, exe); } catch (e) { log(`ERROR installer download: ${e.message}`); return; }
    const r = spawnSync(exe, ['/VERYSILENT', '/NORESTART', '/SUPPRESSMSGBOXES'], { timeout: 900000 });
    const after = installedVer();
    log(`installer exit ${r.status}; ollama now ${after.join('.')}`);
    if (older(after, ver(cand.tag_name))) { status('ERROR', `Installer for ${cand.tag_name} ran (exit ${r.status}) but Ollama reads ${after.join('.')}.`); return; }
  }
  log(`pulling ${MODEL}`);
  const p = ollama(['pull', MODEL], 4 * 3600_000);
  if (p.status !== 0) { const e = `${p.stderr}${p.stdout}`.split(/\r?\n/).filter(Boolean).slice(-2).join(' | ').slice(0, 300); log(`pull failed exit ${p.status}: ${e}`); status('WAITING', `Ollama ${cand.tag_name}: pull failed (${e}). Next run retries.`); return; }
  const ink = await ask(MODEL); log(`proof inkling: ${JSON.stringify(ink)}`);
  const qw = await ask(QWEN); log(`proof qwen: ${JSON.stringify(qw)}`);
  if (!qw.ok) status('QWEN BROKEN', `After Ollama ${cand.tag_name}, Qwen FAILED the proof prompt: ${JSON.stringify(qw)}. Do not fly until checked. Inkling: ${JSON.stringify(ink)}.`);
  else if (!ink.ok) status('WAITING', `Ollama ${cand.tag_name} cannot run Inkling yet: ${JSON.stringify(ink)}. Qwen still fine (${qw.ms} ms). Next run retries (re-pulls a re-uploaded quant).`);
  else { status('READY', `Ollama ${cand.tag_name}: Inkling 2 Mini (${MODEL}) pulled and answered correctly in ${ink.ms} ms (cold load included); Qwen still correct (${qw.ms} ms).\n\nNext (a Claude session): offline replay of the 11-21 flight's prompts through Inkling, Opus-graded next to Qwen and the in-app answers. The watcher disabled itself.`);
    ps(`Disable-ScheduledTask -TaskName '${TASK}' | Out-Null`); log('READY; task disabled'); }
})();
