// 2026-11-19 reflight: the judge export paired RE19 with RH20's answer and dropped RH20. Cause: RH20's hedge failed both legs (503) and
// its fallback answer's [Answer] full line (13:07:25.861) landed AFTER RE19's dispatch (13:07:24.180, answer queue: wait turn=48 behind=47),
// so pairAnswers' window (dispatch .. next dispatch) gave RH20's full line to RE19. RE19's own full line is 13:07:25.868 ("An idemp...").
// Writes interview60.judge.pairs.inapp-corrected.json (46 original items, RE19's answer replaced, RH20 added). Prints counts only.
const fs = require('fs');
const R = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs/2026-11-19T13-08-08-b1-final';
const A = JSON.parse(fs.readFileSync(`${R}/interview60.judge.pairs.json`, 'utf8'));
const T = JSON.parse(fs.readFileSync(`${R}/interview60.timeline.json`, 'utf8'));
const log = fs.readFileSync(`${R}/natively_debug.log`, 'utf8');
const full = (ts) => { const m = log.match(new RegExp(`^${ts.replace(/[.]/g, '\\.')} \\[LOG\\] \\[Answer\\] full: (".*")$`, 'm')); if (!m) { console.log('REFUSED: no full line at', ts); process.exit(2); } return JSON.parse(m[1]); };
const rh20Text = full('2026-11-19T13:07:25.861Z'), re19Text = full('2026-11-19T13:07:25.868Z');
if (!/azure/i.test(rh20Text) || !/idempot/i.test(re19Text)) { console.log('REFUSED: full lines are not the expected answers'); process.exit(2); }
const re19 = A.items.find((i) => i.id === 'RE19');
if (!re19 || re19.answer !== rh20Text || A.items.some((i) => i.id === 'RH20')) { console.log('REFUSED: export is not in the expected wrong state'); process.exit(2); }
const t20 = T.items.find((i) => i.id === 'RH20');
const items = A.items.map((i) => (i.id === 'RE19' ? { ...i, answer: re19Text } : i));
const rh20 = { ...re19, key: 'RH20', id: 'RH20', attribution: 'corrected (queued answer)', kind: t20.kind, level: t20.level, topic: t20.topic, question: t20.q, heard: 'Which cloud have you worked with most, and what did you build on it?', dispatchedAt: '2026-11-19T13:06:59.925Z', answer: rh20Text };
items.splice(items.indexOf(items.find((i) => i.id === 'RE19')), 0, rh20);
fs.writeFileSync(`${R}/interview60.judge.pairs.inapp-corrected.json`, JSON.stringify({ ...A, items }, null, 1));
console.log('written', items.length, 'items; RE19 answer replaced; RH20 added before RE19; key field of RH20 =', rh20.key);
