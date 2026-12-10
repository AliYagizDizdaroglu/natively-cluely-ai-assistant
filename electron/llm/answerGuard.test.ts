import { describe, it, expect } from 'vitest';
import { answerGuardEnabled, describeAnswerGuardAtStartup, classifyHead, guardAnswerHead, AnswerGuardTrip, type GuardCtl, type GuardDecision, type GuardMode } from './answerGuard';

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

// ---------------------------------------------------------------------------------------------------------------------------
// Task 2: guardAnswerHead, the stream stage. Synthetic text only.
// ---------------------------------------------------------------------------------------------------------------------------
type Run = { out: string[]; consumedAtYield: number[]; decisions: GuardDecision[]; error: unknown; consumed: number };
async function run(chunks: string[], mode: GuardMode = 'retry', now: () => number = () => 0): Promise<Run> {   // a frozen clock unless a test injects one
    const r: Run = { out: [], consumedAtYield: [], decisions: [], error: undefined, consumed: 0 };
    async function* source() { for (const c of chunks) { r.consumed++; yield c; } }
    const ctl: GuardCtl = { mode: () => mode, onDecision: (d) => r.decisions.push(d), now };
    try {
        for await (const c of guardAnswerHead(source(), ctl)) { r.out.push(c); r.consumedAtYield.push(r.consumed); }
    } catch (e) { r.error = e; }
    return r;
}
const chars = (s: string) => [...s];

describe('guardAnswerHead: the first word is not delayed unless the head could be a trigger', () => {
    it('(a) a clean head yields on chunk 1, unchanged, and the rest passes straight through', async () => {
        const r = await run(['Sure, ', 'a hash map works.']);
        expect(r.out).toEqual(['Sure, ', 'a hash map works.']);
        expect(r.consumedAtYield[0]).toBe(1);
        expect(r.decisions).toEqual([{ action: 'pass', kind: null, heldChars: 0, heldMs: 0 }]);
    });
    it('(b) "The" is held (a prefix of a trigger) and "The cache" is released on chunk 2 as one piece', async () => {
        const r = await run(['The', ' cache is a store.']);
        expect(r.out).toEqual(['The cache is a store.']);
        expect(r.consumedAtYield).toEqual([2]);
        expect(r.decisions[0]).toMatchObject({ action: 'pass', kind: null, heldChars: 'The cache is a store.'.length });
    });
    it('(c) one-character chunks: the first yield is on the first character that rules out every trigger', async () => {
        // "Hash": H is no prefix of any trigger -> chunk 1. "The cache": "The c" is still a prefix of "the current thinking"; "The ca" is not -> chunk 6.
        expect((await run(chars('Hash map'))).consumedAtYield[0]).toBe(1);
        const r = await run(chars('The cache is a store.'));
        expect(r.consumedAtYield[0]).toBe(6);
        expect(r.out[0]).toBe('The ca');
        expect(r.out.join('')).toBe('The cache is a store.');
    });
    it('(c2) a word trigger needs a non-letter after it: "Users" and "The users" release at once, "User " holds', async () => {
        expect((await run(chars('Users want speed.'))).consumedAtYield[0]).toBe(5);   // "Users": 's' after "user" rules the trigger out
        expect((await run(chars('The users table.'))).consumedAtYield[0]).toBe(9);    // "The user" + "s"
        const r = await run(['User ', 'stories help.']);
        expect(r.consumedAtYield).toEqual([2]);   // "User " is a trigger head: held to the sentence end or the stream end
    });
    it('(d) "The user table stores rows." is held to the period, then released whole', async () => {
        const r = await run(chars('The user table stores rows. More text follows.'));
        expect(r.out[0]).toBe('The user table stores rows.');
        expect(r.consumedAtYield[0]).toBe('The user table stores rows.'.length);
        expect(r.out.join('')).toBe('The user table stores rows. More text follows.');
        expect(r.decisions).toHaveLength(1);
        expect(r.decisions[0].action).toBe('pass');
    });
    it('(e) a trigger head without a sentence end is released at 160 characters', async () => {
        const text = 'The user ' + 'x'.repeat(300);
        const r = await run(chars(text));
        expect(r.consumedAtYield[0]).toBe(160);
        expect(r.out.join('')).toBe(text);
    });
    it('(j) the stream ends while holding: the held text is released, once, and the decision is a pass', async () => {
        const r = await run(['The ', 'user']);
        expect(r.out.join('')).toBe('The user');
        expect(r.decisions).toHaveLength(1);
        expect(r.decisions[0].action).toBe('pass');
        const empty = await run([]);
        expect(empty.out).toEqual([]);
        expect(empty.decisions).toHaveLength(1);
        expect(empty.error).toBeUndefined();
    });
    it('heldMs comes from the injected clock: first chunk to the decision', async () => {
        let t = 1000;
        const r = await run(['The', ' cache.'], 'retry', () => (t += 40));
        expect(r.decisions[0].heldMs).toBe(40);
    });
});

describe('guardAnswerHead: a trip', () => {
    it('(f) retry mode: a meta head throws AnswerGuardTrip{kind, retry: true} with nothing yielded', async () => {
        const r = await run(['The user is ', 'asking about caching. ', 'A cache is a store.']);
        expect(r.out).toEqual([]);
        expect(r.error).toBeInstanceOf(AnswerGuardTrip);
        expect(r.error).toMatchObject({ kind: 'meta_subject', retry: true });
        expect(r.consumed).toBe(2);   // tripped as soon as the pattern completed, the rest was never read
        expect(r.decisions).toEqual([{ action: 'retry', kind: 'meta_subject', heldChars: 'The user is asking about caching. '.length, heldMs: 0 }]);
    });
    it('(f2) retry mode: an error object trips as retry too, a json fence included', async () => {
        const a = await run(['{"error": {"code": "x"}}']);
        expect(a.error).toMatchObject({ kind: 'error_object', retry: true });
        const b = await run(['```js', 'on\n{"err', 'or": "x"}']);
        expect(b.error).toMatchObject({ kind: 'error_object', retry: true });
        expect(b.out).toEqual([]);
    });
    it('(f3) retry mode: a pretty-printed error object and "Thinking..." arriving a character at a time both trip (no early sentence-end release)', async () => {
        expect((await run(chars('{\n  "error": "x"}'))).error).toMatchObject({ kind: 'error_object', retry: true });
        expect((await run(chars('Thinking... about it'))).error).toMatchObject({ kind: 'meta_thinking', retry: true });
        expect((await run(chars('Thinking. About it is fine.'))).out.join('')).toBe('Thinking. About it is fine.');
    });
    it('(g) strip mode, meta: paragraph 1 is dropped and paragraph 2 streams', async () => {
        const r = await run(['The user is asking about it.\n', '\nA hash map works', ' fine.'], 'strip');
        expect(r.error).toBeUndefined();
        expect(r.out.join('')).toBe('A hash map works fine.');
        expect(r.decisions).toEqual([{ action: 'strip', kind: 'meta_subject', heldChars: expect.any(Number), heldMs: 0 }]);
    });
    it('(g2) strip mode, meta: split one character at a time, the same result', async () => {
        const r = await run(chars('Thinking... what is asked.\n\nA hash map works fine.'), 'strip');
        expect(r.out.join('')).toBe('A hash map works fine.');
        expect(r.decisions).toHaveLength(1);
        expect(r.decisions[0]).toMatchObject({ action: 'strip', kind: 'meta_thinking' });
    });
    it('(g3) strip mode: three meta paragraphs are dropped, a clean fourth streams', async () => {
        const r = await run(['The user is asking a.\n\nThe interviewer wants b.\n\nThinking... c.\n\nThe answer is d.'], 'strip');
        expect(r.out.join('')).toBe('The answer is d.');
    });
    it('(h) strip mode, four meta paragraphs: retry:false, nothing yielded, one "final"', async () => {
        const r = await run(['The user is asking a.\n\nThe user is asking b.\n\nThe user is asking c.\n\nThe user is asking d.\n\nTail.'], 'strip');
        expect(r.out).toEqual([]);
        expect(r.error).toBeInstanceOf(AnswerGuardTrip);
        expect(r.error).toMatchObject({ kind: 'meta_subject', retry: false });
        expect(r.decisions).toHaveLength(1);
        expect(r.decisions[0].action).toBe('final');
    });
    it('(h2) strip mode: only a meta paragraph and the stream ends -> final, retry:false', async () => {
        const r = await run(['The user is asking a.'], 'strip');
        expect(r.error).toMatchObject({ kind: 'meta_subject', retry: false });
        expect(r.decisions.map((d) => d.action)).toEqual(['final']);
    });
    it('(i) strip mode, error_object -> retry:false, nothing yielded', async () => {
        const r = await run(['{"error": "boom"}\n\nA real paragraph.'], 'strip');
        expect(r.out).toEqual([]);
        expect(r.error).toMatchObject({ kind: 'error_object', retry: false });
        expect(r.decisions.map((d) => d.action)).toEqual(['final']);
    });
    it('(i2) strip mode: an error object in paragraph 2 is final as well', async () => {
        const r = await run(['The user is asking a.\n\n{"error": "boom"}'], 'strip');
        expect(r.error).toMatchObject({ kind: 'error_object', retry: false });
    });
    it('the mode is read at the trip, not at the start: a ctl that flips between chunks trips in the mode of the moment', async () => {
        let mode: GuardMode = 'retry';
        async function* source() { yield 'The user is '; mode = 'strip'; yield 'asking x.\n\nClean.'; }
        const out: string[] = [];
        for await (const c of guardAnswerHead(source(), { mode: () => mode })) out.push(c);
        expect(out.join('')).toBe('Clean.');
    });
    it('(k) onDecision fires exactly once on every path', async () => {
        const paths: Array<[string[], GuardMode]> = [
            [['Fine.'], 'retry'], [['The cache.'], 'retry'], [['The user is asking x.'], 'retry'], [['The user is asking x.\n\nOk.'], 'strip'],
            [['{"error": 1}'], 'strip'], [[], 'retry'], [['The user'], 'retry'],
        ];
        for (const [chunks, mode] of paths) expect((await run(chunks, mode)).decisions).toHaveLength(1);
    });
    it('closing the guard early closes its source (the request is aborted upstream)', async () => {
        let closed = false;
        async function* source() { try { yield 'Fine. '; yield 'More. '; yield 'Even more.'; } finally { closed = true; } }
        const it = guardAnswerHead(source(), { mode: () => 'retry' });
        await it.next();
        await it.return(undefined);
        expect(closed).toBe(true);
    });
});
