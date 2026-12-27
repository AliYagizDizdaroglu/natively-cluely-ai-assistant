// Throwaway: count live-only dispatched turns across recorded runs. Prints no answer text.
const fs = require('fs'), path = require('path');
const RUNS = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs';
const out = [];
for (const d of fs.readdirSync(RUNS)) {
  const f = path.join(RUNS, d, 'natively_debug.log');
  if (!fs.existsSync(f)) continue;
  const lines = fs.readFileSync(f, 'utf8').split(/\r?\n/);
  let lastGate = null, n = { liveAns: 0, unv: 0, f0: 0 };
  lines.forEach((l, i) => {
    if (l.includes('[RouterAnswer]') || l.includes('verbal-prompt')) return;
    const g = l.match(/turn: gate=(\d+) finals=(\d+) live=(\d+)/);
    if (g) { lastGate = { i, gate: +g[1], finals: +g[2], live: +g[3] }; if (+g[2] === 0 && +g[3] > 0) n.f0++; }
    const a = l.match(/^(\S+) .*dispatch: answer source=(\S+) .*verdict=(\S+) question="(.*)"$/);
    if (a) {
      const isLive = a[2] === 'live';
      const f0 = lastGate && i - lastGate.i < 4 && lastGate.finals === 0;
      if (isLive) n.liveAns++;
      if (isLive && a[3] === 'unverifiable') n.unv++;
      if (isLive || f0) out.push({ run: d, line: i + 1, ts: a[1], src: a[2], verdict: a[3], q: a[4], gate: lastGate && i - lastGate.i < 4 ? `${lastGate.gate}/${lastGate.finals}/${lastGate.live}` : '-' });
    }
  });
  if (n.liveAns || n.f0) console.error(d, JSON.stringify(n));
}
fs.writeFileSync(path.join(__dirname, 'cases.json'), JSON.stringify(out, null, 1));
for (const o of out) console.log(`${o.run} L${o.line} ${o.ts.slice(11, 19)} ${o.src} ${o.verdict} g=${o.gate} "${o.q}"`);
