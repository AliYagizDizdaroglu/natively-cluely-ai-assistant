// Throwaway: replay every Live claim of every recorded run through the REAL ChipDeduper (bundled) plus the candidate
// paraphrase-echo rule, and list each claim the candidate drops that today's code does not. No answer text is read.
const fs = require('fs'), path = require('path');
const { ChipDeduper, FRAME_WORDS } = require('./ChipDeduper.bundle.cjs');
const RUNS = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs';
const MAX_AGE = +(process.env.MAX_AGE || Infinity);

// Candidate: claim topic words (parentheticals/brackets removed, n't -> not, >3 letters, minus FRAME_WORDS) non-empty and
// all inside one of the last 3 answered questions' topic words.
const topic = (s) => new Set((s.toLowerCase().replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/n't\b/g, ' not').match(/[a-z0-9]+/g) ?? [])
  .filter((w) => w.length > 3 && !FRAME_WORDS.has(w) && !(process.env.EXTRA_STOP || "").split(",").includes(w)));
const subset = (a, b) => a.size > 0 && [...a].every((w) => b.has(w));

const squash = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");
const covers = (ta, tf, claim) => ta.size > 0 && [...ta].every((w) => tf.has(w) || (process.env.SQUASH && squash(claim).includes(w)));
const rows = [];
for (const run of fs.readdirSync(RUNS)) {
  const f = path.join(RUNS, run, 'natively_debug.log');
  if (!fs.existsSync(f)) continue;
  const lines = fs.readFileSync(f, 'utf8').split(/\r?\n/);
  let clock = 0; const dd = new ChipDeduper({ now: () => clock });
  const ring = []; let lastId;
  let claims = 0;
  lines.forEach((l, i) => {
    if (l.includes('[RouterAnswer]')) return;
    const ts = Date.parse(l.slice(0, 24)); if (!Number.isNaN(ts)) clock = ts;
    let m = l.match(/dispatch: answer source=(\S+) anchor=(".*?") verdict=\S+ question="(.*)"$/);
    if (m) {
      const v = dd.admit({ question: m[3], source: m[1], anchor: JSON.parse(m[2]) });
      dd.markAnswered(v.id); lastId = v.id;
      ring.push({ q: m[3], at: clock, line: i + 1 }); if (ring.length > 3) ring.shift();
      return;
    }
    m = l.match(/dispatch: supersede .* question="(.*)"$/);
    if (m) { dd.extend(lastId, m[1]); if (ring.length) ring[ring.length - 1].q = m[1]; return; }
    m = l.match(/Live question \([^)]*\): "(.*)"$/);
    if (!m) return;
    claims++;
    const claim = m[1];
    const today = dd.answeredDuplicate({ question: claim, source: 'live' });
    const tc = topic(claim);
    const tfull = topic(claim.replace(/[()\[\]]/g, " ")); const hit = ring.find((r) => clock - r.at <= MAX_AGE && subset(tc, topic(r.q)) && (process.env.RULE === "subset" || covers(topic(r.q), tfull, claim) || (process.env.RULE === "tail" && tc.size >= 4)));
    if (process.env.TRACE && new RegExp(process.env.TRACE).test(run + " " + claim)) console.log(`TRACE ${run} L${i + 1} today=${today ? today.reason : "-"} cand=${hit ? "drop" : "-"} ring=${ring.map((r) => "L" + r.line + (process.env.RINGQ ? "{" + r.q.slice(0, 90) + "}@" + Math.round((clock - r.at) / 1000) + "s" : "")).join(" | ")} "${claim.slice(0, 70)}"`);
    // what the recorded run did with this claim: the next live dispatch line
    let rec = '?';
    for (let j = i + 1; j < Math.min(lines.length, i + 6); j++) {
      const d = lines[j].match(/dispatch: (mark|drop|answer|hold) source=live .*?verdict=(\S+)(?: reason=(\S+))?/);
      if (d) { rec = `${d[1]}/${d[2]}${d[3] ? '/' + d[3] : ''} L${j + 1}`; break; }
    }
    if (hit) rows.push({ run, line: i + 1, at: l.slice(11, 19), claim, today: today ? today.reason : '-', rec, ans: hit.q, ansLine: hit.line, age: Math.round((clock - hit.at) / 1000) });
  });
  rows.push({ run, claims, summary: true });
}
let n = 0, extra = 0, total = 0;
for (const r of rows) {
  if (r.summary) { total += r.claims; continue; }
  n++;
  if (r.today !== '-') continue;
  extra++;
  console.log(`${r.run} L${r.line} ${r.at} rec=${r.rec} age=${r.age}s\n   claim "${r.claim.slice(0, 110)}"\n   ans   L${r.ansLine} "${r.ans.slice(0, 110)}"`);
}
console.log(`\nclaims=${total} candidate-fires=${n} of-which-today-already-drops=${n - extra} extra-drops=${extra} (MAX_AGE=${MAX_AGE})`);
