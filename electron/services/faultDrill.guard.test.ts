// q4-1210 Task 4: NATIVELY_DRILL_GUARD="<kind>@<answer ordinal>" (kind: meta, meta2, error): parsing, refusal order, arming, and the
// once-per-stream injection. The effect on the answer is in electron/llm/WhatToAnswerLLM.guard.test.ts (the drill describe).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { parseGuardDrill, armGuardDrill, clearGuardDrill, guardDrillConsume, GUARD_DRILL_META_PREFIX, GUARD_DRILL_ERROR_TEXT } from './faultDrill';

const OK = { packaged: false, harness: true };

describe('parseGuardDrill', () => {
    it('meta@3, meta2@2 and error@4 parse', () => {
        expect(parseGuardDrill('meta@3', OK)).toEqual({ ok: true, token: { kind: 'meta', n: 3 } });
        expect(parseGuardDrill('meta2@2', OK)).toEqual({ ok: true, token: { kind: 'meta2', n: 2 } });
        expect(parseGuardDrill('error@4', OK)).toEqual({ ok: true, token: { kind: 'error', n: 4 } });
    });
    it('refusal order: packaged, not-harness, parse (the first failure is the reason)', () => {
        expect(parseGuardDrill('junk', { packaged: true, harness: false })).toMatchObject({ ok: false, reason: 'packaged' });
        expect(parseGuardDrill('junk', { packaged: false, harness: false })).toMatchObject({ ok: false, reason: 'not-harness' });
        expect(parseGuardDrill('junk', OK)).toMatchObject({ ok: false, reason: 'parse', badToken: 'junk' });
    });
    it('grammar: unknown kind, no ordinal, ordinal 0, a decimal, a list, an empty spec are all parse refusals', () => {
        for (const bad of ['meta', 'meta@', 'meta@0', 'meta@1.5', 'nope@3', 'meta@1,error@2', '', 'META@1', ' meta@1']) {
            expect(parseGuardDrill(bad, OK), bad).toMatchObject({ ok: false, reason: 'parse' });
        }
    });
});

describe('arming and consume', () => {
    let lines: string[]; let spy: ReturnType<typeof vi.spyOn>;
    beforeEach(() => { lines = []; spy = vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => { lines.push(a.join(' ')); }); clearGuardDrill(); });
    afterEach(() => { spy.mockRestore(); clearGuardDrill(); });
    const sig = () => new AbortController().signal;

    it('logs armed / refused with the reason', () => {
        expect(armGuardDrill('meta@3', OK)).toBe(true);
        expect(armGuardDrill('meta@3', { packaged: true, harness: true })).toBe(false);
        expect(armGuardDrill('meta@3', { packaged: false, harness: false })).toBe(false);
        expect(armGuardDrill('bogus@3', OK)).toBe(false);
        expect(lines).toEqual(['[Drill] armed guard meta@3', '[Drill] refused reason=packaged', '[Drill] refused reason=not-harness', '[Drill] refused reason=parse bogus@3']);
    });

    it('meta: the 3rd answer\'s FIRST stream gets the prefix, once; its redirect stream and every other answer get nothing', () => {
        armGuardDrill('meta@3', OK);
        const a = sig(), b = sig(), c = sig(), d = sig();
        expect(guardDrillConsume(a)).toBeNull();
        expect(guardDrillConsume(b)).toBeNull();
        expect(guardDrillConsume(c)).toEqual({ kind: 'prefix', text: GUARD_DRILL_META_PREFIX });
        expect(guardDrillConsume(c)).toBeNull();      // the redirect stream of the same answer
        expect(guardDrillConsume(d)).toBeNull();
        expect(guardDrillConsume(a)).toBeNull();      // an earlier answer's later stream does not recount
    });
    it('meta2: both streams of the answer are prefixed, a third is not', () => {
        armGuardDrill('meta2@1', OK);
        const a = sig();
        expect(guardDrillConsume(a)).toEqual({ kind: 'prefix', text: GUARD_DRILL_META_PREFIX });
        expect(guardDrillConsume(a)).toEqual({ kind: 'prefix', text: GUARD_DRILL_META_PREFIX });
        expect(guardDrillConsume(a)).toBeNull();
    });
    it('error: the first stream is replaced by the error object, once', () => {
        armGuardDrill('error@2', OK);
        guardDrillConsume(sig());
        const b = sig();
        expect(guardDrillConsume(b)).toEqual({ kind: 'replace', text: GUARD_DRILL_ERROR_TEXT });
        expect(guardDrillConsume(b)).toBeNull();
        expect(GUARD_DRILL_ERROR_TEXT).toBe('{"error": {"code": "drill"}}');
        expect(GUARD_DRILL_META_PREFIX).toBe('The user is asking about this. ');
    });
    it('the injection is logged with the ordinal, kind and stream index', () => {
        armGuardDrill('meta2@1', OK);
        const a = sig(); guardDrillConsume(a); guardDrillConsume(a);
        expect(lines.filter((l) => l.startsWith('[Drill] guard answer='))).toEqual(['[Drill] guard answer=1 kind=meta2 stream=0', '[Drill] guard answer=1 kind=meta2 stream=1']);
    });
    it('not armed (or cleared), or no answer signal: nothing is counted, nothing is returned; re-arming restarts the ordinal', () => {
        expect(guardDrillConsume(sig())).toBeNull();
        armGuardDrill('meta@1', OK);
        expect(guardDrillConsume(undefined)).toBeNull();
        clearGuardDrill();
        expect(guardDrillConsume(sig())).toBeNull();
        armGuardDrill('meta@1', OK);
        guardDrillConsume(sig());      // answer 1: injected
        armGuardDrill('meta@1', OK);   // re-arm: the ordinal is back to 0
        expect(guardDrillConsume(sig())).toEqual({ kind: 'prefix', text: GUARD_DRILL_META_PREFIX });
    });
});
