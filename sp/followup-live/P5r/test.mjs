// Known-answer calibration for the P5r counter. Usage: node test.mjs [path-to-counter-module]
// Each case builds a synthetic log with an answer decided by the spec (rev10 section 6 "P5r" + 1.3), not by the counter.
// Expectations are written in evidence-0-expectations.txt before counter.mjs existed.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { BASE, AT, Q, turn, meet, unpaired, dupLine, sessClose, sessConnect, sessUp, drill, mainClose, noise, build } from './fixtures.mjs';

const modPath = path.resolve(process.argv[2] ?? './counter.mjs');
const { analyze } = await import(pathToFileURL(modPath).href);
console.log('counter under test:', modPath);

let pass = 0, fail = 0;
const failures = [];
function ok(cond, msg) { if (!cond) throw new Error(msg); }
function T(r, id) { ok(r && r.turns, 'no result'); const t = r.turns.find((x) => x.id === id); ok(t, 'no turn record for ' + id); return t; }
function first(r, id, rd) { return T(r, id)[rd].first; }
function case_(name, fn) {
  try { fn(); pass++; console.log('  ok   ' + name); }
  catch (e) { fail++; failures.push(name); console.log('  FAIL ' + name + '  -> ' + e.message); }
}
const both = ['lower', 'upper'];
function blockedSet(r, rd) { ok(r && r.turns, 'no result'); return r.turns.filter((t) => t[rd].blocked).map((t) => t.id); }
function expectBlocked(r, ids, rd = both) {
  for (const x of [].concat(rd)) {
    const got = blockedSet(r, x);
    ok(JSON.stringify(got) === JSON.stringify(ids), `${x}: blocked ${JSON.stringify(got)} expected ${JSON.stringify(ids)}`);
  }
}
function throws(fn) { try { fn(); } catch (e) { return String(e && e.message); } return null; }
const M = meet();

// ---------- P5 cases, expectations amended (evidence-0 section A) ----------
case_('A1: a run\'s first dispatch (row 5, no other event) is not blocked and not a blocked Live answer', () => {
  const r = analyze(build(M, turn(1, 'live'), turn(2, 'hard'), turn(3, 'hard')));
  expectBlocked(r, []);
  ok(r.blockedLive.lower === 0 && r.blockedLive.upper === 0, 'blockedLive ' + JSON.stringify(r.blockedLive));
});

case_('a row-3 parent blocks nothing (t1,t2 hard; t3 live stays Live)', () => {
  const r = analyze(build(M, turn(1, 'hard'), turn(2, 'hard'), turn(3, 'live')));
  expectBlocked(r, []);
  ok(r.blockedLive.lower === 0 && r.blockedLive.upper === 0, 'blockedLive ' + JSON.stringify(r.blockedLive));
});

case_('appended P* blocks the next dispatched turn (prev-appended)', () => {
  const r = analyze(build(M, turn(1, 'hard'), turn(2, 'appended'), turn(3, 'live'), turn(4, 'hard')));
  expectBlocked(r, [3, 4]);   // t4 follows blocked-t3 whose Live answer is "not shown": cascade
  for (const rd of both) ok(first(r, 3, rd) === 'prev-appended', rd + ' first=' + first(r, 3, rd));
  ok(r.blockedLive.lower === 1 && r.blockedLive.upper === 1, 'blockedLive ' + JSON.stringify(r.blockedLive));
});

case_('appended P* -> gap with silent Live -> t blocked (finding 2)', () => {
  const r = analyze(build(M, turn(1, 'hard'), turn(2, 'appended'), turn(4, 'hard'), turn(5, 'live')));
  expectBlocked(r, [4]);
  for (const rd of both) ok(first(r, 4, rd) === 'prev-appended', rd + ' first=' + first(r, 4, rd));
  ok(T(r, 4).gap === true, 'gap flag');
  ok(r.undispatched === 1, 'undispatched ' + r.undispatched);
});

case_('gap WITH a spoken unpaired line blocks exactly the next dispatched turn', () => {
  const r = analyze(build(M, turn(1, 'hard'), turn(2, 'hard'), unpaired(AT(2) + 8000, 30), turn(4, 'hard'), turn(5, 'live')));
  expectBlocked(r, [4]);
  for (const rd of both) ok(first(r, 4, rd) === 'prev-undispatched', rd + ' first=' + first(r, 4, rd));
  ok(r.spokeFor.strict === 1 && r.spokeFor.conservative === 1, 'spokeFor ' + JSON.stringify(r.spokeFor));
});

case_('gap with only a "hard" unpaired line blocks nothing', () => {
  const r = analyze(build(M, turn(1, 'hard'), turn(2, 'hard'), unpaired(AT(2) + 8000, 1, 'hard'), turn(4, 'hard'), turn(5, 'live')));
  expectBlocked(r, []);
  ok(r.spokeFor.strict === 0 && r.spokeFor.conservative === 0, 'spokeFor ' + JSON.stringify(r.spokeFor));
});

case_('gap with no unpaired line blocks nothing', () => {
  const r = analyze(build(M, turn(1, 'hard'), turn(2, 'hard'), turn(4, 'hard'), turn(5, 'live')));
  expectBlocked(r, []);
});

case_('dup line for t before its q_at blocks (gapped t)', () => {
  const r = analyze(build(M, turn(1, 'hard'), turn(2, 'hard'), dupLine(4, Q(4) - 3000), turn(4, 'live')));
  expectBlocked(r, [4]);
  for (const rd of both) ok(first(r, 4, rd) === 'prev-undispatched-late', rd + ' first=' + first(r, 4, rd));
  ok(r.blockedLive.lower === 1, 'blockedLive.lower ' + r.blockedLive.lower);
});

case_('dup line for t before its q_at blocks (no gap)', () => {
  const r = analyze(build(M, turn(1, 'hard'), turn(2, 'hard'), dupLine(3, Q(3) - 3000), turn(3, 'live')));
  expectBlocked(r, [3]);
  for (const rd of both) ok(first(r, 3, rd) === 'prev-undispatched-late', rd + ' first=' + first(r, 3, rd));
});

case_('dup line for t AFTER its q_at is not prev-undispatched-late', () => {
  const r = analyze(build(M, turn(1, 'hard'), turn(2, 'hard'), turn(3, 'hard'), dupLine(3, Q(3) + 3000, 20, 'hard'), turn(4, 'live')));
  expectBlocked(r, []);
});

case_('negative live_first_ms at row 3 blocks (lower bound, prev-undispatched-late)', () => {
  const r = analyze(build(M, turn(1, 'hard'), turn(2, 'hard', { firstMs: -400 }), turn(3, 'live')));
  expectBlocked(r, [2]);
  for (const rd of both) ok(first(r, 2, rd) === 'prev-undispatched-late', rd + ' first=' + first(r, 2, rd));
  ok(r.lateLower === 1, 'lateLower ' + r.lateLower);
  ok(r.notVisible === 1, 'notVisible (row-5 turns) ' + r.notVisible);
});

case_('a stray spoken unpaired line (no gap) blocks exactly the next dispatched turn', () => {
  const r = analyze(build(M, turn(1, 'hard'), turn(2, 'hard'), unpaired(AT(2) + 8000, 30), turn(3, 'hard'), turn(4, 'live')));
  expectBlocked(r, [3]);
  for (const rd of both) ok(first(r, 3, rd) === 'stray-output', rd + ' first=' + first(r, 3, rd));
});

case_('a stray spoken dup of P* (P* hard) blocks exactly the next dispatched turn', () => {
  const r = analyze(build(M, turn(1, 'hard'), turn(2, 'hard'), dupLine(2, AT(2) + 9000, 20), turn(3, 'hard'), turn(4, 'live')));
  expectBlocked(r, [3]);
  for (const rd of both) ok(first(r, 3, rd) === 'stray-output', rd + ' first=' + first(r, 3, rd));
});

case_('a "hard" dup of P* blocks nothing', () => {
  const r = analyze(build(M, turn(1, 'hard'), turn(2, 'hard'), dupLine(2, AT(2) + 9000, 1, 'hard'), turn(3, 'live')));
  expectBlocked(r, []);
});

case_('a router close (+ reconnect) blocks exactly the next dispatched turn', () => {
  const r = analyze(build(M, turn(1, 'hard'), turn(2, 'hard'), sessClose(AT(2) + 9000), sessUp(AT(2) + 10000), turn(3, 'hard'), turn(4, 'live'), noise(AT(2) + 500)));
  expectBlocked(r, [3]);
  for (const rd of both) ok(first(r, 3, rd) === 'router-change', rd + ' first=' + first(r, 3, rd));
  ok(r.drillExcluded.lower === 0, 'no drill involved');
});

case_('a stale=yes close is not a router change', () => {
  const r = analyze(build(M, turn(1, 'hard'), turn(2, 'hard'), sessClose(AT(2) + 9000, 'yes'), turn(3, 'live')));
  expectBlocked(r, []);
});

case_('a drill close blocks but is excluded from the count (and reported)', () => {
  const r = analyze(build(M, turn(1, 'hard'), turn(2, 'hard'), drill(AT(2) + 9000), sessClose(AT(2) + 9200), sessUp(AT(2) + 10200), turn(3, 'live'), turn(4, 'hard'), turn(5, 'hard')));
  expectBlocked(r, [3, 4]);   // t3 by the drill close; t4 by the cascade (t3's Live answer not shown); t5 clean
  for (const rd of both) ok(first(r, 3, rd) === 'router-change', rd + ' first=' + first(r, 3, rd));
  ok(r.blockedLive.lower === 0 && r.blockedLive.upper === 0, 'excluded count ' + JSON.stringify(r.blockedLive));
  ok(r.blockedLive.lowerAll === 1 && r.blockedLive.upperAll === 1, 'with-drill count ' + JSON.stringify(r.blockedLive));
  ok(r.drillExcluded.lower === 1, 'drillExcluded ' + JSON.stringify(r.drillExcluded));
  ok(T(r, 3).lower.drillDirect === true, 'drillDirect flag');
});

case_('a non-drill close in the same position IS counted', () => {
  const r = analyze(build(M, turn(1, 'hard'), turn(2, 'hard'), sessClose(AT(2) + 9200), sessUp(AT(2) + 10200), turn(3, 'live'), turn(4, 'hard')));
  ok(r.blockedLive.lower === 1 && r.drillExcluded.lower === 0, JSON.stringify(r.blockedLive) + JSON.stringify(r.drillExcluded));
});

case_('cascade: a router close then three Live answers then a hard turn', () => {
  const r = analyze(build(M, turn(1, 'hard'), turn(2, 'hard'), sessClose(AT(2) + 9000), sessUp(AT(2) + 10000),
    turn(3, 'live'), turn(4, 'live'), turn(5, 'live'), turn(6, 'hard'), turn(7, 'live')));
  expectBlocked(r, [3, 4, 5, 6]);
  for (const rd of both) { ok(first(r, 3, rd) === 'router-change', 'first3'); ok(first(r, 4, rd) === 'prev-unshown', 'first4 ' + first(r, 4, rd)); }
  ok(r.blockedLive.lower === 3, 'blockedLive ' + JSON.stringify(r.blockedLive));
  ok(r.longestCascade.lower === 4 && r.longestCascade.upper === 4, 'longestCascade ' + JSON.stringify(r.longestCascade));
});

case_('event precedence: appended + router change -> first match is prev-appended (table order)', () => {
  const r = analyze(build(M, turn(1, 'hard'), turn(2, 'appended'), sessClose(AT(2) + 9000), turn(3, 'live')));
  for (const rd of both) ok(first(r, 3, rd) === 'prev-appended', rd + ' first=' + first(r, 3, rd));
  ok(T(r, 3).lower.events.includes('router-change'), 'both events recorded');
});

case_('row-2 parent with Live words blocks next (prev-unshown, both readings); 1 word only in upper', () => {
  const r = analyze(build(M, turn(1, 'hard'), turn(2, 'late', { words: 44 }), turn(3, 'live')));
  expectBlocked(r, [3]);
  for (const rd of both) ok(first(r, 3, rd) === 'prev-unshown', rd + ' first=' + first(r, 3, rd));
  const r1 = analyze(build(M, turn(1, 'hard'), turn(2, 'late', { words: 1 }), turn(3, 'live')));
  expectBlocked(r1, [], 'lower');
  expectBlocked(r1, [3], 'upper');
  const r0 = analyze(build(M, turn(1, 'hard'), turn(2, 'norouter'), turn(3, 'live')));
  expectBlocked(r0, []);
});

case_('prev-pending is upper-only (P* may not have decided by t.at)', () => {
  const r = analyze(build(M, turn(1, 'hard'), turn(2, 'hard', { at: AT(2) }), turn(3, 'live', { at: AT(2) + 500 })));
  expectBlocked(r, [], 'lower');
  expectBlocked(r, [3], 'upper');
  ok(first(r, 3, 'upper') === 'prev-pending', 'first=' + first(r, 3, 'upper'));
});

case_('prev-open is upper-only (P* shown live, t.at before P*.q + 10000)', () => {
  const r = analyze(build(M, turn(1, 'hard'), turn(2, 'live'), turn(3, 'hard', { at: AT(2) + 5000 })));
  expectBlocked(r, [], 'lower');
  expectBlocked(r, [3], 'upper');
  ok(first(r, 3, 'upper') === 'prev-open', 'first=' + first(r, 3, 'upper'));
});

case_('prev-superseded: line before t.at -> both; between t.at and t.q+2000 -> upper; later with t Live -> late supersede', () => {
  const a = analyze(build(M, turn(1, 'hard'), turn(2, 'live', { superseded: true, lineAt: AT(2) + 5000 }), turn(3, 'hard')));
  expectBlocked(a, [3]);
  for (const rd of both) ok(first(a, 3, rd) === 'prev-superseded', rd + ' first=' + first(a, 3, rd));
  const t3at = AT(2) + 20000;
  const b = analyze(build(M, turn(1, 'hard'), turn(2, 'live', { superseded: true, lineAt: t3at + 500 }), turn(3, 'hard')));
  expectBlocked(b, [], 'lower'); expectBlocked(b, [3], 'upper');
  const c = analyze(build(M, turn(1, 'hard'), turn(2, 'live', { superseded: true, lineAt: t3at + 5000 }), turn(3, 'live')));
  expectBlocked(c, []);
  ok(c.lateSupersedes === 1, 'lateSupersedes ' + c.lateSupersedes);
});

case_('conservative reading assigns a spoken line that fits no gap to the nearest gap (upper only)', () => {
  const r = analyze(build(M, turn(1, 'hard'), turn(2, 'hard'), turn(4, 'hard'), turn(5, 'hard'), unpaired(AT(5) + 8000, 30), turn(6, 'hard'), turn(7, 'hard')));
  // lower: gap t4 has no line in its window; the line sits in t6's window -> stray-output blocks t6 (both readings)
  expectBlocked(r, [6], 'lower');
  expectBlocked(r, [4, 6], 'upper');
  ok(first(r, 4, 'upper') === 'prev-undispatched', 'first=' + first(r, 4, 'upper'));
  ok(r.spokeFor.strict === 0 && r.spokeFor.conservative === 1, 'spokeFor ' + JSON.stringify(r.spokeFor));
});

case_('summary fields: M, undispatched, Main close cross-check, per hour', () => {
  const r = analyze(build(M, turn(1, 'hard'), turn(3, 'hard'), mainClose(AT(2) + 3000, 'not-a-question'), mainClose(AT(2) + 4000, 'continuation-expired'), turn(4, 'live'), noise(AT(1))));
  ok(r.M_ms === AT(4) - AT(1), 'M_ms ' + r.M_ms);
  ok(r.undispatched === 1, 'undispatched ' + r.undispatched);
  ok(r.mainCloses === 1, 'mainCloses (non continuation-expired) ' + r.mainCloses);
});

// ---------- (a) meeting-first ----------
case_('A2: two meetings in one log: meeting 2\'s first dispatch ignores an appended parent and router events', () => {
  const M2 = meet(AT(2) + 5000);
  const r = analyze(build(M, turn(1, 'hard'), turn(2, 'appended'), M2, sessClose(AT(2) + 6000), sessConnect(AT(2) + 7000), sessUp(AT(2) + 8000), turn(3, 'live')));
  expectBlocked(r, []);
  ok(r.blockedLive.lower === 0 && r.blockedLive.upper === 0, 'blockedLive ' + JSON.stringify(r.blockedLive));
  ok(r.meetings === 2, 'meetings ' + r.meetings);
});

case_('A3: meeting-first with a spoken unpaired line between Starting Meeting and it -> blocked, prev-unshown NOT used: prev-undispatched', () => {
  const r = analyze(build(M, unpaired(BASE + 8000, 30), turn(1, 'live')));
  expectBlocked(r, [1]);
  for (const rd of both) ok(first(r, 1, rd) === 'prev-undispatched', rd + ' first=' + first(r, 1, rd));
  ok(r.blockedLive.lower === 1 && r.blockedLive.upper === 1, 'blockedLive ' + JSON.stringify(r.blockedLive));
});

case_('A3b: ... with only a "hard" unpaired line there -> not blocked; a spoken line BEFORE the meeting line -> not blocked', () => {
  const r = analyze(build(M, unpaired(BASE + 8000, 1, 'hard'), turn(1, 'live')));
  expectBlocked(r, []);
  const r2 = analyze(build(unpaired(BASE - 5000, 30), M, turn(1, 'live')));
  expectBlocked(r2, []);
});

case_('A4: meeting-first with its own dup line before its q_at -> blocked, prev-undispatched-late', () => {
  const r = analyze(build(M, dupLine(1, Q(1) - 3000), turn(1, 'live')));
  expectBlocked(r, [1]);
  for (const rd of both) ok(first(r, 1, rd) === 'prev-undispatched-late', rd + ' first=' + first(r, 1, rd));
});

case_('A5: the second dispatch of a meeting, P* = the meeting-first turn at row 4 with live_words=20 -> blocked, prev-unshown', () => {
  const r = analyze(build(M, turn(1, 'row4', { words: 20 }), turn(2, 'live')));
  expectBlocked(r, [2]);
  for (const rd of both) ok(first(r, 2, rd) === 'prev-unshown', rd + ' first=' + first(r, 2, rd));
});

case_('A6: a log with no Starting Meeting line -> the counter errors naming the run, no count', () => {
  const m = throws(() => analyze(build(turn(1, 'live'), turn(2, 'hard')), { name: 'RUN-A6-X' }));
  ok(m !== null, 'no error thrown');
  ok(m.includes('RUN-A6-X'), 'error does not name the run: ' + m);
});

case_('A6b: a Starting Meeting line only AFTER the first dispatch -> error naming the run', () => {
  const m = throws(() => analyze(build(turn(1, 'live'), meet(AT(1) + 5000), turn(2, 'hard')), { name: 'RUN-A6-Y' }));
  ok(m !== null, 'no error thrown');
  ok(m.includes('RUN-A6-Y'), 'error does not name the run: ' + m);
});

// ---------- (b) answered ----------
case_('B1: P* row 4, live_words=7 -> lower not blocked, upper blocked; 8 -> both', () => {
  const r7 = analyze(build(M, turn(1, 'hard'), turn(2, 'row4', { words: 7 }), turn(3, 'live')));
  expectBlocked(r7, [], 'lower'); expectBlocked(r7, [3], 'upper');
  ok(first(r7, 3, 'upper') === 'prev-unshown', 'first=' + first(r7, 3, 'upper'));
  const r8 = analyze(build(M, turn(1, 'hard'), turn(2, 'row4', { words: 8 }), turn(3, 'live')));
  expectBlocked(r8, [3]);
  for (const rd of both) ok(first(r8, 3, rd) === 'prev-unshown', rd + ' first=' + first(r8, 3, rd));
});

case_('B2: P* row 2 (late), 7 -> upper only; 8 -> both', () => {
  const r7 = analyze(build(M, turn(1, 'hard'), turn(2, 'late', { words: 7 }), turn(3, 'live')));
  expectBlocked(r7, [], 'lower'); expectBlocked(r7, [3], 'upper');
  const r8 = analyze(build(M, turn(1, 'hard'), turn(2, 'late', { words: 8 }), turn(3, 'live')));
  expectBlocked(r8, [3]);
});

case_('B3 (i): a dup of P* (route=invalid), P* row 3: 7 words and 8 words both block via stray-output', () => {
  for (const w of [7, 8]) {
    const r = analyze(build(M, turn(1, 'hard'), turn(2, 'hard'), dupLine(2, AT(2) + 9000, w, 'invalid'), turn(3, 'live')));
    expectBlocked(r, [3]);
    for (const rd of both) ok(first(r, 3, rd) === 'stray-output', `${w}w ${rd} first=${first(r, 3, rd)}`);
  }
});

case_('B3 (ii): P* row 4 with live_words=5 (upper only) + a 7-word dup -> blocked both via prev-unshown', () => {
  const c = analyze(build(M, turn(1, 'hard'), turn(2, 'row4', { words: 5 }), turn(3, 'live')));
  expectBlocked(c, [], 'lower'); expectBlocked(c, [3], 'upper');
  const r = analyze(build(M, turn(1, 'hard'), turn(2, 'row4', { words: 5 }), dupLine(2, AT(2) + 9000, 7, 'invalid'), turn(3, 'live')));
  expectBlocked(r, [3]);
  for (const rd of both) ok(first(r, 3, rd) === 'prev-unshown', rd + ' first=' + first(r, 3, rd));
});

case_('B4: cascade: a blocked row-5 turn with logged live_words 6 (appended too-short) does not block the next; 12 does; boundary 7 no, 8 yes', () => {
  const mk = (w) => analyze(build(M, turn(1, 'hard'), turn(2, 'hard'), sessClose(AT(2) + 9000), sessUp(AT(2) + 10000),
    turn(3, 'appended', { words: w, reason: 'too-short' }), turn(4, 'live')));
  for (const w of [6, 7]) { const r = mk(w); expectBlocked(r, [3]); }
  for (const w of [8, 12]) {
    const r = mk(w); expectBlocked(r, [3, 4]);
    for (const rd of both) ok(first(r, 4, rd) === 'prev-unshown', `${w}w ${rd} first=${first(r, 4, rd)}`);
  }
});

case_('B5: (b) is scoped: 3-word spoken unpaired in a gap blocks; 3-word dup of P* (row 3) blocks; 3-word dup of another turn before the meeting-first dispatch blocks', () => {
  const r = analyze(build(M, turn(1, 'hard'), turn(2, 'hard'), unpaired(AT(2) + 8000, 3, 'invalid'), turn(4, 'hard'), turn(5, 'live')));
  expectBlocked(r, [4]);
  for (const rd of both) ok(first(r, 4, rd) === 'prev-undispatched', rd + ' first=' + first(r, 4, rd));
  ok(r.spokeFor.strict === 1, 'spokeFor ' + JSON.stringify(r.spokeFor));
  const r2 = analyze(build(M, turn(1, 'hard'), turn(2, 'hard'), dupLine(2, AT(2) + 9000, 3, 'invalid'), turn(3, 'live')));
  expectBlocked(r2, [3]);
  for (const rd of both) ok(first(r2, 3, rd) === 'stray-output', rd + ' first=' + first(r2, 3, rd));
  const r3 = analyze(build(M, dupLine(99, BASE + 8000, 3, 'invalid'), turn(1, 'live')));
  expectBlocked(r3, [1]);
  for (const rd of both) ok(first(r3, 1, rd) === 'stray-output', rd + ' first=' + first(r3, 1, rd));
  const r4 = analyze(build(M, unpaired(BASE + 8000, 3, 'invalid'), turn(1, 'live')));
  expectBlocked(r4, [1]);
});

case_('C1: a simulated row-6 parent logged at row 3 (hard blocked by a router close) is not answered', () => {
  const r = analyze(build(M, turn(1, 'hard'), turn(2, 'hard'), sessClose(AT(2) + 9000), sessUp(AT(2) + 10000), turn(3, 'hard'), turn(4, 'live')));
  expectBlocked(r, [3]);
});

case_('C2: a simulated row-6 parent logged at row 4 with live_words 7 -> upper only; 8 -> both', () => {
  const mk = (w) => analyze(build(M, turn(1, 'hard'), turn(2, 'hard'), sessClose(AT(2) + 9000), sessUp(AT(2) + 10000), turn(3, 'row4', { words: w }), turn(4, 'live')));
  const r7 = mk(7); expectBlocked(r7, [3], 'lower'); expectBlocked(r7, [3, 4], 'upper');
  const r8 = mk(8); expectBlocked(r8, [3, 4]);
});

case_('C3: a simulated row-6 parent logged at row 1 (router-down, no words) is not answered', () => {
  const r = analyze(build(M, turn(1, 'hard'), turn(2, 'hard'), sessClose(AT(2) + 9000), sessUp(AT(2) + 10000), turn(3, 'routerdown'), turn(4, 'live')));
  expectBlocked(r, [3]);
});

case_('C4: an unpaired line AFTER the meeting-first dispatch does not block it, but blocks the next turn (stray-output)', () => {
  const r = analyze(build(M, turn(1, 'hard'), unpaired(AT(1) + 8000, 30), turn(2, 'live')));
  expectBlocked(r, [2]);
  for (const rd of both) ok(first(r, 2, rd) === 'stray-output', rd + ' first=' + first(r, 2, rd));
});

// ---------- real-log calibration ----------
const RUNS = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs';
const readRun = (n) => fs.readFileSync(path.join(RUNS, n, 'natively_debug.log'), 'utf8');
const runNames = () => fs.readdirSync(RUNS).filter((n) => /^2026-10-(06T2|07T00|08T22|11T18|12|13T03|23T03|26)/.test(n)).sort();

case_('REAL: the known appended turn (10-26 05-22 smoke, turn 22) blocks its next dispatched turn', () => {
  const r = analyze(readRun('2026-10-26T05-22-19-b1-smoke'), { name: 'known-appended' });
  const t = T(r, 22);
  ok(t.row === 5 && t.appended === true, 'turn 22 should read as appended row 5');
  const i = r.turns.findIndex((x) => x.id === 22);
  const nx = r.turns[i + 1];
  for (const rd of both) { ok(nx[rd].blocked, rd + ' next not blocked'); ok(nx[rd].events.includes('prev-appended'), rd + ' events ' + nx[rd].events); }
});

case_('REAL: recorded counts over the 12 runs (REV3-RECHECK): 8 dup lines, 0 before q_at, 4 negative live_first_ms all rows 2-4', () => {
  const names = runNames();
  ok(names.length === 12, 'expected 12 runs, found ' + names.length);
  let dups = 0, dupsBefore = 0, neg = 0, negNot24 = 0;
  for (const n of names) {
    const r = analyze(readRun(n), { name: n });
    dups += r.dupLines; dupsBefore += r.dupBeforeQ; neg += r.negFirstMs; negNot24 += r.negFirstMsOutsideRows24;
  }
  ok(dups === 8, 'dup lines ' + dups);
  ok(dupsBefore === 0, 'dup before q_at ' + dupsBefore);
  ok(neg === 4 && negNot24 === 0, `negative live_first_ms ${neg} (outside rows 2-4: ${negNot24})`);
});

case_('REAL structure (C5): each of the 12 runs: exactly 1 Starting Meeting line before its first dispatch; connect - reconnect attempt = 1; meeting-first = turn 1, not blocked by (a)', () => {
  for (const n of runNames()) {
    const txt = readRun(n);
    const nMeet = (txt.match(/\[Main\] Starting Meeting\.\.\./g) || []).length;
    const conn = (txt.match(/\[Router\] session connect/g) || []).length;
    const rec = (txt.match(/session reconnect attempt/g) || []).length;
    ok(nMeet === 1, `${n}: Starting Meeting lines ${nMeet}`);
    ok(conn - rec === 1, `${n}: connect-reconnect ${conn - rec}`);
    const r = analyze(txt, { name: n });
    ok(r.meetings === 1, `${n}: counter meetings ${r.meetings}`);
    ok(r.turns[0].id === 1, `${n}: first turn id ${r.turns[0].id}`);
    for (const rd of both) ok(!r.turns[0][rd].events.includes('prev-missing'), `${n}: ${rd} first dispatch prev-missing`);
  }
});

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) { console.log('FAILED: ' + failures.join(' | ')); process.exit(1); }
