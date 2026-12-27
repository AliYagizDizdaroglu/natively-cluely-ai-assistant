// lv-1205 extractor tests: PREREG.frozen.md sections 3 and 5 on synthetic event logs. Written BEFORE lib/extract.mjs (watch them fail first).
import test from 'node:test';
import assert from 'node:assert/strict';
import { extractItem, extractRun, words } from '../lib/extract.mjs';

const W = (n, w = 'word') => Array(n).fill(w).join(' ');
// build one item's events: clip from t=0 to t=end; `outs` = [{at (ms since clipEnd, may be negative), text, end?: 'turnComplete'|'interrupted'|null}]
function itemEvents(id, outs, { clipEnd = 5000, noOutput = false, cap = false } = {}) {
  const e = [{ t: 0, item: id, sinceClipEnd: null, kind: 'clipStart' }];
  e.push({ t: clipEnd, item: id, sinceClipEnd: 0, kind: 'clipEnd' });
  for (const o of outs) {
    const t = clipEnd + o.at, pre = o.at < 0;
    for (const [i, ch] of (o.chunks ?? [o.text]).entries()) e.push({ t: t + i, item: id, sinceClipEnd: pre ? null : o.at + i, kind: 'outputTx', text: ch });
    if (o.end !== null) e.push({ t: t + 100, item: id, sinceClipEnd: pre ? null : o.at + 100, kind: o.end ?? 'turnComplete' });
  }
  if (noOutput) e.push({ t: clipEnd + 60000, item: id, sinceClipEnd: 60000, kind: 'noOutput' });
  if (cap) e.push({ t: clipEnd + 150000, item: id, sinceClipEnd: 150000, kind: 'cap' });
  e.push({ t: clipEnd + 9000, item: id, sinceClipEnd: 9000, kind: 'itemDone' });
  return e;
}
const ID = (c) => c.join('').trim();
const ex = (events, o = {}) => extractItem(events, { filter: ID, ...o });

test('a plain answer: played, ttft = first text after clip end, answer text, status answered', async () => {
  const r = await ex(itemEvents('A', [{ at: 1200, text: W(30) }]));
  assert.equal(r.played, true); assert.equal(r.status, 'answered'); assert.equal(r.ttftMs, 1200);
  assert.equal(words(r.answer), 30); assert.equal(r.holding.length, 0); assert.equal(r.premature.length, 0); assert.equal(r.systemError, false);
});

test('not played (no clipEnd event): status notPlayed', async () => {
  const r = await ex([{ t: 0, item: 'A', sinceClipEnd: null, kind: 'clipStart' }]);
  assert.equal(r.played, false); assert.equal(r.status, 'notPlayed');
});

test('a holding line (< 25 words) before the answer is logged and dropped; the answer is the first >= 25-word turn', async () => {
  const r = await ex(itemEvents('A', [{ at: 800, text: 'Let me think about that.' }, { at: 3000, text: W(40) }]));
  assert.equal(r.status, 'answered'); assert.equal(r.holding.length, 1); assert.equal(r.holding[0].text, 'Let me think about that.');
  assert.equal(r.ttftMs, 3000); assert.equal(words(r.answer), 40);
});

test('later turns after the answer are part of the answer, joined with a space (et10 rule)', async () => {
  const r = await ex(itemEvents('A', [{ at: 1000, text: W(30) }, { at: 5000, text: 'tail words here' }]));
  assert.equal(words(r.answer), 33); assert.match(r.answer, /word tail/);
});

test('premature: a turn that STARTS before the clip ends is never the answer; the answer is the next >= 25-word turn after the end', async () => {
  const r = await ex(itemEvents('A', [{ at: -2000, text: W(40, 'early') }, { at: 1500, text: W(35, 'late') }]));
  assert.equal(r.status, 'answered'); assert.equal(r.premature.length, 1); assert.match(r.answer, /late/); assert.doesNotMatch(r.answer, /early/);
  assert.equal(r.ttftMs, 1500);
});

test('premature only (the only substantive turn started before the clip ended): a hole', async () => {
  const r = await ex(itemEvents('A', [{ at: -2000, text: W(40, 'early') }]));
  assert.equal(r.status, 'premature'); assert.equal(r.answer, '');
});

test('premature substantive turn + a short post-end turn: still a hole (the short line is not promoted to the answer)', async () => {
  const r = await ex(itemEvents('A', [{ at: -2000, text: W(40, 'early') }, { at: 2000, text: 'Sure.' }]));
  assert.equal(r.status, 'premature');
});

test('a premature turn that continues past the clip end stays one premature turn', async () => {
  // starts 1 s before the end (no turnComplete), keeps streaming after the end
  const e = itemEvents('A', [{ at: -1000, chunks: [W(20, 'a'), W(20, 'b')], end: null }]);
  e.push({ t: 5000 + 500, item: 'A', sinceClipEnd: 500, kind: 'turnComplete' });
  const r = await ex(e);
  assert.equal(r.status, 'premature');
});

test('no turn >= 25 words and no premature substantive turn: the last post-end turn is the answer (et10), flagged short', async () => {
  const r = await ex(itemEvents('A', [{ at: 900, text: W(10) }]));
  assert.equal(r.status, 'answered'); assert.equal(r.short, true); assert.equal(words(r.answer), 10);
});

test('a system-error apology is extracted but is a hole (status apology), even when short', async () => {
  const r = await ex(itemEvents('A', [{ at: 900, text: 'I am sorry, there was a system error.' }]));
  assert.equal(r.systemError, true); assert.equal(r.status, 'apology');
  // an apology that is >= 25 words is the answer turn and is still a hole
  const r2 = await ex(itemEvents('A', [{ at: 900, text: `A system error occurred ${W(30)}` }]));
  assert.equal(r2.status, 'apology');
});

test('no output at all (silence): status noAnswer, not a hole of another kind; cap too', async () => {
  const r = await ex(itemEvents('A', [], { noOutput: true }));
  assert.equal(r.status, 'noAnswer'); assert.equal(r.noOutput, true);
  const c = await ex(itemEvents('A', [], { cap: true }));
  assert.equal(c.status, 'noAnswer'); assert.equal(c.cap, true);
});

test('the app filter runs on the answer; an answer the filter empties is a hole (status empty)', async () => {
  const f = async (chunks) => chunks.join('').toUpperCase().trim();
  const r = await extractItem(itemEvents('A', [{ at: 1000, text: W(30, 'abc') }]), { filter: f });
  assert.match(r.answer, /^ABC/);
  const none = await extractItem(itemEvents('A', [{ at: 1000, text: W(30, 'abc') }]), { filter: async () => '   ' });
  assert.equal(none.status, 'empty'); assert.equal(none.answer, '');
});

test('the interrupted turn end closes a turn like turnComplete', async () => {
  const r = await ex(itemEvents('A', [{ at: 500, text: W(5), end: 'interrupted' }, { at: 2500, text: W(30) }]));
  assert.equal(r.status, 'answered'); assert.equal(r.holding.length, 1);
});

// ---- extractRun: sessions, retries, reliability ----
const closeEv = (t, code, item = null) => ({ t, item, sinceClipEnd: null, kind: 'close', code });
function runOf({ chains, perItem, sessions, extra = [] }) {
  const events = [];
  for (const [id, outs, o] of perItem) events.push(...itemEvents(id, outs, o));
  return { events: [...events, ...extra], sessions, chains };
}
const S = (chain, attempt, o = {}) => ({ chain, attempt, abnormal: false, complete: true, closed: { code: 1000 }, ...o });

test('extractRun: answered/holes by status, holding lines, premature, apologies, silence are counted; unscored played items are not', async () => {
  const run = runOf({
    chains: [{ chain: 'C1', items: ['P', 'A'], scored: ['A'] }, { chain: 'C2', items: ['B', 'C', 'D', 'E'], scored: ['B', 'C', 'D', 'E'] }],
    perItem: [
      ['P', [{ at: 1000, text: W(30) }]],
      ['A', [{ at: 500, text: 'Hmm, one moment.' }, { at: 2500, text: W(30) }]],
      ['B', [{ at: 1000, text: 'I am sorry, a system error happened.' }]],
      ['C', [], { noOutput: true }],
      ['D', [{ at: -1500, text: W(30, 'early') }, { at: 2000, text: W(30) }]],
      ['E', [{ at: 1000, text: W(30) }]],
    ],
    sessions: [S('C1', 1), S('C2', 1)],
  });
  const r = await extractRun(run, { filter: ID, noAudio: [] });
  assert.deepEqual(Object.keys(r.items).sort(), ['A', 'B', 'C', 'D', 'E', 'P']);
  const rel = r.reliability;
  assert.equal(rel.scored, 5); assert.equal(rel.answered, 3);          // A, D (answered after the premature turn), E
  assert.equal(rel.holes, 2); assert.deepEqual(rel.holeIds.sort(), ['B', 'C']);
  assert.equal(rel.apologies, 1); assert.equal(rel.silence, 1); assert.equal(rel.holdingLines, 1); assert.equal(rel.prematureItems, 1);
  assert.equal(rel.closes1011, 0); assert.equal(rel.retriesUsed, 0);
  assert.equal(r.items.P.status, 'answered');       // played but unscored: extracted, not counted
});

test('extractRun: a 1011 close then a retry: only the retry counts; the 1011 is still counted', async () => {
  const failed = [{ t: 100, item: 'A~a1', sinceClipEnd: null, kind: 'clipStart' }, closeEv(900, 1011, 'A~a1')];
  const run = runOf({
    chains: [{ chain: 'C1', items: ['A'], scored: ['A'] }],
    perItem: [['A', [{ at: 1000, text: W(30) }]]],
    sessions: [S('C1', 1, { abnormal: true, complete: false, closed: { code: 1011 } }), S('C1', 2)],
    extra: failed,
  });
  const r = await extractRun(run, { filter: ID, noAudio: [] });
  assert.equal(r.items.A.status, 'answered'); assert.equal(r.reliability.closes1011, 1); assert.equal(r.reliability.retriesUsed, 1); assert.equal(r.reliability.holes, 0);
});

test('extractRun: a chain that fails twice: every scored item in it is a LIVE hole (chainFailed), even one with an answer', async () => {
  const run = runOf({
    chains: [{ chain: 'C1', items: ['A', 'B'], scored: ['A', 'B'] }],
    perItem: [['A', [{ at: 1000, text: W(30) }]]],
    sessions: [S('C1', 1, { abnormal: true, complete: false, closed: { code: 1011 } }), S('C1', 2, { abnormal: true, complete: false, closed: { code: 1011 } })],
    extra: [closeEv(100, 1011), closeEv(200, 1011)],
  });
  const r = await extractRun(run, { filter: ID, noAudio: [] });
  assert.equal(r.items.A.status, 'chainFailed'); assert.equal(r.items.B.status, 'chainFailed');
  assert.equal(r.reliability.holes, 2); assert.equal(r.reliability.closes1011, 2); assert.equal(r.reliability.retriesUsed, 1);
});

test('extractRun: other abnormal closes (code != 1000 and != 1011) are counted separately', async () => {
  const run = runOf({
    chains: [{ chain: 'C1', items: ['A'], scored: ['A'] }],
    perItem: [['A', [{ at: 1000, text: W(30) }]]],
    sessions: [S('C1', 1)],
    extra: [closeEv(50, 1006), closeEv(60, 1000), closeEv(70, 1011)],
  });
  const r = await extractRun(run, { filter: ID, noAudio: [] });
  assert.equal(r.reliability.closes1011, 1); assert.equal(r.reliability.otherAbnormal, 1);
});

test('extractRun: no-audio items are excluded from the counts (scored, answered, holes)', async () => {
  const run = runOf({
    chains: [{ chain: 'C1', items: ['A', 'B'], scored: ['A', 'B'] }],
    perItem: [['A', [{ at: 1000, text: W(30) }]], ['B', [], { noOutput: true }]],
    sessions: [S('C1', 1)],
  });
  const r = await extractRun(run, { filter: ID, noAudio: ['B'] });
  assert.equal(r.reliability.scored, 1); assert.equal(r.reliability.holes, 0);
});

test('extractRun: a scored item the run never played (chain missing) is a hole notRun', async () => {
  const run = runOf({ chains: [{ chain: 'C1', items: ['A'], scored: ['A'] }], perItem: [], sessions: [] });
  const r = await extractRun(run, { filter: ID, noAudio: [] });
  assert.equal(r.items.A.status, 'notRun'); assert.equal(r.reliability.holes, 1);
});

test('timings: ttft and last word of the answer; first-word report values', async () => {
  const r = await ex(itemEvents('A', [{ at: 1500, text: W(30) }]));
  assert.equal(r.ttftMs, 1500); assert.ok(r.lastWordMs >= 1500);
});
