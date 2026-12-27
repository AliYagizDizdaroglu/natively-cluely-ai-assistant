// Fix round 2: r6's T 2026-11-03 18:00 -> 2026-11-04 10:30 in the grading tools (R-T2). Only T and the values derived from it.
import fs from 'node:fs';
const B = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/bundle-1/';
function edit(file, pairs) {
    let t = fs.readFileSync(B + file, 'utf8');
    for (const [a, b, n = 1] of pairs) { const c = t.split(a).length - 1; if (c !== n) throw new Error(`${file}: count ${c} want ${n}: ${a.slice(0, 70)}`); t = t.split(a).join(b); }
    fs.writeFileSync(B + file, t);
}
edit('flight/grade/score-b1.mjs', [
    ["T: IS_R6 ? '2026-11-03 18:00' :", "T: IS_R6 ? '2026-11-04 10:30' :"],
    ["day: IS_R6 ? '2026-11-03' :", "day: IS_R6 ? '2026-11-04' :"],
    ["IS_R6 ? Date.parse('2026-11-04T20:59:00Z') :", "IS_R6 ? Date.parse('2026-11-05T20:59:00Z') :"],
    ['r6 section 4.4, 2026-11-04 23:59 TST', 'r6 section 4.4 / R-T2, 2026-11-05 23:59 TST'],
]);
edit('flight/grade/launch-grader-b1.mjs', [
    ["T: IS_R6 ? '2026-11-03 18:00' :", "T: IS_R6 ? '2026-11-04 10:30' :"],
    ["day: IS_R6 ? '2026-11-03' :", "day: IS_R6 ? '2026-11-04' :"],
    ['(c8cf7c1b / 2026-11-03 18:00)', '(c8cf7c1b / 2026-11-04 10:30)'],
]);
// derived SIT values: day 4; T/Twrong +30 min; clock Wed 11/04 10:30:01.34; runH = T hour (the run folder is hh:46:22 local), beforeH = T hour - 1 (r4: 20 / 19);
// trailing and late clocks keep r4's 22:30 / 22:00 on the T day, trailT = 07:00 the next day (r4 and r6-18:00 rule); deadline 2026-11-05 23:59 TST = 20:59Z; D shifted by 2 days from r4's base (r4 +0)
edit('flight/grade/cal-score-b1.mjs', [
    ["day: 3, T: '2026-11-03 18:00', Twrong: '2026-11-03 18:01', clock: 'Tue 11/03/2026 18:00:01.34', trailClock: 'Tue 11/03/2026 22:30:01.00', trailT: '2026-11-04 07:00', lateClock: 'Tue 11/03/2026 22:00:01.00', runH: 18, beforeH: 17, deadline: '2026-11-04T20:59:00Z', shiftMs: 86400000",
        "day: 4, T: '2026-11-04 10:30', Twrong: '2026-11-04 10:31', clock: 'Wed 11/04/2026 10:30:01.34', trailClock: 'Wed 11/04/2026 22:30:01.00', trailT: '2026-11-05 07:00', lateClock: 'Wed 11/04/2026 22:00:01.00', runH: 10, beforeH: 9, deadline: '2026-11-05T20:59:00Z', shiftMs: 172800000"],
]);
edit('flight/grade/mutants-score-b1-r6.mjs', [
    ["\"T: IS_R6 ? '2026-11-03 18:00' :\", \"T: IS_R6 ? '2026-11-03 18:01' :\"", "\"T: IS_R6 ? '2026-11-04 10:30' :\", \"T: IS_R6 ? '2026-11-04 10:31' :\""],
    ["\"day: IS_R6 ? '2026-11-03' :\", \"day: IS_R6 ? '2026-11-02' :\"", "\"day: IS_R6 ? '2026-11-04' :\", \"day: IS_R6 ? '2026-11-02' :\"", 2],
    ["\"Date.parse('2026-11-04T20:59:00Z')\", \"Date.parse('2026-11-04T21:59:00Z')\"", "\"Date.parse('2026-11-05T20:59:00Z')\", \"Date.parse('2026-11-05T21:59:00Z')\""],
    ["\"IS_R6 ? Date.parse('2026-11-04T20:59:00Z') : Date.parse\"", "\"IS_R6 ? Date.parse('2026-11-05T20:59:00Z') : Date.parse\""],
]);
edit('smoke/night-gates-waive-updates.ps1', [["$WaiverDate = '2026-11-03'", "$WaiverDate = '2026-11-04'"]]);
edit('smoke/night-gates-waive-updates.cal.ps1', [["'2026-11-03 07:00'", "'2026-11-04 07:00'", 6]]);
console.log('edited');
