// Apply AMENDMENT-r6-CHECK6.md's fix texts (B1, I1 fix 1+2, I2, m1-m4) verbatim. Every anchor must match exactly once or the
// script refuses and writes nothing. Backup: AMENDMENT-r6-2026-11-03.preCheck6.md.   node apply-check6.cjs
const fs = require('fs'), path = require('path');
const A = path.join(__dirname, 'AMENDMENT-r6-2026-11-03.md');
let s = fs.readFileSync(A, 'utf8');
const fail = (m) => { console.log('REFUSED: ' + m); process.exit(1); };
const sub = (oldS, newS, what) => { const n = s.split(oldS).length - 1; if (n !== 1) fail(`${what}: anchor found ${n} times`); s = s.replace(oldS, () => newS); console.log('ok', what); };
const lineIdx = (startsWith, what) => { const L = s.split('\n'); const idx = L.map((l, i) => (l.startsWith(startsWith) ? i : -1)).filter((i) => i >= 0); if (idx.length !== 1) fail(`${what}: line anchor found ${idx.length} times`); return [L, idx[0]]; };
const appendToLine = (startsWith, text, what) => { const [L, i] = lineIdx(startsWith, what); L[i] = L[i].replace(/\s+$/, '') + ' ' + text; s = L.join('\n'); console.log('ok', what); };
const insertAfter = (startsWith, newLines, what) => { const [L, i] = lineIdx(startsWith, what); L.splice(i + 1, 0, ...newLines); s = L.join('\n'); console.log('ok', what); };
// B1
sub('**User\'s explicit yes (2026-11-04 ~13:10, verbatim): "Smoke and do the flight".**',
    '**User\'s explicit yes (2026-11-04 ~13:10, verbatim): "Smoke and do the flight".** On the user\'s own words, and only for the runs named here, R-T4 overrides R-T3 (a)\'s "No flight that day", R-T3\'s precedence clause, and R-B2\'s "no other run is made on 2026-11-04" / "no flight that day". This 15:30 attempt is the one re-arm R-T3 (b) allows on 2026-11-04 (T ≤ 22:00). Every other class of R-T3 applies to it unchanged.', 'B1');
// m1
sub('(backups *.pre-r6-T1530.bak, cals,', '(backups *.pre-r6-T1530.bak, named after the new T, a deviation from §4.1\'s naming rule recorded here; contents are the 10:30 tools; cals,', 'm1');
// I1 fix 1 + m2: append to R-T4
appendToLine('- **Controller ruling R-T4**', 'Wherever this file names T 2026-11-04 10:30 or precheck 10:24 as the active value (header, §1, §4.1 start line and tool constants, §4.2, §4.4, §4.5 O8 step 7, §6, R-T3\'s classes), R-T4\'s T 2026-11-04 15:30 and precheck 15:24 govern; R-T3 (a)\'s "by 10:24" reads "by 15:24". Derived: r6\'s start line carries commit b3cd1b9fcdc9415bffc5b8879626d22da279206a T 2026-11-04 15:30; practical cutoff ≈ end of playback + 11 h (expected ~03:35 TST 2026-11-05); 12 h window ~04:35 TST 2026-11-05; quota day 2026-11-04 10:00 → 2026-11-05 10:00 (unchanged; not fresh at T: the 13:25 smoke shares it); grading deadline 2026-11-05 23:59 TST (2026-11-05T20:59:00Z), unchanged; waiver date 2026-11-04, unchanged (the updates gate passes on the pause to 2026-12-08 alone). The tasks are registered with register-b1.ps1 -Kind flight -Which all -T \'2026-11-04 15:30\', triggers read back 2026-11-04T15:30:00+03:00 / 15:24:00+03:00 with their State. The tool edit was made at 13:14, before the smoke\'s result; if the smoke does not pass, the tools carry a T that does not fly, and any later attempt moves it again by §4.1\'s route.', 'I1 fix 1 + m2');
// I1 fix 2: header
insertAfter('- **Controller ruling R-B2** (§9, 2026-11-03 22:3x TST, before any r6 data) moves the r6 build', ['- **Controller ruling R-T4** (§9, end; 2026-11-04 13:1x TST, before any r6 data), on the user\'s explicit yes, moves T to **2026-11-04 15:30 TST, precheck 15:24**; where any value above differs, R-T4 governs. Checked by AMENDMENT-r6-CHECK6.md.'], 'I1 fix 2 header');
// I2: §6.1 entry, after the R-T2 yes entry's last bullet
insertAfter('  - **Arming still waits** for the O3 smoke gate (the 19:30 smoke on 2026-11-03)', [
    '- **The user\'s yes to the 2026-11-04 15:30 attempt (§9 R-T4):**',
    '  - **The user\'s words, verbatim, in chat:** "Smoke and do the flight".',
    '  - **Time:** read 2026-11-04 13:12:15 TST (`Get-Date`, the first command after the message).',
    '  - **What it answered:** the controller\'s chat message (~09:5x), which ended "Should I stop Ollama, run the diagnostic smoke, and pick a flight time?" The same message carried the user\'s other question, answered in chat: "Why does the smoke keep failing, also we used to use live 3.8?"',
    '  - The yes covers one diagnostic smoke at 13:25 and, if it passes, T 2026-11-04 15:30, precheck 15:24, **unwatched** (as §4.2), unless the user\'s own words before 15:24 say watched.',
    '  - The 13:25 smoke\'s gate lines (every O3 row, the `won by` split, the Haiku counts, zero `haiku shadow: no key` lines) are quoted here before the flight tasks are registered.'], 'I2 §6.1');
// m3: §6
insertAfter('- one read-only command listing the 40-hex commit in the four launchers', ['- Ollama not running at the 15:24 precheck (Get-Process ollama: none), quoted (§9 R-T4).'], 'm3 §6');
// m4: R14
appendToLine('- **R14 (rev 3; R-T2) The 2026-11-04 10:30 window.**', '(R-T4: the attempt moved to 15:30, an afternoon slot inside a quota day already used by the 13:25 smoke; the guard\'s headroom reading governs.)', 'm4 R14');
fs.copyFileSync(A, path.join(__dirname, 'AMENDMENT-r6-2026-11-03.preCheck6.md'));
fs.writeFileSync(A, s);
console.log('APPLIED; backup preCheck6 written');
