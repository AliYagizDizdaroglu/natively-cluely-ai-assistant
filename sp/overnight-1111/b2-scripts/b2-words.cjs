// Words evidence vs play windows: non-empty interims/finals inside vs outside the roster clips (+ tail), speech-started inside/outside,
// and the longest gap between worded events INSIDE a clip (does words-within-3s hold during real speech?).
const fs = require('fs'); const path = require('path');
const [runsDir, ...runs] = process.argv.slice(2);
for (const run of runs) {
  const dir = path.join(runsDir, run);
  const items = JSON.parse(fs.readFileSync(path.join(dir, 'interview60.timeline.json'), 'utf8')).items;
  const t0 = items[0].playedAt, t1 = items[items.length - 1].playedAt + items[items.length - 1].clipSecs * 1000 + 20000;
  const inClip = (at, tail) => items.some((it) => at >= it.playedAt && at <= it.playedAt + it.clipSecs * 1000 + tail);
  const L = fs.readFileSync(path.join(dir, 'natively_debug.log'), 'utf8').split(/\r?\n/);
  let wIn = 0, wOut = 0, sIn = 0, sOut = 0; const outWords = []; const worded = [];
  for (const l of L) {
    const m = /^(\S+Z) /.exec(l); if (!m) continue; const at = Date.parse(m[1]); if (at < t0 || at > t1) continue; let r;
    if ((r = /Transcript event — isFinal=(true|false), text="(.*)"$/.exec(l)) && /[A-Za-z0-9]/.test(r[2])) { worded.push(at); if (inClip(at, 2500)) wIn++; else { wOut++; outWords.push(r[2].split(/\s+/).length); } }
    if (/deepgram speech-started/.test(l)) { if (inClip(at, 0) || items.some((it) => at >= it.playedAt - 500 && at <= it.playedAt + it.clipSecs * 1000)) sIn++; else sOut++; }
  }
  // longest worded gap inside each clip (from clip start+1.3s to clip end)
  let maxGap = 0, gaps = [];
  for (const it of items) {
    const a = it.playedAt + 1300, b = it.playedAt + it.clipSecs * 1000;
    const w = worded.filter((t) => t >= it.playedAt && t <= b + 1500);
    let prev = a; for (const t of w) { if (t > a) { gaps.push(t - prev); prev = t; } }
    if (b > prev) gaps.push(b - prev);
  }
  gaps.sort((x, y) => x - y); maxGap = gaps[gaps.length - 1];
  console.log(`${run}: worded events in clips ${wIn}, outside ${wOut} (words each: ${outWords.slice(0, 12).join(',')}${outWords.length > 12 ? '...' : ''}); speech-started in clips ${sIn}, outside ${sOut}; worded gap inside clips p99 ${gaps[Math.floor(gaps.length * 0.99)]} max ${maxGap} ms`);
}
