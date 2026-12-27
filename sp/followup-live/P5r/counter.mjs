// P5r offline backstop counter (PREREGISTER-followup-live.rev10.md, section 6 "P5r" + 1.3).
// A copy of P5/counter.mjs (not edited there) with EXACTLY two amendments:
//   (a) meeting-first: the first [Router] dispatch after a "[Main] Starting Meeting..." line is exempt from every parent event;
//   (b) answered: the DECIDER of P* (or of a simulated row-6 parent) must have spoken >= MIN_WORDS tokens (lower and upper),
//       or 1..MIN_WORDS-1 tokens (upper only). Dup / unpaired lines keep P5's `spoke` (live_words > 0, route != hard).
// Pure: analyze(logText, opts) -> result. No I/O, no model calls. Two readings: "lower" (only certain cases) and "upper" (every possible case).
// opts.name: the run name for error messages. opts.noA / opts.noB: REPORT-ONLY variants (switch an amendment off to count what it removes);
// the registered reading is the default (both amendments on).

const ISO = '(\\d{4}-\\d\\d-\\d\\dT[\\d:.]+Z)';
const RE_MEET = new RegExp('^' + ISO + ' \\[\\w+\\] \\[Main\\] Starting Meeting\\.\\.\\.');
const RE_DISPATCH = new RegExp('^' + ISO + ' \\[\\w+\\] \\[Router\\] dispatch turn=(\\d+) at=(\\d+) q_at=(\\d+) q_src=(\\w+)');
const RE_RTLINE = new RegExp('^' + ISO + ' \\[\\w+\\] \\[Router\\] turn=(\\d+|-) route=(\\S+) reason=(dup|unpaired) live_first_ms=\\S+ live_words=(\\S+) .*?q_at=(\\S+)');
const RE_DECISION = new RegExp('^' + ISO + ' \\[\\w+\\] \\[Router\\] turn=(\\d+) route=(\\S+) reason=(\\S+) live_first_ms=(\\S+) live_words=(\\S+) shown=(live|pipeline) .*?q_at=(\\S+) sent=\\d+ superseded=(yes|no)');
const RE_CLOSE = new RegExp('^' + ISO + ' \\[\\w+\\] \\[Router\\] session close .*stale=(yes|no)');
const RE_UP = new RegExp('^' + ISO + ' \\[\\w+\\] \\[Router\\] session up ');
const RE_DRILL = new RegExp('^' + ISO + ' \\[\\w+\\] \\[Drill\\] router-drop');
const RE_MAINCLOSE = new RegExp('^' + ISO + ' \\[\\w+\\] \\[Main\\] turn: close reason=(\\S+)');

const DECIDE_MS = 2000, CAP_MS = 10000;     // routerArbiter.ts DECIDE_MS / CAP_MS
const DRILL_LINK_MS = 5000;                 // INTERP-8: a close/up within 5 s after a [Drill] router-drop line is drill-caused
const MIN_WORDS = 8;                        // routeReader.ts:3, the app's own constant (fixed before P5r, not chosen from any count)
const num = (s) => (s === '-' ? null : Number(s));

function loggedRow(d) {                    // INTERP-1: the arbiter row is recovered from the decision line
  if (d.reason === 'router-down') return 1;
  if (d.route === 'hard') return 3;
  if (d.shown === 'live') return 5;
  if (d.reason === 'late' || d.reason === 'no-router-turn') return 2;
  return 4;
}

export function parse(text) {
  const o = { disp: [], dec: new Map(), rt: [], changes: [], drills: [], mainCloses: [], meetings: 0 };
  let pendingMeet = null;                                  // (a): a meeting line not yet followed by a dispatch
  for (const line of text.split('\n')) {
    let m;
    if ((m = RE_MEET.exec(line))) { o.meetings++; pendingMeet = Date.parse(m[1]); continue; }
    if ((m = RE_DISPATCH.exec(line))) {
      const d = { id: +m[2], at: +m[3], q: +m[4], qSrc: m[5], mf: false, meetStart: null };
      if (pendingMeet !== null) { d.mf = true; d.meetStart = pendingMeet; pendingMeet = null; }
      o.disp.push(d); continue;
    }
    if ((m = RE_DECISION.exec(line))) {
      const d = { ts: Date.parse(m[1]), id: +m[2], route: m[3], reason: m[4], firstMs: num(m[5]), words: num(m[6]), shown: m[7], q: num(m[8]), superseded: m[9] === 'yes' };
      d.row = loggedRow(d); d.appended = d.row === 5 && d.route === 'invalid';
      o.dec.set(d.id, d); continue;
    }
    if ((m = RE_RTLINE.exec(line))) { o.rt.push({ ts: Date.parse(m[1]), id: m[2] === '-' ? null : +m[2], route: m[3], kind: m[4], words: num(m[5]) ?? 0, q: num(m[6]) }); continue; }
    if ((m = RE_CLOSE.exec(line))) { if (m[2] === 'no') o.changes.push({ ts: Date.parse(m[1]), kind: 'close' }); continue; }   // stale=yes closes do not touch routerStates
    if ((m = RE_UP.exec(line))) { o.changes.push({ ts: Date.parse(m[1]), kind: 'up' }); continue; }
    if ((m = RE_DRILL.exec(line))) { o.drills.push(Date.parse(m[1])); continue; }
    if ((m = RE_MAINCLOSE.exec(line))) { o.mainCloses.push({ ts: Date.parse(m[1]), reason: m[2] }); continue; }
  }
  for (const c of o.changes) c.drill = o.drills.some((d) => c.ts >= d && c.ts <= d + DRILL_LINK_MS);
  return o;
}

const spokenRt = (r) => r.words > 0 && r.route !== 'hard';          // spec: "live_words > 0 and route != hard" (dup / unpaired lines: P5's spoke)
/** (b) Did the DECIDER of a turn give an answer? row 3 / hard: no. Row 5 (a simulated row-6 parent logged at row 5; lines are written
 *  after the display ended): live_words >= MIN_WORDS in both readings, else neither. Rows 1, 2, 4: >= MIN_WORDS both; 1..MIN_WORDS-1 upper only. */
function deciderAnswered(d, row, up, noB = false) {
  if (!d) return false;
  const w = d.words ?? 0;
  if (noB) { if (row === 5) return true; if (row === 3 || d.route === 'hard') return false; return w >= (up ? 1 : 2); }   // report-only: P5's rule
  if (row === 3 || d.route === 'hard') return false;
  if (row === 5) return w >= MIN_WORDS;
  return up ? w >= 1 : w >= MIN_WORDS;
}

export function analyze(text, opts = {}) {
  const P = parse(text);
  const D = P.disp;
  if (!D.length) return { turns: [], dispatches: 0, M_ms: 0, meetings: P.meetings };
  if (!opts.noA && !D[0].mf) throw new Error(`P5r: run ${opts.name ?? '(unnamed)'}: no "[Main] Starting Meeting..." line before its first dispatch (turn ${D[0].id}); no count`);

  // spoken unpaired lines: strict = end inside a gapped window; conservative = also the rest, to the nearest gap
  const gapped = D.map((t, k) => k > 0 && t.id > D[k - 1].id + 1);
  const win = (k) => [D[k - 1].at, D[k].at];                              // (P*.at, t.at] proxy for W
  const spoken = P.rt.filter((r) => r.kind === 'unpaired' && spokenRt(r));
  const strictAt = new Map();                                           // k -> number of lines
  const consAt = new Map();
  let strictN = 0, unassigned = 0;
  const gapKs = D.map((_, k) => k).filter((k) => gapped[k]);
  for (const u of spoken) {
    const inK = gapKs.find((k) => { const [a, b] = win(k); return u.ts > a && u.ts <= b; });
    if (inK !== undefined) { strictN++; strictAt.set(inK, (strictAt.get(inK) ?? 0) + 1); consAt.set(inK, (consAt.get(inK) ?? 0) + 1); continue; }
    if (!gapKs.length) { unassigned++; continue; }
    let best = null, bd = Infinity;
    for (const k of gapKs) { const [a, b] = win(k); const dist = u.ts <= a ? a - u.ts : u.ts - b; if (dist < bd) { bd = dist; best = k; } }
    consAt.set(best, (consAt.get(best) ?? 0) + 1);
  }

  const dupsOf = (id) => P.rt.filter((r) => r.kind === 'dup' && r.id === id);
  const turns = [];
  const prevEff = { lower: null, upper: null };

  for (let k = 0; k < D.length; k++) {
    const t = D[k];
    const d = P.dec.get(t.id) ?? null;
    const lateCond = (dupsOf(t.id).some((r) => r.ts < t.q)) || !!(d && d.row >= 2 && d.row <= 4 && d.firstMs !== null && d.firstMs < 0);
    const rec = { lateCond, id: t.id, k, gap: gapped[k], row: d ? d.row : null, appended: d ? d.appended : false, at: t.at, q: t.q, mf: false, lower: null, upper: null };
    const mf = t.mf && !opts.noA;                                         // (a) meeting-first
    rec.mf = mf;
    const ms = t.meetStart;                                               // the meeting-start time (ISO log clock)
    for (const rd of ['lower', 'upper']) {
      const up = rd === 'upper';
      const ev = [];                                                      // {name, drill?}
      const push = (name, extra = {}) => ev.push({ name, ...extra });
      const Pk = k > 0 ? D[k - 1] : null;
      const PE = prevEff[rd];                                             // effective state of P* in this reading
      const PL = Pk ? P.dec.get(Pk.id) ?? null : null;
      if (mf) {
        // (a) only these three events are evaluated for a meeting-first t; window W = (meeting start, t.at]
        if (lateCond) push('prev-undispatched-late'); // MF
        if (P.rt.some((r) => r.kind === 'unpaired' && spokenRt(r) && r.ts > ms && r.ts <= t.at)) push('prev-undispatched'); // MF
        if (P.rt.some((r) => r.kind === 'dup' && r.id !== t.id && spokenRt(r) && r.ts > ms && r.ts <= t.at)) push('stray-output'); // MF
      } else if (k === 0) { push('prev-missing'); }
      else {
        const [a, b] = win(k);
        // prev-pending: P* decides by max(P*.at, P*.q + 2000); upper only when that bound is after t.at; no logged P* line = no decision
        if (!PL) push('prev-pending');
        else if (up && Math.max(Pk.at, Pk.q + DECIDE_MS) > t.at) push('prev-pending');
        // prev-undispatched
        if (gapped[k] && (up ? consAt.get(k) : strictAt.get(k))) push('prev-undispatched');
        // prev-undispatched-late (lower bound; same in both readings): dup line for t before q_at, or rows 2-4 negative live_first_ms
        if (lateCond) push('prev-undispatched-late');
        // prev-appended
        if (PE.appended) push('prev-appended');
        // prev-open: P* shown live and its Live display may still run (upper only)
        if (up && PE.shownLive && Pk.q + CAP_MS > t.at) push('prev-open');
        // prev-superseded: P*'s line says superseded; before t.at -> lower; up to t.q + 2000 -> upper; later -> late supersede (counted below)
        let late = false;
        if (PE.shownLive && PL && PL.superseded) {
          if (PL.ts <= t.at) push('prev-superseded');
          else if (PL.ts <= t.q + DECIDE_MS) { if (up) push('prev-superseded'); }
          else late = true;
        }
        rec.lateSupersede = rec.lateSupersede || late;
        // prev-unshown / stray-output. (b): P*'s DECIDER must have answered (PE.spoke); P*'s dup lines keep P5's spoke (rev10, controller ruling 10-28 ~01:30)
        const dupP = dupsOf(Pk.id).some(spokenRt);
        const unshownRow = PE.row === 2 || PE.row === 4 || PE.row === 6;
        if (unshownRow && (PE.spoke || dupP)) push('prev-unshown');
        const strayUnpaired = P.rt.some((r) => r.kind === 'unpaired' && spokenRt(r) && r.ts > a && r.ts <= b);
        if (strayUnpaired || (dupP && !unshownRow)) push('stray-output');
        // router-change
        const chg = P.changes.filter((c) => c.ts > a && c.ts <= b);
        if (chg.length) push('router-change', { drill: chg.every((c) => c.drill) });
      }
      const names = ev.map((e) => e.name);
      const blocked = ev.length > 0;
      const order = ['prev-missing', 'prev-pending', 'prev-undispatched', 'prev-undispatched-late', 'prev-appended', 'prev-open', 'prev-superseded', 'prev-unshown', 'stray-output', 'router-change'];
      const firstName = order.find((n) => names.includes(n)) ?? null;
      const drillDirect = blocked && ev.every((e) => e.name === 'router-change' && e.drill);
      const prevRec = k > 0 ? turns[k - 1][rd] : null;
      const drillRoot = drillDirect || (blocked && prevRec && prevRec.drillRoot && ev.every((e) => e.name === 'prev-unshown'));
      rec[rd] = { events: names, first: firstName, blocked, drillDirect, drillRoot };
      // effective state of t for the next turn's P*
      const ans = d ? deciderAnswered(d, d.row, up, opts.noB) : false;
      if (blocked) prevEff[rd] = { row: 6, shownLive: false, appended: false, spoke: ans };
      else prevEff[rd] = { row: rec.row, shownLive: rec.row === 5, appended: rec.appended, spoke: ans };
    }
    turns.push(rec);
  }

  // ---- summaries
  const sumFor = (rd) => {
    const by = {}; let live = 0, liveAll = 0, liveRoot = 0, drillExcl = 0, drillRootExcl = 0, longest = 0, cur = 0;
    for (const t of turns) {
      const x = t[rd];
      if (x.blocked) { by[x.first] = (by[x.first] ?? 0) + 1; cur++; longest = Math.max(longest, cur); } else cur = 0;
      if (x.blocked && t.row === 5) {
        liveAll++;
        if (x.drillDirect) drillExcl++; else live++;
        if (x.drillRoot) drillRootExcl++; else liveRoot++;
      }
    }
    return { by, live, liveAll, liveRoot, drillExcl, drillRootExcl, longest };
  };
  const lo = sumFor('lower'), hi = sumFor('upper');
  const lateLower = turns.filter((t) => t.lateCond).length;
  const undispatched = (D[0].id - 1) + D.reduce((a, t, k) => a + (k ? t.id - D[k - 1].id - 1 : 0), 0);
  const negs = [...P.dec.values()].filter((d) => d.firstMs !== null && d.firstMs < 0);
  return {
    turns,
    meetings: P.meetings,
    dispatches: D.length,
    M_ms: D[D.length - 1].at - D[0].at,
    undispatched,
    mainCloses: P.mainCloses.filter((c) => c.reason !== 'continuation-expired').length,
    spokeFor: { strict: strictN, conservative: spoken.length - unassigned, unassigned, totalSpokenLines: spoken.length },
    blockedLive: { lower: lo.live, upper: hi.live, lowerAll: lo.liveAll, upperAll: hi.liveAll, lowerRoot: lo.liveRoot, upperRoot: hi.liveRoot },
    drillExcluded: { lower: lo.drillExcl, upper: hi.drillExcl },
    drillRootExcluded: { lower: lo.drillRootExcl, upper: hi.drillRootExcl },
    blocksByEvent: { lower: lo.by, upper: hi.by },
    blocked: { lower: turns.filter((t) => t.lower.blocked).length, upper: turns.filter((t) => t.upper.blocked).length },
    longestCascade: { lower: lo.longest, upper: hi.longest },
    lateSupersedes: turns.filter((t) => t.lateSupersede && t.row === 5 && !t.lower.blocked).length,
    lateLower,
    notVisible: turns.filter((t) => t.row === 5).length,
    drillCloses: P.changes.filter((c) => c.drill && c.kind === 'close').length,
    dupLines: P.rt.filter((r) => r.kind === 'dup').length,
    dupBeforeQ: P.rt.filter((r) => r.kind === 'dup' && r.id !== null && r.q !== null && r.ts < r.q).length,
    negFirstMs: negs.length,
    negFirstMsOutsideRows24: negs.filter((d) => d.row < 2 || d.row > 4).length,
  };
}
