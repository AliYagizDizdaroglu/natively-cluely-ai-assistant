// CA runner: interleaved C1,N1,C2,N2 x 21 ids, 3.5-lite HIGH, one pass each (no retries). Prints counts only.
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
const CA = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/cue-async';
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant', GOLDEN = `${MAIN}/electron/test/golden`;
const MODEL = 'gemini-3.5-flash-lite';
const ids = Object.keys(JSON.parse(fs.readFileSync(`${CA}/arms/C.json`, 'utf8')));
const PLAN = [['caC1', 'C'], ['caN1', 'NC'], ['caC2', 'C'], ['caN2', 'NC']];
const g = (t) => `${GOLDEN}/interview60.answers.${MODEL}_${t}.json`;
const only = process.argv.slice(2); // optional: tags to run
for (const [t] of PLAN) if (fs.existsSync(g(t))) throw new Error(`stale ${t} in golden`);
for (const [tag, arm] of PLAN) {
  if (only.length && !only.includes(tag)) continue;
  if (fs.existsSync(`${CA}/runs/${tag}.json`)) { console.log(tag, 'exists, skipped'); continue; }
  const p = spawnSync(process.execPath, ['--env-file=' + `${MAIN}/.env`, `${GOLDEN}/interview60.answers.mjs`, '--model', MODEL, '--thinking', 'HIGH', '--tag', tag, '--captured', `${CA}/arms/${arm}.json`, '--only', ids.join(',')], { cwd: MAIN, encoding: 'utf8', maxBuffer: 64 << 20, env: { ...process.env, NATIVELY_ROSTER: 'live40' } });
  let ok = 0, bad = [];
  if (fs.existsSync(g(tag))) {
    const s = JSON.parse(fs.readFileSync(g(tag), 'utf8'));
    for (const id of ids) (s[id]?.spoken && !s[id].transientError ? ok++ : bad.push(id));
    fs.copyFileSync(g(tag), `${CA}/runs/${tag}.json`); fs.rmSync(g(tag));
  } else bad = ids;
  console.log(`${tag}: exit ${p.status}; ok ${ok}/${ids.length}; bad ${bad.join(',') || '-'}`);
  if (p.status !== 0 || bad.length) { console.log('stderr tail:', (p.stderr || '').trim().split('\n').pop().slice(0, 200)); break; }
}
