// D2 drill reading per run: utterance (start,end) pairs as earSilence pairs them, captions, judged count, and a re-simulation of
// candidate rules (k, lead, a "mute-time reset" that ignores captions before the ear went deaf is NOT knowable in prod; we test
// rules that are: k, leadMs, a caption must be AFTER the utterance start, and time-based).
const fs = require('fs'); const path = require('path');
const [runsDir, ...runs] = process.argv.slice(2);
for (const run of runs) {
  const L = fs.readFileSync(path.join(runsDir, run, 'natively_debug.log'), 'utf8').split(/\r?\n/);
  const ev = []; let T = null, F = null, armAt = null;
  for (const l of L) {
    const m = /^(\S+Z) /.exec(l); if (!m) continue; const at = Date.parse(m[1]);
    if (/\[Drill\] ear-mute/.test(l)) T = at;
    if (/reason=silent-listener/.test(l) && F === null) F = at;
    if (/deepgram speech-started/.test(l)) ev.push({ at, k: 's' });
    else if (/deepgram utterance-end/.test(l)) ev.push({ at, k: 'e' });
    else if (/\[LiveCaption\] fragment/.test(l)) ev.push({ at, k: 'c' });
    else if (/isFinal=(true|false), text=".*[A-Za-z0-9].*"$/.test(l)) ev.push({ at, k: 'w' });
  }
  // pair like earSilence (first start kept)
  const utt = []; let open = null;
  for (const e of ev) { if (e.k === 's') { if (open === null || e.at - open > 60000) open = e.at; } else if (e.k === 'e' && open !== null) { utt.push({ s: open, u: e.at }); open = null; } }
  const caps = ev.filter((e) => e.k === 'c').map((e) => e.at);
  const after = utt.filter((x) => x.u > T);
  const lastCapBeforeT = Math.max(...caps.filter((c) => c < T));
  const desc = after.slice(0, 8).map((x) => `${((x.s - T) / 1000).toFixed(1)}..${((x.u - T) / 1000).toFixed(1)}(${((x.u - x.s) / 1000).toFixed(0)}s)`).join(' ');
  console.log(`${run}: T=${new Date(T).toISOString().slice(11, 19)} failover +${((F - T) / 1000).toFixed(1)}s; last caption before T at ${((lastCapBeforeT - T) / 1000).toFixed(1)}s; utterances after T (start..end rel T): ${desc}`);
  // simulate rules
  const W = ev.filter((e) => e.k === 'w').map((e) => e.at); const sim = (k, lead, grace, requireAfterStart, tail, worded) => {
    let misses = 0;
    for (const x of utt) {
      if (x.u < T - 600000) continue; if (worded && !W.some((t) => t >= x.s && t <= x.u + grace)) continue;
      const lo0 = requireAfterStart ? x.s : x.s - lead; const lo = tail ? Math.max(lo0, x.u - tail) : lo0; const cap = caps.some((c) => c >= lo && c <= x.u + grace);
      misses = cap ? 0 : misses + 1;
      if (misses >= k && x.u > T) return `+${((x.u + grace - T) / 1000).toFixed(0)}s after ${after.filter((y) => y.u <= x.u).length} utt`;
      if (misses >= k && x.u <= T) return `FALSE before T at ${((x.u - T) / 1000).toFixed(0)}s`;
    }
    return 'never';
  };
  console.log(`   k5 lead2 (today): ${sim(5, 2000, 10000, false)} | k5 no-lead: ${sim(5, 0, 10000, true)} | k4 lead2: ${sim(4, 2000, 10000, false)} | k4 no-lead: ${sim(4, 0, 10000, true)} | k5 tail10: ${sim(5, 2000, 10000, false, 10000)} | k4 tail10: ${sim(4, 2000, 10000, false, 10000)} | k5 tail10 worded: ${sim(5, 2000, 10000, false, 10000, true)}`);
}
