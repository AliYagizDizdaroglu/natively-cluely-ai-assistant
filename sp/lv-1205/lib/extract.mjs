// lv-1205 extractor: PREREG.frozen.md sections 3 and 5. Adapted from et10/et-extract.mjs (original untouched), with the r2 rules:
//  - a turn that STARTS before the clip ends is "premature" and is never the answer;
//  - the answer is the first post-end turn of >= ANSWER_WORDS words or a system-error message; turns before it are holding lines;
//  - no such turn: the last post-end turn is the answer (et10), UNLESS a premature turn was substantive (>= ANSWER_WORDS words): then a hole;
//  - an extracted system-error apology is a hole, not graded;
//  - a chain that fails twice (both attempts abnormal and incomplete): every scored item in it is a LIVE hole.
// Input events carry `text` on outputTx / inputTx events (the real runner writes them; the console never prints them).
export const ANSWER_WORDS = 25;
export const words = (s) => String(s).trim().split(/\s+/).filter(Boolean).length;
export const isError = (s) => /system error/i.test(s);

// events: every event labelled with this item id (arrival order). filter(chunks) -> string is the app's filter chain (async).
export async function extractItem(events, { filter = async (c) => c.join('').trim(), answerWords = ANSWER_WORDS } = {}) {
  const ce = events.find((e) => e.kind === 'clipEnd');
  if (!ce) return { played: false, status: 'notPlayed', answer: '' };
  const turns = [];
  let cur = null;
  for (const e of events) {
    if (e.kind === 'outputTx') {
      if (!cur) cur = { atMs: e.t - ce.t, premature: e.t < ce.t || e.sinceClipEnd == null, chunks: [], endMs: null };
      cur.chunks.push(e.text ?? ''); cur.endMs = e.t - ce.t;
    }
    if ((e.kind === 'turnComplete' || e.kind === 'interrupted') && cur) { cur.how = e.kind; turns.push(cur); cur = null; }
  }
  if (cur) { cur.how = 'open'; turns.push(cur); }
  for (const t of turns) { t.text = t.chunks.join(''); t.words = words(t.text); }
  const substantive = (t) => t.words >= answerWords || isError(t.text);
  const after = turns.filter((t) => !t.premature);
  const premature = turns.filter((t) => t.premature);
  let first = after.findIndex(substantive);
  let short = false;
  if (first < 0 && after.length && !premature.some(substantive)) { first = after.length - 1; short = true; }   // et10: the last turn is the answer
  const holding = first < 0 ? [] : after.slice(0, first);
  const answerTurns = first < 0 ? [] : after.slice(first);
  const chunks = answerTurns.flatMap((t, i) => (i === 0 ? t.chunks : [' ', ...t.chunks]));
  const raw = chunks.join('').trim();
  const systemError = answerTurns.some((t) => isError(t.text));
  const noOutput = events.some((e) => e.kind === 'noOutput'), cap = events.some((e) => e.kind === 'cap');
  const answer = raw && !systemError ? await filter(chunks) : '';
  let status;
  if (answerTurns.length === 0) status = premature.some(substantive) ? 'premature' : 'noAnswer';
  else if (systemError) status = 'apology';
  else if (!raw || !answer.trim()) status = 'empty';
  else status = 'answered';
  return {
    played: true, status, short: short && status === 'answered',
    heard: events.filter((e) => e.kind === 'inputTx').map((e) => e.text ?? '').join('').trim(),
    premature: premature.map((t) => t.text), holding: holding.map((t) => ({ atMs: t.atMs, text: t.text.trim() })),
    ttftMs: answerTurns[0]?.atMs ?? null, lastWordMs: answerTurns.length ? answerTurns.at(-1).endMs : null,
    systemError, noOutput, cap, rawAnswer: raw, answer: status === 'answered' ? answer.trim() : '',
    words: status === 'answered' ? words(answer) : 0,
    turns: turns.map((t) => ({ atMs: t.atMs, endMs: t.endMs, words: t.words, how: t.how, premature: t.premature })),
  };
}

// run: { events, sessions: [{chain, attempt, abnormal, complete, closed}], chains: [{chain, items: [played ids], scored: [scored ids]}] }
// -> { items: {id: extractItem result + status override}, reliability }
export async function extractRun(run, { filter, noAudio = [] } = {}) {
  const NA = new Set(noAudio);
  const byItem = new Map();
  for (const e of run.events) if (e.item) { if (!byItem.has(e.item)) byItem.set(e.item, []); byItem.get(e.item).push(e); }
  const items = {};
  const rel = { scored: 0, answered: 0, holes: 0, holeIds: [], holeReasons: {}, closes1011: 0, otherAbnormal: 0, silence: 0, holdingLines: 0, holdingItems: 0, apologies: 0, prematureItems: 0, prematureTurns: 0, retriesUsed: 0, chainsFailedTwice: 0, shortAnswers: 0 };
  for (const c of run.chains) {
    const ss = run.sessions.filter((s) => s.chain === c.chain);
    if (ss.some((s) => s.attempt === 2)) rel.retriesUsed++;
    const last = ss.length ? ss.reduce((a, b) => (b.attempt > a.attempt ? b : a)) : null;
    const failedTwice = !!last && last.attempt >= 2 && last.abnormal && !last.complete;
    if (failedTwice) rel.chainsFailedTwice++;
    for (const id of c.items) {
      const r = await extractItem(byItem.get(id) ?? [], { filter });
      if (!last) r.status = c.scored.includes(id) ? 'notRun' : r.status;
      else if (failedTwice) r.status = 'chainFailed';
      items[id] = r;
      if (!c.scored.includes(id) || NA.has(id)) continue;
      rel.scored++;
      if (r.status === 'answered') rel.answered++;
      else { rel.holes++; rel.holeIds.push(id); rel.holeReasons[id] = r.status; }
      if (r.status === 'apology') rel.apologies++;
      if (r.status === 'noAnswer') rel.silence++;
      if (r.holding?.length) { rel.holdingLines += r.holding.length; rel.holdingItems++; }
      if (r.premature?.length) { rel.prematureItems++; rel.prematureTurns += r.premature.length; }
      if (r.short) rel.shortAnswers++;
    }
  }
  for (const e of run.events) {
    if (e.kind === 'close') { if (e.code === 1011) rel.closes1011++; else if (e.code !== 1000) rel.otherAbnormal++; }
    if (e.kind === 'connectError' || e.kind === 'setupTimeout') rel.otherAbnormal++;
  }
  return { items, reliability: rel };
}
