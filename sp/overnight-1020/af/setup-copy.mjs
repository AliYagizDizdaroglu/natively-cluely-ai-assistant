// one-off: copy the bundle-1 bench tooling into af\bench (the originals are never edited) and apply the path edits to common.mjs
import fs from 'node:fs';
const SP = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp';
const S = `${SP}/bundle-1/bench`, A = `${SP}/overnight-1020/af/bench`;
for (const d of ['', '/grade', '/arms', '/runs']) fs.mkdirSync(A + d, { recursive: true });
for (const f of ['common', 'bars', 'score-bench', 'export-blind', 'cal-bench', 'cal-grader-b1', 'mutants-bench', 'run-bench']) fs.copyFileSync(`${S}/${f}.mjs`, `${A}/${f}.mjs`);
for (const f of ['launch-grader-b1.mjs', 'run-graders.mjs', 'b1-grader-dispatch.txt']) fs.copyFileSync(`${S}/grade/${f}`, `${A}/grade/${f}`);
let c = fs.readFileSync(`${A}/common.mjs`, 'utf8');
const rep = (from, to) => { if (c.split(from).length !== 2) throw new Error('not exactly once: ' + from.slice(0, 40)); c = c.replace(from, () => to); };
rep('export const BASE = `${SP}/bundle-1`;', 'export const BASE = `${SP}/overnight-1020/af`;');
rep("export const BUNDLE = `${MAIN}/.claude/worktrees/bundle-1`;          // the bundle worktree: its dist is the NEW build, its golden/ holds the runner", "export const BUNDLE = MAIN;          // af: the runner and the dist are MAIN's (plan section 3)");
rep('export const GOLDEN_BUNDLE = `${BUNDLE}/electron/test/golden`;', 'export const GOLDEN_BUNDLE = GOLDEN_MAIN;');
fs.writeFileSync(`${A}/common.mjs`, c);
console.log('copied');
