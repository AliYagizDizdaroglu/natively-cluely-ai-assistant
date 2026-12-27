// q4-1210 Task 3: the answer guard wired into WhatToAnswerLLM's verbal chain. The real WhatToAnswerLLM over a stand-in LLMHelper
// (the shape of WhatToAnswerLLM.answeringModel.test.ts's Gemma case): each call of streamVerbalWithGeminiFlash returns the next planned
// stream. Synthetic text only. Guard ON is set per test (vitest.setup pins it off).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('electron', () => ({
    app: { getPath: vi.fn(() => 'C:/tmp'), getName: vi.fn(() => 'test'), on: vi.fn() },
    safeStorage: { isEncryptionAvailable: () => false, encryptString: (s: string) => Buffer.from(s), decryptString: (b: Buffer) => b.toString() },
    ipcMain: { handle: vi.fn(), on: vi.fn() },
}));
vi.mock('@google/genai', () => ({ GoogleGenAI: vi.fn().mockImplementation(() => ({ models: { generateContentStream: vi.fn() } })) }));

import { WhatToAnswerLLM, NO_ANSWER_SENTINEL } from './WhatToAnswerLLM';
import { qwenTried } from './qwenFallback';
import { ANSWER_RESTART } from './streamTaps';
import { AnswerTimeoutError } from './AnswerTimeoutError';
import { GEMINI_FLASH_MODEL, GEMINI_FLASH_FALLBACK_MODEL } from '../LLMHelper';
import { armGuardDrill, clearGuardDrill } from '../services/faultDrill';

const BEHAVIORAL = { intent: 'behavioral', confidence: 0.9, answerShape: '' } as any;
const QUESTION = 'How do you make ingestion idempotent?';

type Plan = Array<(signal?: AbortSignal) => AsyncGenerator<string>>;
const gen = (...chunks: string[]) => async function* () { for (const c of chunks) yield c; };
type Call = { model: string | undefined; signal: AbortSignal | undefined; triedAtCall: boolean };

function setup(plan: Plan) {
    const calls: Call[] = [];
    const helper = {
        getCurrentModelId: () => GEMINI_FLASH_MODEL,
        streamChat: vi.fn(),
        streamVerbalWithGeminiFlash: vi.fn((_msg: string, _prompt: string, _a: unknown, model: string | undefined, _primaryFirst: boolean, signal?: AbortSignal) => {
            calls.push({ model, signal, triedAtCall: !!signal && qwenTried.has(signal) });
            const step = plan[calls.length - 1];
            if (!step) throw new Error('unplanned call');
            return step(signal);
        }),
    } as any;
    return { helper, calls };
}
async function drain(g: AsyncGenerator<string>): Promise<string[]> { const o: string[] = []; for await (const c of g) o.push(c); return o; }
const run = (helper: any, onCues?: (c: string[]) => void, signal?: AbortSignal) =>
    drain(new WhatToAnswerLLM(helper).generateStream(QUESTION, undefined, BEHAVIORAL, undefined, false, undefined, undefined, onCues, undefined, signal));
const spoken = (chunks: string[]) => chunks.join('').replace(/__model_source:[^_]*__/g, '');
const named = (chunks: string[]) => chunks.flatMap((c) => [...c.matchAll(/__model_source:([^_]+)__/g)].map((m) => m[1]));

const saved = process.env.NATIVELY_ANSWER_GUARD;
let logs: string[];
beforeEach(() => {
    process.env.NATIVELY_ANSWER_GUARD = '1';
    logs = [];
    vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => { logs.push(a.join(' ')); });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    if (saved === undefined) delete process.env.NATIVELY_ANSWER_GUARD; else process.env.NATIVELY_ANSWER_GUARD = saved;
});
const guardLines = () => logs.filter((l) => l.startsWith('[Answer] guard:'));

describe('the guard ON: retry, strip, final', () => {
    it('(1) a meta head -> exactly one redirect to the other Flash Lite; the delivered text is the retry\'s', async () => {
        const { helper, calls } = setup([gen('The user is ', 'asking about idempotency. ', 'More planning text.'), gen('Key every write by document id.')]);
        const chunks = await run(helper);
        expect(calls).toHaveLength(2);
        expect(calls[1].model).toBe(named(chunks)[0] === GEMINI_FLASH_FALLBACK_MODEL ? GEMINI_FLASH_MODEL : GEMINI_FLASH_FALLBACK_MODEL);
        expect(spoken(chunks)).toBe('Key every write by document id.');
        expect(guardLines().map((l) => /trip kind=meta_subject .* action=retry$/.test(l) ? 'trip' : /pass/.test(l) ? 'pass' : l)).toEqual(['trip', 'pass']);
    });

    it('(2) the retry is meta too, in two paragraphs: strip, no third call', async () => {
        const { helper, calls } = setup([gen('Thinking... about it.'), gen('The user is asking x.\n\nThe interviewer wants y.\n\nHash by id, then upsert.')]);
        const chunks = await run(helper);
        expect(calls).toHaveLength(2);
        expect(spoken(chunks)).toBe('Hash by id, then upsert.');
        expect(guardLines().some((l) => /action=strip$/.test(l))).toBe(true);
    });

    it('(2b) M1: the primary FAILS (503) before its first token, and the redirect opens with meta: the redirect is spent, so strip (not the no-answer text)', async () => {
        const failing = async function* (): AsyncGenerator<string> { throw new Error('503 overloaded'); };
        const { helper, calls } = setup([failing, gen('The user is asking x.\n\nHash by id, then upsert.')]);
        const chunks = await run(helper);
        expect(calls).toHaveLength(2);
        expect(spoken(chunks)).toBe('Hash by id, then upsert.');
        expect(spoken(chunks)).not.toContain(NO_ANSWER_SENTINEL);
        expect(guardLines().some((l) => /action=strip$/.test(l))).toBe(true);
    });
    it('(3) the retry is an error object: NO_ANSWER_SENTINEL naming the guard, after one retry only', async () => {
        const { helper, calls } = setup([gen('The user is asking about it.'), gen('{"error": {"code": "x"}}')]);
        const chunks = await run(helper);
        expect(calls).toHaveLength(2);
        expect(spoken(chunks)).toContain(NO_ANSWER_SENTINEL);
        expect(spoken(chunks)).toContain('answer guard: error_object');
    });

    it('(3b) the final-trip output is exactly the guard text, not the generic "both models failed"', async () => {
        const { helper } = setup([gen('The user is asking about it.'), gen('{"error": {"code": "x"}}')]);
        const text = spoken(await run(helper));
        expect(text).toBe(`${NO_ANSWER_SENTINEL}answer guard: error_object — ask again]`);
        expect(text).not.toContain('both the primary model');
    });

    it('(3c) a trip after ANSWER_RESTART strips (the partial answer was shown); a final there appends the text after it', async () => {
        const strip = setup([gen('Partial answer here. ', ANSWER_RESTART, 'The user is asking x.\n\n', 'Fresh start.')]);
        const stripped = await run(strip.helper);
        expect(strip.calls).toHaveLength(1);   // no redirect once something was shown
        // The abandoned chain's 3-character carry is dropped at a restart (existing behaviour: the text before it is void anyway).
        expect(stripped.join('')).toMatch(new RegExp(`^__model_source:[^_]+__Partial answer her.*${ANSWER_RESTART}Fresh start\\.$`));
        expect(stripped.join('')).not.toContain('The user');
        const final = setup([gen('Partial answer here. ', ANSWER_RESTART, 'The user is asking x.')]);
        const ended = await run(final.helper);
        expect(final.calls).toHaveLength(1);
        expect(ended.join('')).toMatch(new RegExp(`^__model_source:[^_]+__Partial answer her.*${ANSWER_RESTART}\\[No answer — answer guard: meta_subject — ask again\\]$`));
    });

    it('(4) a trip on a stream the local leg won: qwenTried no longer holds the signal when the redirect starts, so the local leg may run again', async () => {
        const ctl = new AbortController();
        qwenTried.add(ctl.signal);
        const { helper, calls } = setup([gen('__model_source:qwen-local (hedge)__', 'The interviewer is asking x. '), gen('A clean redirect answer.')]);
        const chunks = await run(helper, undefined, ctl.signal);
        expect(calls).toHaveLength(2);
        expect(calls[1].triedAtCall).toBe(false);
        expect(spoken(chunks)).toBe('A clean redirect answer.');
    });
    it('(4b) a trip on a Gemini stream leaves qwenTried alone', async () => {
        const ctl = new AbortController();
        qwenTried.add(ctl.signal);
        const { helper, calls } = setup([gen('__model_source:gemini-3.5-flash-lite (hedge)__', 'The interviewer is asking x. '), gen('A clean redirect answer.')]);
        await run(helper, undefined, ctl.signal);
        expect(calls[1].triedAtCall).toBe(true);
    });
});

describe('the guard ON: a clean answer', () => {
    const STREAM = ['Sure, ', 'a hash map ', 'works for this.'];
    it('(5) no redirect; the chunks and the number of source chunks read before the first visible one equal guard OFF', async () => {
        const probe = async (flag: string) => {
            process.env.NATIVELY_ANSWER_GUARD = flag;
            let read = 0;
            const { helper, calls } = setup([async function* () { for (const c of STREAM) { read++; yield c; } }]);
            const it = new WhatToAnswerLLM(helper).generateStream(QUESTION, undefined, BEHAVIORAL);
            const out: string[] = []; let readAtFirstText = -1;
            for await (const c of it) { out.push(c); if (readAtFirstText < 0 && !c.startsWith('__model_source:')) readAtFirstText = read; }
            return { out, readAtFirstText, calls: calls.length };
        };
        const off = await probe('0');
        const on = await probe('1');
        expect(on.calls).toBe(1);
        expect(on.out).toEqual(off.out);
        expect(on.readAtFirstText).toBe(off.readAtFirstText);
        expect(spoken(on.out)).toBe('Sure, a hash map works for this.');
    });

    it('(6) one `[Answer] guard:` line per answer, no answer text, logged AFTER the cues line', async () => {
        const { helper } = setup([gen('__CUES__\n1| idempotency key\n2| upsert\nKey every write by document id.')]);
        const onCues = vi.fn((c: string[]) => { console.log(`[Answer] cues: ${c.length}`); });
        await run(helper, onCues);
        expect(guardLines()).toHaveLength(1);
        expect(guardLines()[0]).toMatch(/^\[Answer\] guard: pass held=0c \d+ms$/);
        expect(guardLines()[0]).not.toContain('Key every');
        const iCues = logs.findIndex((l) => l.startsWith('[Answer] cues:'));
        expect(iCues).toBeGreaterThan(-1);
        expect(logs.findIndex((l) => l.startsWith('[Answer] guard:'))).toBeGreaterThan(iCues);
        expect(onCues).toHaveBeenCalledTimes(1);
        expect(onCues).toHaveBeenCalledWith(['idempotency key', 'upsert']);
    });

    it('(7a) H1: the primary is meta WITHOUT a cue block, the retry has a 2-cue block: onCues once, with the 2 cues', async () => {
        const { helper } = setup([gen('The user is asking about it.'), gen('__CUES__\n1| first cue\n2| second cue\nA real answer.')]);
        const onCues = vi.fn();
        await run(helper, onCues);
        expect(onCues).toHaveBeenCalledTimes(1);
        expect(onCues).toHaveBeenCalledWith(['first cue', 'second cue']);
    });
    it('(7b) H1: the primary has a cue block plus meta prose: its cues never reach onCues', async () => {
        const { helper } = setup([gen('__CUES__\n1| dead cue\n2| dead cue two\nThe user is asking about it.'), gen('__CUES__\n1| live cue\nA real answer.')]);
        const onCues = vi.fn();
        await run(helper, onCues);
        expect(onCues).toHaveBeenCalledTimes(1);
        expect(onCues).toHaveBeenCalledWith(['live cue']);
    });
    it('(7c) cues reported before the guard decides are forwarded once it passes, also when the answer has a held head', async () => {
        const { helper } = setup([gen('__CUES__\n1| held cue\nThe user table stores rows. ', 'More.')]);
        const onCues = vi.fn();
        await run(helper, onCues);
        expect(onCues).toHaveBeenCalledTimes(1);
        expect(onCues).toHaveBeenCalledWith(['held cue']);
    });
});

describe('the guard and the first-token cap (M5)', () => {
    const cap = (ctl: AbortController) => setTimeout(() => ctl.abort(new AnswerTimeoutError(30_000)), 30_000);
    const waitFor = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
        const t = setTimeout(resolve, ms);
        signal?.addEventListener('abort', () => { clearTimeout(t); reject(signal.reason); }, { once: true });
    });

    it('(8a) the local leg trips at 6 s, the redirect runs it again and answers at 12 s: an answer, not a hang', async () => {
        vi.useFakeTimers();
        const ctl = new AbortController(); cap(ctl);
        const { helper, calls } = setup([
            async function* (s) { await waitFor(6_000, s); yield '__model_source:qwen-local (hedge)__'; yield 'The user is asking about it. '; },
            async function* (s) { await waitFor(6_000, s); yield 'The local leg answered the second time.'; },
        ]);
        const out = run(helper, undefined, ctl.signal);
        await vi.advanceTimersByTimeAsync(13_000);
        expect(spoken(await out)).toBe('The local leg answered the second time.');
        expect(calls).toHaveLength(2);
    });
    it('(8b) the redirect stalls on a held head: the cap ends the answer with its own wording, never a hang', async () => {
        vi.useFakeTimers();
        const ctl = new AbortController(); cap(ctl);
        const { helper } = setup([
            async function* (s) { await waitFor(6_000, s); yield 'The user is asking about it. '; },
            async function* (s) { yield 'The user '; await waitFor(60_000, s); yield 'never reached'; },
        ]);
        const out = run(helper, undefined, ctl.signal);
        await vi.advanceTimersByTimeAsync(31_000);
        const text = spoken(await out);
        expect(text).toBe(`${NO_ANSWER_SENTINEL}no answer in time (30 s) — ask again]`);
    });
});

describe('the guard OFF', () => {
    it('(9) "0": a meta head is delivered as today, no redirect, no guard line', async () => {
        process.env.NATIVELY_ANSWER_GUARD = '0';
        const { helper, calls } = setup([gen('The user is asking about it. A cache is a store.')]);
        const chunks = await run(helper);
        expect(calls).toHaveLength(1);
        expect(spoken(chunks)).toBe('The user is asking about it. A cache is a store.');
        expect(guardLines()).toEqual([]);
        expect(logs.filter((l) => /guard/.test(l))).toEqual([]);
    });
    it('(9b) a junk value throws at the call (read per call, refused loudly)', async () => {
        process.env.NATIVELY_ANSWER_GUARD = 'maybe';
        const { helper } = setup([gen('Fine.')]);
        const chunks = await run(helper);
        expect(spoken(chunks)).toContain(NO_ANSWER_SENTINEL);
        expect(spoken(chunks)).toContain('NATIVELY_ANSWER_GUARD');
    });
});

describe('the harness-only guard drill injects at the guard\'s INPUT (NATIVELY_DRILL_GUARD)', () => {
    const OK = { packaged: false, harness: true };
    afterEach(() => clearGuardDrill());
    const answerWith = (plan: Plan, onCues?: (c: string[]) => void) => {
        const s = setup(plan);
        const signal = new AbortController().signal;
        return { ...s, signal, out: run(s.helper, onCues, signal) };
    };

    it('meta@1: the hedge-headed stream with a cue block keeps both handled, the prefix trips, the redirect answers; nothing of the first stream leaks', async () => {
        armGuardDrill('meta@1', OK);
        const onCues = vi.fn();
        const r = answerWith([gen('__model_source:gemini-3.5-flash-lite (hedge)__', '__CUES__\n1| dead cue\nFirst stream prose.'), gen('__CUES__\n1| live cue\nThe redirect answered.')], onCues);
        const chunks = await r.out;
        expect(r.calls).toHaveLength(2);
        expect(spoken(chunks)).toBe('The redirect answered.');
        expect(chunks.join('')).not.toContain('The user is asking about this');
        expect(onCues).toHaveBeenCalledTimes(1);
        expect(onCues).toHaveBeenCalledWith(['live cue']);
        expect(guardLines().some((l) => /trip kind=meta_subject .* action=retry$/.test(l))).toBe(true);
        expect(logs).toContain('[Drill] guard answer=1 kind=meta stream=0');
    });
    it('error@1: the first stream is replaced by the error object, tripped, and the redirect answers', async () => {
        armGuardDrill('error@1', OK);
        const r = answerWith([gen('A first stream that never shows.'), gen('The redirect answered.')]);
        const chunks = await r.out;
        expect(spoken(chunks)).toBe('The redirect answered.');
        expect(guardLines().some((l) => /trip kind=error_object .* action=retry$/.test(l))).toBe(true);
    });
    it('meta2@1: both streams are prefixed; a one-paragraph retry has nothing left after the strip, so the answer ends with the named no-answer', async () => {
        armGuardDrill('meta2@1', OK);
        const r = answerWith([gen('First.'), gen('Second.')]);
        const text = spoken(await r.out);
        expect(r.calls).toHaveLength(2);
        expect(text).toBe(`${NO_ANSWER_SENTINEL}answer guard: meta_subject — ask again]`);
    });
    it('meta@2: answer 1 is untouched, answer 2 is injected (the ordinal counts answers, not streams)', async () => {
        armGuardDrill('meta@2', OK);
        const one = answerWith([gen('Answer one is clean.')]);
        expect(spoken(await one.out)).toBe('Answer one is clean.');
        const two = answerWith([gen('Answer two first stream.'), gen('Answer two redirect.')]);
        expect(spoken(await two.out)).toBe('Answer two redirect.');
        expect(two.calls).toHaveLength(2);
    });
    it('not armed: no injection', async () => {
        const r = answerWith([gen('Untouched.')]);
        expect(spoken(await r.out)).toBe('Untouched.');
        expect(logs.filter((l) => l.startsWith('[Drill]'))).toEqual([]);
    });
});