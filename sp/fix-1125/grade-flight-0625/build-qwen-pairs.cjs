// 2026-11-25 06:15 flight: generated from fix-1123/grade-1123/build-qwen-pairs.cjs by prep-grade-0625.cjs (run name, LAB, before = 11-23).
// 2026-11-23 flight: generated from fix-1122/grade-1122/build-qwen-pairs.cjs by prep-grade-1123.cjs (run name, LAB, before = 11-22).
// 2026-11-22 flight: generated from fix-1121/grade-1121/build-qwen-pairs.cjs by prep-grade-1122.cjs (run name, LAB, before = 11-21).
// 2026-11-21 flight: generated from fix-1119/grade-1119/build-qwen-pairs.cjs by prep-grade-1121.cjs (run name, LAB, plain export pairs).
// 2026-11-19 reflight: copied from grade-1117 (run name only).
// 2026-11-17 flight: builds interview60.judge.pairs.qwen-live-shadow.json from qwen-shadow.jsonl. Same question as the in-app pair
// (Qwen got the same prompt as the hedge front). Mapping: promptSha = sha256(system+"\0"+user)[:12] against interview60.prompts.json;
// records with no captured prompt map to the in-app item whose dispatchedAt is within 2 s of startedAt (refuses on 0 or 2+ candidates).
// Records before the first dispatch are not roster items. Fields mirror r6's qwen pairs (heard etc. copied, answer + model replaced).
const fs = require('fs'), c = require('crypto');
const R = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs/2026-11-25T03-37-44-b1-final';
const P = JSON.parse(fs.readFileSync(`${R}/interview60.prompts.json`, 'utf8'));
const A = JSON.parse(fs.readFileSync(`${R}/interview60.judge.pairs.json`, 'utf8'));
const sha = (e) => c.createHash('sha256').update(e.system + '\u0000' + e.user).digest('hex').slice(0, 12);
const byS = new Map(Object.entries(P).map(([id, e]) => [sha(e), id]));
const Q = fs.readFileSync(`${R}/qwen-shadow.jsonl`, 'utf8').trim().split('\n').map(JSON.parse);
const first = Math.min(...A.items.map((i) => Date.parse(i.dispatchedAt)));
const got = new Map(); const log = [];
const seenSha = new Set();
for (const r of Q) {
    const t = Date.parse(r.startedAt);
    // 11-19: a hedge fallback retry re-sends the SAME prompt (RH20, 13:07:18.779 after 13:06:59.930): keep the first shadow, skip the retry's.
    if (seenSha.has(r.promptSha)) { log.push(`${r.startedAt} retry of an earlier prompt ${r.promptSha} (skipped)`); continue; }
    seenSha.add(r.promptSha);
    let id = byS.get(r.promptSha), how = 'sha';
    if (!id) {
        const cand = A.items.filter((i) => Math.abs(Date.parse(i.dispatchedAt) - t) <= 2000);
        if (cand.length > 1) { console.log('REFUSED: two items near', r.startedAt); process.exit(1); }
        if (!cand.length) { if (t < first) { log.push(`${r.startedAt} pre-roster (${r.skipped || r.doneReason})`); continue; } console.log('REFUSED: no item for', r.startedAt); process.exit(1); }
        id = cand[0].id; how = 'time';
    }
    if (!r.text) { log.push(`${id} ${r.skipped || r.error || 'no text'}`); continue; }
    if (got.has(id)) { console.log('REFUSED: two Qwen answers for', id); process.exit(1); }
    got.set(id, { text: r.text, how });
}
const items = A.items.filter((a) => got.has(a.id)).map((a) => ({ key: a.key, id: a.id, kind: a.kind, level: a.level, topic: a.topic, question: a.question, heard: a.heard, source: 'qwen-live-shadow', verdict: 'n/a', dispatchedAt: a.dispatchedAt, answer: got.get(a.id).text, model: 'qwen3.8-27b-live-shadow' }));
fs.writeFileSync(`${R}/interview60.judge.pairs.qwen-live-shadow.json`, JSON.stringify({ model: A.model, rubric: A.rubric, items }, null, 1));
console.log('items', items.length, 'of', A.items.length, '| by sha', [...got.values()].filter((g) => g.how === 'sha').length, 'by time', [...got.values()].filter((g) => g.how === 'time').length);
console.log('missing:', A.items.filter((a) => !got.has(a.id)).map((a) => a.id).join(' ') || 'none'); for (const l of log) console.log('  ', l);
