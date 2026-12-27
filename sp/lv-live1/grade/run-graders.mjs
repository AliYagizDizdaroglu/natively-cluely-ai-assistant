// lv-1205 PREREG.frozen.md section 4: Opus graders, ONE AT A TIME, through claude-grader.cjs (its own long-lived token, never the interactive login), with the
// frozen flags and dispatch text of bq-1204/grade/run-graders.mjs (copied; original untouched; `--model claude-opus-5-5`, `--setting-sources project,local`,
// the frozen interview60.grader-prompt.md read verbatim) over the blind tags in grade/order.json (13 packets + 1 duplicate = 14 grader files).
// Each grader's cwd is a fresh folder under grade/grading/ (outside both repos); its Read permission covers only the grader prompt and ITS packet file, its
// Write/Edit permission only ITS verdicts file; the key folder is never named to it.
// Bad grader output (PREREG section 4): a verdicts file that is missing, unparsable, lacks a packet key or has a malformed score is moved to grade/verdicts-bad/ and the packet
// is re-run ONCE with a fresh grader; a second failure is recorded in grade/failed.json (the tally excludes that packet's items from ALL arms and lists them).
// Usage pacing: a usage / rate-limit error waits 30 min and retries, at most 3 retries per packet; then grading STOPS (grade/stopped.json) and the rest is left.
// Skips a tag whose verdicts file exists and is valid (rerun-safe). Prints tags and counts only.
//   node grade/run-graders.mjs          (the controller runs this AFTER the Live reps and the export; it is never started by the Live runner)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readVerdictsFile } from '../lib/verdicts.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const GP = 'C:\\Users\\sotka\\OneDrive\\Masaüstü\\natively-cluely-ai-assistant\\electron\\test\\golden\\interview60.grader-prompt.md';
const WRAP = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/claude-grader.cjs';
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
  return ['-p', PROMPT, '--model', 'claude-opus-5-5', '--output-format', 'json', '--permission-mode', 'dontAsk', '--tools', 'Read,Write,Edit', '--strict-mcp-config', '--setting-sources', 'project,local',
    '--allowed-tools', `Read(${rule(grader)})`, `Read(${rule(PAIRS)})`, `Edit(${rule(VERD)})`, `Write(${rule(VERD)})`];
}

export async function gradeAll({ root = path.join(HERE, '..'), spawn = spawnSync, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), exe = process.execPath, wrapper = WRAP, grader = GP, waitMs = 30 * 60000, maxRetries = 3, log = console.log }) {
  const g = path.join(root, 'grade'), exportDir = path.join(g, 'export').replace(/\//g, '\\'), verdictsDir = path.join(g, 'verdicts').replace(/\//g, '\\');
  const order = JSON.parse(fs.readFileSync(path.join(g, 'order.json'), 'utf8')), skipped = [], failed = [];
  fs.mkdirSync(verdictsDir, { recursive: true }); fs.mkdirSync(path.join(g, 'verdicts-bad'), { recursive: true });
  const failedFile = path.join(g, 'failed.json');
  const writeFailed = () => fs.writeFileSync(failedFile, JSON.stringify(failed));
  const stop = (reason, i) => { const left = order.slice(i).filter((t) => !fs.existsSync(path.join(verdictsDir, `${t}.json`))); fs.writeFileSync(path.join(g, 'stopped.json'), JSON.stringify({ reason, left, at: new Date().toISOString() })); log(`GRADING STOPPED (${reason}); ${left.length} files left`); return { status: 'STOPPED', reason, left, skipped, failed }; };
  const keysOf = (tag) => JSON.parse(fs.readFileSync(path.join(exportDir, `interview60.judge.pairs.${tag}.json`), 'utf8')).items.map((x) => x.key);
  for (let i = 0; i < order.length; i++) {
    const tag = order[i], verd = path.join(verdictsDir, `${tag}.json`), keys = keysOf(tag);
    if (fs.existsSync(verd) && readVerdictsFile(verd, keys).valid) { skipped.push(tag); log(`${tag}: valid verdicts exist, skipped`); continue; }
    let bad = 0, usageTries = 0, attempt = 0;
    for (;;) {
      attempt++;
      const cwd = path.join(g, 'grading', `${tag}-a${attempt}`); fs.mkdirSync(cwd, { recursive: true });
      const t0 = Date.now();
      const r = spawn(exe, [wrapper, ...buildArgs({ tag, exportDir, verdictsDir, grader })], { cwd, encoding: 'utf8', maxBuffer: 64 << 20, timeout: 45 * 60000 });
      const text = `${r.stdout ?? ''}\n${r.stderr ?? ''}${r.error ? String(r.error) : ''}`;
      fs.writeFileSync(path.join(g, 'grading', `${tag}.a${attempt}.result.json`), r.stdout || ''); fs.writeFileSync(path.join(g, 'grading', `${tag}.a${attempt}.err.txt`), (r.stderr || '') + (r.error ? String(r.error) : ''));
      const v = fs.existsSync(verd) ? readVerdictsFile(verd, keys) : null;
      log(`${new Date().toISOString().slice(11, 19)} ${tag} attempt ${attempt} exit ${r.status} ${Math.round((Date.now() - t0) / 1000)} s verdicts ${v ? (v.valid ? 'VALID' : `BAD (missing ${v.missing.length}, malformed ${v.malformed.length})`) : 'MISSING'}`);
      if (r.status === 3) return stop('token-missing', i);
      if (v?.valid) { fs.copyFileSync(path.join(g, 'grading', `${tag}.a${attempt}.result.json`), path.join(g, 'grading', `${tag}.result.json`)); break; }
      if (!v && isUsageError(text)) { if (usageTries >= maxRetries) return stop('usage-limit', i); usageTries++; log(`${tag}: usage/rate limit, waiting ${waitMs / 60000} min`); await sleep(waitMs); attempt--; continue; }
      if (v) fs.renameSync(verd, path.join(g, 'verdicts-bad', `${tag}.a${attempt}.json`));   // the bad file never counts
      if (++bad >= 2) { failed.push({ tag, reason: v ? 'bad verdicts twice' : 'no verdicts twice' }); writeFailed(); log(`${tag}: second bad output: packet FAILED (its items leave every arm)`); break; }
      log(`${tag}: bad output, re-running once with a fresh grader`);
    }
  }
  writeFailed();
  log('ALL GRADERS DONE'); return { status: 'DONE', skipped, failed, left: [] };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const r = await gradeAll({});
  process.exit(r.status === 'DONE' && !r.failed.length ? 0 : 1);
}
