// one-off: derive the Live grader launcher (1 pairs file, 2 graders, cap 2) from the calibrated af pipeline launcher
import fs from 'node:fs';
const AF = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/overnight-1020/af';
fs.mkdirSync(`${AF}/live/grade`, { recursive: true });
let c = fs.readFileSync(`${AF}/bench/grade/launch-grader-b1.mjs`, 'utf8');
const rep = (from, to) => { if (c.split(from).length !== 2) throw new Error('not exactly once: ' + from.slice(0, 50)); c = c.replace(from, () => to); };
rep("import { launchProblems } from '../score-bench.mjs';", "import { launchProblems } from '../../bench/score-bench.mjs';");
rep("process.env.BENCH_MAX_SESSIONS ?? '6'", "process.env.BENCH_MAX_SESSIONS ?? '2'");
rep('export const N_FILES = 3;', 'export const N_FILES = 1;');
fs.writeFileSync(`${AF}/live/grade/launch-grader-b1.mjs`, c);
fs.copyFileSync(`${AF}/bench/grade/b1-grader-dispatch.txt`, `${AF}/live/grade/b1-grader-dispatch.txt`);
console.log('ok');
