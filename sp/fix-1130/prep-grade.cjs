// fix-1130: make the grading copies by exact substitutions (each must hit, else refuse).
//  grade-flight/{run-graders.cjs,tally.mjs}  from fix-1126/grade-flight (run 2026-11-30T04-07-48-b1-final; OLD = the 11-27 00:45 flight)
//  inkling/{build-clean.mjs,run-graders.cjs,tally2.mjs} from fix-1126/inkling (raw3 files in fix-1130; graders write to fix-1130/inkling/grade)
const fs = require('fs'), path = require('path');
const SP = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp', N = `${SP}/fix-1130`;
function copy(src, dst, subs) {
  let t = fs.readFileSync(src, 'utf8');
  for (const [a, b] of subs) { if (!t.includes(a)) { console.log('REFUSED: pattern not found in', path.basename(src), JSON.stringify(a)); process.exit(2); } t = t.split(a).join(b); }
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  if (fs.existsSync(dst)) { console.log('REFUSED: exists', dst); process.exit(2); }
  fs.writeFileSync(dst, t); console.log('wrote', path.relative(N, dst), subs.length, 'subs');
}
copy(`${SP}/fix-1126/grade-flight/run-graders.cjs`, `${N}/grade-flight/run-graders.cjs`, [
  ['natively-lab/sp/fix-1126/grade-flight', 'natively-lab/sp/fix-1130/grade-flight'],
  ['interview60.runs\\\\2026-11-26T22-07-53-b1-final', 'interview60.runs\\\\2026-11-30T04-07-48-b1-final'],
]);
const tally = fs.readFileSync(`${SP}/fix-1126/grade-flight/tally.mjs`, 'utf8');
const dLine = tally.split('\n').filter((l) => /const (D|OLD)\b/.test(l)); console.log('tally D/OLD lines:', dLine.map((l) => l.trim().slice(0, 140)).join(' || '));
copy(`${SP}/fix-1126/grade-flight/tally.mjs`, `${N}/grade-flight/tally.mjs`, [
  ['11-27 00:45 ${a}', '11-30 06:45 ${a}'], ['11-25 12:00 ${a}', '11-27 00:45 ${a}'],
]);
copy(`${SP}/fix-1126/inkling/build-clean.mjs`, `${N}/inkling/build-clean.mjs`, [
  ["path.join(HERE, `raw2.${ARM}.${TAG}.json`)", "path.join(HERE, '..', `raw3.${ARM}.${TAG}.json`)"],
]);
copy(`${SP}/fix-1126/inkling/run-graders.cjs`, `${N}/inkling/run-graders.cjs`, [
  ['natively-lab/sp/fix-1126/inkling/grade', 'natively-lab/sp/fix-1130/inkling/grade'],
]);
