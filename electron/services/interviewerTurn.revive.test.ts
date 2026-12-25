import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createInterviewerTurn, readsFinished, DEFAULT_TURN_CONSTANTS, turnReviveEnabled, describeTurnReviveAtStartup, type TurnDecision } from './interviewerTurn';

// Spec: R2-RECHECK-2026-10-27.md section 5 (r3-min), tests RV1-RV7. Flag on in the machine tests.
const T = 0;
const mk = (revive = true) => createInterviewerTurn(DEFAULT_TURN_CONSTANTS, readsFinished, { revive });

/** Runs the machine's own timers from `from` to `until`; returns every non-idle/hold decision. */
function drain(turn: ReturnType<typeof createInterviewerTurn>, from: number, until: number): { at: number; d: TurnDecision }[] {
    const out: { at: number; d: TurnDecision }[] = [];
    let clock = from;
    for (let guard = 0; guard < 50; guard++) {
        let d = turn.tick(clock);
        while (d.kind !== 'idle' && d.kind !== 'hold') { out.push({ at: clock, d }); d = turn.tick(clock); }
        const next = turn.nextTimerAt(clock);
        if (next === null || next > until) break;
        clock = next;
    }
    return out;
}

// RH19-shaped: three finals, the last ending in a comma (so it does not read finished).
const F1 = 'Streaming, serverless or batch scoring for a model hit two thousand times a day with';
const F2 = 'a two second latency budget';
const F3 = 'per request,';
const JOINED = [F1, F2, F3].join(' ');

/** RH19: 3 finals, VAD stop at T+5300, classify at T+6548, a "no" at T+7839 that judged all 3. Returns the machine and the turn id. */
function rh19Declined(revive = true) {
    const turn = mk(revive);
    turn.final(F1, T);
    turn.final(F2, T + 5016);
    turn.speech(false, T + 5300);
    turn.final(F3, T + 5824);
    const c = turn.tick(T + 6548);
    expect(c).toMatchObject({ kind: 'classify', finals: 3 });
    const id = (c as any).turn as number;
    turn.detected('whisper', T + 7839, 'not-a-question', id, 3, 0);
    return { turn, id };
}

/** A single statement, declined at T+2000 (RV3 onward). */
const STATEMENT = 'Thanks, that gives me a good picture of your background.';
function statementDeclined() {
    const turn = mk();
    turn.final(STATEMENT, T);
    turn.speech(false, T + 300);
    const c = turn.tick(T + 1500);
    expect(c).toMatchObject({ kind: 'classify', finals: 1 });
    const id = (c as any).turn as number;
    turn.detected('whisper', T + 2000, 'not-a-question', id, 1, 0);
    return { turn, id };
}

describe('NATIVELY_TURN_REVIVE flag', () => {
    it('unset or empty or 1 is on, 0 is off, anything else refuses with a message naming the flag', () => {
        expect(turnReviveEnabled({})).toBe(true);
        expect(turnReviveEnabled({ NATIVELY_TURN_REVIVE: '' })).toBe(true);
        expect(turnReviveEnabled({ NATIVELY_TURN_REVIVE: '1' })).toBe(true);
        expect(turnReviveEnabled({ NATIVELY_TURN_REVIVE: '0' })).toBe(false);
        expect(() => turnReviveEnabled({ NATIVELY_TURN_REVIVE: 'yes' })).toThrow(/NATIVELY_TURN_REVIVE/);
    });
    it('the startup line names the value', () => {
        expect(describeTurnReviveAtStartup({})).toBe('[Main] turn revive: on');
        expect(describeTurnReviveAtStartup({ NATIVELY_TURN_REVIVE: '1' })).toBe('[Main] turn revive: on');
        expect(describeTurnReviveAtStartup({ NATIVELY_TURN_REVIVE: '0' })).toBe('[Main] turn revive: off');
        expect(() => describeTurnReviveAtStartup({ NATIVELY_TURN_REVIVE: '2' })).toThrow(/NATIVELY_TURN_REVIVE/);
    });
});

describe('main.ts wiring (source pin: main.ts is not unit-testable)', () => {
    const src = fs.readFileSync(path.resolve(__dirname, '../main.ts'), 'utf8');
    it('reads the flag into the machine and logs its startup line with the other flags', () => {
        // bundle-2 adds the seal and rescue options beside it (main.answerQueueWiring.test.ts pins those)
        expect(src).toContain('createInterviewerTurn(turnConstantsFromEnv(), undefined, { revive: turnReviveEnabled(), seal: turnSealEnabled(), rescue: this.turnRescueOn, split: () => this.spotter !== null })');
        expect(src).toContain('console.log(describeTurnReviveAtStartup())');
    });
    it('passes the detection text to the machine and logs the declined and revived lines', () => {
        expect(src).toContain("this.turn.detected(d.source, now, undefined, undefined, undefined, undefined, d.source === 'live' ? (d.liveText ?? d.question) : d.question)");
        expect(src).toContain("out.outcome === 'stepped-aside'");
        expect(src).toContain('console.log(`[Main] turn: close reason=not-a-question`)');
        expect(src).toContain('[Main] turn: declined finals=${out.finals} turn=${out.turn}');
        expect(src).toContain('[Main] turn: revived source=${d.source} score=${out.score.toFixed(2)} finals=${out.finals} turn=${out.turn}');
    });
});

describe('flag off is today\'s machine', () => {
    it.each([undefined, false] as const)('RV0: a "no" closes at the verdict (revive=%s)', (revive) => {
        const turn = revive === undefined ? createInterviewerTurn() : mk(false);
        turn.final(STATEMENT, T);
        const c = turn.tick(T + 1200);
        turn.detected('whisper', T + 2000, 'not-a-question', (c as any).turn, 1, 0);
        expect(turn.tick(T + 2000)).toEqual({ kind: 'close', reason: 'not-a-question' });
        // and the later positive does not revive anything: it opens an empty turn that dies nothing-heard
        turn.detected('whisper', T + 3400, undefined, undefined, undefined, undefined, STATEMENT);
        expect(turn.snapshot()).toMatchObject({ open: true, finals: 0 });
        expect(drain(turn, T + 3400, T + 20000).map((o) => o.d)).toEqual([{ kind: 'close', reason: 'nothing-heard' }]);
    });
});

describe('turn revive (flag on)', () => {
    it('RV1 (RH19): a "no" on 3 finals parks the turn; the whisper chip quoting them 1.4 s later revives it and dispatches the finals', () => {
        const { turn, id } = rh19Declined();
        expect(turn.tick(T + 7839)).toMatchObject({ kind: 'hold' });
        expect(turn.snapshot()).toMatchObject({ open: true, id, finals: 3, detected: false });
        turn.detected('whisper', T + 9234, undefined, undefined, undefined, undefined, JOINED);
        expect(turn.snapshot().id).toBe(id);
        expect(turn.tick(T + 9234)).toMatchObject({ kind: 'dispatch', finals: 3, fromLive: false, text: JOINED });
    });

    it('RV2 (Live revive): a Live claim quoting the finals revives the same turn and joins live[]', () => {
        const { turn, id } = rh19Declined();
        expect(turn.tick(T + 7839)).toMatchObject({ kind: 'hold' });
        turn.liveClaim(JOINED, T + 9234);
        turn.detected('live', T + 9234);
        expect(turn.snapshot().id).toBe(id);
        expect(turn.tick(T + 9234)).toMatchObject({ kind: 'dispatch', finals: 3, fromLive: false, live: [JOINED] });
    });

    it('RV3 (expiry): an unrevived decline closes not-a-question once, at the verdict + continuationMs, with no dispatch', () => {
        const { turn } = statementDeclined();
        const out = drain(turn, T + 2000, T + 30000);
        expect(out).toEqual([{ at: T + 2000 + DEFAULT_TURN_CONSTANTS.continuationMs, d: { kind: 'close', reason: 'not-a-question' } }]);
    });

    it('RV4 (rejoin and re-arm): a final on the declined turn joins it and the next quiet classifies the grown text', () => {
        const { turn, id } = statementDeclined();
        turn.tick(T + 2000);
        turn.final('So how would you shard that table?', T + 4000);
        turn.speech(false, T + 4200);
        expect(turn.snapshot()).toMatchObject({ id, finals: 2 });
        expect(turn.tick(T + 5400)).toMatchObject({ kind: 'classify', finals: 2, turn: id });
    });

    it('RV5 (non-fitting positive): the old turn stays open until a positive that does not fit it; then it closes and a fresh turn opens', () => {
        const { turn, id } = statementDeclined();
        expect(turn.tick(T + 3000)).toMatchObject({ kind: 'hold' });
        expect(turn.snapshot().id).toBe(id);
        turn.detected('whisper', T + 3400, undefined, undefined, undefined, undefined, 'Tell me about weekends and hobbies');
        expect(turn.snapshot()).toMatchObject({ open: true, finals: 0 });
        expect(turn.snapshot().id).not.toBe(id);
        const out = drain(turn, T + 3400, T + 30000);
        expect(out).toEqual([{ at: T + 11400, d: { kind: 'close', reason: 'nothing-heard' } }]);
    });

    it('RV5b: a non-fitting Live positive keeps its claim in the fresh turn', () => {
        const { turn, id } = statementDeclined();
        turn.liveClaim('Tell me about weekends and hobbies', T + 3400);
        turn.detected('live', T + 3400);
        expect(turn.snapshot()).toMatchObject({ open: true, finals: 0, live: 1, detected: true });
        expect(turn.snapshot().id).not.toBe(id);
    });

    it('RV6 (speaking holds the expiry): no close while the voice is on; the wordless stop counts inside its grace; the close follows the grace', () => {
        const { turn, id } = statementDeclined();
        turn.speech(true, T + 9000);
        expect(turn.tick(T + 10500)).toEqual({ kind: 'hold', reason: 'speaking' });
        expect(turn.snapshot().id).toBe(id);
        turn.speech(false, T + 11000);
        expect(turn.tick(T + 13000).kind).toBe('hold');
        expect(turn.tick(T + 14000)).toEqual({ kind: 'close', reason: 'not-a-question' });
    });

    it('RV7 (stale declined turn replaced): a final after the expiry opens a fresh turn', () => {
        const { turn, id } = statementDeclined();
        expect(turn.tick(T + 9000)).toMatchObject({ kind: 'hold' });
        turn.final('Different topic now, about caching layers.', T + 20000);
        expect(turn.snapshot()).toMatchObject({ open: true, finals: 1 });
        expect(turn.snapshot().id).not.toBe(id);
    });

    it('RV8: a revive of fewer than 2 shared content words does not fit', () => {
        const { turn, id } = statementDeclined();
        turn.detected('whisper', T + 3000, undefined, undefined, undefined, undefined, 'Which background?');
        expect(turn.snapshot().id).not.toBe(id);
    });

    it('RV10 (F1): a step-aside while the voice is on keeps the fresh turn speaking: no dispatch mid-question', () => {
        const { turn } = statementDeclined();
        turn.speech(true, T + 2500);
        turn.liveClaim('Tell me about weekends and hobbies', T + 3400);
        turn.detected('live', T + 3400);
        expect(turn.snapshot()).toMatchObject({ speaking: true, live: 1 });
        expect(turn.tick(T + 7100)).toEqual({ kind: 'hold', reason: 'speaking' });
    });

    it('RV10b (F1): the same sequence with the flag off holds speaking too (the baseline the fix matches)', () => {
        const turn = mk(false);
        turn.final(STATEMENT, T);
        turn.speech(false, T + 300);
        const c = turn.tick(T + 1500);
        turn.detected('whisper', T + 2000, 'not-a-question', (c as any).turn, 1, 0);
        turn.tick(T + 2000);
        turn.speech(true, T + 2500);
        turn.liveClaim('Tell me about weekends and hobbies', T + 3400);
        turn.detected('live', T + 3400);
        expect(turn.tick(T + 7100)).toEqual({ kind: 'hold', reason: 'speaking' });
    });

    it('RV11 (F2): a step-aside is reported to main, naming the closed turn', () => {
        const { turn, id } = statementDeclined();
        const r = turn.detected('whisper', T + 3400, undefined, undefined, undefined, undefined, 'Tell me about weekends and hobbies');
        expect(r).toEqual({ outcome: 'stepped-aside', turn: id });
    });

    it('RV12 (F3): the fit threshold: 2 shared words of 6 step aside, exactly 0.5 with 2 shared revives, a long superset claim steps aside', () => {
        const fit = (claim: string) => {
            const { turn, id } = statementDeclined();
            const r = turn.detected('whisper', T + 3000, undefined, undefined, undefined, undefined, claim);
            return { r, same: turn.snapshot().id === id };
        };
        // STATEMENT content words: thanks that gives good picture your background
        const low = fit('good picture alpha bravo charlie delta');
        expect(low.same).toBe(false);
        expect(low.r).toMatchObject({ outcome: 'stepped-aside' });
        const half = fit('good picture alpha bravo');
        expect(half.same).toBe(true);
        expect(half.r).toMatchObject({ outcome: 'revived', score: 0.5 });
        const superset = fit('thanks that gives good picture your background alpha bravo charlie delta echo foxtrot golf hotel');
        expect(superset.same).toBe(false);
    });

    it('RV13 (F7): a second decline after a rejoin and re-classify parks the turn again with a new clock', () => {
        const { turn, id } = statementDeclined();
        turn.final('So how would you shard that table?', T + 4000);
        turn.speech(false, T + 4200);
        const c = turn.tick(T + 5400);
        expect(c).toMatchObject({ kind: 'classify', finals: 2 });
        const r = turn.detected('whisper', T + 6000, 'not-a-question', (c as any).turn, 2, 0);
        expect(r).toMatchObject({ outcome: 'declined', finals: 2, turn: id });
        expect(turn.tick(T + 6000)).toMatchObject({ kind: 'hold' });
        expect(drain(turn, T + 6000, T + 30000).map((o) => o.at)).toEqual([T + 14000]);
    });

    it('RV14 (F7): rejoin, then a "question" verdict, dispatches the grown text', () => {
        const { turn, id } = statementDeclined();
        turn.final('So how would you shard that table?', T + 4000);
        turn.speech(false, T + 4200);
        const c = turn.tick(T + 5400);
        turn.detected('whisper', T + 5800, 'question', (c as any).turn, 2, 0);
        const d = turn.tick(T + 5800);
        expect(d).toMatchObject({ kind: 'dispatch', finals: 2 });
        expect((d as any).text).toContain('shard that table');
        expect(turn.snapshot().id).toBe(id);
    });

    it('RV15 (F7): reset while declined forgets the turn', () => {
        const { turn } = statementDeclined();
        turn.reset();
        expect(turn.snapshot().open).toBe(false);
        expect(turn.tick(T + 3000)).toEqual({ kind: 'idle' });
    });

    it('RV16 (F7): a candidate interruption while declined closes the turn as candidate', () => {
        const { turn } = statementDeclined();
        turn.candidateSpoke(T + 3000);
        expect(turn.tick(T + 3000)).toEqual({ kind: 'close', reason: 'candidate' });
    });

    it('RV17 (F7): a positive after the expiry but before the tick opens a fresh turn (today\'s path)', () => {
        const { turn, id } = statementDeclined();
        turn.detected('whisper', T + 12000, undefined, undefined, undefined, undefined, STATEMENT);
        expect(turn.snapshot().id).not.toBe(id);
        expect(turn.snapshot()).toMatchObject({ finals: 0, detected: true });
    });

    it('RV18 (F8): a Live claim with surrounding whitespace is still carried to the fresh turn', () => {
        const { turn } = statementDeclined();
        turn.liveClaim('  Tell me about weekends and hobbies  ', T + 3400);
        turn.detected('live', T + 3400, undefined, undefined, undefined, undefined, '  Tell me about weekends and hobbies  ');
        expect(turn.snapshot()).toMatchObject({ finals: 0, live: 1, detected: true });
    });

    it('RV9: the outcome of detected() names what happened, for the log lines', () => {
        const a = rh19Declined();
        // rh19Declined's own detected() call is the decline; call again for the revive
        const r = a.turn.detected('whisper', T + 9234, undefined, undefined, undefined, undefined, JOINED);
        expect(r).toMatchObject({ outcome: 'revived', finals: 3, turn: a.id });
        expect((r as any).score).toBeGreaterThanOrEqual(0.5);
        const b = mk();
        b.final(STATEMENT, T);
        const c = b.tick(T + 1200);
        const d = b.detected('whisper', T + 2000, 'not-a-question', (c as any).turn, 1, 0);
        expect(d).toMatchObject({ outcome: 'declined', finals: 1, turn: (c as any).turn });
    });
});
