// qt-thinking: COPY of q4-1210/night/lib/app-chain.mjs (the app's shipped filter chain + the BUILT answer guard, in the order WhatToAnswerLLM composes it:
// stripCueBlock -> guard -> filterCodeFences -> stripSuggestionBlock -> stripSpokenNotation). The only change: run() also returns `pieces`, every released piece with the
// simulated arrival time of the chunk that released it, so the 60 s cap (cut60, PREREG section 3) can be applied to what the chain had released by then.
// Loaded from the wt-integrate dist (read-only); there is no replica. Also exports cueRuleToUser from the built llamaLocal.js (C3).
import { createRequire } from 'node:module';

export function loadChainParts({ dist, guardJs = `${dist}/answerGuard.js` }) {
  const V = createRequire(`${dist}/verbalStreamFilter.js`)(`${dist}/verbalStreamFilter.js`);
  const G = guardJs ? createRequire(guardJs)(guardJs) : null;
  if (guardJs) for (const k of ['guardAnswerHead', 'AnswerGuardTrip', 'classifyHead']) if (typeof G?.[k] !== 'function') throw new Error(`REFUSED: ${guardJs} does not export ${k}`);
  for (const k of ['stripCueBlock', 'filterCodeFences', 'stripSuggestionBlock', 'stripSpokenNotation']) if (typeof V?.[k] !== 'function') throw new Error(`REFUSED: verbalStreamFilter.js does not export ${k}`);
  return { V, G };
}
export function loadCueRuleToUser(dist) {
  const f = `${dist}/llamaLocal.js`, fn = createRequire(f)(f).cueRuleToUser;
  if (typeof fn !== 'function') throw new Error(`REFUSED: ${f} does not export cueRuleToUser`);
  return fn;
}

export function makeChain({ V, G }) {
  // chunks [{t, s}], guardMode null (no guard stage) | 'retry' | 'strip'
  async function run(chunks, { guardMode = null } = {}) {
    if (guardMode && !G) throw new Error('REFUSED: a guard mode was asked for but no guard module is loaded');
    const clk = { t: 0 }; let cues = [], offers = null, decision = null;
    async function* gen() { for (const c of chunks) { clk.t = c.t; yield c.s; } }
    let src = V.stripCueBlock(gen(), (c) => { cues = c; });
    if (guardMode) src = G.guardAnswerHead(src, { mode: () => guardMode, now: () => clk.t, onDecision: (d) => { decision = d; } });
    const out = V.stripSpokenNotation(V.stripSuggestionBlock(V.filterCodeFences(src), (o) => { offers = o; }));
    let spoken = '', fwMs = null, trip = null; const pieces = [];
    try { for await (const p of out) { spoken += p; if (p) pieces.push({ t: clk.t, s: p }); if (fwMs === null && p.trim()) fwMs = clk.t; } }
    catch (e) { if (G && (e instanceof G.AnswerGuardTrip || e?.name === 'AnswerGuardTrip')) trip = { kind: e.kind, retry: e.retry, atMs: clk.t }; else throw e; }
    return { spoken: spoken.trim(), offers, cues, fwMs, trip, decision, pieces };
  }
  return { run };
}

// the text the chain had released by `capMs` (pieces released at clock <= capMs), trimmed. Pure.
export const releasedBy = (pieces, capMs, offsetMs = 0) => pieces.filter((p) => offsetMs + p.t <= capMs).map((p) => p.s).join('').trim();
