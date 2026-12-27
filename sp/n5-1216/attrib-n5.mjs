// n5 attribution: per run, Live status per roster id (reported / filtered / silent, as live-misses/attrib.mjs) plus n5 event counts
// (goAway, drain reports/ends, watchdog counted/fired, degraded-detector rules). Prints ids and counts only, never question text.
// Usage: node attrib-n5.mjs <runDir> [<runDir> ...]
import fs from 'node:fs';
const FW = new Set('a about an and any are as at be been but by can could did do does for from had has have how i if in is it its just like may me might much my of on or our out should so some that the their them then there these they this to um up us was were what when where which who why will with would you your'.split(' '));
const cw = (s) => [...new Set((s.toLowerCase().match(/[a-z][a-z'-]*/g) ?? []).filter((w) => w.length > 1 && !FW.has(w)))];
for (const dir of process.argv.slice(2)) {
  const t = JSON.parse(fs.readFileSync(`${dir}/interview60.timeline.json`, 'utf8'));
  const log = fs.readFileSync(`${dir}/natively_debug.log`, 'utf8').split('\n');
  const ev = [], n = {}; const inc = (k) => (n[k] = (n[k] || 0) + 1); const goaways = [];
  for (const l of log) {
    const m = l.match(/^(\S+Z) \[\w+\] (.*)$/); if (!m) continue; const ts = Date.parse(m[1]); const b = m[2]; let k = null, txt = ''; let x;
    if ((x = b.match(/^\[Main\] Live question \([^)]*\): "(.*)"/))) { k = 'live'; txt = x[1]; }
    else if (/^\[LiveRouter\] ignored fragment/.test(b)) { k = 'frag'; txt = (b.match(/: "(.*)"$/) || [, ''])[1]; }
    else if (/^\[LiveRouter\] kept follow-up/.test(b)) { k = 'kept'; txt = (b.match(/"(.*)"/) || [, ''])[1]; }
    else if (/^\[QuestionDetector\] chip emitted/.test(b)) { k = 'groq'; }
    if (k) ev.push({ ts, k, txt });
    if (/^\[LiveRouter\] goAway /.test(b)) { inc('goAway'); goaways.push(ts); }
    if (/^\[LiveRouter\] drain report /.test(b)) inc('drainReport');
    if ((x = b.match(/^\[LiveRouter\] drain end .*reason=(\S+)/))) inc('drainEnd:' + x[1]);
    if (/^\[LiveRouter\] watchdog: .*counted=yes/.test(b)) inc('watchdogCounted');
    if (/^\[LiveRouter\] watchdog: suppressed/.test(b)) inc('watchdogSuppressed');
    if (/^\[LiveRouter\] watchdog/.test(b) && !/detector-only question|suppressed/.test(b)) inc('watchdogOther');
    if ((x = b.match(/^\[QuestionDetector\] degraded: rule=(\S+) intent=(\S+)/))) inc(`degraded:${x[1]}/${x[2]}`);
    if (/^\[QuestionDetector\] degraded: no chip/.test(b)) inc('degraded:noChip');
    if (/429/.test(b) && /groq/i.test(b)) inc('groq429');
  }
  const items = t.items;
  const rows = items.map((it, i) => {
    const lo = it.playedAt, hi = i + 1 < items.length ? items[i + 1].playedAt : lo + 30000;
    const e = ev.filter((v) => v.ts >= lo && v.ts < hi);
    const live = e.filter((v) => v.k === 'live'), frag = e.filter((v) => v.k === 'frag'), kept = e.filter((v) => v.k === 'kept');
    const status = live.length || kept.length ? 'reported' : frag.length ? 'filtered' : 'silent';
    const nearGoAway = goaways.some((g) => g >= lo - 15000 && g < hi);
    return { id: it.id, status, groq: e.some((v) => v.k === 'groq'), nearGoAway };
  });
  const c = {}; rows.forEach((r) => (c[r.status] = (c[r.status] || 0) + 1));
  const miss = rows.filter((r) => r.status !== 'reported');
  console.log(dir.split(/[\\/]/).pop(), 'items', rows.length, JSON.stringify(c));
  console.log('  misses:', miss.map((r) => `${r.id}:${r.status}${r.groq ? '+G' : ''}${r.nearGoAway ? '@goAway' : ''}`).join(' ') || '-');
  console.log('  events:', JSON.stringify(n));
}
