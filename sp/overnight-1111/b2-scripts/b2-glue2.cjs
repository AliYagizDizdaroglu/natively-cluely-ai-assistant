// b2-glue2.cjs <runsDir> <run...> : dispatches mapped to roster items BY TIME (the turn's last N finals -> play windows). ids/counts only.
const fs = require('fs'); const path = require('path');
const { parseRunLog, replayLogEvents } = require('./logReplay.cjs');
const [runsDir, ...runs] = process.argv.slice(2);
const TERM = /[.?!]["'”’)\]]*$/;
const TRAIL = /\b(and|or|so|but|because|with|for|to|of|the|a|an|then|also|plus|versus|vs|including|like|such as|as)\s*$/i;
function readsFinished(text) { const t = text.trim(); const w = t.toLowerCase().match(/[a-z0-9']+/g) ?? []; if (w.length < 4) return false; if (!TERM.test(t)) return false; const body = t.replace(TERM, ''); if (/,$/.test(body) || TRAIL.test(body)) return false; const s = t.split(/(?<=[.?!])\s+/).filter(Boolean); if (s.length === 1 && /\.$/.test(t) && w.length <= 6) return false; return true; }
const isQ = (t) => readsFinished(t) && /\?["')\]]*$/.test(t.trim());
const TAIL_MS = 4000;
const verbose = process.env.V === '1';
for (const run of runs) {
  const dir = path.join(runsDir, run);
  const tl = JSON.parse(fs.readFileSync(path.join(dir, 'interview60.timeline.json'), 'utf8'));
  const items = tl.items; const t0 = items[0].playedAt - 1000;
  const itemOf = (at) => { for (const it of items) if (at >= it.playedAt && at <= it.playedAt + it.clipSecs * 1000 + TAIL_MS) return it.id; return at < t0 ? 'PRE' : 'gap'; };
  const log = fs.readFileSync(path.join(dir, 'natively_debug.log'), 'utf8');
  const ev = parseRunLog(log);
  const finals = ev.finals;
  const lastN = (at, n) => finals.filter((f) => f.at <= at).slice(-n);
  // recorded: each dispatch/supersede line with the finals= of the gate line just before it
  const rec = []; let gateFinals = null;
  for (const l of log.split(/\r?\n/)) {
    const m = /^(\S+Z) /.exec(l); if (!m) continue; const at = Date.parse(m[1]);
    let r;
    if ((r = /\[Main\] turn: gate=\S+ finals=(\d+)/.exec(l))) gateFinals = Number(r[1]);
    else if (/\[Main\] dispatch: answer /.test(l) && gateFinals !== null) { rec.push({ at, kind: 'dispatch', finals: gateFinals }); gateFinals = null; }
    else if ((r = /\[Main\] dispatch: supersede .*? replaces=("(?:[^"\\]|\\.)*")/.exec(l))) { rec.push({ at, kind: 'supersede', finals: gateFinals, replaces: JSON.parse(r[1]) }); gateFinals = null; }
  }
  const rp = replayLogEvents(ev, { revive: true });
  const rpl = rp.decisions.filter((d) => d.d.kind === 'dispatch' || d.d.kind === 'supersede').map((d) => ({ at: d.at, kind: d.d.kind, finals: d.d.finals, replaces: d.d.replaces }));
  for (const [arm, ds] of [['recorded', rec], ['replay  ', rpl]]) {
    const covered = new Map(); const rows = []; let glue = 0, glueComplete = 0, sup = 0, supComplete = 0;
    let prev = null;
    for (const d of ds) {
      const fs_ = d.finals ? lastN(d.at, d.finals) : [];
      const ids = [...new Set(fs_.map((f) => itemOf(f.at)))].filter((x) => x !== 'gap' && x !== 'PRE');
      for (const id of ids) covered.set(id, (covered.get(id) ?? 0) + 1);
      if (ids.length > 1) {
        glue++;
        // the earlier item's own finals: complete question?
        const firstId = ids[0]; const firstText = fs_.filter((f) => itemOf(f.at) === firstId).map((f) => f.text).join(' ');
        if (isQ(firstText)) glueComplete++;
        rows.push(`${d.kind === 'supersede' ? 'S' : 'D'}:${ids.join('+')}${isQ(firstText) ? '[C]' : '[nc]'}`);
      }
      if (d.kind === 'supersede') { sup++; if (d.replaces && isQ(d.replaces)) supComplete++; if (ids.length <= 1) rows.push(`S:${ids.join('+')}(same item)${d.replaces && isQ(d.replaces) ? '[C]' : '[nc]'}`); }
    }
    const spoken = items.map((i) => i.id);
    const never = spoken.filter((id) => !covered.has(id));
    const dispN = ds.filter((d) => d.kind === 'dispatch').length;
    console.log(`${run} ${arm}: dispatches ${dispN}, supersedes ${sup} (replaced text a complete question: ${supComplete}); answers covering >1 roster item: ${glue} (earlier item complete question: ${glueComplete}); items in no answer: ${never.length} [${never.join(',')}]`);
    if (rows.length) console.log(`     ${rows.join(' ')}`);
  }
  console.log(`     replay: unrecorded classifies ${rp.unrecorded}, deduper drops ${rp.drops}`);
}
