import { describe, it, expect } from 'vitest';
import { answerGuardEnabled, describeAnswerGuardAtStartup, classifyHead } from './answerGuard';

// Synthetic heads written for the test: no captured answer text (the fork is public).
describe('answerGuardEnabled (q4-1210 DESIGN: two flags)', () => {
    it('unset, empty and "1" are on; "0" is off', () => {
        expect(answerGuardEnabled({})).toBe(true);
        expect(answerGuardEnabled({ NATIVELY_ANSWER_GUARD: '' })).toBe(true);
        expect(answerGuardEnabled({ NATIVELY_ANSWER_GUARD: '  ' })).toBe(true);
        expect(answerGuardEnabled({ NATIVELY_ANSWER_GUARD: '1' })).toBe(true);
        expect(answerGuardEnabled({ NATIVELY_ANSWER_GUARD: '0' })).toBe(false);
    });
    it('anything else throws, naming the variable and the value', () => {
        expect(() => answerGuardEnabled({ NATIVELY_ANSWER_GUARD: 'yes' })).toThrow(/NATIVELY_ANSWER_GUARD="yes"/);
    });
    it('is read per call: the same process sees both values (L-d)', () => {
        const saved = process.env.NATIVELY_ANSWER_GUARD;
        try {
            process.env.NATIVELY_ANSWER_GUARD = '1';
            const on = answerGuardEnabled();
            process.env.NATIVELY_ANSWER_GUARD = '0';
            const off = answerGuardEnabled();
            expect([on, off]).toEqual([true, false]);
        } finally {
            if (saved === undefined) delete process.env.NATIVELY_ANSWER_GUARD; else process.env.NATIVELY_ANSWER_GUARD = saved;
        }
    });
    it('describeAnswerGuardAtStartup: on (default) / on / off, and a junk value throws', () => {
        expect(describeAnswerGuardAtStartup({})).toEqual(['[Main] answer guard: on (default)']);
        expect(describeAnswerGuardAtStartup({ NATIVELY_ANSWER_GUARD: '' })).toEqual(['[Main] answer guard: on (default)']);
        expect(describeAnswerGuardAtStartup({ NATIVELY_ANSWER_GUARD: '1' })).toEqual(['[Main] answer guard: on']);
        expect(describeAnswerGuardAtStartup({ NATIVELY_ANSWER_GUARD: '0' })).toEqual(['[Main] answer guard: off']);
        expect(() => describeAnswerGuardAtStartup({ NATIVELY_ANSWER_GUARD: 'maybe' })).toThrow(/NATIVELY_ANSWER_GUARD/);
    });
});

describe('classifyHead: the calibrated patterns (DESIGN section b)', () => {
    // The 11 trip shapes: meta_subject x8, meta_thinking x2, error_object x2 is 12 rows incl. the fence; DESIGN counts 11 known + the fence variant.
    const trips: Array<[string, string, string]> = [
        ['meta_subject', 'is asking', 'The user is asking about caching strategy for this service.'],
        ['meta_subject', 'interviewer is asking', 'The interviewer is asking how the system would scale.'],
        ['meta_subject', 'is looking for', 'The user is looking for a tradeoff discussion.'],
        ['meta_subject', 'wants', 'The interviewer wants a short answer on consistency.'],
        ['meta_subject', 'three words then asks', 'The user in this case asks about Redis.'],
        ['meta_subject', "'s + needs", "The interviewer's question needs a plan first."],
        ['meta_subject', 'markdown lead', '**The user is requesting a summary of the design.'],
        ['meta_subject', 'no article, would like', 'User would like an example of a retry policy.'],
        ['meta_thinking', 'ellipsis', 'Thinking... the question is about sharding.'],
        ['meta_thinking', 'current thinking reveals', 'The current thinking reveals a gap in the plan.'],
        ['error_object', 'bare object', '{"error": {"code": "rate_limit_exceeded"}}'],
        ['error_object', 'json fence', '```json\n{"error": "x"}\n```'],
    ];
    for (const [kind, label, text] of trips) {
        it(`trips ${kind}: ${label}`, () => expect(classifyHead(text)).toBe(kind));
    }

    it('the accepted false trip (L-f): "The user table needs an index" is meta_subject', () => {
        expect(classifyHead('The user table needs an index on the id column.')).toBe('meta_subject');
    });

    const clean = [
        'The user table stores one row per account.',
        'The interviewer panel stays small in most loops.',
        'Thinking about scale, I would shard by tenant.',
        'The thinking process is the same for both.',
        '{"name": 1} is the payload I would send.',
        'They want caching, so I would add it.',
        'Users want speed, so I would cache.',
        'So, a hash map works here.',
        'Interviewers ask many questions about caching.',
        '[1, 2, 3] is a list in Python.',
        'Json is a text format.',
    ];
    clean.forEach((text, i) => it(`clean near-miss ${i + 1} -> null`, () => expect(classifyHead(text)).toBeNull()));

    it('leading markdown, quotes, dashes, underscores and whitespace are stripped before matching', () => {
        expect(classifyHead('  > _"- The user is asking about it.')).toBe('meta_subject');
    });
    it('only the first 160 characters are looked at', () => {
        expect(classifyHead('A'.repeat(161) + ' The user is asking about it.')).toBeNull();
    });
    it('known miss, pinned: a comma straight after "user" is not matched by the verbatim DESIGN regex', () => {
        // PLAN names `The user, in this follow-up, asks` as a trip shape; the DESIGN regex (copied verbatim, calibrated 11/11) does not match it:
        // `[\w,]+` follows whitespace and the hyphen in "follow-up" breaks the word run. Recorded in BUILD-LOG as a concern, regexes unchanged.
        expect(classifyHead('The user, in this follow-up, asks about it.')).toBeNull();
    });
});
