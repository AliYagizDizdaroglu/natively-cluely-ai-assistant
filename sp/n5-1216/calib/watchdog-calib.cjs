// Throwaway calibration: replay flight debug logs through the watchdog trigger.
// Prints ids and counts only (no prompt/answer text).
// Trigger replayed: a dispatch line `turn: gate=.. live=0` (not a supersede) while the router is
// connected counts as a detector-only question; any Live report (toolCall, ignored fragment,
// kept follow-up, [Main] Live question) resets the count; 2 in a row fire; 120 s rate limit.
const fs = require('fs'), path = require('path');
const MISSES = +(process.env.MISSES || 2), MIN_INT = 120000;
const RUNS = process.argv[2];
const extra = process.argv.slice(3);
const files = [];
for (const d of fs.readdirSync(RUNS)) { const p = path.join(RUNS, d, 'natively_debug.log'); if (fs.existsSync(p)) files.push([d, p]); }
for (const e of extra) files.push([path.basename(e), e]);
const rows = [];
for (const [name, p] of files) {
  const lines = fs.readFileSync(p, 'utf8').split(/\r?\n/);
  const stamped = lines.map((l, i) => { const m = /^(\d{4}-\d\d-\d\dT[\d:.]+Z) /.exec(l); return m ? { i, t: Date.parse(m[1]), s: l } : null; }).filter(Boolean);
  let connected = false, n = 0, lastFire = null, fires = [], dispatches = 0, live0 = 0, liveQ = 0, goAways = 0, notCounted = 0, suppressed = 0;
  for (let k = 0; k < stamped.length; k++) {
    const { t, s } = stamped[k];
    if (/\[Main\] Live Mode status: connected/.test(s)) connected = true;
    else if (/\[Main\] Live Mode status: (reconnecting|connecting|failed|stopped)/.test(s)) connected = false;
    if (/\[LiveRouter\] reconnecting .*server goAway/.test(s)) { connected = false; goAways++; }
    if (/\[LiveRouter\] toolCall names=handle_question|ignored fragment|kept follow-up|\[Main\] Live question \(/.test(s)) { n = 0; liveQ++; }
    const m = /\[Main\] turn: gate=\d+ finals=\d+ live=(\d+) finished=(true|false)/.exec(s);
    if (m) {
      let sup = false;
      for (let j = k + 1; j < Math.min(k + 4, stamped.length); j++) if (/\[Main\] dispatch: supersede/.test(stamped[j].s)) sup = true;
      if (sup) continue;
      dispatches++;
      if (+m[1] !== 0) continue;
      live0++;
      if (!connected) { notCounted++; continue; }
      n++;
      if (n < MISSES) continue;
      if (lastFire !== null && t - lastFire < MIN_INT) { suppressed++; continue; }
      lastFire = t; n = 0; fires.push(s.slice(11, 19));
    }
  }
  rows.push({ name, dispatches, live0, liveQ, goAways, notCounted, suppressed, fires });
}
console.log('run | dispatches | live=0 | liveReports | goAways | notCounted | rateSuppressed | FIRES');
for (const r of rows) if (r.dispatches) console.log(`${r.name} | ${r.dispatches} | ${r.live0} | ${r.liveQ} | ${r.goAways} | ${r.notCounted} | ${r.suppressed} | ${r.fires.length}${r.fires.length ? ' @ ' + r.fires.join(', ') : ''}`);
