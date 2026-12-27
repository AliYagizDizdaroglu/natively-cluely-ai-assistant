// qt-thinking full run (PREREG section 7): 4 rounds x the kept arms as blocks of that round's 11 ids, Latin rotation, a priming request before each block, cooling before every
// measured request, gate re-checks, block void + one rerun at the round's end, hang handling, resumable from the ledger, a deadline that stops after the current ROUND.
// Orchestration over injected dependencies (the real ones are wired in run-full.mjs). Holes are results and never void a block. A third attempt is never made.
import path from 'node:path';
import { ROUNDS, DEADLINE_MS, BLOCK_ATTEMPTS, RETRY_MS, PROBE } from './config.mjs';
import { resolveArm } from './lib/body.mjs';
import { makeStore } from './lib/store.mjs';
import { runBlock } from './lib/block.mjs';
import { makeRounds, armOrder, ledgerAppend, ledgerRead, blockStates, nextBlockAction, roundComplete } from './lib/schedule.mjs';
import { waitForGate } from './lib/gates.mjs';
import { requireOneSystem } from './lib/prompts.mjs';

export class RunStop extends Error { constructor(why) { super(`RUN STOP: ${why}`); this.why = why; } }

// decisions = PROBE-RESULT.json "decisions". gates = { start(), round(r), block(privateMB) } each async -> {ok, why}; frozen() -> {ok, bad}; loadServer/reloadServer optional.
export async function runFull({ client, env, chain, prompts, decisions, outDir, sleep, now = Date.now, gates = {}, frozen = null, loadServer = null, reloadServer = null, limits = {}, retryMs = RETRY_MS, deadlineMs = DEADLINE_MS, waitMs, tries, log = () => {}, afterRecord = null }) {
  requireOneSystem(prompts);
  const firstStart = ledgerRead(outDir).find((e) => e.kind === 'start');   // S4: the deadline counts from the FIRST start, not from each resume
  const root = path.join(outDir, 'records'), startAt = firstStart ? Date.parse(firstStart.t) : now(), deadlineAt = startAt + deadlineMs, arms = decisions.keptArms;
  if (!arms?.length) throw new RunStop('PROBE-RESULT has no kept arms');
  const rounds = makeRounds(prompts.classes), led = (ev) => ledgerAppend(outDir, ev, now);
  const gate = async (name, check) => { const r = await waitForGate({ check, sleep, waitMs, tries }); if (!r.ok) { led({ kind: 'stop', gate: name, why: r.last?.why ?? null }); throw new RunStop(`${name} gate failed after ${r.tries} tries: ${r.last?.why ?? ''}`); } return r; };
  const frozenCheck = async (when) => { if (!frozen) return; const f = await frozen(); led({ kind: 'frozen', when, ok: f.ok, bad: f.bad ?? [] }); if (!f.ok) throw new RunStop(`frozen code changed (${when}): ${(f.bad ?? []).map((b) => `${b.file} ${b.why}`).join('; ')}`); };

  led({ kind: 'start', arms, rounds: rounds.map((r) => r.length), resumed: ledgerRead(outDir).some((e) => e.kind === 'start') });
  await frozenCheck('start');
  if (gates.start) await gate('start', () => gates.start());
  if (loadServer) await loadServer();
  const summary = { rounds: [], voided: [], inconclusive: [], stoppedAt: null };
  const seedFn = decisions.seedFallback ? (() => Math.floor(Math.random() * 2 ** 32)) : null;   // P12 fallback: a fresh random 32-bit seed per request, recorded per record

  async function doBlock(round, arm, attempt) {
    const spec = resolveArm(arm, { Ecap: decisions.Ecap, method: decisions.method ?? 'S' });
    if (gates.block) await gate('block', async () => gates.block(await env.privateMB?.()));
    led({ kind: 'block-start', round, arm, attempt });
    const priv0 = await env.privateMB?.();
    const b = await runBlock({ arm, spec, ids: rounds[round], prompts: prompts.byId, client, chain, env, sleep, now, M: decisions.M, seedFn, store: makeStore(root, arm, attempt), limits, attempt, round, retryMs, log, onRecord: afterRecord });
    const priv1 = await env.privateMB?.(), peak = await env.vramPeakMiB?.(startAt);
    const holes = Object.values(b.recs).filter((r) => r.hole).length;
    led({ kind: 'block-end', round, arm, attempt, status: b.void ? 'void' : 'ok', reason: b.void, n: Object.keys(b.recs).length, holes, privateMB: { before: priv0 ?? null, after: priv1 ?? null }, startTempC: b.startTempC, vramPeakMiB: peak ?? null, fitNotHeld: peak != null && peak > PROBE.p11.vramMiB, wallMs: b.wallMs, coolMs: b.coolMs, priming: b.priming });
    return b;
  }
  const isMemStop = (reason) => /memory stop/i.test(String(reason));   // S3: only a second MEMORY stop is a STOP (PREREG); crash or health loss twice = the block INCONCLUSIVE
  const needsReload = (reason) => /memory stop|health lost|connection|crash|exited|econn|fetch failed|sampler dead/i.test(String(reason));

  for (let r = 0; r < ROUNDS; r++) {
    let st = blockStates(ledgerRead(outDir));
    if (roundComplete(st, r, arms)) { summary.rounds.push({ round: r, skipped: true }); continue; }
    if (now() >= deadlineAt) { summary.stoppedAt = `deadline before round ${r}`; led({ kind: 'deadline', round: r }); break; }
    await gate('round', async () => (gates.round ? gates.round(r) : { ok: true }));
    const voided = [];
    for (const arm of armOrder(r, arms)) {
      st = blockStates(ledgerRead(outDir)); const act = nextBlockAction(st[`${r}|${arm}`]);
      if (act.action === 'skip') continue;
      if (act.action === 'inconclusive') { led({ kind: 'block-end', round: r, arm, attempt: BLOCK_ATTEMPTS, status: 'inconclusive', reason: 'voided twice' }); summary.inconclusive.push({ round: r, arm }); continue; }
      const b = await doBlock(r, arm, act.attempt);
      if (b.void) { summary.voided.push({ round: r, arm, attempt: act.attempt, reason: b.void }); if (needsReload(b.void) && reloadServer) await reloadServer(); if (act.attempt < BLOCK_ATTEMPTS) voided.push(arm); else { led({ kind: 'block-end', round: r, arm, attempt: act.attempt, status: 'inconclusive', reason: `voided twice: ${b.void}` }); summary.inconclusive.push({ round: r, arm }); if (isMemStop(b.void)) throw new RunStop('a second memory stop in the same block'); else if (needsReload(b.void) && reloadServer) await reloadServer(); } }
    }
    for (const arm of voided) {   // rerun once, at the round's end
      const b = await doBlock(r, arm, BLOCK_ATTEMPTS);
      if (b.void) { summary.voided.push({ round: r, arm, attempt: BLOCK_ATTEMPTS, reason: b.void }); led({ kind: 'block-end', round: r, arm, attempt: BLOCK_ATTEMPTS, status: 'inconclusive', reason: `voided twice: ${b.void}` }); summary.inconclusive.push({ round: r, arm }); if (isMemStop(b.void)) throw new RunStop('a second memory stop in the same block'); else if (needsReload(b.void) && reloadServer) await reloadServer(); }
    }
    led({ kind: 'round-end', round: r }); summary.rounds.push({ round: r, skipped: false });
  }
  await frozenCheck('end');
  led({ kind: 'end', stoppedAt: summary.stoppedAt }); return summary;
}
