// cal-old-labels.mjs: the old labels (b1-final, r2, r3, r4) must behave identically before and after the r6 edit. Runs cal-score-b1.mjs for each label twice, once against the
// *.pre-r6.bak tools (copied to .mjs with the SP line made absolute, as the mutant suite does) and once against the current tools, both under the no-network preload, and compares the full output.
//   node cal-old-labels.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const GRADE = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/bundle-1/flight/grade';
const NONET = 'file:///C:/Users/sotka/OneDrive/Masa%C3%BCst%C3%BC/natively-lab/sp/flight-eq/A8/cal-mut/nonet.mjs';
const WORK = 'C:/Users/sotka/natively-fixtures/b1score-cal';
const SP_LINE = "const SP = path.resolve(HERE, '..', '..', '..');", SP_ABS = "const SP = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp';";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'oldtools-'));
const sOld = fs.readFileSync(path.join(GRADE, 'score-b1.mjs.pre-r6.bak'), 'utf8'); if (!sOld.includes(SP_LINE)) throw new Error('SP line not found in the old scorer');
fs.writeFileSync(path.join(tmp, 'score-b1.mjs'), sOld.replace(SP_LINE, SP_ABS));
fs.copyFileSync(path.join(GRADE, 'launch-grader-b1.mjs.pre-r6.bak'), path.join(tmp, 'launch-grader-b1.mjs'));
const run = (label, extra) => spawnSync(process.execPath, ['--import', NONET, path.join(GRADE, 'cal-score-b1.mjs'), '--work', WORK, '--label', label, ...extra], { encoding: 'utf8', timeout: 900000, maxBuffer: 64 << 20 });
let diffs = 0;
for (const label of ['b1-final', 'b1-final-r2', 'b1-final-r3', 'b1-final-r4']) {
    const a = run(label, ['--scorer', path.join(tmp, 'score-b1.mjs'), '--launcher', path.join(tmp, 'launch-grader-b1.mjs')]).stdout;
    const b = run(label, []).stdout;
    const same = a === b;
    if (!same) diffs++;
    console.log(`${same ? 'identical' : 'DIFFERENT'} ${label.padEnd(12)} old: ${a.trim().split('\n').at(-1)} | new: ${b.trim().split('\n').at(-1)}`);
}
fs.rmSync(tmp, { recursive: true, force: true });
process.exit(diffs ? 1 : 0);
