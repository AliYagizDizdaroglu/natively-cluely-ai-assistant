// Apply AMENDMENT-r6-CHECK5.md's fix texts to the amendment (I1, I2 with one controller addition, I3, m1-m5). Every anchor must match
// exactly once or the script refuses and writes nothing. Backup: AMENDMENT-r6-2026-11-03.preCheck5.md.   node apply-check5.cjs
const fs = require('fs'), path = require('path');
const A = path.join(__dirname, 'AMENDMENT-r6-2026-11-03.md');
let s = fs.readFileSync(A, 'utf8');
const fail = (m) => { console.log('REFUSED: ' + m); process.exit(1); };
const sub = (oldS, newS, what) => { const n = s.split(oldS).length - 1; if (n !== 1) fail(`${what}: anchor found ${n} times`); s = s.replace(oldS, () => newS); console.log('ok', what); };
const line = (startsWith, newLine, what) => {           // replace the one whole line that starts with startsWith
    const L = s.split('\n'); const idx = L.map((l, i) => (l.startsWith(startsWith) ? i : -1)).filter((i) => i >= 0);
    if (idx.length !== 1) fail(`${what}: line anchor found ${idx.length} times`); L[idx[0]] = newLine; s = L.join('\n'); console.log('ok', what);
};
const BT = '`';
// I1
line('## 2. The build: MAIN `c8cf7c1b`', '## 2. The build: MAIN `b3cd1b9f` (§9 R-B2; rev 1–4 had `c8cf7c1b`)', 'I1 §2 heading');
line('- **MAIN `c8cf7c1baeb9e4490621014cee60f249b35ddc16`** = the r4/r5 build', '- **MAIN `b3cd1b9fcdc9415bffc5b8879626d22da279206a`** (§9 R-B2) = the r4/r5 build `8e82d2251646b2e3dd2fbf22bb1831b8bfac9232` + the Haiku shadow, four commits: `24d0f756` (the shadow leg, test first), `c8cf7c1b` (review fix round 1), `c4bab4d3` (the shadow\'s key falls back to `process.env.CLAUDE_API_KEY` when no key is stored) and `b3cd1b9f` (unit tests clear `NATIVELY_HAIKU_SHADOW` and `CLAUDE_API_KEY`). The launcher pins `NATIVELY_FLIGHT_COMMIT=b3cd1b9f…` and the guard refuses any other HEAD. (Rev 1–4 named `c8cf7c1b` as the build: history.)', 'I1 §2 bullet');
sub('the verdict is about c8cf7c1b with revive ON and the Haiku shadow ON', 'the verdict is about b3cd1b9f (§9 R-B2) with revive ON and the Haiku shadow ON', 'I1 §2 l.33');
sub('`commit c8cf7c1baeb9e4490621014cee60f249b35ddc16 T 2026-11-04 10:30` (R-T2; rev 2 had 2026-11-03 16:00, rev 3 18:00)', '`commit b3cd1b9fcdc9415bffc5b8879626d22da279206a T 2026-11-04 10:30` (R-B2, R-T2; rev 1–4 had commit c8cf7c1b…; rev 2 had 2026-11-03 16:00, rev 3 18:00)', 'I1 §4.1 l.53');
sub('MAIN HEAD = `c8cf7c1b…` and branch read', 'MAIN HEAD = `b3cd1b9f…` (§9 R-B2) and branch read', 'I1 §6 l.153');
// I2: the check's strict text, plus the controller's explicit allowance of ONE further smoke run (the check asks the controller to name it here)
line('    - **The O3 smoke is re-run on b3cd1b9f**', '    - **The O3 smoke is re-run on b3cd1b9f** at 2026-11-04 07:00 (precheck 06:54), launched by its scheduled task `Natively-smoke-b1`, as the user asked ("do the smoke this morning at 7 am then flight when ready"; T kept at 10:30, "Keep 10:30"). Its gate is every O3 condition (§9.1), read on this run, plus: zero lines containing `haiku shadow: no key` in this smoke run\'s `natively_debug.log`. For this re-run O3\'s "unless the controller names why it does not touch the flight" does not apply: a SMOKE READ with any FAIL (a harness-preflight VOID included) does not pass. **Controller allowance (CHECK5 I2):** if that run does not pass, exactly ONE further smoke run may be registered, starting no later than 2026-11-04 08:45 TST, on the same build and launcher, with the same gate; no other run is made on 2026-11-04. A gate not passed, with its counts quoted in §6, by 10:24 is R-T3 (a): no flight that day; the next attempt needs the user\'s explicit yes.', 'I2 R-B2 last bullet');
// I3
line('- **Before any guard can pass:** MAIN\'s dist is rebuilt from c8cf7c1b', '- **Before any guard can pass:** MAIN\'s dist is rebuilt from b3cd1b9f (§9 R-B2; rebuilt 2026-11-03 22:29; `shadowKey` present in `dist-electron\\electron\\llm\\haikuShadow.js` and passed in `dist-electron\\electron\\LLMHelper.js`; rev 1–4 said c8cf7c1b), and the full older-row guard calibration (`guard-b1-cal.mjs` under the preload, all cases) is re-run once on that rebuilt tree, after 22:29 (the 12:32 run predates the rebuild and does not count); its result line goes in the arming record.', 'I3 §4.3 l.82');
// m1
sub('default `--commit` c8cf7c1b…', 'default `--commit` b3cd1b9f… (§9 R-B2; c8cf7c1b… until fix round 3)', 'm1 §4.3 l.73');
sub('the smoke on c8cf7c1b', 'the smoke on b3cd1b9f (§9 R-B2; rev 1–4 said c8cf7c1b; the 19:30 smoke on c8cf7c1b was VOID)', 'm1 O3');
sub('restored byte-identical to c8cf7c1b', 'restored byte-identical to b3cd1b9f (§9 R-B2)', 'm1 O4');
// m2
sub('so the app uses the `.env` key (via dotenv)', 'so the app uses the `.env` key (via dotenv) (Corrected by R-B2: on c8cf7c1b the app used no key, because `USE_OLLAMA=true` builds the helper without env keys; from b3cd1b9f the shadow falls back to `process.env.CLAUDE_API_KEY`, the `.env` line hs3 tests.)', 'm2 O6');
// m3
sub('the §4.1 T edit and its cal/mutants/dry run/review,', 'the §4.1 T edit and its cal/mutants/dry run/review, the R-B2 commit re-pin and its cals and Opus review,', 'm3 R-T3 (a)');
line('- **Controller ruling R-T3** (§9, before any r6 data) was added after rev 4', s.split('\n').find((l) => l.startsWith('- **Controller ruling R-T3** (§9, before any r6 data) was added after rev 4')) + '\n- **Controller ruling R-B2** (§9, 2026-11-03 22:3x TST, before any r6 data) moves the r6 build from c8cf7c1b to b3cd1b9f; it was added after rev 4, not by a revision, and is checked by `AMENDMENT-r6-CHECK5.md` (its fixes applied by `apply-check5.cjs`).', 'm3 header');
// m4 + m5: after §6's launcher-sha line
const L155 = '- the regenerated launcher sha256s, `guard-b1.mjs`, `score-b1.mjs`, `launch-grader-b1.mjs`, `cal-score-b1.mjs`, `haiku-read-b1.mjs` sha256 after §4.5, their calibration lines and reviews;';
sub(L155, L155 + '\n- the R-B2 re-pin: backups `*.pre-r6-B3.bak`, diff `haiku-shadow\\B3-commit-repin.diff.txt`, the r6 and r4 cal lines (142/0 each, r4 output identical), r6 mutants 45/0 and r4 36/0, reader cal 68 ok, `SHADOW MOVES PASSED`, the dry run naming `commit b3cd1b9f T 2026-11-04 10:30`, and its Opus review; the code reviews `task3-review.md` / `task3-rereview.md` and the landing (`land-haiku-shadow-key.sh`, ~22:28);\n- one read-only command listing the 40-hex commit in the four launchers (`set NATIVELY_FLIGHT_COMMIT=`), `gen-launchers-b1.mjs`\'s default, and r6\'s constant in `score-b1.mjs`, `launch-grader-b1.mjs` and `cal-score-b1.mjs`, with MAIN HEAD beside it: all eight equal, quoted;', 'm4+m5 §6');
fs.copyFileSync(A, path.join(__dirname, 'AMENDMENT-r6-2026-11-03.preCheck5.md'));
fs.writeFileSync(A, s);
console.log('APPLIED; backup preCheck5 written');
