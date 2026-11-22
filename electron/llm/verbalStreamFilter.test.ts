import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { filterVerbalLines, extractSuggestions, stripSuggestionBlock, stripSpokenNotation, cutAtWordBudget, filterCodeFences, SPOKEN_WORD_GUARD, extractCues, stripCueBlock, trimCues, type Suggestion } from './verbalStreamFilter';
import { CUES_SENTINEL } from './prompts';
import { ANSWER_RESTART } from './streamTaps';

/** Feed `text` through the filter in fixed-size chunks; return concatenated output. */
async function runFilter(text: string, chunkSize = 6): Promise<string> {
    async function* source() {
        for (let i = 0; i < text.length; i += chunkSize) {
            yield text.slice(i, i + chunkSize);
        }
    }
    let out = '';
    for await (const c of filterVerbalLines(source())) out += c;
    return out;
}

describe('filterVerbalLines semantics (parity with original)', () => {
    it('passes normal multi-line prose through unchanged', async () => {
        const text = 'Transformers use attention.\nEvery token attends to every other token.';
        expect(await runFilter(text)).toBe(text);
    });

    it('drops Time:/Space: complexity bullets and clarifying-back lines', async () => {
        const text = 'Quicksort partitions around a pivot.\nTime: O(n log n) average.\nWould you like me to go deeper?\nIt is in-place.';
        expect(await runFilter(text)).toBe('Quicksort partitions around a pivot.\nIt is in-place.');
    });

    it('rewrites meta-preamble openers, keeping the substance', async () => {
        const text = 'I will explain the Transformer as a communication system between words.';
        expect(await runFilter(text)).toBe('The Transformer as a communication system between words.');
    });

    it('keeps the original line when stripping would leave a dangler', async () => {
        const text = "I'll explain with an analogy about mail sorting in a busy office.";
        expect(await runFilter(text)).toBe(text);
    });

    it('drops preamble lines whose remaining substance is too small', async () => {
        const text = "I'll explain X.";
        expect(await runFilter(text)).toBe('');
    });

    it('produces identical output regardless of chunk boundaries', async () => {
        const text = "I'm going to walk you through the retry logic first.\nTime: O(1).\nThe cache evicts the least recently used entry.";
        const outputs = await Promise.all([1, 3, 7, 50, 1000].map(n => runFilter(text, n)));
        for (const o of outputs) expect(o).toBe(outputs[0]);
        expect(outputs[0]).toBe('The retry logic first.\nThe cache evicts the least recently used entry.');
    });
});

describe('filterVerbalLines streaming behavior', () => {
    it('yields within a single-paragraph answer before the source ends', async () => {
        // One paragraph, NO newlines — the shape the verbal prompt produces.
        const sentence = 'Transformers work by letting every word in a sentence look at every other word and decide which ones matter most for its meaning, which is the attention mechanism at the core of the architecture.';
        const chunks: string[] = [];
        for (let i = 0; i < sentence.length; i += 8) chunks.push(sentence.slice(i, i + 8));

        let consumed = 0;
        async function* source() {
            for (const c of chunks) {
                consumed++;
                yield c;
            }
        }

        let consumedAtFirstYield = -1;
        let out = '';
        for await (const piece of filterVerbalLines(source())) {
            if (consumedAtFirstYield === -1) consumedAtFirstYield = consumed;
            out += piece;
        }

        expect(out).toBe(sentence);
        // First output must appear once the line prefix is disambiguated (~48 chars
        // ≈ 6 chunks of 8), NOT after the whole paragraph has been consumed.
        expect(consumedAtFirstYield).toBeGreaterThan(0);
        expect(consumedAtFirstYield).toBeLessThanOrEqual(8);
    });

    it('streams the remainder of a rewritten line after the preamble decision', async () => {
        const text = 'I will explain the Transformer architecture with attention layers stacked to build progressively richer representations of the sequence.';
        const chunks: string[] = [];
        for (let i = 0; i < text.length; i += 8) chunks.push(text.slice(i, i + 8));

        let consumed = 0;
        async function* source() {
            for (const c of chunks) {
                consumed++;
                yield c;
            }
        }

        let consumedAtFirstYield = -1;
        let out = '';
        for await (const piece of filterVerbalLines(source())) {
            if (consumedAtFirstYield === -1) consumedAtFirstYield = consumed;
            out += piece;
        }

        expect(out).toBe('The Transformer architecture with attention layers stacked to build progressively richer representations of the sequence.');
        // Rewrite decision needs the matched preamble + a little lookahead — well
        // under half the text (17 chunks total).
        expect(consumedAtFirstYield).toBeGreaterThan(0);
        expect(consumedAtFirstYield).toBeLessThanOrEqual(9);
    });
});

/** Feed `text` through the offers guard in fixed-size chunks. */
async function runStrip(text: string, chunkSize: number): Promise<{ out: string; sugg: Suggestion[] }> {
    async function* source() {
        for (let i = 0; i < text.length; i += chunkSize) yield text.slice(i, i + chunkSize);
    }
    let out = '';
    let sugg: Suggestion[] = [];
    for await (const c of stripSuggestionBlock(source(), s => { sugg = s; })) out += c;
    return { out, sugg };
}

// Flight s50b (2026-09-11): 5 of 20 in-app answers reached the candidate as "1. … 2. … 3. …"
// lists and one carried "$1 / (c + \text{rank})" — six delivery-0 grades on answers whose
// content was right. The list marker is a line-prefix decision like HARD_DROP; the rest of
// the line is ordinary speech.
describe('filterVerbalLines — list markers are unspeakable, the sentence after them is not', () => {
    const LIST = 'I validate the inputs first.\n\n1. I sort by score, breaking ties by row order.\n2. I slice the top k.\n3. I divide precision by prevalence for the lift.\n';
    it('strips "1. " / "2. " numbered markers and keeps the sentences', async () => {
        const out = await runFilter(LIST);
        expect(out).not.toMatch(/(^|\n)\s*\d+[.)]\s/);
        expect(out).toContain('I sort by score, breaking ties by row order.');
        expect(out).toContain('I divide precision by prevalence for the lift.');
    });
    it('strips "-", "*" and "•" bullet markers too', async () => {
        const out = await runFilter('- first point\n* second point\n• third point\n');
        expect(out).toBe('first point\nsecond point\nthird point\n');
    });
    it('a marker followed by a meta-preamble still gets the preamble rewrite', async () => {
        const out = await runFilter("1. I'll explain the retry logic as a budget of attempts.\n");
        expect(out).toBe('The retry logic as a budget of attempts.\n');
    });
    it('does not touch a sentence that merely starts with a number', async () => {
        expect(await runFilter('2.5 words per question word is the budget.\n')).toBe('2.5 words per question word is the budget.\n');
        expect(await runFilter('30 days of history is enough.\n')).toBe('30 days of history is enough.\n');
        expect(await runFilter('2024 was the year we moved to Kubernetes.\n')).toBe('2024 was the year we moved to Kubernetes.\n');
    });
    it('is identical for every chunk size (the marker can straddle a boundary)', async () => {
        const ref = await runFilter(LIST, 1000);
        for (const size of [1, 2, 3, 5, 7, 11]) expect(await runFilter(LIST, size)).toBe(ref);
    });
    it('leaves the __MORE__ offer lines ("1| label") alone — stripSuggestionBlock runs after this filter', async () => {
        const text = 'The answer.\n__MORE__\n1| trade-offs of vnode count\n2| hot-key handling\n';
        expect(await runFilter(text)).toBe(text);
        expect(await runFilter(text, 1)).toBe(text);
    });
});

/** Feed `text` through the notation stripper in fixed-size chunks; return concatenated output. */
async function runNotation(text: string, chunkSize = 6): Promise<string> {
    async function* source() {
        for (let i = 0; i < text.length; i += chunkSize) yield text.slice(i, i + chunkSize);
    }
    let out = '';
    for await (const c of stripSpokenNotation(source())) out += c;
    return out;
}

describe('stripSpokenNotation — formulas that start with a number are not currency', () => {
    const RRF = 'the reciprocal rank as $1 / (c + \\text{rank})$ for each list.';
    it('strips a $…$ span whose number is followed by an operator, and unwraps \\text{}', async () => {
        expect(await runNotation(RRF)).toBe('the reciprocal rank as 1 / (c + rank) for each list.');
    });
    it('keeps money: "$5 million", "$1.5M", "$5-10 million", "$50/hour", "$0.09/GB", "$120 + equity"', async () => {
        const money = 'It cost $5 million, about $1.5M a year, or $5-10 million over the term.';
        expect(await runNotation(money)).toBe(money);
        const rates = 'We paid $50/hour, S3 egress is $0.09/GB, and the offer was $120 + equity.';
        expect(await runNotation(rates)).toBe(rates);
        for (const size of [1, 3, 7]) expect(await runNotation(rates, size)).toBe(rates);
    });
    it('still treats a slash before a space or a bracket, and a power, as notation', async () => {
        expect(await runNotation('score $1/(c+rank)$ and cost $2^n$ here.')).toBe('score 1/(c+rank) and cost 2^n here.');
    });
    it('still strips the measured cases: backticks, bold, $O(\\log n)$', async () => {
        expect(await runNotation('Use `map.get(key)` in **O(1)**, not $O(\\log n)$.')).toBe('Use map.get(key) in O(1), not O(log n).');
    });
    it('strips single-asterisk emphasis (flight s50m) but keeps a spaced star', async () => {
        // 2026-09-22, s50m, S1Q03F: the hour's ONLY delivery-0 answer said "the
        // *incremental* effect". cleanNotation removed "**" and nothing else, so italic
        // emphasis reached the ear. The trailing-"*" hold already existed for exactly
        // this judgement — only the rule was missing.
        expect(await runNotation('a model to predict the *incremental* effect of the treatment.'))
            .toBe('a model to predict the incremental effect of the treatment.');
        // A star with space on both sides is multiplication or a stray bullet, not emphasis.
        expect(await runNotation('the cost is 3 * 4 per shard.')).toBe('the cost is 3 * 4 per shard.');
        // Bold still goes, and both forms in one sentence resolve.
        expect(await runNotation('**latency** matters more than *throughput* here.'))
            .toBe('latency matters more than throughput here.');
        for (const size of [1, 2, 3, 5, 9]) {
            expect(await runNotation('predict the *incremental* effect.', size)).toBe('predict the incremental effect.');
        }
    });
    it('strips a $…$ percentage ("$9.5\\%$" — 3.5 Flash, flight s50c) to "9.5%", keeping "$9.5" as money elsewhere', async () => {
        expect(await runNotation('the p99 improved by $9.5\\%$ after the change.')).toBe('the p99 improved by 9.5% after the change.');
        expect(await runNotation('the p99 improved by $9.5\\% after the change.')).toBe('the p99 improved by 9.5% after the change.');
        expect(await runNotation('it cost $9.5 per user.')).toBe('it cost $9.5 per user.');
        // Only the LaTeX form is notation: a plain percent sign after money keeps its dollar,
        // since nothing measured has ever produced "$5%" as a formula.
        expect(await runNotation('margins are $5% better.')).toBe('margins are $5% better.');
    });
    it('is identical for every chunk size (the number and its operator can straddle a boundary)', async () => {
        for (const text of [RRF, 'the value $1234567 / 2 is large.', 'the value $1   / (c) is large.', 'ends in \\text{rank}$', 'improved by $9.5\\%$ after.', 'improved by $9.5\\% after.']) {
            const ref = await runNotation(text, 1000);
            for (const size of [1, 2, 3, 4, 5, 7, 11]) expect(await runNotation(text, size)).toBe(ref);
        }
    });
    it('is identical for every chunk size on a typeset fraction, a bare \\frac, money and a mix (2026-09-30)', async () => {
        // Measured on the built filter 2026-09-30: at 1- and 2-character chunks the first
        // case spoke "About $3000 over 9500 of it." and "\frac{a}{b}" spoke "frac{a}{b}",
        // while the whole string was right. Each pair is [input, today's whole-string output],
        // and the fix keeps every one of them.
        const cases: [string, string][] = [
            ['About $\\frac{3000}{9500}$ of it.', 'About 3000 over 9500 of it.'],
            ['\\frac{a}{b}', 'a over b'],
            ['$\\frac{3000}{9500}$', '3000 over 9500'],
            ['$x^2$', 'x^2'],
            // A full stop after a pair (review of 2026-10-03, Low 2): mid-stream and at the end of the stream.
            ['That is $100,000$. Next.', 'That is 100,000. Next.'],
            ['That is $100,000$.', 'That is 100,000.'],
            ['about $120k a year', 'about $120k a year'],
            // Today's reading, not an endorsement: money glued to the word before it loses its
            // "$" (read as a closing delimiter), whole or chunked.
            ['paid US$120k a year.', 'paid US120k a year.'],
            ['About $\\frac{3000}{9500}$. That is $100,000$ a year, paid US$120k, so \\frac{a}{b} grows as $x^2$ at about $120k a year.',
                'About 3000 over 9500. That is 100,000 a year, paid US120k, so a over b grows as x^2 at about $120k a year.'],
        ];
        const mismatches: string[] = [];
        for (const [text, today] of cases) {
            const whole = await runNotation(text, text.length);
            if (whole !== today) mismatches.push(`whole ${JSON.stringify(text)} gave ${JSON.stringify(whole)}`);
            for (const size of [1, 2, 3, 7]) {
                const out = await runNotation(text, size);
                if (out !== whole) mismatches.push(`${JSON.stringify(text)} at ${size} gave ${JSON.stringify(out)}`);
            }
        }
        expect(mismatches).toEqual([]);
    });
    it('leaves a "$$" run after a pair split as it was: the closing-dollar fix must not reach display math', async () => {
        // "$$" runs are chunk-sensitive before and after the fix above (display math is not
        // handled); the fix must not add a chunk size to them. This one is right at 7 today.
        const text = 'it was $\\sim$$$5 more.';
        expect(await runNotation(text, 7)).toBe(await runNotation(text, text.length));
    });
});

describe('stripSpokenNotation — a payload is known by {", not by a bare "{" (same decision as cutAtWordBudget, c699638)', () => {
    // A card is JSON.stringify of an object, which always starts with {" ; a spoken answer that
    // opens on a brace literal is speech, and its notation must not reach the reader.
    it('a spoken answer that OPENS on a brace literal is stripped, for every chunk size', async () => {
        for (const lead of ['', ' \n']) {
            const text = lead + '{} is `x` and **y**.';
            for (const size of [1, 2, 3, text.length]) expect(await runNotation(text, size)).toBe(lead + '{} is x and y.');
        }
    });
    it('a card still passes byte-identical at chunk sizes 1, 2 and 3, whole, and when blank-led', async () => {
        const card = JSON.stringify({ __negotiationCoaching: { tacticalNote: 'Say `x` and **y**.\nAsk for $120k.' } });
        for (const lead of ['', ' \n']) {
            const text = lead + card;
            for (const size of [1, 2, 3, text.length]) expect(await runNotation(text, size)).toBe(text);
        }
    });
    it('a stream that is only "{" is emitted unchanged', async () => {
        expect(await runNotation('{', 1)).toBe('{');
    });
});

describe('extractSuggestions — splitting the spoken answer from its expansion offers', () => {
    const ANSWER = 'Consistent hashing keeps key movement small when a node joins.';

    it('returns the whole text and no offers when the model correctly stayed silent', () => {
        // The common case: a complete short answer needs no offers. Measured 0/24
        // spurious blocks on trivial questions, so this path is the norm, not the edge.
        expect(extractSuggestions(ANSWER)).toEqual({ answer: ANSWER, suggestions: [] });
    });

    it('splits the answer from the offers and parses the labels', () => {
        const { answer, suggestions } = extractSuggestions(
            `${ANSWER}\n__MORE__\n1| trade-offs of vnode count\n2| hot-key handling on the ring\n`,
        );
        expect(answer).toBe(ANSWER);
        expect(suggestions).toEqual([
            { n: 1, label: 'trade-offs of vnode count' },
            { n: 2, label: 'hot-key handling on the ring' },
        ]);
    });

    it('drops stray prose inside the block rather than leaking it into a chip', () => {
        const { suggestions } = extractSuggestions(
            `${ANSWER}\n__MORE__\nHere are some things I left out:\n1| vnode count trade-offs\n`,
        );
        expect(suggestions).toEqual([{ n: 1, label: 'vnode count trade-offs' }]);
    });

    it('never leaves the sentinel in the spoken answer', () => {
        const { answer } = extractSuggestions(`${ANSWER}\n__MORE__\n1| something\n`);
        expect(answer).not.toContain('__MORE__');
        expect(answer).not.toMatch(/\d\|/);
    });
});

describe('stripSuggestionBlock — the block must never flash on screen mid-stream', () => {
    const FULL = 'Bloom filters answer membership fast.\n__MORE__\n1| false positive rate math\n2| counting filters for deletes\n';
    const SPOKEN = 'Bloom filters answer membership fast.';

    // Chunk sizes chosen to straddle the sentinel: at 1 and 3 the string "__MORE__"
    // is split across boundaries, which is exactly when a naive indexOf leaks "__MO".
    it.each([1, 3, 4, 7, 500])('suppresses the block at chunk size %i', async (size) => {
        const { out, sugg } = await runStrip(FULL, size);
        expect(out).not.toContain('__MORE__');
        expect(out).not.toContain('__MO');
        expect(out.trim()).toBe(SPOKEN);
        expect(sugg.map(s => s.label)).toEqual(['false positive rate math', 'counting filters for deletes']);
    });

    it('passes an answer with no block through byte-for-byte', async () => {
        const { out, sugg } = await runStrip(SPOKEN, 3);
        expect(out).toBe(SPOKEN);
        expect(sugg).toEqual([]);
    });

    it('reports an empty array (not a missing call) when no offers were made', async () => {
        // Callers rely on exactly one callback per stream; a never-fired callback
        // would leave a UI spinner waiting forever.
        let called = 0;
        async function* src() { yield 'Short and complete.'; }
        for await (const _ of stripSuggestionBlock(src(), () => { called++; })) { /* drain */ }
        expect(called).toBe(1);
    });

    it('does not mistake ordinary underscores in prose for the sentinel', async () => {
        const text = 'Use snake_case for names, and __init__ is the constructor.';
        const { out, sugg } = await runStrip(text, 2);
        expect(out).toBe(text);
        expect(sugg).toEqual([]);
    });
});

describe('the offers block BEFORE the spoken answer (spec 2026-09-30 offers-before-answer): the answer is shown, the offers are kept', () => {
    // The guard writes one console.warn line per stream whose offers block leads (spec §4). Silenced here so the run's
    // output stays clean, restored after every case (a failing one included), and read back by the log-line case.
    beforeEach(() => { vi.spyOn(console, 'warn').mockImplementation(() => {}); });
    afterEach(() => { vi.restoreAllMocks(); });
    const PROSE = 'Ten million vectors take about thirty gigabytes in float32, so I would quantise to int8 first.';
    const OFFERS = '__MORE__\n1| cold start mitigation\n2| GPU node pools\n';
    const TWO = [{ n: 1, label: 'cold start mitigation' }, { n: 2, label: 'GPU node pools' }];
    const AB = [{ n: 1, label: 'a b' }];
    const ABCD = [{ n: 1, label: 'a b' }, { n: 2, label: 'c d' }];
    /** Feed `chunks` through the guard; record how many source chunks had been handed out when the first non-blank piece was yielded (-1: never). */
    async function runStripTimed(chunks: string[]): Promise<{ out: string; sugg: Suggestion[] | null; calls: number; shownAfter: number }> {
        let seen = 0, shownAfter = -1, sugg: Suggestion[] | null = null, calls = 0, out = '';
        async function* source() { for (const c of chunks) { seen++; yield c; } }
        for await (const p of stripSuggestionBlock(source(), (s) => { sugg = s; calls++; })) { if (shownAfter === -1 && p.trim()) shownAfter = seen; out += p; }
        return { out, sugg, calls, shownAfter };
    }
    const cut = (text: string, size: number): string[] => { const o: string[] = []; for (let i = 0; i < text.length; i += size) o.push(text.slice(i, i + size)); return o; };

    it('extractSuggestions: offers first, then the answer — the answer is the text after the block, the offers are kept', () => {
        expect(extractSuggestions(`${OFFERS}\n${PROSE}`)).toEqual({ answer: PROSE, suggestions: TWO });   // today { answer: '', suggestions: TWO }
    });
    it('extractSuggestions: offers first, the answer, then a second block — both blocks are offers, the answer ends at the second sentinel', () => {
        expect(extractSuggestions(`${OFFERS}${PROSE}\n__MORE__\n3| a later thought\n`)).toEqual({ answer: PROSE, suggestions: [...TWO, { n: 3, label: 'a later thought' }] });
    });
    it('extractSuggestions: offers only — no answer, as today; a true block-only reply stays a failure by the cue spec', () => {
        expect(extractSuggestions(OFFERS)).toEqual({ answer: '', suggestions: TWO });
        expect(extractSuggestions('__MORE__\n1| a b\n\n')).toEqual({ answer: '', suggestions: AB });
    });
    it('extractSuggestions: the answer first — unchanged; a blank line before the sentinel is still "answer first", and a stray line inside a TRAILING block is still dropped', () => {
        expect(extractSuggestions(`${PROSE}\n\n${OFFERS}`)).toEqual({ answer: PROSE, suggestions: TWO });
        expect(extractSuggestions(`${PROSE}\n__MORE__\nHere is what I left out:\n1| a b\n`)).toEqual({ answer: PROSE, suggestions: AB });
    });
    it('extractSuggestions: a digit-led answer after the offers is the answer, not an offer', () => {
        expect(extractSuggestions('__MORE__\n1| a b\n10 million vectors fit.')).toEqual({ answer: '10 million vectors fit.', suggestions: AB });
    });
    it('extractSuggestions: the known edge, stated — an offer-shaped line AFTER the answer began, with no second sentinel, is answer text (0 of 624 saved replies)', () => {
        expect(extractSuggestions(`__MORE__\n1| a b\n${PROSE}\n2| c d\n`)).toEqual({ answer: `${PROSE}\n2| c d\n`, suggestions: AB });
    });

    // The shape of 9 of 624 saved replies: the offers, a blank line, then one paragraph with no newline until the end.
    it.each([1, 3, 7, 40])('streaming, offers first then a one-paragraph answer, chunk size %i: the answer is released on the chunk that carries its first character, the output is the answer, the offers arrive once', async (size) => {
        const text = `${OFFERS}\n${PROSE}`;
        const r = await runStripTimed(cut(text, size));
        expect(r.shownAfter).toBe(Math.floor(text.indexOf('Ten') / size) + 1);   // 54, 18, 8, 2 of 147, 49, 21, 4 chunks (today -1: nothing is ever shown)
        expect(r.out.trim()).toBe(PROSE);
        expect(r.out).not.toContain('__MORE__');
        expect(r.sugg).toEqual(TWO);
        expect(r.calls).toBe(1);
    });
    it('streaming: the last offer line, the blank line and the answer arriving in one chunk — the answer is released inside that chunk', async () => {
        expect(await runStripTimed(['__MORE__\n1| a b\n', '2| c d\n\nTen ', 'million.'])).toEqual({ out: 'Ten million.', sugg: ABCD, calls: 1, shownAfter: 2 });
    });

    // The partial line after the offers: the early close's question on the offer grammar (CUE_LINE_PREFIX). A third chunk
    // completes the line, so a HOLD and a CLOSE differ by WHEN the first piece was shown: a held partial from chunk 3 (or
    // never, when it becomes an offer), a closed one from chunk 2. Each row is pinned against extractSuggestions too.
    const LEAD = '__MORE__\n1| a b\n';
    const ROWS: Array<[string, string, string, number, string, Suggestion[]]> = [
        // [state, partial (chunk 2), rest (chunk 3), shownAfter, answer, offers]
        ['empty: held', '', '2| c d\nZ', 3, 'Z', ABCD],
        ['whitespace only: held', '  ', '\n2| c d\nZ', 3, 'Z', ABCD],
        ['digits: held', '2', '| c d\nZ', 3, 'Z', ABCD],
        ['digits and the bar: held', '2|', ' c d\nZ', 3, 'Z', ABCD],
        ['a partial offer line: held to its newline', '2| c', ' d\nZ', 3, 'Z', ABCD],
        ['digits, the bar, a CR, then the label (CRLF after the bar): held — the same expression as the cue block', '2|\rc d', '\nZ', 3, 'Z', ABCD],
        ['a partial offer line ending in CR (CRLF, boundary between \\r and \\n): held', '2| c d\r', '\nZ', 3, 'Z', ABCD],
        ['prose: closes — the answer begins', 'Ten', ' million\nZ', 2, 'Ten million\nZ', AB],
        ['prose that starts with a number: closes', '10 million', ' vectors\nZ', 2, '10 million vectors\nZ', AB],
        ['a list marker: closes', '2.', ' First\nZ', 2, '2. First\nZ', AB],
        ['a second sentinel: closes the block, is held as a sentinel prefix, and opens a second leading block', '_', '_MORE__\n2| c d\nZ', 3, 'Z', ABCD],
        ['an underscore that is not a sentinel: closes, and is answer text', '_', 'x\nZ', 3, '_x\nZ', AB],
    ];
    it.each(ROWS)('the partial line after the offers — %s', async (_state, partial, rest, shownAfter, answer, offers) => {
        const r = await runStripTimed([LEAD, partial, rest]);
        expect(r.shownAfter).toBe(shownAfter);
        expect(r.out).toBe(answer);
        expect(r.sugg).toEqual(offers);
        expect(r.calls).toBe(1);
        expect(extractSuggestions(LEAD + partial + rest)).toEqual({ answer, suggestions: offers });
    });

    it('whitespace yielded before the sentinel is not spoken text: the block still leads', async () => {
        expect(await runStripTimed(['\n', '__MORE__\n1| a b\n', 'Ten'])).toEqual({ out: '\nTen', sugg: AB, calls: 1, shownAfter: 3 });
    });

    // MAIN's path without cues, and every answer that keeps the asked order: nothing may change here.
    it.each([1, 3, 4, 7, 500])("the answer first (today's order) at chunk size %i: byte-identical up to the sentinel, the offers as before", async (size) => {
        const FULL = 'Bloom filters answer membership fast.\n__MORE__\n1| false positive rate math\n2| counting filters for deletes\n';
        const r = await runStripTimed(cut(FULL, size));
        expect(r.out).toBe('Bloom filters answer membership fast.\n');
        expect(r.sugg).toEqual([{ n: 1, label: 'false positive rate math' }, { n: 2, label: 'counting filters for deletes' }]);
        expect(r.calls).toBe(1);
        expect(r.shownAfter).toBe(1);
    });
    it('a trailing block with a stray line, streamed: the stray line is dropped, not shown (today\'s rule; the block does not lead)', async () => {
        expect(await runStripTimed(['Answer first.\n', '__MORE__\nHere is more:\n1| a b\n'])).toEqual({ out: 'Answer first.\n', sugg: AB, calls: 1, shownAfter: 1 });
    });
    it('offers only, streamed: nothing is shown, the offers arrive once — as today', async () => {
        expect(await runStripTimed(cut(OFFERS, 4))).toEqual({ out: '', sugg: TWO, calls: 1, shownAfter: -1 });
    });
    it('the stream ends on a held partial after the offers: a complete offer line is an offer, anything else is shown as answer text', async () => {
        expect(await runStripTimed([LEAD, '2| c d'])).toEqual({ out: '', sugg: ABCD, calls: 1, shownAfter: -1 });
        expect(await runStripTimed([LEAD, '2|'])).toEqual({ out: '2|', sugg: AB, calls: 1, shownAfter: 2 });   // today: out '' (the tail)
    });
    it.each([1, 3, 4, 7, 500])('streaming equals extractSuggestions at chunk size %i for a leading block, the answer and a trailing block', async (size) => {
        const text = `${OFFERS}${PROSE}\n__MORE__\n3| a later thought\n`;
        const r = await runStripTimed(cut(text, size));
        const whole = extractSuggestions(text);
        expect(r.out.trim()).toBe(whole.answer);
        expect(r.sugg).toEqual(whole.suggestions);
        expect(r.calls).toBe(1);
    });
    it('logs one fixed line per stream when the block leads (the live proof that the branch fired; the build marker), and none when the answer comes first', async () => {
        const warn = vi.mocked(console.warn);   // the describe's silent spy (beforeEach); restored by its afterEach
        await runStripTimed([LEAD, '_', '_MORE__\n2| c d\nZ']);   // two leading blocks, one line
        expect(warn.mock.calls.map((c) => String(c[0]))).toEqual(['[verbalStreamFilter] stripSuggestionBlock: offers block before the spoken answer (shown after it)']);
        warn.mockClear();
        await runStripTimed(cut('Answer first.\n__MORE__\n1| a b\n', 5));
        expect(warn).not.toHaveBeenCalled();
    });
});

describe('cutAtWordBudget (spec 2026-09-04 §4)', () => {
    it('fix-1119 A: ANSWER_RESTART passes through, drops the dead stream\'s held tail and restarts the count', async () => {
        async function* src() { yield 'One two three. Four fi'; yield ANSWER_RESTART; yield 'Alpha beta.'; }
        const done: any[] = []; const out: string[] = [];
        for await (const c of cutAtWordBudget(src(), { limit: 80, floor: 2, onDone: (r) => done.push(r) })) out.push(c);
        const at = out.indexOf(ANSWER_RESTART);
        expect(out.slice(0, at)).toEqual(['One two three.']);   // " Four fi" was held (buffer mode past floor) and is dropped
        expect(out.slice(at + 1).join('')).toBe('Alpha beta.');
        expect(done).toEqual([{ words: 2, cut: false, allowance: false }]);
    });

    /** n distinct words ending in a period — sentence i of an answer. */
    const sentence = (n: number, i: number) => Array.from({ length: n }, (_, k) => `w${i}x${k}`).join(' ') + '.';
    const words = (s: string) => (s.match(/\S+/g) ?? []).length;
    async function* chunked(text: string, size: number): AsyncGenerator<string> {
        for (let i = 0; i < text.length; i += size) yield text.slice(i, i + size);
    }
    async function run(text: string, size = 7, opts: Partial<{ limit: number; floor: number }> = {}) {
        const done: any[] = [];
        const src = chunked(text, size);
        const ret = vi.spyOn(src, 'return');
        let out = '';
        for await (const c of cutAtWordBudget(src, { limit: 80, floor: 40, ...opts, onDone: (r) => done.push(r) })) out += c;
        return { out, done, ret };
    }

    it('six 20-word sentences: emits four (80 words), cuts at the sentence end, closes the source without draining it', async () => {
        const text = [1, 2, 3, 4, 5, 6].map((i) => sentence(20, i)).join(' ');
        const { out, done, ret } = await run(text);
        expect(words(out)).toBe(80);
        expect(out.trim()).toBe([1, 2, 3, 4].map((i) => sentence(20, i)).join(' '));
        expect(done).toEqual([{ words: 80, cut: true, allowance: false }]);
        // returning out of the for-await closes the source (IteratorClose) — the SDK stream honours it
        expect(ret).toHaveBeenCalled();
    });
    it('a last sentence that would cross the limit is dropped at end of stream (no source close needed)', async () => {
        const text = [1, 2, 3, 4, 5].map((i) => sentence(20, i)).join(' ');
        const { out, done } = await run(text);
        expect(words(out)).toBe(80);
        expect(done).toEqual([{ words: 80, cut: true, allowance: false }]);
    });
    it('30 + 60 words: the second sentence starts under the floor and is kept whole (allowance)', async () => {
        const text = sentence(30, 1) + ' ' + sentence(60, 2);
        const { out, done } = await run(text);
        expect(words(out)).toBe(90);
        expect(done).toEqual([{ words: 90, cut: false, allowance: true }]);
    });
    it('floor equal to the limit (spec 2026-09-05 §3): the sentence in progress at 80 finishes; the next one is dropped', async () => {
        const text = [1, 2, 3, 4].map((i) => sentence(30, i)).join(' ');   // ends at 30, 60, 90, 120
        const { out, done, ret } = await run(text, 7, { floor: 80 });
        expect(words(out)).toBe(90);          // the third sentence started at 60 < 80 and streams whole past 80
        expect(done).toEqual([{ words: 90, cut: true, allowance: true }]);
        // The fourth sentence is also the last in the source, so its terminator
        // is never confirmed (no chunk ever supplies whitespace after the final
        // "."); the cut is decided only once the source ends naturally, so there
        // is nothing left on it to close early.
        expect(ret).not.toHaveBeenCalled();
    });
    it('a single 95-word sentence is never cut inside; the next sentence is dropped', async () => {
        const text = sentence(95, 1) + ' ' + sentence(10, 2);
        const { out, done } = await run(text);
        expect(words(out)).toBe(95);
        expect(done).toEqual([{ words: 95, cut: true, allowance: true }]);
    });
    it('an answer under the limit passes through unchanged', async () => {
        const text = sentence(25, 1) + ' ' + sentence(30, 2);
        const { out, done } = await run(text);
        expect(out).toBe(text);
        expect(done).toEqual([{ words: 55, cut: false, allowance: false }]);
    });
    it('output is identical for every chunk size', async () => {
        const text = [1, 2, 3, 4, 5, 6].map((i) => sentence(20, i)).join(' ');
        const outs = await Promise.all([1, 3, 7, 50, 1000].map((n) => run(text, n).then((r) => r.out)));
        for (const o of outs) expect(o).toBe(outs[0]);
    });
    it('a decimal or a terminator split across chunks does not end a sentence', async () => {
        // 45 words already emitted → buffer mode; "3.5" straddles a chunk boundary inside the next sentence.
        const text = sentence(22, 1) + ' ' + sentence(23, 2) + ' The p99 is 3.5 seconds on the old path and 1.2 on the new one.';
        const { out, done } = await run(text, 5);
        expect(out).toBe(text);
        expect(done[0].cut).toBe(false);
    });
    it('streams before the floor: the first yield arrives before the source is drained', async () => {
        const text = [1, 2, 3, 4, 5, 6].map((i) => sentence(20, i)).join(' ');
        const chunks: string[] = [];
        for (let i = 0; i < text.length; i += 8) chunks.push(text.slice(i, i + 8));
        let consumed = 0;
        async function* source() { for (const c of chunks) { consumed++; yield c; } }
        let atFirst = -1;
        for await (const _ of cutAtWordBudget(source(), { limit: 80, floor: 40 })) { if (atFirst === -1) atFirst = consumed; }
        expect(atFirst).toBeLessThan(chunks.length / 4);
    });
    it('a consumer that stops early gets no onDone (no budget line for an aborted answer)', async () => {
        const done: any[] = [];
        const gen = cutAtWordBudget(chunked(sentence(20, 1) + ' ' + sentence(20, 2), 7), { limit: 80, floor: 40, onDone: (r) => done.push(r) });
        for await (const _ of gen) break;
        expect(done).toEqual([]);
    });
    it('an answer with no sentence terminator anywhere is stopped at the hard ceiling (2 × limit)', async () => {
        // Stream mode is left only when a sentence end is emitted, so without a
        // single [.!?] the whole answer used to stream through (probed: 200
        // words → words=200 cut=no allowance=yes).
        const text = Array.from({ length: 200 }, (_, k) => `w${k}`).join(' ');
        const { out, done, ret } = await run(text);
        // The ceiling trims the piece at a word boundary, so it stops at exactly
        // 2 × 80 — the overshoot is not left to the chunk size.
        expect(words(out)).toBe(160);
        expect(done).toEqual([{ words: 160, cut: true, allowance: true }]);
        expect(ret).toHaveBeenCalled();
    });
    it('a __model_source__ sentinel chunk passes through verbatim and is not counted as words', async () => {
        // withVerbalFallback yields this INSIDE the chain this stage wraps.
        const sentinel = '__model_source:gemini-3.5-flash-lite (fallback)__';
        const answer = sentence(25, 1) + ' ' + sentence(30, 2);
        async function* src(): AsyncGenerator<string> {
            yield sentinel;
            for (let i = 0; i < answer.length; i += 7) yield answer.slice(i, i + 7);
        }
        const done: any[] = [];
        let out = '';
        for await (const c of cutAtWordBudget(src(), { limit: 80, floor: 40, onDone: (r) => done.push(r) })) out += c;
        expect(out).toBe(sentinel + answer);
        expect(done).toEqual([{ words: 55, cut: false, allowance: false }]);
    });
});

describe('SPOKEN_WORD_GUARD — the verbal stream is clamped at 200 words and never cut under it (flight s50c, 2026-09-12)', () => {
    const sentence = (n: number, i: number) => Array.from({ length: n }, (_, k) => `w${i}x${k}`).join(' ') + '.';
    const words = (s: string) => (s.match(/\S+/g) ?? []).length;
    async function run(text: string) {
        const src = (async function* () { for (let i = 0; i < text.length; i += 9) yield text.slice(i, i + 9); })();
        let done: any = null;
        let out = '';
        for await (const c of cutAtWordBudget(src, { ...SPOKEN_WORD_GUARD, onDone: (r) => { done = r; } })) out += c;
        return { out, done };
    }
    it('clamps at 200 and buffers whole sentences from 120, leaving 80 words for the next one to fit in', () => {
        expect(SPOKEN_WORD_GUARD).toEqual({ limit: 200, floor: 120, ceiling: 200 });
    });
    it('a 170-word answer in four sentences — the longest the bare arm produced — streams whole, uncut', async () => {
        const text = [1, 2, 3, 4].map((i) => sentence(i === 4 ? 50 : 40, i)).join(' ');
        const { out, done } = await run(text);
        expect(words(out)).toBe(170);
        expect(out).toBe(text);
        expect(done).toEqual({ words: 170, cut: false, allowance: false });
    });
    it('an 80-word answer to a short question is no longer cut at 80: the old question-scaled limit is gone', async () => {
        const text = [1, 2, 3, 4, 5, 6].map((i) => sentence(20, i)).join(' ');   // 120 words
        const { out, done } = await run(text);
        expect(words(out)).toBe(120);
        expect(done).toEqual({ words: 120, cut: false, allowance: false });
    });
    it('an answer of exactly 200 words is not cut and keeps its last word and full stop', async () => {
        const text = [1, 2, 3, 4, 5].map((i) => sentence(40, i)).join(' ');   // exactly 200 words
        const { out, done } = await run(text);
        expect(out).toBe(text);
        expect(done).toEqual({ words: 200, cut: false, allowance: false });
    });
    it('stops a 230-word runaway on its last FINISHED sentence, not mid-sentence, for every chunk size', async () => {
        // Sentences end at 46, 92, 138, 184, 230 words. The fifth would pass 200, so the answer
        // ends at 184 with its full stop. Flight s50i (2026-09-18) is why: the app cut S2Q07 at
        // exactly 200 words mid-sentence while the same prompt answered offline ran to 218, and
        // the grader marked the in-app answer weak for the ending it never reached.
        const text = [1, 2, 3, 4, 5].map((i) => sentence(46, i)).join(' ');
        for (const size of [1, 3, 9, 40, 5000]) {
            const src = (async function* () { for (let i = 0; i < text.length; i += size) yield text.slice(i, i + size); })();
            let done: any = null;
            let out = '';
            for await (const c of cutAtWordBudget(src, { ...SPOKEN_WORD_GUARD, onDone: (r) => { done = r; } })) out += c;
            expect(words(out)).toBe(184);
            expect(done).toEqual({ words: 184, cut: true, allowance: false });
            // A prefix of the answer that stops on a sentence terminator — nothing dangles.
            expect(text.startsWith(out)).toBe(true);
            expect(out.trimEnd()).toMatch(/[.!?]$/);
        }
    });

    it('a sentence that would cross 200 is dropped whole rather than truncated', async () => {
        // 148 words in short sentences, then one 60-word sentence: 148 + 60 = 208 > 200.
        const text = [1, 2, 3, 4].map((i) => sentence(37, i)).join(' ') + ' ' + sentence(60, 9);
        const { out, done } = await run(text);
        expect(words(out)).toBe(148);
        expect(done).toEqual({ words: 148, cut: true, allowance: false });
        expect(out.trimEnd()).toMatch(/[.!?]$/);
        expect(out).not.toContain('w9x0');   // not one word of the dropped sentence leaked out
    });

    it('one runaway sentence with no terminator still stops at the 200-word ceiling — there is no boundary to keep', async () => {
        const src = (async function* () { for (let i = 0; i < 260; i++) yield `w${i} `; })();
        let done: any = null;
        let out = '';
        for await (const c of cutAtWordBudget(src, { ...SPOKEN_WORD_GUARD, onDone: (r) => { done = r; } })) out += c;
        expect(words(out)).toBe(200);
        expect(done).toMatchObject({ cut: true, words: 200 });
    });
    it('cutAtWordBudget honours an explicit ceiling below 2 × limit', async () => {
        // 250 words, no terminator anywhere: stops at the ceiling
        const src = (async function* () { for (let i = 0; i < 250; i++) yield `w${i} `; })();
        let done: any = null;
        const out: string[] = [];
        for await (const c of cutAtWordBudget(src, { limit: 150, floor: 150, ceiling: 200, onDone: (r) => { done = r; } })) out.push(c);
        expect(out.join('').trim().split(/\s+/)).toHaveLength(200);
        expect(done).toMatchObject({ cut: true, words: 200 });
    });

    // streamChat's knowledge short-circuit answers with one JSON object ({"__negotiationCoaching":…}),
    // not speech. Stopped on a sentence end like a runaway answer, it would reach the renderer as
    // JSON that does not parse, and be shown as raw text instead of the coaching card.
    const payload = JSON.stringify({ __negotiationCoaching: { exactScript: [1, 2, 3, 4, 5].map((i) => sentence(46, i)).join(' ') } });
    it('a structured payload in place of speech is not words: it passes whole past 200, and none of it is counted', async () => {
        const { out, done } = await run(payload);
        expect(out).toBe(payload);
        expect(done).toEqual({ words: 0, cut: false, allowance: false });
    });
    it('a payload is known by its first non-blank characters ({"), not by its first chunk', async () => {
        const src = (async function* () { yield ' '; yield '\n'; yield payload; })();
        let out = '';
        for await (const c of cutAtWordBudget(src, { ...SPOKEN_WORD_GUARD })) out += c;
        expect(out).toBe(' \n' + payload);
    });
    it('a spoken answer that merely contains a brace is still clamped', async () => {
        // 5 words, then sentences ending at 51, 97, 143, 189 and 235: the last would pass 200.
        const text = 'The {} literal is empty. ' + [1, 2, 3, 4, 5].map((i) => sentence(46, i)).join(' ');
        const { out, done } = await run(text);
        expect(words(out)).toBe(189);
        expect(done).toEqual({ words: 189, cut: true, allowance: false });
    });
    // A card is told from speech by "{\"" — the start of JSON.stringify of an object — not by a bare
    // "{": an answer that opens on a brace-literal ("{} is the empty dict…") is speech and is clamped.
    it('a spoken answer that OPENS on a brace literal is still clamped, for every chunk size', async () => {
        const body = [1, 2, 3, 4, 5, 6].map((i) => sentence(46, i)).join(' ');   // 276 words
        for (const lead of ['{} is empty. ', '{x} is a set. ']) {
            for (const size of [1, 2, 3, 1e6]) {
                const text = lead + body;
                const src = (async function* () { for (let i = 0; i < text.length; i += size) yield text.slice(i, i + size); })();
                let done: any = null;
                let out = '';
                for await (const c of cutAtWordBudget(src, { ...SPOKEN_WORD_GUARD, onDone: (r) => { done = r; } })) out += c;
                expect(done.cut).toBe(true);
                expect(done.words).toBeGreaterThan(180);
                expect(done.words).toBeLessThanOrEqual(200);
                expect(words(out)).toBe(done.words);
                expect(out.startsWith(lead)).toBe(true);
            }
        }
    });
    it('a stream that is only "{" is emitted unchanged', async () => {
        const src = (async function* () { yield '{'; })();
        let done: any = null;
        let out = '';
        for await (const c of cutAtWordBudget(src, { ...SPOKEN_WORD_GUARD, onDone: (r) => { done = r; } })) out += c;
        expect(out).toBe('{');
        expect(done).toMatchObject({ cut: false });
    });
    it('a payload still passes whole at chunk sizes 1, 2 and 3, and when blank-led', async () => {
        for (const size of [1, 2, 3]) {
            for (const lead of ['', ' \n']) {
                const text = lead + payload;
                const src = (async function* () { for (let i = 0; i < text.length; i += size) yield text.slice(i, i + size); })();
                let done: any = null;
                let out = '';
                for await (const c of cutAtWordBudget(src, { ...SPOKEN_WORD_GUARD, onDone: (r) => { done = r; } })) out += c;
                expect(out).toBe(text);
                expect(() => JSON.parse(out)).not.toThrow();
                expect(done).toEqual({ words: 0, cut: false, allowance: false });
            }
        }
    });
});

/**
 * filterCodeFences lived as a private method on WhatToAnswerLLM, so the offline flight arms
 * — which replay the shipped chain to score a model — never ran it. Flight s50k paid for
 * that: the SQL answer scored delivery 0 ("correct query, but a raw code block") on two of
 * the 3.1 reps and the coding answer on two of the 3.5 reps, while the SAME question answered
 * in-app scored 2/2/1, because the app suppresses the fence and the arm did not. Both bands
 * were understated by roughly two, and the focused-five re-pick ranked those questions as
 * hard when they are not. Exported so one implementation serves the app and the measurement.
 */
describe('filterCodeFences — the app suppresses fenced blocks, and so must the arms', () => {
    async function* feed(...cs: string[]) { for (const c of cs) yield c; }
    const run = async (...cs: string[]) => {
        let out = '';
        for await (const c of filterCodeFences(feed(...cs))) out += c;
        return out;
    };

    it('suppresses a fenced block and keeps the prose around it', async () => {
        const src = 'I would left join on the event table.\n```sql\nSELECT 1;\n```\nThat keeps zero-call rows.';
        const out = await run(src);
        expect(out).not.toContain('SELECT');
        expect(out).not.toContain('```');
        expect(out).toContain('I would left join on the event table.');
        expect(out).toContain('That keeps zero-call rows.');
    });

    it('suppresses it when the text arrives one character at a time', async () => {
        const src = 'Here it is.\n```python\nimport numpy as np\n```\nDone.';
        const out = await run(...src.split(''));
        expect(out).not.toContain('import numpy');
        expect(out).not.toMatch(/`/);
    });

    it('leaves a fence-free answer untouched apart from stray backticks', async () => {
        expect(await run('Use a left join and keep the filters in the ON clause.'))
            .toBe('Use a left join and keep the filters in the ON clause.');
    });
});

/** Feed `text` through the cue guard in fixed-size chunks. */
async function runCues(text: string, chunkSize: number): Promise<{ out: string; cues: string[] | null; calls: number }> {
    async function* source() { for (let i = 0; i < text.length; i += chunkSize) yield text.slice(i, i + chunkSize); }
    let out = '', cues: string[] | null = null, calls = 0;
    for await (const c of stripCueBlock(source(), (x) => { cues = x; calls++; })) out += c;
    return { out, cues, calls };
}

describe('extractCues — splitting the cue block from the spoken answer (cue mode, spec 2026-09-20)', () => {
    const PROSE = 'Ten million vectors take about thirty gigabytes.\nQuantizing to int eight halves it.';

    it('no sentinel at the start: no cues, text unchanged', () => {
        expect(extractCues(PROSE)).toEqual({ cues: [], prose: PROSE });
        expect(extractCues('')).toEqual({ cues: [], prose: '' });
    });
    it('one line, several lines, leading blank lines and a blank line inside the block', () => {
        expect(extractCues(`__CUES__\n1| thirty gigabytes in float32\n${PROSE}`)).toEqual({ cues: ['thirty gigabytes in float32'], prose: PROSE });
        expect(extractCues(`\n\n__CUES__\n1| thirty gigabytes\n\n2| int8, then shard\n${PROSE}`)).toEqual({ cues: ['thirty gigabytes', 'int8, then shard'], prose: PROSE });
    });
    it('the first non-cue line closes the block; that line and everything after it are prose', () => {
        expect(extractCues(`__CUES__\n1| thirty gigabytes\nnot a cue line\n2| looks like one\n`)).toEqual({ cues: ['thirty gigabytes'], prose: 'not a cue line\n2| looks like one\n' });
    });
    it('wrapping quotes are removed; an over-long line is kept whole by the parser (the display cap is trimCues)', () => {
        const long = 'one two three four five six seven eight nine ten';
        expect(extractCues(`__CUES__\n1| "thirty gigabytes"\n2| ${long}\nProse.`)).toEqual({ cues: ['thirty gigabytes', long], prose: 'Prose.' });
    });
    it('block only, no prose', () => {
        expect(extractCues('__CUES__\n1| a\n2| b\n')).toEqual({ cues: ['a', 'b'], prose: '' });
    });
    it('the sentinel it recognises is the one the prompt asks for', () => {
        expect(extractCues(`${CUES_SENTINEL}\n1| a\nProse.`).cues).toEqual(['a']);
    });
});

describe('stripCueBlock — the block must never flash on screen, and the prose must never be swallowed', () => {
    const FULL = '__CUES__\n1| thirty gigabytes in float32\n2| int8, then shard\nTen million vectors take about thirty gigabytes. Quantizing to int eight halves it.\n';
    const PROSE = 'Ten million vectors take about thirty gigabytes. Quantizing to int eight halves it.\n';

    // 1 and 3 split "__CUES__" across chunk boundaries — where a naive indexOf leaks "__CU".
    it.each([1, 3, 4, 7, 500])('strips the block at chunk size %i and matches extractCues', async (size) => {
        const { out, cues, calls } = await runCues(FULL, size);
        expect(out).not.toContain('__CUES__');
        expect(out).not.toContain('__CU');
        expect(out).toBe(extractCues(FULL).prose);
        expect(out).toBe(PROSE);
        expect(cues).toEqual(['thirty gigabytes in float32', 'int8, then shard']);
        expect(calls).toBe(1);
    });
    it('passes an answer with no block through byte-for-byte and reports an empty array, once', async () => {
        const { out, cues, calls } = await runCues(PROSE, 3);
        expect(out).toBe(PROSE);
        expect(cues).toEqual([]);
        expect(calls).toBe(1);
    });
    it('tolerates whitespace before the sentinel (a stream often opens with a newline)', async () => {
        const { out, cues } = await runCues('\n__CUES__\n1| a\nProse.', 2);
        expect(out).toBe('Prose.');
        expect(cues).toEqual(['a']);
    });
    it('a non-cue line closes the block; the prose starts there, with the line intact', async () => {
        const { out, cues } = await runCues('__CUES__\n1| a\nThis is prose\n2| not a cue\n', 5);
        expect(cues).toEqual(['a']);
        expect(out).toBe('This is prose\n2| not a cue\n');
    });
    it('block only: cues delivered, nothing yielded, one callback at stream end', async () => {
        const { out, cues, calls } = await runCues('__CUES__\n1| a\n2| b', 4);
        expect(out).toBe('');
        expect(cues).toEqual(['a', 'b']);
        expect(calls).toBe(1);
    });
    it('a partial sentinel that never completes is prose', async () => {
        const { out, cues } = await runCues('__CU', 1);
        expect(out).toBe('__CU');
        expect(cues).toEqual([]);
    });
    it('does not mistake ordinary underscores or a sentinel mid-answer for the block', async () => {
        const text = 'Use __init__ for setup. Then __CUES__ is just text here.';
        const { out, cues } = await runCues(text, 2);
        expect(out).toBe(text);
        expect(cues).toEqual([]);
    });
});

describe('stripCueBlock — early close (spec 2026-09-30 cue-early-close): the block closes on the first prose character, not the first prose line', () => {
    /** Feed `chunks` through the cue guard; record how many source chunks had been handed out when the cues were reported, and the output pieces as yielded. */
    async function runCuesTimed(chunks: string[]): Promise<{ out: string[]; cues: string[] | null; calls: number; reportedAfter: number }> {
        let seen = 0, reportedAfter = -1, cues: string[] | null = null, calls = 0;
        async function* source() { for (const c of chunks) { seen++; yield c; } }
        const out: string[] = [];
        for await (const p of stripCueBlock(source(), (x) => { cues = x; calls++; reportedAfter = seen; })) out.push(p);
        return { out, cues, calls, reportedAfter };
    }

    it('reports the cues and releases the prose as soon as a partial line cannot be a cue line (final review I2, Appendix B)', async () => {
        const r = await runCuesTimed(['__CUES__\n1| a\n', 'Ten ', 'million ', 'vectors.']);
        expect(r.reportedAfter).toBe(2);                           // today 4: at stream end
        expect(r.out).toEqual(['Ten ', 'million ', 'vectors.']);   // today ['Ten million vectors.']
        expect(r.cues).toEqual(['a']);
        expect(r.calls).toBe(1);
    });

    // A one-paragraph answer: two cue lines, then prose with NO newline anywhere — the shape of 15 of 21 answers at the 16:12 re-smoke.
    const NO_NL = '__CUES__\n1| thirty gigabytes in float32\n2| int8, then shard\nTen million vectors take about thirty gigabytes. Quantizing to int eight halves it.';
    it.each([1, 3, 4, 7, 500])('a paragraph with no newline at chunk size %i: the report fires on the chunk that carries the first prose character, the prose streams, the whole equals extractCues', async (size) => {
        const chunks: string[] = [];
        for (let i = 0; i < NO_NL.length; i += size) chunks.push(NO_NL.slice(i, i + size));
        const r = await runCuesTimed(chunks);
        const firstProseChunk = Math.floor(NO_NL.indexOf('Ten') / size) + 1;   // 1-based: 61, 21, 16, 9, 1
        expect(r.reportedAfter).toBe(firstProseChunk);                        // today: the last chunk (143, 48, 36, 21, 1)
        expect(r.out.join('')).toBe(extractCues(NO_NL).prose);
        expect(r.cues).toEqual(extractCues(NO_NL).cues);
        expect(r.calls).toBe(1);
        if (size < NO_NL.length) expect(r.out.length).toBeGreaterThan(1);   // today: one piece, at the end
    });

    // Each partial state alone in its own chunk after one complete cue line; a third chunk completes the line, so a HOLD
    // and a CLOSE differ by WHEN the report fired: a held partial reports on chunk 3 (its newline), a closed one on chunk 2.
    // Every row is also pinned against extractCues on the completed text, so a wrong expectation fails for the right reason.
    const HEAD = '__CUES__\n1| a\n';
    const ROWS: Array<[string, string, string, number, string[], string]> = [
        // [state, partial (chunk 2), rest (chunk 3), reportedAfter, cues, prose]
        ['empty: held', '', '2| b\nZ', 3, ['a', 'b'], 'Z'],
        ['whitespace only: held', '   ', '\n2| b\nZ', 3, ['a', 'b'], 'Z'],
        ['a lone CR from a CRLF stream: held', '\r', '\n2| b\nZ', 3, ['a', 'b'], 'Z'],
        ['digits: held', '2', '| b\nZ', 3, ['a', 'b'], 'Z'],
        ['two digits: held', '12', '| b\nZ', 3, ['a', 'b'], 'Z'],
        ['digits and a space: held (the bar may still follow)', '2 ', '| b\nZ', 3, ['a', 'b'], 'Z'],
        ['digits and the bar: held', '2|', ' b\nZ', 3, ['a', 'b'], 'Z'],
        ['a partial cue line: held to its newline', '2| Spa', 'ces\nZ', 3, ['a', 'Spaces'], 'Z'],
        ['a partial cue line ending in CR (CRLF, boundary between \\r and \\n): held — trim(), not trimStart()', '2| Spa\r', '\nZ', 3, ['a', 'Spa'], 'Z'],
        ['digits, the bar, a stray CR, then the phrase: held (CUE_LINE takes whitespace after the bar, and CR is whitespace)', '2|\rb', '\nZ', 3, ['a', 'b'], 'Z'],
        ['prose: closes', 'Ten', ' million\nZ', 2, ['a'], 'Ten million\nZ'],
        ['prose that starts with a number: closes', '10 million vectors', '\nZ', 2, ['a'], '10 million vectors\nZ'],
        ['prose that starts with a count: closes', '3 things matter', '\nZ', 2, ['a'], '3 things matter\nZ'],
        ['prose that starts with a year: closes', '2024 was', ' the year\nZ', 2, ['a'], '2024 was the year\nZ'],
        ['prose with a digit start and a bar later: closes', '10 million | shards', '\nZ', 2, ['a'], '10 million | shards\nZ'],
        ['a numbered list marker: closes', '2.', ' First\nZ', 2, ['a'], '2. First\nZ'],
        ['a bullet: closes', '- first', '\nZ', 2, ['a'], '- first\nZ'],
    ];
    it.each(ROWS)('partial state — %s', async (_state, partial, rest, reportedAfter, cues, prose) => {
        const r = await runCuesTimed([HEAD, partial, rest]);
        expect(r.reportedAfter).toBe(reportedAfter);
        expect(r.cues).toEqual(cues);
        expect(r.out.join('')).toBe(prose);
        expect(r.calls).toBe(1);
        expect(extractCues(HEAD + partial + rest)).toEqual({ cues, prose });
    });

    it("text on the sentinel's own line: a cue there is held to its newline, prose there closes the block at once", async () => {
        expect(await runCuesTimed(['__CUES__ 1| Spa', 'ces\nZ'])).toEqual({ out: ['Z'], cues: ['Spaces'], calls: 1, reportedAfter: 2 });
        expect(await runCuesTimed(['__CUES__Ten', ' million\nZ'])).toEqual({ out: ['Ten', ' million\nZ'], cues: [], calls: 1, reportedAfter: 1 });   // today: ['Ten million\nZ'], reported after 2
        expect(extractCues('__CUES__Ten million\nZ')).toEqual({ cues: [], prose: 'Ten million\nZ' });
    });

    it('the stream ends on a held partial: a complete cue line is a cue, anything else goes out as prose, as before', async () => {
        expect(await runCuesTimed(['__CUES__\n1| a\n', '2| b'])).toEqual({ out: [], cues: ['a', 'b'], calls: 1, reportedAfter: 2 });
        expect(await runCuesTimed(['__CUES__\n1| a\n', '2|'])).toEqual({ out: ['2|'], cues: ['a'], calls: 1, reportedAfter: 2 });
        expect(await runCuesTimed(['__CUES__\n1| a\n', '2'])).toEqual({ out: ['2'], cues: ['a'], calls: 1, reportedAfter: 2 });
    });
});

describe('a closing __CUES__ line inside the cue block (2026-10-23, flight r3 RH15)', () => {
    const CUES = ['Recommendation model dropped conversion', 'Added caching and latency guardrails'];
    const BLOCK = `__CUES__\n1| ${CUES[0]}\n2| ${CUES[1]}\n`;
    const ANSWER = 'At Pandora, we shipped a caching layer. Latency fell by half.';
    const RH15 = `${BLOCK}__CUES__\n${ANSWER}`;

    async function runPieces(chunks: string[]): Promise<{ out: string; cues: string[] | null; calls: number }> {
        let cues: string[] | null = null, calls = 0, out = '';
        async function* source() { for (const c of chunks) yield c; }
        for await (const p of stripCueBlock(source(), (x) => { cues = x; calls++; })) out += p;
        return { out, cues, calls };
    }

    it('extractCues: the closing sentinel is consumed, the prose starts at the answer', () => {
        expect(extractCues(RH15)).toEqual({ cues: CUES, prose: ANSWER });
    });
    it('extractCues: CRLF and spaces around the closing sentinel line', () => {
        const crlf = RH15.replace(/\n/g, '\r\n');
        const r = extractCues(crlf);
        expect(r.cues).toEqual(CUES);
        expect(r.prose).toBe(ANSWER);
        expect(extractCues(`${BLOCK}  __CUES__  \n${ANSWER}`)).toEqual({ cues: CUES, prose: ANSWER });
    });
    it('stripCueBlock: split at every index into two chunks, joined output has no sentinel and equals extractCues', async () => {
        for (let k = 0; k <= RH15.length; k++) {
            const { out, cues, calls } = await runPieces([RH15.slice(0, k), RH15.slice(k)]);
            expect(out, `split ${k}`).toBe(ANSWER);
            expect(cues, `split ${k}`).toEqual(CUES);
            expect(calls, `split ${k}`).toBe(1);
        }
    });
    it('stripCueBlock: char by char', async () => {
        const { out, cues, calls } = await runPieces([...RH15]);
        expect(out).not.toContain('__CUES__');
        expect(out).toBe(extractCues(RH15).prose);
        expect(cues).toEqual(CUES);
        expect(calls).toBe(1);
    });
    it('stripCueBlock: a chunk boundary inside the closing sentinel', async () => {
        const { out, cues } = await runPieces([`${BLOCK}__CU`, `ES__\n${ANSWER}`]);
        expect(out).toBe(ANSWER);
        expect(cues).toEqual(CUES);
    });
    it('a prose line that merely starts with __ right after the cues is released intact', async () => {
        const text = `${BLOCK}__init__ is a method that sets up the object.`;
        expect(extractCues(text).prose).toBe('__init__ is a method that sets up the object.');
        for (const size of [1, 2, 3, 500]) {
            const { out, cues } = await runCues(text, size);
            expect(out, `size ${size}`).toBe('__init__ is a method that sets up the object.');
            expect(cues).toEqual(CUES);
        }
    });
    it('a stream that ends on an incomplete closing sentinel releases it as prose, as extractCues does', async () => {
        const text = `${BLOCK}__CUE`;
        const { out } = await runPieces([...text]);
        expect(out).toBe(extractCues(text).prose);
        expect(out).toBe('__CUE');
    });
    it('a stream that ends on the closing sentinel (no newline): nothing is shown, the cue is kept', async () => {
        const text = '__CUES__\n1| a\n__CUES__';
        expect(extractCues(text)).toEqual({ cues: ['a'], prose: '' });
        const splits: string[][] = [[text], [...text]];
        for (let k = 0; k <= text.length; k++) splits.push([text.slice(0, k), text.slice(k)]);
        for (const chunks of splits) {
            const { out, cues, calls } = await runPieces(chunks);
            expect(out, JSON.stringify(chunks)).toBe('');
            expect(cues, JSON.stringify(chunks)).toEqual(['a']);
            expect(calls).toBe(1);
        }
    });
    // 2026-11-22 flight: RH06/RH08/RH09 began with "__SPOKEN ANSWER__" after the block (delivery 0)
    describe('an invented header line right after the block (2026-11-22 flight)', () => {
        const HB = '__CUES__\n1| alpha\n2| beta gamma\n';
        const A = 'I would shard the index.\nThen quantize it.';
        const HEADERS = ['__SPOKEN ANSWER__', '__spoken answer__', '__SPOKEN__', '__SMART SPOKEN ANSWER__', '__AS_SPOKEN__', '__SPOKEN ANSWER__:', '  __Spoken Answer__  '];
        it('extractCues drops the header line, cues intact, prose starts on the next line', () => {
            for (const h of HEADERS) {
                expect(extractCues(`${HB}${h}\n${A}`), h).toEqual({ cues: ['alpha', 'beta gamma'], prose: A });
                expect(extractCues(`${HB}\n${h}\r\n${A}`), h).toEqual({ cues: ['alpha', 'beta gamma'], prose: A });
                expect(extractCues(`${HB}${h}\n\n${A}`).prose, h).toBe(`\n${A}`);
            }
        });
        it('extractCues drops at most one header line', () => {
            expect(extractCues(`${HB}__SPOKEN__\n__SPOKEN ANSWER__\n${A}`).prose).toBe(`__SPOKEN ANSWER__\n${A}`);
        });
        it('extractCues keeps the line when there is no block', () => {
            expect(extractCues('__spoken answer__\nI would')).toEqual({ cues: [], prose: '__spoken answer__\nI would' });
        });
        it('extractCues keeps a header-shaped line that is not directly after the block', () => {
            expect(extractCues(`${HB}${A}\n__SPOKEN ANSWER__\nMore.`).prose).toBe(`${A}\n__SPOKEN ANSWER__\nMore.`);
        });
        it('extractCues keeps "__init__ is the constructor" after the block as prose', () => {
            expect(extractCues(`${HB}__init__ is the constructor.`).prose).toBe('__init__ is the constructor.');
        });
        it('extractCues keeps a __MORE__ line after the block (not dropped by this rule; as before)', () => {
            expect(extractCues(`${HB}__MORE__\n${A}`).prose).toBe(`__MORE__\n${A}`);
        });
        it('stripCueBlock streamed char by char and in random chunks: header never yielded, prose intact, cues reported once', async () => {
            let s = 99;
            const rnd = (n: number) => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s % n; };
            for (const h of HEADERS) {
                const text = `${HB}${h}\n${A}`;
                const runs: string[][] = [[...text]];
                for (let k = 0; k < 20; k++) {
                    const chunks: string[] = [];
                    for (let i = 0; i < text.length;) { const len = 1 + rnd(7); chunks.push(text.slice(i, i + len)); i += len; }
                    runs.push(chunks);
                }
                for (const chunks of runs) {
                    const { out, cues, calls } = await runPieces(chunks);
                    expect(out, JSON.stringify(chunks)).toBe(A);
                    expect(cues).toEqual(['alpha', 'beta gamma']);
                    expect(calls).toBe(1);
                }
            }
        });
        it('stripCueBlock: block plus header only (no prose, with and without a final newline) yields nothing and reports the cues', async () => {
            for (const text of [`${HB}__SPOKEN ANSWER__`, `${HB}__SPOKEN ANSWER__\n`, `${HB}__spoken answer__\r\n`]) {
                for (const chunks of [[text], [...text]]) {
                    const { out, cues, calls } = await runPieces(chunks);
                    expect(out, JSON.stringify(text)).toBe('');
                    expect(cues).toEqual(['alpha', 'beta gamma']);
                    expect(calls).toBe(1);
                }
            }
        });
        it('stripCueBlock: a non-header partial after the block still releases; an incomplete header-shaped tail is released at stream end', async () => {
            expect((await runPieces([...`${HB}__init__ is the constructor.`])).out).toBe('__init__ is the constructor.');
            expect((await runPieces([...`${HB}__MORE__\n${A}`])).out).toBe(`__MORE__\n${A}`);
            expect((await runPieces([...`${HB}__SPOKEN ANS`])).out).toBe('__SPOKEN ANS');
        });
        it('stripCueBlock char by char equals extractCues when a tab sits inside a header-shaped line (review note)', async () => {
            const text = `${HB}__SPOKEN\t__\nI would.`;
            expect((await runPieces([...text])).out).toBe(extractCues(text).prose);
        });
        it('stripCueBlock: a single-underscore line after the block is released at once, not held (review note)', async () => {
            const seen: string[] = [];
            async function* src() { for (const p of [HB, '_e', 'mphasis_ is key']) yield p; }
            for await (const p of stripCueBlock(src())) seen.push(p);
            expect(seen[0]).toBe('_e');
            expect(seen.join('')).toBe('_emphasis_ is key');
        });
    });
    it('a sentinel after the prose has begun stays in the prose', async () => {
        const text = `${BLOCK}${ANSWER}\n__CUES__\nMore.`;
        expect(extractCues(text).prose).toBe(`${ANSWER}\n__CUES__\nMore.`);
        expect((await runCues(text, 3)).out).toBe(`${ANSWER}\n__CUES__\nMore.`);
    });
    it('fuzz: any chunking of generated texts with and without closing sentinels equals extractCues', async () => {
        let s = 12345;
        const rnd = (n: number) => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s % n; };
        const parts = ['__CUES__\n', '1| alpha\n', '2| beta gamma\n', '\n', '__CUES__\n', '  __CUES__ \r\n', '__CU', 'Prose here.', '__init__ x\n', '3 things matter\n', '1|', '\r\n', '__', '__CUES__'];
        // 2026-11-22 flight: invented header lines the model writes right after the block (case and spaces vary; __MORE__ and a dunder are NOT headers)
        const headers = ['__SPOKEN ANSWER__\n', '__spoken answer__\r\n', '  __Spoken__:\n', '__SMART SPOKEN ANSWER__', '__AS_SPOKEN__\n\n', '__MORE__\n', '__init__\n', '__init__ is the constructor\n', '__ x __\n', '__SPOKEN ANS', '__SPOKEN\t__\n'];   // review: a tab once made the stream show what extractCues dropped
        for (let n = 0; n < 400; n++) {
            let text = rnd(2) ? '__CUES__\n' : '';
            if (text && rnd(3) === 0) text += '1| alpha\n' + (rnd(2) ? '2| beta\n' : '') + headers[rnd(headers.length)];
            for (let j = rnd(7); j > 0; j--) text += parts[rnd(parts.length)];
            const chunks: string[] = [];
            for (let i = 0; i < text.length;) { const len = 1 + rnd(5); chunks.push(text.slice(i, i + len)); i += len; }
            const r = await runPieces(chunks);
            const e = extractCues(text);
            expect(r.out, JSON.stringify(text)).toBe(e.prose);
            expect(r.cues, JSON.stringify(text)).toEqual(e.cues);
            expect(r.calls).toBe(1);
        }
    });
});

describe('trimCues — the cue block as DISPLAYED: notation cleaned, then at most 3 lines of 5 words (spec 2026-09-30)', () => {
    const L = 3, W = 5;
    // The 2026-09-30 smoke's S1Q09 block: 8 lines for 8 named Azure components.
    const EIGHT = ['Blob Storage for data', 'Azure ML for training', 'Model Registry for versioning', 'ACR for images', 'AKS for inference', 'Data Factory for orchestration', 'Entra ID for security', 'Azure Monitor for observability'];

    it('a block inside both limits with nothing to clean is displayed unchanged and reports nothing to log', () => {
        expect(trimCues(['Layer caching', 'Instruction ordering'], L, W)).toEqual({ cues: ['Layer caching', 'Instruction ordering'], rawLines: 2, dropped: [], cut: [], cleaned: [] });
        expect(trimCues([], L, W)).toEqual({ cues: [], rawLines: 0, dropped: [], cut: [], cleaned: [] });
    });

    it("the smoke's 8-line block keeps its first 3 lines; the other 5 are reported verbatim, in order", () => {
        const r = trimCues(EIGHT, L, W);
        expect(r.cues).toEqual(EIGHT.slice(0, 3));
        expect(r).toMatchObject({ rawLines: 8, dropped: EIGHT.slice(3), cut: [], cleaned: [] });
    });

    it('a dropped line is reported raw and is neither cleaned nor cut', () => {
        // notation AND 8 words: had it been processed before the slice, it would show up in cut and cleaned
        const fourth = '**Data Factory** for batch and streaming orchestration pipelines';
        const r = trimCues([...EIGHT.slice(0, 3), fourth], L, W);
        expect(r.cues).toEqual(EIGHT.slice(0, 3));
        expect(r).toMatchObject({ dropped: [fourth], cut: [], cleaned: [] });
    });

    it('a 7-word line is cut to its first 5 words and reported raw; a 5-word line is not', () => {
        const seven = 'Batch/Online Architecture: Feature Store and Shared Logic';
        const r = trimCues([seven, '60% precision and 31.6% recall'], L, W);
        expect(r.cues).toEqual(['Batch/Online Architecture: Feature Store', '60% precision and 31.6% recall']);
        expect(r).toMatchObject({ rawLines: 2, dropped: [], cut: [seven], cleaned: [] });
    });

    it('notation is cleaned the way the prose is (spike 4: a cue came out as raw LaTeX), BEFORE the count, and every cleaned line is reported raw', () => {
        const latex = '$O(\\log n)$ time complexity';
        const marks = '`ModelLatency` vs **OverheadLatency**';
        const r = trimCues([latex, marks, 'Parquet'], L, W);
        expect(r.cues).toEqual(['O(log n) time complexity', 'ModelLatency vs OverheadLatency', 'Parquet']);
        expect(r).toMatchObject({ dropped: [], cut: [], cleaned: [latex, marks] });
        // \frac adds the word "over": the count is taken after cleanup, so the DISPLAYED line never exceeds 5 words
        const frac = '$\\frac{3,000}{9,500}$ true positive rate';
        const f = trimCues([frac], L, W);
        expect(f.cues).toEqual(['3,000 over 9,500 true positive']);
        expect(f).toMatchObject({ cut: [frac], cleaned: [frac] });
    });

    it('a line that is nothing but notation is not hidden: it displays empty (the smoke check and the metrics row flag it)', () => {
        expect(trimCues(['**', 'Parquet'], L, W)).toMatchObject({ cues: ['', 'Parquet'], cleaned: ['**'] });
        // cleanup can leave a leading space, and the display trims it
        expect(trimCues(['** Parquet'], L, W)).toMatchObject({ cues: ['Parquet'], cleaned: ['** Parquet'] });
        // the parser can hand over a line with a space on both sides, `1| " padded "`
        expect(trimCues([' padded '], L, W)).toMatchObject({ cues: ['padded'], cleaned: [' padded '] });
    });

    describe('a cut line never ends on a dangling word (graded weak twice on 2026-10-07)', () => {
        it('a 6+ word line whose 5th word is a connective loses it', () => {
            const r = trimCues(['Latency budget per stage and throughput'], L, W);
            expect(r.cues).toEqual(['Latency budget per stage']);
            expect(r.cut).toEqual(['Latency budget per stage and throughput']);
        });
        it('the shape "X like PSI and ..." does not end hanging on "and" or "like"', () => {
            const r = trimCues(['Drift metrics like PSI and KS tests', 'Monitor drift like PSI and KL divergence'], L, W);
            expect(r.cues).toEqual(['Drift metrics like PSI', 'Monitor drift like PSI']);
            const g = trimCues(['Track drift with metrics like and more'], L, W);
            expect(g.cues).toEqual(['Track drift with metrics']);
        });
        it('a line cut at 5 words ending on "the" loses it; several trailing connectives all go', () => {
            expect(trimCues(['Cache results to avoid the repeated work'], L, W).cues).toEqual(['Cache results to avoid']);
            expect(trimCues(['Retries with backoff and the rest here'], L, W).cues).toEqual(['Retries with backoff']);
        });
        it('matching is case-insensitive and ignores trailing punctuation', () => {
            expect(trimCues(['Scale out nodes And, The extra'], L, W).cues).toEqual(['Scale out nodes']);
        });
        it('a cut line made only of connectives displays empty (the existing empty-line convention) and is still logged as cut', () => {
            const line = 'and the of for to extra words';
            const r = trimCues([line, 'Parquet'], L, W);
            expect(r.cues).toEqual(['', 'Parquet']);
            expect(r.cut).toEqual([line]);
        });
        it('lines of 5 words or fewer are untouched, even when they end on a connective', () => {
            const r = trimCues(['Pros and', 'Throughput versus latency and', 'Use the'], L, W);
            expect(r.cues).toEqual(['Pros and', 'Throughput versus latency and', 'Use the']);
            expect(r.cut).toEqual([]);
        });
        it('a cut that already ends on a content word is unchanged', () => {
            expect(trimCues(['Feature store online offline parity checks'], L, W).cues).toEqual(['Feature store online offline parity']);
        });
        it('bundle-1: a cut line ending on "&" or "w/" loses it (matched on the raw token, before trailing non-letters are stripped)', () => {
            expect(trimCues(['Batch layer Feature Store & Offline'], L, W).cues).toEqual(['Batch layer Feature Store']);
            expect(trimCues(['Online store Redis cache w/ TTL eviction'], L, W).cues).toEqual(['Online store Redis cache']);
        });
        it('bundle-1: "a", "in" and "on" end real phrases ("Plan A", "log in") and are kept', () => {
            expect(trimCues(['Fallback to the Plan A here'], L, W).cues).toEqual(['Fallback to the Plan A']);
            expect(trimCues(['Users then must log in again'], L, W).cues).toEqual(['Users then must log in']);
            expect(trimCues(['Teams can easily opt in later'], L, W).cues).toEqual(['Teams can easily opt in']);
            expect(trimCues(['Then always just turn on logging'], L, W).cues).toEqual(['Then always just turn on']);
        });
        it('bundle-1: an uncut line ending in "and", "&" or "w/" is unchanged', () => {
            expect(trimCues(['Pros &', 'Cache w/', 'Speed and'], L, W).cues).toEqual(['Pros &', 'Cache w/', 'Speed and']);
        });
    });

    it('applies exactly the limits it is given (the engine passes CUE_MAX_LINES / CUE_MAX_WORDS)', () => {
        expect(trimCues(EIGHT, 5, 8).cues).toEqual(EIGHT.slice(0, 5));
        expect(trimCues(['one two three four five six'], 3, 6).cut).toEqual([]);
        expect(trimCues(['one two three four five six'], 3, 5).cues).toEqual(['one two three four five']);
    });
});
