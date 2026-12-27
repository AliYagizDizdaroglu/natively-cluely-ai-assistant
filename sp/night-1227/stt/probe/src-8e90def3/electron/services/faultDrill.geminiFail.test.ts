// SPEC-qwen-fallback T18: NATIVELY_DRILL_GEMINI_FAIL parsing, refusal order, duplicates, arming. The effect (T19) is in
// electron/llm/qwenDrill.hedge.test.ts. The existing parseDrill has its own tests and is unchanged.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { parseGeminiFailDrill, armGeminiFailDrill, clearGeminiFailDrill, geminiFailDrillEnter } from './faultDrill';

const OK = { packaged: false, harness: true, qwenOn: true };
const parse = (spec: string, env = OK) => parseGeminiFailDrill(spec, env);

describe('T18 parseGeminiFailDrill', () => {
    it('the smoke arm parses', () => {
        const r = parse('both@4,both@8,stall@6,stall@10,b31@32-34');
        expect(r.ok).toBe(true);
        expect(r.tokens).toEqual([
            { kind: 'both', a: 4, b: 4 }, { kind: 'both', a: 8, b: 8 }, { kind: 'stall', a: 6, b: 6 }, { kind: 'stall', a: 10, b: 10 }, { kind: 'b31', a: 32, b: 34 },
        ]);
    });
    it('refusal order: packaged, not-harness, qwen-off, parse (the first failure is the reason)', () => {
        expect(parse('junk', { packaged: true, harness: false, qwenOn: false }).reason).toBe('packaged');
        expect(parse('junk', { packaged: false, harness: false, qwenOn: false }).reason).toBe('not-harness');
        expect(parse('junk', { packaged: false, harness: true, qwenOn: false }).reason).toBe('qwen-off');
        expect(parse('junk').reason).toBe('parse');
    });   // mutation: the gate order changed
    it('a repeated KIND is allowed; the same ordinal twice and an ordinal inside a b31 range are refused (parse, with the token)', () => {
        expect(parse('both@4,both@8').ok).toBe(true);
        expect(parse('both@4,stall@4')).toMatchObject({ ok: false, reason: 'parse', token: 'stall@4' });
        expect(parse('stall@33,b31@32-34')).toMatchObject({ ok: false, reason: 'parse', token: 'b31@32-34' });
        expect(parse('b31@32-34,stall@33')).toMatchObject({ ok: false, reason: 'parse', token: 'stall@33' });
        expect(parse('b31@1-3,b31@3-5').ok).toBe(false);
    });   // mutation: kind-duplicate refused / ordinal-duplicate allowed
    it('grammar: malformed tokens, ordinal 0, a reversed range, and a b31 range shorter than N are refused', () => {
        for (const bad of ['both', 'both@', 'both@0', 'both@x', 'stall@1.5', 'nope@3', 'b31@5', 'b31@5-4', 'b31@5-6', 'both@4,', '']) {
            expect(parse(bad).ok, bad).toBe(false);
            expect(parse(bad).reason, bad).toBe('parse');
        }
        expect(parse('b31@5-7').ok).toBe(true);
        expect(parse('b31@5-6', { ...OK, breakerN: 2 } as typeof OK).ok).toBe(true);
    });
});

describe('arming and the ordinal', () => {
    let lines: string[]; let spy: ReturnType<typeof vi.spyOn>;
    beforeEach(() => { lines = []; spy = vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => { lines.push(a.join(' ')); }); clearGeminiFailDrill(); });
    afterEach(() => { spy.mockRestore(); clearGeminiFailDrill(); });
    const sig = () => new AbortController().signal;

    it('logs armed / refused with the reason', () => {
        expect(armGeminiFailDrill('both@2', OK)).toBe(true);
        expect(armGeminiFailDrill('both@2', { ...OK, qwenOn: false })).toBe(false);
        expect(armGeminiFailDrill('stall@3,stall@3', OK)).toBe(false);
        expect(lines).toEqual(['[Drill] armed gemini-fail both@2', '[Drill] refused reason=qwen-off', '[Drill] refused reason=parse stall@3']);
    });
    it('the ordinal counts once per answer signal, resets at arm time, and the redirect round reuses the answer\'s entry', () => {
        armGeminiFailDrill('both@2,stall@3', OK);
        const a = sig(), b = sig(), c = sig();
        expect(geminiFailDrillEnter(a, 'first')).toBeNull();                       // answer 1: no drill
        expect(geminiFailDrillEnter(b, 'first')).toMatchObject({ n: 2, kind: 'both' });
        expect(geminiFailDrillEnter(b, 'redirect')).toMatchObject({ n: 2, kind: 'both' });   // same answer, not counted again
        expect(geminiFailDrillEnter(c, 'first')).toMatchObject({ n: 3, kind: 'stall' });
        expect(lines.filter((l) => l.startsWith('[Drill] gemini-fail answer='))).toEqual([
            '[Drill] gemini-fail answer=2 kind=both round=first',
            '[Drill] gemini-fail answer=2 kind=both round=redirect',
            '[Drill] gemini-fail answer=3 kind=stall round=first',
        ]);
        armGeminiFailDrill('both@1', OK);   // re-arm: ordinal back to 0
        expect(geminiFailDrillEnter(sig(), 'first')).toMatchObject({ n: 1, kind: 'both' });
    });   // mutation: the ordinal not reset at arm / counted per round
    it('not armed (or cleared): nothing is counted, nothing is returned', () => {
        expect(geminiFailDrillEnter(sig(), 'first')).toBeNull();
        armGeminiFailDrill('both@1', OK);
        clearGeminiFailDrill();
        expect(geminiFailDrillEnter(sig(), 'first')).toBeNull();
    });
    it('b31 asks for its entry record in round 1 only', () => {
        armGeminiFailDrill('b31@1-3', OK);
        const s = sig();
        expect(geminiFailDrillEnter(s, 'first')).toMatchObject({ kind: 'b31', b31Record: true });
        expect(geminiFailDrillEnter(s, 'redirect')).toMatchObject({ kind: 'b31', b31Record: false });
    });
});
