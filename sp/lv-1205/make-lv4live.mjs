// Throwaway (2026-12-17): a fresh grading home sp/lv-4live from lv-1205's code + inputs, so the 12-05 batch, key and
// verdicts are never touched. Copies everything except run outputs, health files, the dry run and the old grading batch;
// then points lib/paths.mjs HERE/KEYDIR at lv-4live / lv-4live-key. readdirSync + copyFileSync (cpSync fails on Masaüstü).
import fs from 'node:fs';
import path from 'node:path';
const SP = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp';
const SRC = `${SP}/lv-1205`, DST = `${SP}/lv-4live`;
if (fs.existsSync(DST)) { console.log(`REFUSED: ${DST} exists`); process.exit(3); }
const SKIP = new Set(['runs', 'health', 'dry', 'grade/grading', 'grade/export', 'grade/verdicts', 'grade/verdicts-bad', 'grade/order.json', 'grade/failed.json', 'grade/run-graders.out.txt', 'grade/run-graders.err.txt', 'STOP', 'node_modules']);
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
for (const [a, b] of [['export const HERE = `${SP}/lv-1205`;', 'export const HERE = `${SP}/lv-4live`;'], ['export const KEYDIR = `${SP}/lv-1205-key`;', 'export const KEYDIR = `${SP}/lv-4live-key`;']]) {
  if (p.split(a).length !== 2) throw new Error(`paths.mjs: ${a} not found exactly once`);
  p = p.replace(a, b);
}
fs.writeFileSync(P, p);
fs.mkdirSync(`${DST}/runs`, { recursive: true });
console.log(`copied ${n} files to ${DST}; paths.mjs -> lv-4live / lv-4live-key`);
