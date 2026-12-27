// answer-first spike runner: replays arms/captured.<ARM>.json through the bundle-1 runner (interview60.answers.mjs), 3.5-lite HIGH, as bundle-1's run-bench.mjs did.
// THIS CALLS THE GEMINI API when run for real. Key: only via `node --env-file=<MAIN .env>` (path only; never read here).
//   node run-arms.mjs C1 T1_1 C2 T1_2       tags: <ARM>_<rep> ... e.g. C_1 T1_1 C_2 T1_2   (resumable)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const BUNDLE = `${MAIN}/.claude/worktrees/bundle-1`;
const GOLDEN = `${BUNDLE}/electron/test/golden`;
const MODEL = 'gemini-3.5-flash-lite', THINKING = 'HIGH';
const ids = Object.keys(JSON.parse(fs.readFileSync(path.join(HERE, 'arms', 'captured.C.json'), 'utf8')));
const incomplete = (st) => ids.filter((id) => !st?.[id]?.spoken || st[id].transientError);
fs.mkdirSync(path.join(HERE, 'runs'), { recursive: true });
for (const spec of process.argv.slice(2)) {
    const [arm, rep] = spec.split('_');
    const tag = `af${arm.toLowerCase()}${rep}`;
    const captured = path.join(HERE, 'arms', `captured.${arm}.json`);
    const inGolden = `${GOLDEN}/interview60.answers.${MODEL}_${tag}.json`, mine = path.join(HERE, 'runs', `${tag}.json`);
    if (!fs.existsSync(captured)) throw new Error(`${captured} missing`);
    if (fs.existsSync(inGolden)) throw new Error(`stale ${inGolden}`);
    let have = fs.existsSync(mine) ? JSON.parse(fs.readFileSync(mine, 'utf8')) : null;
    if (have && !incomplete(have).length) { console.log(`${tag}: complete, skipped`); continue; }
    if (have) fs.copyFileSync(mine, inGolden);
    let left = ids;
    for (let pass = 0; pass < 3 && left.length; pass++) {
        const p = spawnSync(process.execPath, [`--env-file=${MAIN}/.env`, `${GOLDEN}/interview60.answers.mjs`, '--model', MODEL, '--thinking', THINKING, '--tag', tag, '--captured', captured, '--only', ids.join(',')],
            { cwd: BUNDLE, encoding: 'utf8', maxBuffer: 64 << 20, env: { ...process.env, NATIVELY_ROSTER: 'live40' } });
        const st = fs.existsSync(inGolden) ? JSON.parse(fs.readFileSync(inGolden, 'utf8')) : {};
        left = incomplete(st);
        console.log(`${tag}: pass ${pass + 1} exit ${p.status}; ${ids.length - left.length}/${ids.length} answered`);
        if (p.status !== 0 && p.status !== null) { console.log(`${tag}: runner exit ${p.status}: ${(p.stderr || '').trim().split('\n').pop().slice(0, 200)}`); break; }
    }
    if (fs.existsSync(inGolden)) { fs.copyFileSync(inGolden, mine); fs.rmSync(inGolden); }
    if (left.length) { console.log(`${tag}: STILL INCOMPLETE (${left.length})`); process.exit(1); }
}
console.log('done');
