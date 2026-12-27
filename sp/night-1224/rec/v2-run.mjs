// v2-run.mjs <outRoot> <label> (from stop-run.mjs): Version 2 smoke. V2_SMOKE=plain|drill|switch, set by the launcher.
// Offline: v2-run.mjs --plan <dir> writes the wav(s) and prints offsets; no app, no sound. Numbers only; page text is never read.
// drill: NATIVELY_FAULT_DRILL seconds count from meeting start; playback starts LEAD s after the "[Drill] armed" line, so second = LEAD + offset in the wav.
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync, spawn } from 'node:child_process';
const PROJ = process.cwd(), LOG = path.join(PROJ, 'natively_debug.log'), G = path.join(PROJ, 'electron/test/golden/stress60-tts-local'), PORT = 9333, LEAD = 15, SR = 24000;
const PLAN = process.argv[2] === '--plan', V = process.env.V2_SMOKE, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = PLAN ? path.resolve(process.argv[3]) : path.join(path.resolve(process.argv[2]), process.argv[3]); fs.mkdirSync(OUT, { recursive: true });

// [id, gap after (s), flags]
const X = path.join(import.meta.dirname, '../v2/s2/wav');   // X clips: say.ps1 (corrections, statements, repeats)
const PARTS = {
  follow: [[['A04', 22], ['D05', 4], ['D06', 24, { shot: 'd06' }], ['D07', 3.5], ['D08', 24, { shot: 'd08' }], ['X01', 4], ['X02', 22, { shot: 'correction' }], ['X03', 4], ['X04', 22], ['X05', 4], ['X06', 20, { ignore: 1 }], ['X07', 4], ['X08', 20, { ignore: 1 }], ['X09', 3], ['X10', 3, {}], ['X11', 28, { shot: 'statements' }], ['X12', 7.2], ['X13', 24, { ignore: 1 }]]],
  plain: [[['A04', 24], ['B02', 24, { two: 1, shot: 'two-part-1' }], ['B05', 24, { two: 1, shot: 'two-part-2' }], ['B12', 24], ['A08', 28], ['D01', 3.8], ['D03', 24, { shot: 'quick-pair' }], ['C01', 24, { noise: 1 }], ['E01', 14, { ignore: 1 }], ['E04', 20, { ignore: 1 }]]],
  noise: [[['C01', 16, { noise: 1 }], ['C02', 16, { noise: 1 }], ['C03', 16, { noise: 1 }], ['C04', 16, { noise: 1 }], ['C05', 16, { noise: 1 }], ['C06', 16, { noise: 1 }], ['C07', 16, { noise: 1 }], ['C10', 16, { noise: 1 }], ['C12', 16, { noise: 1 }], ['C14', 16, { noise: 1 }], ['C16', 16, { noise: 1 }]]],
  drill: [[['A04', 24], ['A06', 24], ['A07', 24], ['A08', 28], ['B02', 26, { two: 1 }], ['A09', 24], ['A11', 24], ['A13', 26]]],
  switch: [[['A04', 24], ['A06', 24], ['A07', 26]], [['A09', 24], ['A11', 24], ['A12', 26]], [['F01', 24], ['F03', 24], ['F05', 26]]],
};
if (!PARTS[V]) throw new Error('V2_SMOKE must be plain, noise, drill, switch or follow');

const pcm = (f) => { const b = fs.readFileSync(f); if (b.readUInt32LE(24) !== SR || b.readUInt16LE(22) !== 1 || b.readUInt16LE(34) !== 16) throw new Error('clip format ' + path.basename(f)); let o = 12; while (b.toString('ascii', o, o + 4) !== 'data') o += 8 + b.readUInt32LE(o + 4) + (b.readUInt32LE(o + 4) & 1); const n = Math.min(b.readUInt32LE(o + 4), b.length - o - 8); return new Int16Array(new Uint8Array(b.subarray(o + 8, o + 8 + n - (n % 2))).buffer); };
const wav = (f, a) => { const h = Buffer.alloc(44), n = a.length * 2; h.write('RIFF', 0); h.writeUInt32LE(36 + n, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(SR, 24); h.writeUInt32LE(SR * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(n, 40); fs.writeFileSync(f, Buffer.concat([h, Buffer.from(a.buffer, a.byteOffset, n)])); };
let seed = 20261223; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const build = (list, k) => {
  const chunks = [new Int16Array(2 * SR)], items = []; let n = 2 * SR;
  for (const [id, gap, fl = {}] of list) {
    const c = pcm(path.join(id[0] === 'X' ? X : G, id + '.wav')); let s = 0, e = c.length; while (s < e && Math.abs(c[s]) < 200) s++; while (e > s && Math.abs(c[e - 1]) < 200) e--;
    const seg = new Int16Array(c.length + Math.round(gap * SR)); seg.set(c);
    if (fl.noise) { let pk = 0; for (let i = 0; i < seg.length; i++) { pk = 0.95 * pk + (rnd() * 2 - 1); seg[i] = Math.max(-32768, Math.min(32767, seg[i] + Math.round(pk * 430))); } }   // gen-stress.mjs section C
    items.push({ id, start: +((n + s) / SR).toFixed(2), end: +((n + e) / SR).toFixed(2), expect: fl.ignore ? 0 : 1, two: !!fl.two, shot: fl.shot });
    chunks.push(seg); n += seg.length;
  }
  const all = new Int16Array(n); let o = 0; for (const c of chunks) { all.set(c, o); o += c.length; }
  const name = `p${k + 1}.wav`, f = path.join(OUT, name); wav(f, all); return { name, f, sec: +(n / SR).toFixed(1), items };
};
const W = PARTS[V].map(build);

const drillSpec = process.env.NATIVELY_FAULT_DRILL || '';
if (V === 'drill' && !PLAN) {
  if (!drillSpec && !process.env.NATIVELY_DRILL_GEMINI_FAIL) throw new Error('drill variant without a drill variable');
  for (const t of drillSpec ? drillSpec.split(',') : []) { const at = Number(t.split('@')[1]) - LEAD, it = W[0].items.find((i) => at >= i.start + 0.5 && at <= i.end - 0.5); if (!it) throw new Error('drill second is not inside a question: ' + t); }
}
if (PLAN) { for (const w of W) console.log(w.name, w.sec + 's', w.items.map((i) => `${i.id}[${i.start}-${i.end}]`).join(' ')); if (V === 'drill') console.log(`A08 mid-speech drill second: ${Math.round(LEAD + (W[0].items[3].start + W[0].items[3].end) / 2)}`); process.exit(0); }

const want = V === 'switch' ? '' : '2';
if ((process.env.NATIVELY_PIPELINE || '') !== want) throw new Error(`NATIVELY_PIPELINE must be ${want || 'unset'} for ${V}`);
if (process.env.NATIVELY_QUESTION_DETECTION_MODEL === 'none') throw new Error('NATIVELY_QUESTION_DETECTION_MODEL=none switches Groq off');

const say = (s) => console.log(`V2 ${new Date().toISOString()} ${s}`), F = { label: process.argv[3], variant: V, plays: [], shots: [], switches: [] }, save = () => fs.writeFileSync(path.join(OUT, 'facts.json'), JSON.stringify(F, null, 1));
const text = () => { try { return fs.readFileSync(LOG, 'utf8'); } catch { return ''; } };
const until = async (f, ms) => { const e = Date.now() + ms; while (Date.now() < e) { const v = await f(); if (v) return v; await sleep(500); } return null; };
const targets = async () => { try { return (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).filter((t) => t.type === 'page'); } catch { return []; } };
const cdp = (t, method, params) => new Promise((res, rej) => { const ws = new WebSocket(t.webSocketDebuggerUrl); const to = setTimeout(() => { ws.close(); rej(new Error('cdp timeout')); }, 30000); ws.onopen = () => ws.send(JSON.stringify({ id: 1, method, params })); ws.onmessage = (m) => { const j = JSON.parse(m.data); if (j.id === 1) { clearTimeout(to); ws.close(); j.error || j.result?.exceptionDetails ? rej(new Error('page error ' + method)) : res(j.result); } }; ws.onerror = () => rej(new Error('cdp ws')); });
const evalIn = async (t, expression) => (await cdp(t, 'Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.value;
const apiPage = async () => { for (const t of await targets()) { try { if (await evalIn(t, '!!(window.electronAPI&&window.electronAPI.getPipelineStatus)')) return t; } catch {} } throw new Error('no page with electronAPI'); };
const shot = async (name) => { try { const t = (await targets()).find((x) => x.url.includes('window=overlay')); if (!t) throw new Error('no overlay page'); const r = await cdp(t, 'Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(r.data, 'base64')); F.shots.push({ name, ok: true }); } catch (e) { F.shots.push({ name, ok: false, why: String(e.message).slice(0, 80) }); } };

// switch: the saved value is read from the settings file before the app starts and written back after it is dead, also on error.
const SETTINGS = path.join(process.env.APPDATA, 'natively', 'settings.json'), readSettings = () => JSON.parse(fs.readFileSync(SETTINGS, 'utf8'));
let saved, savedRead = false;
const restoreSaved = () => { if (!savedRead) return; const s = readSettings(); if (saved === undefined) delete s.pipelineVersion; else s.pipelineVersion = saved; fs.writeFileSync(SETTINGS + '.tmp', JSON.stringify(s, null, 2)); fs.renameSync(SETTINGS + '.tmp', SETTINGS); F.savedEnd = readSettings().pipelineVersion ?? 'unset'; say(`saved pipelineVersion restored: ${F.savedEnd} (was ${F.savedStart})`); };

const kids = [];
try {
  if (V === 'switch') { saved = readSettings().pipelineVersion; savedRead = true; F.savedStart = saved ?? 'unset'; say(`saved pipelineVersion at start: ${F.savedStart}`); }
  const pre = text().slice(0, 200);
  const env = { ...process.env, NATIVELY_AUTOSTART_MEETING: '1', NATIVELY_LIVE_MODE: 'auto', NATIVELY_CAPTURE_PROMPTS: '1', NODE_ENV: 'development' }, lf = fs.openSync(path.join(OUT, 'app-start.log'), 'a');
  kids.push(spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', '5180', '--strictPort'], { cwd: PROJ, env, stdio: ['ignore', lf, lf] }));
  if (!await until(async () => { try { return (await fetch('http://localhost:5180')).ok; } catch { return false; } }, 60000)) throw new Error('vite');
  const el = spawn(path.join(PROJ, 'node_modules/electron/dist/electron.exe'), ['.', `--remote-debugging-port=${PORT}`, '--remote-debugging-address=127.0.0.1'], { cwd: PROJ, env, stdio: ['ignore', lf, lf] }); kids.push(el);
  if (!await until(() => { const t = text(); return t.slice(0, 200) !== pre && /\[Main\] Live Mode (restored )?→ auto/.test(t) && /\[Main\] Starting Meeting/.test(t); }, 120000)) throw new Error('app not up');
  await sleep(5000);
  let startAt = 0;
  if (drillSpec) { const m = await until(() => /^(\S+Z) .*\[Drill\] armed (?!gemini)/m.exec(text()), 30000); if (!m) throw new Error('drill not armed'); startAt = Date.parse(m[1]) + LEAD * 1000; if (Date.now() > startAt - 2000) throw new Error('too late for the drill timing'); }
  if (process.env.NATIVELY_DRILL_GEMINI_FAIL && !await until(() => /\[Drill\] armed gemini-fail/.test(text()), 30000)) throw new Error('gemini drill not armed');

  const play = async (w) => {
    const k = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `$p=New-Object Media.SoundPlayer '${w.f}';$p.Load();[Console]::Out.WriteLine('go');[Console]::In.ReadLine()|Out-Null;$p.PlaySync()`], { stdio: ['pipe', 'pipe', 'ignore'] });
    const done = new Promise((ok) => k.on('close', ok));
    await new Promise((ok, no) => { k.stdout.once('data', ok); k.on('close', () => no(new Error('player'))); });
    if (startAt) { if (Date.now() > startAt) throw new Error('player ready too late for the drill timing'); await sleep(startAt - Date.now()); startAt = 0; }
    const P = { name: w.name, at: Date.now(), items: w.items }; k.stdin.end('\n'); F.plays.push(P); save(); say(`play ${w.name} ${w.sec}s`);
    const shots = w.items.filter((i) => i.shot).map((i) => sleep((i.end + 12) * 1000).then(() => shot(i.shot)));
    await done; await Promise.all(shots);
  };
  const setVersion = async (v) => { const p = await apiPage(), got = await evalIn(p, `window.electronAPI.setPipelineVersion(${v})`); F.switches.push({ at: Date.now(), want: v, got: got?.version, fallback: got?.fallback }); save(); say(`set version ${v} -> ${got?.version}`); if (got?.version !== v) throw new Error('version did not switch'); await sleep(5000); };

  if (V === 'switch') { await setVersion(1); await play(W[0]); await setVersion(2); await play(W[1]); await setVersion(1); await play(W[2]); }
  else await play(W[0]);
  say('stop'); F.stop = await evalIn(await apiPage(), 'window.electronAPI.endMeeting().then(r=>!!(r&&r.success))');
  F.archived = !!await until(() => /\[Archive\] archived/.test(text()), 180000); await sleep(3000);
} catch (e) { F.error = String(e.message).slice(0, 200); say('ERROR ' + F.error); process.exitCode = 1; }
finally {
  for (const k of kids.reverse()) { try { execFileSync('taskkill', ['/PID', String(k.pid), '/T', '/F'], { stdio: 'ignore' }); } catch {} }
  try { fs.copyFileSync(LOG, path.join(OUT, 'm1.debug.log')); } catch { say('no app log to copy'); }
  try { await sleep(1000); restoreSaved(); } catch (e) { F.restoreError = String(e.message).slice(0, 200); say('RESTORE FAILED: saved pipelineVersion at start was ' + F.savedStart); process.exitCode = 1; }
  save(); say('DONE');
}
