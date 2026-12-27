import fs from 'node:fs';
const B = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs/';
// 1) RE11 reported cases: cw counts of the Live text and of the question (counts only)
for (const run of ['2026-11-21T17-53-53-b1-final', '2026-12-04T03-22-53-b1-final']) {
  const t = JSON.parse(fs.readFileSync(`${B}${run}/interview60.timeline.json`, 'utf8'));
  const log = fs.readFileSync(`${B}${run}/natively_debug.log`, 'utf8').split('\n');
  const i = t.items.findIndex((x) => x.id === 'RE11'); const lo = t.items[i].playedAt, hi = t.items[i + 1].playedAt;
  const ev = log.filter((l) => { const m = l.match(/^(\S+Z) /); if (!m) return false; const ts = Date.parse(m[1]); return ts >= lo && ts < hi && /Live question|LiveRouter\]|chip emitted/.test(l); });
  console.log(run, 'RE11 events', ev.map((l) => l.replace(/^\S+Z \[\w+\] /, '').slice(0, 40) + ' ... len=' + l.length).join(' | '));
}
// 2) 11-30: LiveRouter lifecycle lines with times relative to timeline
const run = '2026-11-30T04-07-48-b1-final';
const t = JSON.parse(fs.readFileSync(`${B}${run}/interview60.timeline.json`, 'utf8'));
const log = fs.readFileSync(`${B}${run}/natively_debug.log`, 'utf8').split('\n');
for (const l of log) { if (/LiveRouter\]|Live (session|state|socket|connect)|GeminiLive/i.test(l)) { const m = l.match(/^(\S+Z)/); if (m && Date.parse(m[1]) > t.startedMs - 60000) console.log(((Date.parse(m[1]) - t.startedMs) / 1000).toFixed(0) + 's', l.replace(/^\S+Z /, '').slice(0, 150)); } }
const id = (n) => t.items.find((x) => x.id === n); console.log('RE17 start s', ((id('RE17').playedAt - t.startedMs) / 1000).toFixed(0), 'EF07', ((id('EF07').playedAt - t.startedMs) / 1000).toFixed(0), 'RH18', ((id('RH18').playedAt - t.startedMs) / 1000).toFixed(0));
