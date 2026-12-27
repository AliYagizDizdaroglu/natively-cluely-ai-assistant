// Qwen live shadow vs the in-app answer on the SAME items (11-21 and 11-19): verdict classes per arm on the intersection, head-to-head,
// plus Qwen timing fields if the shadow log has them (numbers only).
const fs = require('fs');
const SP = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp';
const RUNS = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs';
const cls = (v) => { if (!v) return null; const c = v.correctness, o = v.on_topic, d = v.delivery; if (c === 0 || o === 0) return 'wrong'; return c === 2 && o === 2 && d >= 1 ? 'ok' : 'weak'; };
for (const [day, dir, run, inapp] of [['11-22', 'fix-1122/grade-1122', '2026-11-22T07-52-57-b1-final', 'inapp.g1'], ['11-21', 'fix-1121/grade-1121', '2026-11-21T17-53-53-b1-final', 'inapp.g1'], ['11-19', 'fix-1119/grade-1119', '2026-11-19T13-08-08-b1-final', 'inapp.g1']]) {
  const V = (a) => JSON.parse(fs.readFileSync(`${SP}/${dir}/verdicts/verdicts.${a}.json`, 'utf8'));
  const A = V(inapp), Qr = V('qwen'), Qc = V('qwen-cleaned');
  const ids = Object.keys(Qc).filter((k) => A[k]);
  const tally = (M) => { const t = { ok: 0, weak: 0, wrong: 0 }; for (const k of ids) t[cls(M[k])]++; return `${t.ok}/${t.weak}/${t.wrong}`; };
  let qBetter = 0, aBetter = 0; const rank = { ok: 2, weak: 1, wrong: 0 };
  for (const k of ids) { const a = rank[cls(A[k])], q = rank[cls(Qc[k])]; if (q > a) qBetter++; else if (a > q) aBetter++; }
  console.log(day, 'items', ids.length, '| in-app', tally(A), '| qwen raw', tally(Qr), '| qwen cleaned', tally(Qc), '| head-to-head cleaned vs in-app: qwen better', qBetter, 'in-app better', aBetter);
  const f = `${RUNS}/${run}/qwen-shadow.jsonl`;
  if (fs.existsSync(f)) { const rows = fs.readFileSync(f, 'utf8').split(/\r?\n/).filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
    const keys = Object.keys(rows[0] || {}).filter((k) => /ms|ttft|first|total|dur|tok/i.test(k));
    const out = keys.map((k) => { const v = rows.map((r) => +r[k]).filter((n) => n > 0).sort((a, b) => a - b); return v.length ? `${k} p50 ${v[Math.floor(v.length / 2)]} p90 ${v[Math.ceil(0.9 * v.length) - 1]}` : null; }).filter(Boolean);
    console.log('   qwen timing:', out.join(' | ') || 'none; keys ' + Object.keys(rows[0] || {}).join(',')); }
}
