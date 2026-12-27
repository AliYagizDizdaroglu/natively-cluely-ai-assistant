// Scores events-<run>.json against the script (word hashes). usage: node check.cjs <run> | node check.cjs doctored calib
const fs = require('fs'), path = require('path');
const load = r => JSON.parse(fs.readFileSync(path.join(__dirname, 'out-' + (process.env.COMMIT || '8e90def3'), `events-${r}.json`)));
const LONG = 4; // "longer words": 4 letters or more
const count = a => a.reduce((m, x) => m.set(x, (m.get(x) || 0) + 1), new Map());
const grams = (a, n) => { const g = []; for (let i = 0; i + n <= a.length; i++) g.push(a.slice(i, i + n).join(' ')); return g; };
function score(d) {
  const { clips, events } = d;
  const rows = clips.map((c, i) => {
    const from = i ? c.start : 0, to = i + 1 < clips.length ? clips[i + 1].start : 1e12;
    const inW = events.filter(e => e.t >= from && e.t < to);
    const del = inW.filter(e => e.k === 'delivered');
    const got = del.flatMap(e => e.w.map(x => x[0]));
    const have = count(got);
    const long = c.words.filter(x => x[1] >= LONG).map(x => x[0]);
    let kept = 0; const h2 = new Map(have); for (const w of long) if (h2.get(w) > 0) { kept++; h2.set(w, h2.get(w) - 1); }
    const script = c.words.map(x => x[0]);
    let doubled = 0, lost = 0, repeats = 0;
    for (const s of c.sentences) {
      const words = s.map(x => x[0]);
      if (words.filter(w => have.has(w)).length < words.length / 2) lost++;
      const n = Math.min(4, words.length), sg = grams(words, n);
      const inGot = count(grams(got, n)), inScript = count(grams(script, n));
      const twice = sg.filter(g => (inGot.get(g) || 0) > inScript.get(g)).length;
      if (twice >= sg.length / 2) doubled++;
    }
    const g3 = count(grams(got, 3)), s3 = count(grams(script, 3));
    for (const [g, n] of g3) if (s3.has(g) && n > s3.get(g)) repeats++;
    const offs = inW.filter(e => e.k === 'voice' && !e.on);
    const lastOff = offs.length ? offs[offs.length - 1].at : null;
    const last = del.length ? del[del.length - 1] : null;
    const firstLive = del.find(e => e.src === 'live');
    const turn = inW.find(e => e.k === 'turn');
    return {
      id: c.id, fault: c.fault, long: long.length, kept, words: script.length, delivered: got.length, extra: Math.max(0, got.length - script.length), doubled, lost, repeats,
      fromDg: del.filter(e => e.src === 'dg').reduce((n, e) => n + e.w.length, 0), fromLive: del.filter(e => e.src === 'live').reduce((n, e) => n + e.w.length, 0),
      wordsAfterStopMs: last && lastOff !== null ? Math.round(last.t - lastOff) : null,
      liveMinusTurnMs: firstLive && turn ? firstLive.t - turn.t : null,
      utterOffs: offs.length, takeovers: inW.filter(e => e.k === 'takeover').map(e => e.reason), heard: inW.filter(e => e.k === 'heard').length, turns: inW.filter(e => e.k === 'turn').length,
    };
  });
  const faults = events.filter(e => e.k === 'fault').map(f => {
    const after = events.filter(e => e.t > f.t);
    const open = after.find(e => e.k === 'socket' && e.open);
    const words = open && after.find(e => e.k === 'dg' && e.t > open.t);
    const sil = after.find(e => e.k === 'silent' && e.t < (open ? open.t : 1e12));
    return { id: f.id, kind: f.kind, speaking: f.speaking, at: f.t, silentMs: sil ? sil.t - f.t : null, openMs: open ? open.t - f.t : null, wordsMs: words ? words.t - f.t : null, backAt: words ? words.t : 1e12 };
  });
  return { rows, faults };
}
if (require.main === module) {
  const n = x => x === null || x === undefined ? '-' : x;
  if (process.argv[2] === 'doctored') {
    const d = load(process.argv[3]);
    const clean = score(d).rows.reduce((a, r) => [a[0] + r.doubled, a[1] + r.lost], [0, 0]);
    const i = d.clips.findIndex(c => c.words.length >= 8), c = d.clips[i], to = d.clips[i + 1].start;
    const mine = e => e.k === 'delivered' && e.t >= c.start && e.t < to;
    const dbl = score({ ...d, events: d.events.flatMap(e => mine(e) ? [e, e] : [e]) }).rows[i];
    const lost = score({ ...d, events: d.events.filter(e => !mine(e)) }).rows[i];
    console.log(`clean: doubled=${clean[0]} lost=${clean[1]} | clip ${c.id} doubled-on-purpose: doubled=${dbl.doubled} repeats=${dbl.repeats} | dropped-on-purpose: lost=${lost.lost} kept=${lost.kept}/${lost.long}`);
  } else if (process.argv[2] === 'noise') {
    // Finalize replies per short sound. A sound's window: its start to the next one's start.
    const d = load('noise'), agg = new Map();
    d.clips.forEach((c, i) => {
      const to = i + 1 < d.clips.length ? d.clips[i + 1].start : 1e12;
      const w = d.events.filter(e => e.t >= c.start && e.t < to), of = k => w.filter(e => e.k === k);
      const key = c.type ? `${c.type} ${c.ms}` : c.id;
      const a = agg.get(key) || { n: 0, vad: 0, fin: 0, any: 0, fromFin: 0, none: 0, silent: 0, words: 0, ms: [] };
      a.n++;
      if (of('voice').some(e => e.on)) a.vad++;
      for (const f of of('finalize')) {
        a.fin++;
        const after = w.filter(e => e.t > f.t && e.t <= f.t + 3000);
        const r = after.find(e => e.k === 'alive');
        if (r) { a.any++; a.ms.push(r.t - f.t); } else a.none++;
        if (after.some(e => e.k === 'flags' && e.fin)) a.fromFin++;
      }
      a.silent += of('silent').length; a.words += of('delivered').reduce((n, e) => n + e.w.length, 0);
      agg.set(key, a);
    });
    console.log('sound_ms n vad_saw finalizes replied_3s from_finalize_flag unanswered silent_fired delivered_words reply_ms_max');
    for (const [k, a] of agg) console.log(k, a.n, a.vad, a.fin, a.any, a.fromFin, a.none, a.silent, a.words, a.ms.length ? Math.max(...a.ms) : '-');
    const c = k => d.events.filter(e => e.k === k).length;
    console.log(`takeovers=${c('takeover')} silent=${c('silent')} reconnecting=${c('reconnecting')} delivered=${c('delivered')} status=${c('status')} heard=${c('heard')} turns=${c('turn')} upgrades=${d.upgrades}`);
  } else if (process.argv[2] === 'connect') {
    const d = load('connect'), { rows } = score(d);
    console.log('id before_ms open_ms vad_on_ms long raw_dg_kept delivered_words script_words extra doubled lost rep3 dg_words live_words held takeovers');
    d.clips.forEach((c, i) => {
      const to = i + 1 < d.clips.length ? d.clips[i + 1].start - d.clips[i + 1].connectBefore : 1e12, from = c.start - c.connectBefore;
      const w = d.events.filter(e => e.t >= from && e.t < to);
      const con = w.find(e => e.k === 'connect'), open = w.find(e => e.k === 'socket' && e.open), on = w.find(e => e.k === 'voice' && e.on);
      const have = new Map(); for (const e of w) if (e.k === 'raw') for (const [h] of e.w) have.set(h, (have.get(h) || 0) + 1);
      let kept = 0, long = 0; for (const [h, l] of c.words) if (l >= 4) { long++; if (have.get(h) > 0) { kept++; have.set(h, have.get(h) - 1); } }
      const r = rows[i];
      console.log([c.id, c.connectBefore, open && con ? open.t - con.t : '-', on && con ? on.t - con.t : '-', long, kept, r.delivered, r.words, r.extra, r.doubled, r.lost, r.repeats, r.fromDg, r.fromLive, w.filter(e => e.k === 'held').length, r.takeovers.join(',') || '-'].join(' '));
    });
  } else {
    const d = load(process.argv[2]), { rows, faults } = score(d);
    console.log('id fault long kept words dlv dg live doubled lost rep3 stop_ms live-turn_ms offs heard turns takeovers');
    for (const r of rows) console.log([r.id, n(r.fault), r.long, r.kept, r.words, r.delivered, r.fromDg, r.fromLive, r.doubled, r.lost, r.repeats, n(r.wordsAfterStopMs), n(r.liveMinusTurnMs), r.utterOffs, r.heard, r.turns, r.takeovers.join(',') || '-'].join(' '));
    const s = k => rows.reduce((a, r) => a + r[k], 0);
    console.log(`total long=${s('long')} kept=${s('kept')} (${(100 * s('kept') / s('long') || 0).toFixed(1)}%) doubled=${s('doubled')} lost=${s('lost')} rep3=${s('repeats')}`);
    const c = k => d.events.filter(e => e.k === k).length;
    console.log(`takeovers=${c('takeover')} silent=${c('silent')} reconnecting=${c('reconnecting')} socket_opens=${d.events.filter(e => e.k === 'socket' && e.open).length - 1} upgrades=${d.upgrades} held=${c('held')} delivered_live=${d.events.filter(e => e.k === 'delivered' && e.src === 'live').length} status=${c('status')} live_down=${d.events.filter(e => e.k === 'live' && !e.up).length} heard=${c('heard')} turns=${c('turn')} dg_msgs=${c('dg')} voice_on=${d.events.filter(e => e.k === 'voice' && e.on).length}`);
    for (const f of faults) console.log(`fault ${f.kind} ${f.id} voice=${f.speaking} silent_ms=${n(f.silentMs)} open_ms=${n(f.openMs)} first_words_ms=${n(f.wordsMs)}`);
  }
}
module.exports = { score };
