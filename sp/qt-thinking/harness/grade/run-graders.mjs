// q4-1209 night S4 grading (PREREG rev1.1 S4): a copy of q4-1207/fu/grade/run-graders.mjs, the SAME frozen flags and dispatch text (the text still says "one arm":
// kept verbatim, inaccurate, listed as a residual risk), plus:
//   claude-grader.cjs (own token, never the interactive login; this file never reads a token or an .env), frozen interview60.grader-prompt.md,
//   `--model claude-opus-5-5 --setting-sources project,local --strict-mcp-config`, ONE AT A TIME over grade/order.json.
//   After each grader the verdict file is VALIDATED: its keys must equal the file's item ids (blind/KEY.json) exactly, and the model named in the result JSON
//   (modelUsage) must be the pin. Otherwise the file moves to grade/verdicts-bad/ and is regraded ONCE; a second failure = that file FAILED, grading INCOMPLETE.
//   An existing verdicts file is validated the same way before it is skipped (a half-written one is not "done").
//   Usage/rate limit: wait 15 min, 30 min, then 60 min repeatedly, cumulative cap 6 h per file (spans a 5-hour window); past the cap = STOP (grade/stopped.json),
//   resumed by the controller's heartbeat. Auth loss (exit 3) = STOP 'token-missing' (INCOMPLETE, resumed in the morning). The tally never runs partially.
// Prints tags and counts only.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { S4, GRADER_PROMPT, CLAUDE_GRADER, CUE_RUBRIC } from '../config.mjs';
import { cueVerdictProblem, dispatchText, CUE_DISPATCH } from '../lib/cue-score.mjs';
import { markActive, clearActive } from '../lib/usage-gate.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const GP = GRADER_PROMPT.replace(/\//g, '\\');   // S7: the FROZEN, hashed (G8) copy in wt-integrate, not MAIN's
const WRAP = CLAUDE_GRADER;                      // S7: hashed in FROZEN too
const rule = (p) => p.replace(/\\/g, '/').replace(/^C:/, '//c');
export const isUsageError = (s) => /usage limit|rate.?limit|\b429\b|overloaded|too many requests|hour limit|limit reached/i.test(s || '');

export function buildArgs({ tag, exportDir, verdictsDir, grader = GP }) {
  const PAIRS = `${exportDir}\\interview60.judge.pairs.${tag}.json`, VERD = `${verdictsDir}\\${tag}.json`;
  const PROMPT = `You are grading one arm of an interview-answer flight, using a frozen grading instrument.

FIRST, read this file IN FULL: ${grader}

It is a frozen instrument. Follow everything after the \`---\` line in that file VERBATIM. Do not paraphrase it, do not add or drop strictness language, do not "improve" it for this run, and do not apply any rubric of your own. Its wording is the measurement.

Substitute these two values wherever the file says \`<PAIRS_FILE>\` and \`<VERDICTS_FILE>\`:

<PAIRS_FILE> = ${PAIRS}
<VERDICTS_FILE> = ${VERD}

Constraints: do NOT dispatch subagents of any kind. Do not read other flight files, do not read any other arm's pairs or verdicts, and do not compare against any other arm — grading must be independent. Never print, read or copy an API key or any .env file. Do not modify anything in the run folder.

When finished, reply with ONLY: the tag \`${tag}\`, the number of items graded, and the count of each verdict class you assigned.`;
  return ['-p', PROMPT, '--model', S4.graderModel, '--output-format', 'json', '--permission-mode', 'dontAsk', '--tools', 'Read,Write,Edit', '--strict-mcp-config', '--setting-sources', 'project,local',
    '--allowed-tools', `Read(${rule(grader)})`, `Read(${rule(PAIRS)})`, `Edit(${rule(VERD)})`, `Write(${rule(VERD)})`];
}

// B6: the cue grader's launch: the frozen cue rubric + the dispatch text of sp/cue-grader (only three substitutions), the same pins and tools as the answer grader
export function buildCueArgs({ tag, exportDir, verdictsDir, rubric = CUE_RUBRIC, dispatchRaw }) {
  const PAIRS = `${exportDir}\\interview60.judge.pairs.${tag}.json`, VERD = `${verdictsDir}\\${tag}.json`, R = rubric.replace(/\//g, '\\');
  const PROMPT = dispatchText(dispatchRaw, { rubric: R, pairs: PAIRS, verdicts: VERD });
  return ['-p', PROMPT, '--model', S4.graderModel, '--output-format', 'json', '--permission-mode', 'dontAsk', '--tools', 'Read,Write,Edit', '--strict-mcp-config', '--setting-sources', 'project,local',
    '--allowed-tools', `Read(${rule(R)})`, `Read(${rule(PAIRS)})`, `Edit(${rule(VERD)})`, `Write(${rule(VERD)})`];
}
// cue verdicts: keys exactly the item keys AND every verdict passes the kit's validator (line counts, scores 0-2, D, label)
export function cueOk(verdictFile, pairsFile, ids) {
  const k = keysOk(verdictFile, ids); if (!k.ok) return k;
  const pairs = JSON.parse(fs.readFileSync(pairsFile, 'utf8')), lc = Object.fromEntries(pairs.items.map((i) => [i.key, i.cues.length]));
  const p = cueVerdictProblem(JSON.parse(fs.readFileSync(verdictFile, 'utf8')), lc); return p ? { ok: false, why: p } : { ok: true };
}

export function modelsOf(stdout) {
  try { const j = JSON.parse(stdout); return Object.keys(j.modelUsage ?? {}); } catch { return []; }
}
export function tokensOf(stdout) {
  try { const u = JSON.parse(stdout).modelUsage ?? {}; return Object.fromEntries(Object.entries(u).map(([m, v]) => [m, v?.outputTokens])); } catch { return undefined; }
}
// The pin must be present. Only the pin = fine. Helper models (a claude-code side call) are tolerated ONLY when the pin produced the most output tokens
// (it wrote the verdicts); a helper that out-produced the pin, or token counts we cannot read, makes the file invalid (regrade once, then FAILED).
export function modelOk(models, tokens) {
  if (!models?.length || !models.includes(S4.graderModel)) return false;
  const others = models.filter((m) => m !== S4.graderModel);
  if (!others.length) return true;
  const own = tokens?.[S4.graderModel];
  return Number.isFinite(own) && others.every((m) => Number.isFinite(tokens[m]) && tokens[m] <= own);
}

// async spawn with a hard timeout that kills the WHOLE tree (spawnSync's timeout kills only the wrapper and a surviving claude child could still write verdicts)
export function spawnTree(exe, args, { cwd, timeout = 45 * 60000, maxBuffer = 64 << 20 } = {}) {
  return new Promise((resolve) => {
    const c = spawn(exe, args, { cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); let out = '', err = '', done = false, timedOut = false;
    const cap = (s, d) => (s.length < maxBuffer ? s + d : s);
    c.stdout.on('data', (d) => { out = cap(out, d); }); c.stderr.on('data', (d) => { err = cap(err, d); });
    const finish = (status, error) => { if (done) return; done = true; clearTimeout(timer); resolve({ status, stdout: out, stderr: err, error, pid: c.pid }); };
    const timer = setTimeout(() => { timedOut = true; try { spawnSync('taskkill', ['/F', '/T', '/PID', String(c.pid)]); } catch { /* gone */ } finish(null, Object.assign(new Error('ETIMEDOUT'), { code: 'ETIMEDOUT' })); }, timeout);
    c.on('error', (e) => finish(null, e)); c.on('close', (code) => finish(timedOut ? null : code ?? -1));
  });
}

// the verdicts file must be a JSON object whose keys are EXACTLY the file's item ids
export function keysOk(verdictFile, ids) {
  let v; try { v = JSON.parse(fs.readFileSync(verdictFile, 'utf8')); } catch { return { ok: false, why: 'unreadable JSON' }; }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return { ok: false, why: 'not an object' };
  const got = Object.keys(v).sort(), want = [...ids].sort();
  const miss = want.filter((x) => !got.includes(x)), extra = got.filter((x) => !want.includes(x));
  return miss.length || extra.length ? { ok: false, why: `${miss.length} missing, ${extra.length} unexpected keys` } : { ok: true };
}

// wait for the n-th usage-limit retry of one file: 15, 30, 60, 60, ... min; null once the cumulative 6 h cap is reached; the last wait is cut to fit the cap
export function usageWait(n, waitedMs) {
  if (waitedMs >= S4.usageCapMs) return null;
  const w = S4.usageWaitsMin[Math.min(n, S4.usageWaitsMin.length - 1)] * 60000;
  return Math.min(w, S4.usageCapMs - waitedMs);
}

export async function gradeAll(opts) {   // S8: ACTIVE-WORK.json is present while grading is open
  if (opts.activeFile) markActive(opts.activeFile, { cwd: opts.root ?? path.join(HERE, '..'), ledger: opts.ledger ?? path.join(opts.root ?? path.join(HERE, '..'), 'LEDGER.md') });
  try { return await gradeBatch(opts); } finally { if (opts.activeFile) clearActive(opts.activeFile); }
}
async function gradeBatch({ kind = 'answers', usageOk, rubric = CUE_RUBRIC, dispatchRaw = null, root = path.join(HERE, '..'), spawn = spawnTree, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), exe = process.execPath, wrapper = WRAP, grader = GP, log = console.log }) {
  if (typeof usageOk !== 'function') throw new Error('REFUSED: gradeAll needs a usageOk checker (the usage gate is closed unless one is passed; see lib/usage-gate.mjs)');
  const g = path.join(root, 'grade'), exportDir = path.join(g, 'export').replace(/\//g, '\\'), verdictsDir = path.join(g, 'verdicts').replace(/\//g, '\\'), badDir = path.join(g, 'verdicts-bad');
  const order = JSON.parse(fs.readFileSync(path.join(g, 'order.json'), 'utf8')), key = JSON.parse(fs.readFileSync(path.join(root, 'blind', 'KEY.json'), 'utf8')), skipped = [], failed = [];
  const modelsFile = path.join(g, 'models.json'), models = fs.existsSync(modelsFile) ? JSON.parse(fs.readFileSync(modelsFile, 'utf8')) : {};
  const saveModels = () => fs.writeFileSync(modelsFile, JSON.stringify(models, null, 1));
  for (const d of [verdictsDir, badDir, path.join(g, 'grading')]) fs.mkdirSync(d, { recursive: true });
  const stop = (reason, i) => { const left = order.slice(i).filter((t) => !fs.existsSync(path.join(verdictsDir, `${t}.json`))); fs.writeFileSync(path.join(g, 'stopped.json'), JSON.stringify({ reason, left, at: new Date().toISOString() })); log(`GRADING STOPPED (${reason}); ${left.length} files left`); return { status: 'STOPPED', reason, left, skipped, failed }; };
  const moveBad = (tag, verd, n) => { fs.renameSync(verd, path.join(badDir, `${tag}.${n}.json`)); };
  let badCount = 0;
  const pairsOf = (tag) => path.join(exportDir, `interview60.judge.pairs.${tag}.json`);
  const check = (verd, tag, ids) => (kind === 'cues' ? cueOk(verd, pairsOf(tag), ids) : keysOk(verd, ids));
  const argsFor = (tag) => (kind === 'cues' ? buildCueArgs({ tag, exportDir, verdictsDir, rubric, dispatchRaw: dispatchRaw ?? fs.readFileSync(CUE_DISPATCH, 'utf8') }) : buildArgs({ tag, exportDir, verdictsDir, grader }));
  for (let i = 0; i < order.length; i++) {
    const tag = order[i], verd = path.join(verdictsDir, `${tag}.json`), ids = Object.keys(key[tag] ?? {});
    if (!ids.length) throw new Error(`REFUSED: tag ${tag} is not in blind/KEY.json`);
    if (fs.existsSync(verd)) {
      const k = check(verd, tag, ids);
      if (k.ok && (!models[tag] || modelOk(models[tag].models, models[tag].tokens))) { skipped.push(tag); log(`${tag}: verdicts exist and validate, skipped`); continue; }
      moveBad(tag, verd, `pre${++badCount}`); log(`${tag}: existing verdicts failed validation (${k.ok ? 'model' : k.why}); moved to verdicts-bad`);
    }
    let regrades = 0, done = false, usageN = 0, waited = 0;
    for (let attempt = 0; !done; attempt++) {
      const cwd = path.join(g, 'grading', `${tag}-a${attempt + 1}`); fs.mkdirSync(cwd, { recursive: true });
      for (;;) {   // S8: the 5-hour usage is read before EVERY launch; above the limit nothing is launched (same wait ladder as a limit hit)
        const u = await usageOk(); if (u.ok) break;
        const w = usageWait(usageN++, waited); if (w === null) return stop('usage-gate', i);
        log(`${tag}: usage gate closed (${u.why}); waiting ${Math.round(w / 60000)} min`); await sleep(w); waited += w;
      }
      const t0 = Date.now();
      const r = await spawn(exe, [wrapper, ...argsFor(tag)], { cwd, timeout: 45 * 60000 });
      const text = `${r.stdout ?? ''}\n${r.stderr ?? ''}${r.error ? String(r.error) : ''}`;
      fs.writeFileSync(path.join(g, 'grading', `${tag}.result.json`), r.stdout || ''); fs.writeFileSync(path.join(g, 'grading', `${tag}.err.txt`), (r.stderr || '') + (r.error ? String(r.error) : ''));
      log(`${new Date().toISOString().slice(11, 19)} ${tag} attempt ${attempt + 1} exit ${r.status} ${Math.round((Date.now() - t0) / 1000)} s verdicts ${fs.existsSync(verd) ? 'WRITTEN' : 'MISSING'}`);
      if (r.status === 3) return stop('token-missing', i);
      if (r.status !== 0 && isUsageError(text)) {   // checked FIRST: a limit hit after a partial verdict write must not burn the one regrade (review 12)
        if (fs.existsSync(verd)) moveBad(tag, verd, `u${++badCount}`);
        const w = usageWait(usageN++, waited);
        if (w === null) return stop('usage-limit', i);
        log(`${tag}: usage/rate limit, waiting ${Math.round(w / 60000)} min (${Math.round(waited / 60000)} min waited on this file)`); await sleep(w); waited += w; continue;
      }
      if (fs.existsSync(verd)) {
        const ms = modelsOf(r.stdout), tk = tokensOf(r.stdout), k = check(verd, tag, ids); models[tag] = { models: ms, tokens: tk, attempt: attempt + 1 }; saveModels();
        if (k.ok && modelOk(ms, tk)) { done = true; break; }
        moveBad(tag, verd, `a${attempt + 1}`); log(`${tag}: verdicts invalid (${k.ok ? `model ${ms.join(',') || 'unreadable'} is not the pin ${S4.graderModel}` : k.why}); moved to verdicts-bad`);
        if (regrades++ >= 1) { failed.push(tag); break; }
        continue;
      }
      if (isUsageError(text)) {
        const w = usageWait(usageN++, waited);
        if (w === null) return stop('usage-limit', i);
        log(`${tag}: usage/rate limit, waiting ${Math.round(w / 60000)} min (${Math.round(waited / 60000)} min waited on this file)`); await sleep(w); waited += w; continue;
      }
      failed.push(tag); break;
    }
  }
  if (failed.length) { log(`GRADING INCOMPLETE: ${failed.join(' ')} failed validation twice or never wrote verdicts`); return { status: 'INCOMPLETE', skipped, failed, left: failed }; }
  log('ALL GRADERS DONE'); return { status: 'DONE', skipped, failed, left: [] };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const r = await gradeAll({});
  process.exit(r.status === 'DONE' ? 0 : 1);
}
