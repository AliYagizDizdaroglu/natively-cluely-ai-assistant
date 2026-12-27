// fix-1126: copied from fix-1125/grade-flight-1200 (run 2026-11-26T22-07-53-b1-final; OLD = the 11-25 12:00 QF flight).
// 2026-11-25 06:15 flight: generated from fix-1123/grade-1123/tally.mjs by prep-grade-0625.cjs (run name, LAB, before = 11-23).
// 2026-11-23 flight: generated from fix-1122/grade-1122/tally.mjs by prep-grade-1123.cjs (run name, LAB, before = 11-22).
// 2026-11-22 flight: generated from fix-1121/grade-1121/tally.mjs by prep-grade-1122.cjs (run name, LAB, before = 11-21).
// 2026-11-21 flight: generated from fix-1119/grade-1119/tally.mjs by prep-grade-1121.cjs (run name, LAB, plain export pairs).
// 2026-11-19 reflight: counts per arm with the app's verdictOf (acceptable / weak / wrong), plus non-acceptable ids, and the 11-17
// in-app arm for comparison. Counts and ids only.
import fs from 'fs';
import { verdictOf } from 'file:///C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.judge.mjs';
const D = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/fix-1126/grade-flight/verdicts';
const OLD = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/fix-1125/grade-flight-1200/verdicts';
const RUN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs/2026-11-26T22-07-53-b1-final';
const T = JSON.parse(fs.readFileSync(`${RUN}/interview60.timeline.json`, 'utf8'));
const level = Object.fromEntries(T.items.map((i) => [i.id, i.level]));
const tally = (file, label) => {
    const v = JSON.parse(fs.readFileSync(file, 'utf8'));
    const c = { acceptable: 0, weak: 0, wrong: 0 }, bad = [], lv = { main: [0, 0], followup: [0, 0] };
    for (const [id, s] of Object.entries(v)) {
        const k = verdictOf(s); c[k] = (c[k] || 0) + 1; if (k !== 'acceptable') bad.push(`${id}:${k}`);
        const L = lv[level[id]]; if (L) { L[1]++; if (k === 'acceptable') L[0]++; }
    }
    const n = Object.keys(v).length;
    console.log(`${label.padEnd(22)} n ${n}  ${c.acceptable}/${c.weak}/${c.wrong}  mains ${lv.main[0]}/${lv.main[1]} follow-ups ${lv.followup[0]}/${lv.followup[1]}  not acceptable: ${bad.join(' ') || 'none'}`);
};
for (const a of ['inapp.g1', 'inapp.g2', 'high', 'low', 'captured-high', 'qwen', 'qwen-cleaned', 'inkling', 'inkling-cleaned']) if (fs.existsSync(`${D}/verdicts.${a}.json`)) tally(`${D}/verdicts.${a}.json`, `11-27 00:45 ${a}`);
for (const a of ['inapp.g1', 'inapp.g2', 'high', 'low', 'captured-high', 'qwen', 'qwen-cleaned', 'inkling', 'inkling-cleaned']) if (fs.existsSync(`${OLD}/verdicts.${a}.json`)) tally(`${OLD}/verdicts.${a}.json`, `11-25 12:00 ${a}`);
