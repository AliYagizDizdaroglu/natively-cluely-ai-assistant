// Known-answer calibration for the P5 counter. Usage: node test.mjs [path-to-counter-module]
// Each case builds a synthetic log with an answer decided by the spec (rev8 section 6, "Calibration"), not by the counter.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { AT, Q, turn, unpaired, dupLine, sessClose, sessUp, drill, mainClose, noise, build } from './fixtures.mjs';

const modPath = path.resolve(process.argv[2] ?? './counter.mjs');
const { analyze } = await import(pathToFileURL(modPath).href);
console.log('counter under test:', modPath);

let pass = 0, fail = 0;
const failures = [];
function ok(cond, msg) { if (!cond) throw new Error(msg); }
function T(r, id) { const t = r.turns.find((x) => x.id === id); ok(t, 'no turn record for ' + id); return t; }
function blk(r, id, rd) { return T(r, id)[rd].blocked; }
function first(r, id, rd) { return T(r, id)[rd].first; }
function case_(name, fn) {
  try { fn(); pass++; console.log('  ok   ' + name); }
  catch (e) { fail++; failures.push(name); console.log('  FAIL ' + name + '  -> ' + e.message); }
}
const both = ['lower', 'upper'];
// expect exactly these dispatched ids blocked, in both readings (unless readings differ and `exp` is an object)
function blockedSet(r, rd) { return r.turns.filter((t) => t[rd].blocked).map((t) => t.id); }
function expectBlocked(r, ids, rd = both) {
  for (const x of [].concat(rd)) {
    const got = blockedSet(r, x);
    ok(JSON.stringify(got) === JSON.stringify(ids), `${x}: blocked ${JSON.stringify(got)} expected ${JSON.stringify(ids)}`);
  }
}

case_('first dispatch blocks (prev-missing), counted as blocked Live when row 5', () => {
  const r = analyze(build(turn(1, 'live'), turn(2, 'hard'), turn(3, 'hard')));
  for (const rd of both) { ok(first(r, 1, rd) === 'prev-missing', rd + ' first=' + first(r, 1, rd)); }
  ok(r.blockedLive.lower === 1 && r.blockedLive.upper === 1, 'blockedLive ' + JSON.stringify(r.blockedLive));
});

case_('a row-3 parent blocks nothing (t1,t2 hard; t3 live stays Live)', () => {
  const r = analyze(build(turn(1, 'hard'), turn(2, 'hard'), turn(3, 'live')));
  expectBlocked(r, [1]);
  ok(r.blockedLive.lower === 0 && r.blockedLive.upper === 0, 'blockedLive ' + JSON.stringify(r.blockedLive));
});

case_('appended P* blocks the next dispatched turn (prev-appended)', () => {
  const r = analyze(build(turn(1, 'hard'), turn(2, 'appended'), turn(3, 'live'), turn(4, 'hard')));
  expectBlocked(r, [1, 3, 4]);   // t4 follows blocked-t3 whose Live answer is "not shown": cascade
  for (const rd of both) ok(first(r, 3, rd) === 'prev-appended', rd + ' first=' + first(r, 3, rd));
  ok(r.blockedLive.lower === 1 && r.blockedLive.upper === 1, 'blockedLive ' + JSON.stringify(r.blockedLive));
});

case_('appended P* -> gap with silent Live -> t blocked (finding 2)', () => {
  const r = analyze(build(turn(1, 'hard'), turn(2, 'appended'), turn(4, 'hard'), turn(5, 'live')));
  expectBlocked(r, [1, 4]);
  for (const rd of both) ok(first(r, 4, rd) === 'prev-appended', rd + ' first=' + first(r, 4, rd));
  ok(T(r, 4).gap === true, 'gap flag');
  ok(r.undispatched === 1, 'undispatched ' + r.undispatched);
});

case_('gap WITH a spoken unpaired line blocks exactly the next dispatched turn', () => {
  const r = analyze(build(turn(1, 'hard'), turn(2, 'hard'), unpaired(AT(2) + 8000, 30), turn(4, 'hard'), turn(5, 'live')));
  expectBlocked(r, [1, 4]);
  for (const rd of both) ok(first(r, 4, rd) === 'prev-undispatched', rd + ' first=' + first(r, 4, rd));
  ok(r.spokeFor.strict === 1 && r.spokeFor.conservative === 1, 'spokeFor ' + JSON.stringify(r.spokeFor));
});

case_('gap with only a "hard" unpaired line blocks nothing', () => {
  const r = analyze(build(turn(1, 'hard'), turn(2, 'hard'), unpaired(AT(2) + 8000, 1, 'hard'), turn(4, 'hard'), turn(5, 'live')));
  expectBlocked(r, [1]);
  ok(r.spokeFor.strict === 0 && r.spokeFor.conservative === 0, 'spokeFor ' + JSON.stringify(r.spokeFor));
});

case_('gap with no unpaired line blocks nothing', () => {
  const r = analyze(build(turn(1, 'hard'), turn(2, 'hard'), turn(4, 'hard'), turn(5, 'live')));
  expectBlocked(r, [1]);
});

case_('dup line for t before its q_at blocks (gapped t)', () => {
  const r = analyze(build(turn(1, 'hard'), turn(2, 'hard'), dupLine(4, Q(4) - 3000), turn(4, 'live')));
  expectBlocked(r, [1, 4]);
  for (const rd of both) ok(first(r, 4, rd) === 'prev-undispatched-late', rd + ' first=' + first(r, 4, rd));
  ok(r.blockedLive.lower === 1, 'blockedLive.lower ' + r.blockedLive.lower);
});

case_('dup line for t before its q_at blocks (no gap)', () => {
  const r = analyze(build(turn(1, 'hard'), turn(2, 'hard'), dupLine(3, Q(3) - 3000), turn(3, 'live')));
  expectBlocked(r, [1, 3]);
  for (const rd of both) ok(first(r, 3, rd) === 'prev-undispatched-late', rd + ' first=' + first(r, 3, rd));
});

case_('dup line for t AFTER its q_at is not prev-undispatched-late', () => {
  const r = analyze(build(turn(1, 'hard'), turn(2, 'hard'), turn(3, 'hard'), dupLine(3, Q(3) + 3000, 20, 'hard'), turn(4, 'live')));
  expectBlocked(r, [1]);
});

case_('negative live_first_ms at row 3 blocks (lower bound, prev-undispatched-late)', () => {
  const r = analyze(build(turn(1, 'hard'), turn(2, 'hard', { firstMs: -400 }), turn(3, 'live')));
  expectBlocked(r, [1, 2]);
  for (const rd of both) ok(first(r, 2, rd) === 'prev-undispatched-late', rd + ' first=' + first(r, 2, rd));
  ok(r.lateLower === 1, 'lateLower ' + r.lateLower);
  ok(r.notVisible === 1, 'notVisible (row-5 turns) ' + r.notVisible);
});

case_('a stray spoken unpaired line (no gap) blocks exactly the next dispatched turn', () => {
  const r = analyze(build(turn(1, 'hard'), turn(2, 'hard'), unpaired(AT(2) + 8000, 30), turn(3, 'hard'), turn(4, 'live')));
  expectBlocked(r, [1, 3]);
  for (const rd of both) ok(first(r, 3, rd) === 'stray-output', rd + ' first=' + first(r, 3, rd));
});

case_('a stray spoken dup of P* (P* hard) blocks exactly the next dispatched turn', () => {
  const r = analyze(build(turn(1, 'hard'), turn(2, 'hard'), dupLine(2, AT(2) + 9000, 20), turn(3, 'hard'), turn(4, 'live')));
  expectBlocked(r, [1, 3]);
  for (const rd of both) ok(first(r, 3, rd) === 'stray-output', rd + ' first=' + first(r, 3, rd));
});

case_('a "hard" dup of P* blocks nothing', () => {
  const r = analyze(build(turn(1, 'hard'), turn(2, 'hard'), dupLine(2, AT(2) + 9000, 1, 'hard'), turn(3, 'live')));
  expectBlocked(r, [1]);
});

case_('a router close (+ reconnect) blocks exactly the next dispatched turn', () => {
  const r = analyze(build(turn(1, 'hard'), turn(2, 'hard'), sessClose(AT(2) + 9000), sessUp(AT(2) + 10000), turn(3, 'hard'), turn(4, 'live'), noise(AT(2) + 500)));
  expectBlocked(r, [1, 3]);
  for (const rd of both) ok(first(r, 3, rd) === 'router-change', rd + ' first=' + first(r, 3, rd));
  ok(r.drillExcluded.lower === 0, 'no drill involved');
});

case_('a stale=yes close is not a router change', () => {
  const r = analyze(build(turn(1, 'hard'), turn(2, 'hard'), sessClose(AT(2) + 9000, 'yes'), turn(3, 'live')));
  expectBlocked(r, [1]);
});

case_('a drill close blocks but is excluded from the count (and reported)', () => {
  const r = analyze(build(turn(1, 'hard'), turn(2, 'hard'), drill(AT(2) + 9000), sessClose(AT(2) + 9200), sessUp(AT(2) + 10200), turn(3, 'live'), turn(4, 'hard'), turn(5, 'hard')));
  expectBlocked(r, [1, 3, 4]);   // t3 by the drill close; t4 by the cascade (t3's Live answer not shown); t5 clean
  for (const rd of both) ok(first(r, 3, rd) === 'router-change', rd + ' first=' + first(r, 3, rd));
  ok(r.blockedLive.lower === 0 && r.blockedLive.upper === 0, 'excluded count ' + JSON.stringify(r.blockedLive));
  ok(r.blockedLive.lowerAll === 1 && r.blockedLive.upperAll === 1, 'with-drill count ' + JSON.stringify(r.blockedLive));
  ok(r.drillExcluded.lower === 1, 'drillExcluded ' + JSON.stringify(r.drillExcluded));
  ok(T(r, 3).lower.drillDirect === true, 'drillDirect flag');
});

case_('a non-drill close in the same position IS counted', () => {
  const r = analyze(build(turn(1, 'hard'), turn(2, 'hard'), sessClose(AT(2) + 9200), sessUp(AT(2) + 10200), turn(3, 'live'), turn(4, 'hard')));
  ok(r.blockedLive.lower === 1 && r.drillExcluded.lower === 0, JSON.stringify(r.blockedLive) + JSON.stringify(r.drillExcluded));
});

case_('cascade: a router close then three Live answers then a hard turn', () => {
  const r = analyze(build(turn(1, 'hard'), turn(2, 'hard'), sessClose(AT(2) + 9000), sessUp(AT(2) + 10000),
    turn(3, 'live'), turn(4, 'live'), turn(5, 'live'), turn(6, 'hard'), turn(7, 'live')));
  expectBlocked(r, [1, 3, 4, 5, 6]);
  for (const rd of both) { ok(first(r, 3, rd) === 'router-change', 'first3'); ok(first(r, 4, rd) === 'prev-unshown', 'first4 ' + first(r, 4, rd)); }
  ok(r.blockedLive.lower === 3, 'blockedLive ' + JSON.stringify(r.blockedLive));
  ok(r.longestCascade.lower === 4 && r.longestCascade.upper === 4, 'longestCascade ' + JSON.stringify(r.longestCascade));
});

case_('event precedence: appended + router change -> first match is prev-appended (table order)', () => {
  const r = analyze(build(turn(1, 'hard'), turn(2, 'appended'), sessClose(AT(2) + 9000), turn(3, 'live')));
  for (const rd of both) ok(first(r, 3, rd) === 'prev-appended', rd + ' first=' + first(r, 3, rd));
  ok(T(r, 3).lower.events.includes('router-change'), 'both events recorded');
});

case_('row-2 parent with Live words blocks next (prev-unshown, both readings); 1 word only in upper', () => {
  const r = analyze(build(turn(1, 'hard'), turn(2, 'late', { words: 44 }), turn(3, 'live')));
  expectBlocked(r, [1, 3]);
  for (const rd of both) ok(first(r, 3, rd) === 'prev-unshown', rd + ' first=' + first(r, 3, rd));
  const r1 = analyze(build(turn(1, 'hard'), turn(2, 'late', { words: 1 }), turn(3, 'live')));
  expectBlocked(r1, [1], 'lower');
  expectBlocked(r1, [1, 3], 'upper');
  const r0 = analyze(build(turn(1, 'hard'), turn(2, 'norouter'), turn(3, 'live')));
  expectBlocked(r0, [1]);
});

case_('prev-pending is upper-only (P* may not have decided by t.at)', () => {
  const r = analyze(build(turn(1, 'hard'), turn(2, 'hard', { at: AT(2) }), turn(3, 'live', { at: AT(2) + 500 })));
  expectBlocked(r, [1], 'lower');
  expectBlocked(r, [1, 3], 'upper');
  ok(first(r, 3, 'upper') === 'prev-pending', 'first=' + first(r, 3, 'upper'));
});

case_('prev-open is upper-only (P* shown live, t.at before P*.q + 10000)', () => {
  const r = analyze(build(turn(1, 'hard'), turn(2, 'live'), turn(3, 'hard', { at: AT(2) + 5000 })));
  expectBlocked(r, [1], 'lower');
  expectBlocked(r, [1, 3], 'upper');
  ok(first(r, 3, 'upper') === 'prev-open', 'first=' + first(r, 3, 'upper'));
});

case_('prev-superseded: line before t.at -> both; between t.at and t.q+2000 -> upper; later with t Live -> late supersede', () => {
  const a = analyze(build(turn(1, 'hard'), turn(2, 'live', { superseded: true, lineAt: AT(2) + 5000 }), turn(3, 'hard')));
  expectBlocked(a, [1, 3]);
  for (const rd of both) ok(first(a, 3, rd) === 'prev-superseded', rd + ' first=' + first(a, 3, rd));
  const t3at = AT(2) + 20000;
  const b = analyze(build(turn(1, 'hard'), turn(2, 'live', { superseded: true, lineAt: t3at + 500 }), turn(3, 'hard')));
  expectBlocked(b, [1], 'lower'); expectBlocked(b, [1, 3], 'upper');
  const c = analyze(build(turn(1, 'hard'), turn(2, 'live', { superseded: true, lineAt: t3at + 5000 }), turn(3, 'live')));
  expectBlocked(c, [1]);
  ok(c.lateSupersedes === 1, 'lateSupersedes ' + c.lateSupersedes);
});

case_('conservative reading assigns a spoken line that fits no gap to the nearest gap (upper only)', () => {
  const r = analyze(build(turn(1, 'hard'), turn(2, 'hard'), turn(4, 'hard'), turn(5, 'hard'), unpaired(AT(5) + 8000, 30), turn(6, 'hard'), turn(7, 'hard')));
  // lower: gap t4 has no line in its window; the line sits in t6's window -> stray-output blocks t6 (both readings)
  expectBlocked(r, [1, 6], 'lower');
  expectBlocked(r, [1, 4, 6], 'upper');
  ok(first(r, 4, 'upper') === 'prev-undispatched', 'first=' + first(r, 4, 'upper'));
  ok(r.spokeFor.strict === 0 && r.spokeFor.conservative === 1, 'spokeFor ' + JSON.stringify(r.spokeFor));
});

case_('summary fields: M, undispatched, Main close cross-check, per hour', () => {
  const r = analyze(build(turn(1, 'hard'), turn(3, 'hard'), mainClose(AT(2) + 3000, 'not-a-question'), mainClose(AT(2) + 4000, 'continuation-expired'), turn(4, 'live'), noise(AT(1))));
  ok(r.M_ms === AT(4) - AT(1), 'M_ms ' + r.M_ms);
  ok(r.undispatched === 1, 'undispatched ' + r.undispatched);
  ok(r.mainCloses === 1, 'mainCloses (non continuation-expired) ' + r.mainCloses);
});

// ---- real-log calibration: the recorded known answers ----
const RUNS = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs';
const readRun = (n) => fs.readFileSync(path.join(RUNS, n, 'natively_debug.log'), 'utf8');

case_('REAL: the known appended turn (10-26 05-22 smoke, turn 22) blocks its next dispatched turn', () => {
  const r = analyze(readRun('2026-10-26T05-22-19-b1-smoke'));
  const t = T(r, 22);
  ok(t.row === 5 && t.appended === true, 'turn 22 should read as appended row 5');
  const i = r.turns.findIndex((x) => x.id === 22);
  const nx = r.turns[i + 1];
  for (const rd of both) { ok(nx[rd].blocked, rd + ' next not blocked'); ok(nx[rd].events.includes('prev-appended'), rd + ' events ' + nx[rd].events); }
});

case_('REAL: recorded counts over the 12 runs (REV3-RECHECK): 8 dup lines, 0 before q_at, 4 negative live_first_ms all rows 2-4', () => {
  const names = fs.readdirSync(RUNS).filter((n) => /^2026-10-(06T2|07T00|08T22|11T18|12|13T03|23T03|26)/.test(n));
  ok(names.length === 12, 'expected 12 runs, found ' + names.length);
  let dups = 0, dupsBefore = 0, neg = 0, negNot24 = 0;
  for (const n of names) {
    const r = analyze(readRun(n));
    dups += r.dupLines; dupsBefore += r.dupBeforeQ; neg += r.negFirstMs; negNot24 += r.negFirstMsOutsideRows24;
  }
  ok(dups === 8, 'dup lines ' + dups);
  ok(dupsBefore === 0, 'dup before q_at ' + dupsBefore);
  ok(neg === 4 && negNot24 === 0, `negative live_first_ms ${neg} (outside rows 2-4: ${negNot24})`);
});

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) { console.log('FAILED: ' + failures.join(' | ')); process.exit(1); }
