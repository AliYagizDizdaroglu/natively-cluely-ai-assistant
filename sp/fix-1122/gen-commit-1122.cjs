// Generates commit-passes-1122.cjs from commit-passes-1121.cjs by exact-anchor substitutions + the add-1122.txt addendum block.
const fs = require('fs'), path = require('path');
const D = __dirname;
let s = fs.readFileSync(path.join(D, '../fix-1121/commit-passes-1121.cjs'), 'utf8');
const rep = (a, b) => { if (!s.includes(a)) { console.log('MISSING', a.slice(0, 70)); process.exit(2); } s = s.split(a).join(b); };
rep("EXPECT = '0bc0302563cd09a6d44941c042d5c895778f4b06'", "EXPECT = '2105a1cf7e9dfb010af70f277b69471dd6b4e695'");
rep('2026-11-21T17-53-53-b1-final', '2026-11-22T07-52-57-b1-final');
rep('// fix-1121: commit ONLY the 2026-11-21', '// fix-1122: commit ONLY the 2026-11-22');
const a = s.indexOf('const MARK'), b = s.indexOf('let rec =');
s = s.slice(0, a) + fs.readFileSync(path.join(D, 'add-1122.txt'), 'utf8') + s.slice(b);
rep('no 11-21 row', 'no 11-22 row'); rep('already has the 11-21 row', 'already has the 11-22 row');
rep("c.startsWith('29/31')", "c.startsWith('29/31 (2 weak')");
rep("cells[inapp] = '43/47 (4 weak: RH10 RH11 RH18 RE18, 0 wrong; 2nd grader 42/4/1) — mains 29/31, follow-ups 14/16; descriptive; Qwen live shadow 14/27/3 raw, 35/4/5 after the app filters'",
  "cells[inapp] = '41/47 (6 weak: RH06 RH08 RH09 header leak, RH10 RH14 content, RE18 flags; 0 wrong; 2nd grader 41/6/0) — mains 29/31, follow-ups 12/16; descriptive; Qwen live shadow 12/34/1 raw, 39/8/0 after the app filters'");
rep("cells[arms] = 'gemini-3.1-flash-lite_low 30/31 · gemini-3.5-flash-lite_captured-high 40/43 · gemini-3.5-flash-lite_high 28/31'",
  "cells[arms] = 'gemini-3.1-flash-lite_low 25/31 · gemini-3.5-flash-lite_captured-high 37/44 · gemini-3.5-flash-lite_high 27/31'");
rep('the 2026-11-21 flight record (fix G @0bc03025; in-app 43/47, TTFT p90 6.4 s)', 'the 2026-11-22 flight record (Live backtick fix @2105a1cf; in-app 41/47, TTFT p90 7.0 s)');
fs.writeFileSync(path.join(D, 'commit-passes-1122.cjs'), s); console.log('ok');
