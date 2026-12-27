// Throwaway (Revision 1): replay every Live claim through the REAL ChipDeduper with the claim's anchor taken from the
// mark/drop line that follows it (so today's anchor-based stale-mark drops are reproduced), then apply the paraphrase
// rule WITH and WITHOUT the bracket-topic guard. Prints only question strings (synthetic roster), never answer text.
const fs = require('fs'), path = require('path');
const { ChipDeduper, FRAME_WORDS } = require('./ChipDeduper.bundle.cjs');
const RUNS = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs';
const STOP = new Set([...FRAME_WORDS, 'than']);
const words = (s) => (s.toLowerCase().replace(/n't\b/g, ' not').match(/[a-z0-9]+/g) ?? []).filter((w) => w.length > 3 && !STOP.has(w));
const stripCtx = (s) => s.replace(/\([^)]*\)|\[[^\]]*\]/g, ' ');
const squash = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
const inter = (a, b) => [...a].some((w) => b.has(w));

/** ring: [{q, prev}] oldest first (last 3 answered); prev = the question answered just before q (any age). */
function rule(claim, ring, guard = true, strip = true) {
  const Tc = new Set(words(strip ? stripCtx(claim) : claim));
  const Tf = new Set(words(claim.replace(/[()[\]]/g, ' ')));
  if (Tc.size === 0) return null;
  const B = new Set([...Tf].filter((w) => !Tc.has(w)));
  for (let k = 0; k < ring.length; k++) {
    const A = ring[k], Ta = new Set(words(A.q));
    if (![...Tc].every((w) => Ta.has(w))) continue;
    if (!(Ta.size > 0 && [...Ta].every((w) => Tf.has(w) || squash(claim).includes(w)))) continue;
    if (guard && B.size > 0) {
      const ctx = new Set([...Ta, ...words(A.prev ?? '')]);
      if (!inter(B, ctx)) continue;
      if (ring.slice(k + 1).some((L) => inter(B, new Set(words(L.q))))) continue;
    }
    return A;
  }
  return null;
}
module.exports = { rule };
if (require.main !== module) return;

const SINCE = process.env.SINCE || "";
const out = { vsRec: [], claims: 0, todayDrop: 0, recDrop: 0, agree: 0, noGuard: [], guard: [] };
for (const run of fs.readdirSync(RUNS)) {
  const f = path.join(RUNS, run, 'natively_debug.log');
  if (!fs.existsSync(f) || run < SINCE) continue;
  const lines = fs.readFileSync(f, 'utf8').split(/\r?\n/);
  let clock = 0; const dd = new ChipDeduper({ now: () => clock });
  const hist = []; let lastId;
  lines.forEach((l, i) => {
    if (l.includes('[RouterAnswer]')) return;
    const ts = Date.parse(l.slice(0, 24)); if (!Number.isNaN(ts)) clock = ts;
    let m = l.match(/dispatch: answer source=(\S+) anchor=(".*?") verdict=\S+ question="(.*)"$/);
    if (m) {
      const v = dd.admit({ question: m[3], source: m[1], anchor: JSON.parse(m[2]) });
      dd.markAnswered(v.id); lastId = v.id;
      hist.push({ q: m[3], prev: hist.length ? hist[hist.length - 1].q : undefined, at: clock, line: i + 1 });
      return;
    }
    m = l.match(/dispatch: supersede .* question="(.*)"$/);
    if (m) { dd.extend(lastId, m[1]); if (hist.length) hist[hist.length - 1].q = m[1]; return; }
    m = l.match(/Live question \([^)]*\): "(.*)"$/);
    if (!m) return;
    out.claims++;
    const claim = m[1];
    let anchor, rec = '?';
    for (let j = i + 1; j < Math.min(lines.length, i + 6); j++) {
      const d = lines[j].match(/dispatch: (mark|drop|answer|hold) source=live anchor=(".*?") verdict=(\S+)(?: reason=(\S+))?/);
      if (d) { try { anchor = JSON.parse(d[2]); } catch { /* truncated anchor */ } rec = `${d[1]}/${d[3]}${d[4] ? '/' + d[4] : ''} L${j + 1}`; break; }
    }
    const today = dd.answeredDuplicate({ question: claim, source: 'live', anchor });
    const recStale = /stale-mark|late-echo/.test(rec);
    if (today) out.todayDrop++;
    if (recStale) out.recDrop++;
    if (!!today === recStale) out.agree++; else if (process.env.DIS) console.log(`DIS ${run} L${i + 1} today=${today ? today.reason : "-"} rec=${rec} "${claim.slice(0, 60)}"`);
    { const rr = rule(claim, hist.slice(-3), true); if (rr && !/^drop/.test(rec)) out.vsRec.push({ run, line: i + 1, rec, claim, ans: rr.q, ansLine: rr.line, age: Math.round((clock - rr.at) / 1000) }); }
    if (today) return;
    const ring = hist.slice(-3);
    const row = (A) => ({ run, line: i + 1, rec, claim, ans: A.q, ansLine: A.line, age: Math.round((clock - A.at) / 1000) });
    const a = rule(claim, ring, false); if (a) out.noGuard.push(row(a));
    const b = rule(claim, ring, true); if (b) out.guard.push(row(b));
  });
}
const show = (rows) => rows.forEach((r) => console.log(`  ${r.run} L${r.line} rec=${r.rec} age=${r.age}s "${r.claim.slice(0, 80)}" <- L${r.ansLine} "${r.ans.slice(0, 60)}"`));
console.log(`claims=${out.claims} today-drops(anchored)=${out.todayDrop} recorded stale/late-echo drops=${out.recDrop} today==recorded on ${out.agree}/${out.claims}`);
console.log(`rule(guard) fires on claims the RECORDED run did not drop: ${out.vsRec.length}`); show(out.vsRec);
console.log(`extra drops vs today, NO guard: ${out.noGuard.length}`); show(out.noGuard);
console.log(`extra drops vs today, WITH guard: ${out.guard.length}`); show(out.guard);
