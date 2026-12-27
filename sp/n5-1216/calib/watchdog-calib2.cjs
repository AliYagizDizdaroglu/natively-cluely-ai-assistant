// Throwaway calibration v2: trigger with a grace window.
// A dispatch `turn: gate=.. live=0` while connected becomes a pending miss; it is CONFIRMED (counted)
// only if no Live report (toolCall / ignored fragment / kept follow-up / [Main] Live question) arrives
// within GRACE_MS. Any report resets the count and clears pending misses. MISSES confirmed in a row fire;
// 120 s rate limit. Also prints the dispatch->report lag histogram (ms) for live=0 dispatches.
// Prints ids and counts only.
const fs = require('fs'), path = require('path');
const MISSES = +(process.env.MISSES || 2), MIN_INT = 120000, GRACE = +(process.env.GRACE || 6000);
const RUNS = process.argv[2];
const extra = process.argv.slice(3);
const files = [];
for (const d of fs.readdirSync(RUNS)) { const p = path.join(RUNS, d, 'natively_debug.log'); if (fs.existsSync(p)) files.push([d, p]); }
for (const e of extra) files.push([path.basename(e), e]);
const rows = [], lags = [];
for (const [name, p] of files) {
  const lines = fs.readFileSync(p, 'utf8').split(/\r?\n/);
  const stamped = lines.map((l) => { const m = /^(\d{4}-\d\d-\d\dT[\d:.]+Z) /.exec(l); return m ? { t: Date.parse(m[1]), s: l } : null; }).filter(Boolean);
  let connected = false, n = 0, lastFire = null, fires = [], dispatches = 0, live0 = 0, goAways = 0, confirmed = 0, suppressed = 0;
  let pending = []; // times of live=0 dispatches awaiting a report
  const expire = (now) => {
    while (pending.length && pending[0] + GRACE <= now) {
      const pt = pending.shift(), at = pt + GRACE;
      if (!connected) continue; // router not connected at confirm time: not counted
      n++; confirmed++;
      if (n < MISSES) continue;
      if (lastFire !== null && at - lastFire < MIN_INT) { suppressed++; continue; }
      lastFire = at; n = 0; fires.push(new Date(at).toISOString().slice(11, 19));
    }
  };
  let lastDispatch0 = null;
  for (let k = 0; k < stamped.length; k++) {
    const { t, s } = stamped[k];
    expire(t);
    if (/\[Main\] Live Mode status: connected/.test(s)) connected = true;
    else if (/\[Main\] Live Mode status: (reconnecting|connecting|failed|stopped)/.test(s)) connected = false;
    if (/\[LiveRouter\] reconnecting .*server goAway/.test(s)) { connected = false; goAways++; }
    if (/\[LiveRouter\] toolCall names=handle_question|ignored fragment|kept follow-up|\[Main\] Live question \(/.test(s)) {
      n = 0; pending = [];
      if (lastDispatch0 !== null) { lags.push(t - lastDispatch0); lastDispatch0 = null; }
    }
    const m = /\[Main\] turn: gate=\d+ finals=\d+ live=(\d+) finished=(true|false)/.exec(s);
    if (m) {
      let sup = false;
      for (let j = k + 1; j < Math.min(k + 4, stamped.length); j++) if (/\[Main\] dispatch: supersede/.test(stamped[j].s)) sup = true;
      if (sup) continue;
      dispatches++;
      if (+m[1] !== 0) continue;
      live0++;
      lastDispatch0 = t;
      if (connected) pending.push(t);
    }
  }
  expire(Infinity);
  rows.push({ name, dispatches, live0, goAways, confirmed, suppressed, fires });
}
console.log(`GRACE=${GRACE} MISSES=${MISSES}`);
console.log('run | dispatches | live=0 | goAways | confirmedMisses | rateSuppressed | FIRES');
for (const r of rows) if (r.dispatches) console.log(`${r.name} | ${r.dispatches} | ${r.live0} | ${r.goAways} | ${r.confirmed} | ${r.suppressed} | ${r.fires.length}${r.fires.length ? ' @ ' + r.fires.join(', ') : ''}`);
lags.sort((a, b) => a - b);
const q = (x) => lags[Math.min(lags.length - 1, Math.floor(x * lags.length))];
console.log(`lag dispatch(live=0)->next report: n=${lags.length} p50=${q(0.5)} p90=${q(0.9)} p99=${q(0.99)} max=${lags[lags.length - 1]} >3000=${lags.filter((x) => x > 3000).length} >5000=${lags.filter((x) => x > 5000).length}`);
