// q4-1210: ADAPTED copy of q4-1206/harness/lib/app-chain.mjs. The app's shipped filter chain from MAIN's dist (read-only) PLUS the step-2 answer guard stage, in the
// order WhatToAnswerLLM composes it (PREREG 3.1):  stripCueBlock -> guard -> filterCodeFences -> stripSuggestionBlock -> stripSpokenNotation.
// The guard is the BUILT module (dist-electron/electron/llm/answerGuard.js of the branch worktree), loaded in plain node; there is no replica.
// Input is the request's chunks WITH their arrival offsets ([{t, s}]): the chain is pulled one chunk at a time and a simulated clock stands at the arrival time of the chunk
// just pulled, so (a) the guard's hold (onDecision heldMs) and (b) the FIRST RELEASED non-empty spoken character (fwMs) are measured exactly as a streaming app sees them.
import { createRequire } from 'node:module';

export function loadChainParts({ main, guardJs = null }) {
  const V = createRequire(`${main}/package.json`)(`${main}/dist-electron/electron/llm/verbalStreamFilter.js`);
  const G = guardJs ? createRequire(guardJs)(guardJs) : null;
  if (guardJs) for (const k of ['guardAnswerHead', 'AnswerGuardTrip', 'classifyHead']) if (typeof G?.[k] !== 'function') throw new Error(`REFUSED: ${guardJs} does not export ${k}`);
  for (const k of ['stripCueBlock', 'filterCodeFences', 'stripSuggestionBlock', 'stripSpokenNotation']) if (typeof V?.[k] !== 'function') throw new Error(`REFUSED: verbalStreamFilter.js does not export ${k}`);
  return { V, G };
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
    let spoken = '', fwMs = null, trip = null;
    try { for await (const p of out) { spoken += p; if (fwMs === null && p.trim()) fwMs = clk.t; } }
    catch (e) { if (G && (e instanceof G.AnswerGuardTrip || e?.name === 'AnswerGuardTrip')) trip = { kind: e.kind, retry: e.retry, atMs: clk.t }; else throw e; }
    return { spoken: spoken.trim(), offers, cues, fwMs, trip, decision };
  }
  return { run };
}
