// node item-trace.cjs <runDir> <itemId> [extraSecAfter]  -- redacted event trace of one roster item's window (no texts: lengths + overlap with the roster q)
const fs = require('fs'); const path = require('path');
const [dir, id] = process.argv.slice(2);
const t = JSON.parse(fs.readFileSync(path.join(dir, 'interview60.timeline.json'), 'utf8'));
const k = t.items.findIndex((i) => i.id === id); const it = t.items[k];
const from = it.playedAt - 3000, to = (t.items[k + 1]?.playedAt ?? it.playedAt + 60000) + 2000;
const cw = (s) => new Set((s.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => w.length > 3));
const ov = (s, q) => { const A = cw(s), B = cw(q); if (!A.size) return 0; let h = 0; for (const w of A) if (B.has(w)) h++; return h / A.size; };
const qs = t.items.map((x) => [x.id, x.q]);
const who = (s) => { let best = null, bs = 0; for (const [i, q] of qs) { const v = ov(s, q); if (v > bs) { bs = v; best = i; } } return `${best}@${bs.toFixed(2)}`; };
console.log(id, 'play', new Date(it.playedAt).toISOString(), 'clip', it.clipSecs, 'next', t.items[k + 1]?.id);
const L = fs.readFileSync(path.join(dir, 'natively_debug.log'), 'utf8').split(/\r?\n/);
const RX = /turn:|dispatch:|Router\] dispatch|Router\] turn=|isFinal=true|QD-timing|Live question|verbal hedge|answer source|ear failover|Router\] superseded/;
for (const l of L) {
  const m = /^(\S+Z) /.exec(l); if (!m) continue; const at = Date.parse(m[1]); if (at < from || at > to) continue;
  if (!RX.test(l)) continue;
  let s = l.slice(25);
  s = s.replace(/(question|text|anchor|replaces)=("(?:[^"\\]|\\.)*")/g, (all, a, b) => { let v; try { v = JSON.parse(b); } catch { v = b; } return `${a}=<${who(v)}>`; });
  s = s.replace(/: "(.*)"$/, (all, b) => `: <${who(b)}>`);
  console.log(((at - it.playedAt) / 1000).toFixed(2).padStart(7), s.slice(0, 240));
}
