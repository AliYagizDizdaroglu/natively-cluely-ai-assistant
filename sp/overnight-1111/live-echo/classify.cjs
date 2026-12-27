// Throwaway: for each unverifiable live dispatch, show the play-window roster item and every answer dispatch in that window.
// Prints only roster questions and dispatched question strings (no answer text).
const fs = require('fs'), path = require('path');
const RUNS = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs';
const OFFSET_MS = 1150;
const cases = require('./cases.json').filter(c => c.verdict === 'unverifiable');
const cache = {};
for (const c of cases) {
  const dir = path.join(RUNS, c.run);
  if (!cache[c.run]) {
    const lines = fs.readFileSync(path.join(dir, 'natively_debug.log'), 'utf8').split(/\r?\n/);
    const tlp = path.join(dir, 'interview60.timeline.json');
    cache[c.run] = { lines, tl: fs.existsSync(tlp) ? JSON.parse(fs.readFileSync(tlp, 'utf8')) : null };
  }
  const { lines, tl } = cache[c.run];
  const t = Date.parse(c.ts);
  console.log(`\n=== ${c.run} L${c.line} ${c.ts.slice(11, 23)} g=${c.gate} "${c.q}"`);
  if (!tl) { console.log('  (no timeline)'); continue; }
  const items = tl.items.map(it => ({ ...it, at: it.playedAt + OFFSET_MS }));
  let k = items.findLastIndex(it => it.at <= t);
  for (let j = Math.max(0, k - 2); j <= Math.min(items.length - 1, k + 1); j++) {
    const it = items[j], end = j + 1 < items.length ? items[j + 1].at : Infinity;
    console.log(`  ${j === k ? '>' : ' '} ${it.id} +${((t - it.at) / 1000).toFixed(1)}s "${it.q.slice(0, 110)}"`);
    lines.forEach((l, i) => {
      if (l.includes('[RouterAnswer]')) return;
      const m = l.match(/^(\S+) .*dispatch: (answer|mark|drop) source=(\S+) .*?verdict=(\S+)(?: reason=(\S+))?.* question="(.*)"$/);
      if (!m) return;
      const lt = Date.parse(m[1]);
      if (lt >= it.at && lt < end && (m[2] === 'answer' || m[3] === 'live'))
        console.log(`       L${i + 1} ${m[1].slice(11, 19)} ${m[2]} ${m[3]} ${m[4]}${m[5] ? ' ' + m[5] : ''} "${m[6].slice(0, 90)}"`);
    });
  }
}
