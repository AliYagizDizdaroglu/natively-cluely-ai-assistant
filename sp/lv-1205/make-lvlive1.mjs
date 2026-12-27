// Throwaway (2026-12-18): a fresh grading home sp/lv-live1 from lv-4live (has --live1/--live2)'s code + inputs, so the 12-05 batch, key and
// verdicts are never touched. Copies everything except run outputs, health files, the dry run and the old grading batch;
// then points lib/paths.mjs HERE/KEYDIR at lv-4live / lv-4live-key. readdirSync + copyFileSync (cpSync fails on Masaüstü).
import fs from 'node:fs';
import path from 'node:path';
const SP = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp';
const SRC = `${SP}/lv-4live`, DST = `${SP}/lv-live1`;
if (fs.existsSync(DST)) { console.log(`REFUSED: ${DST} exists`); process.exit(3); }
const SKIP = new Set(['runs', 'health', 'dry', 'grade/grading', 'grade/export', 'grade/verdicts', 'grade/verdicts-bad', 'grade/order.json', 'grade/failed.json', 'grade/run-graders.out.txt', 'grade/run-graders.err.txt', 'grade/run-graders.out', 'tally.json', 'tally.out.txt', 'r1.out.txt', 'r1.err.txt', 'r2.out.txt', 'r2.err.txt', 'STOP', 'node_modules']);
let n = 0;
function copy(rel) {
  if (SKIP.has(rel)) return;
  const s = path.join(SRC, rel), d = path.join(DST, rel);
  if (fs.statSync(s).isDirectory()) { fs.mkdirSync(d, { recursive: true }); for (const e of fs.readdirSync(s)) copy(rel ? `${rel}/${e}` : e); }
  else { fs.copyFileSync(s, d); n++; }
}
copy('');
const P = `${DST}/lib/paths.mjs`;
let p = fs.readFileSync(P, 'utf8');
for (const [a, b] of [['export const HERE = `${SP}/lv-4live`;', 'export const HERE = `${SP}/lv-live1`;'], ['export const KEYDIR = `${SP}/lv-4live-key`;', 'export const KEYDIR = `${SP}/lv-live1-key`;']]) {
  if (p.split(a).length !== 2) throw new Error(`paths.mjs: ${a} not found exactly once`);
  p = p.replace(a, b);
}
fs.writeFileSync(P, p);
fs.mkdirSync(`${DST}/runs`, { recursive: true });
console.log(`copied ${n} files to ${DST}; paths.mjs -> lv-live1 / lv-live1-key`);
