// The Qwen early read inside the hedge (er-1205 PLAN Task 4; SPEC 2.1, 2.5, 5 tests 1-12). The real LLMHelper hedge (and, for the redirect
// and the knowledge-mode bytes, the real WhatToAnswerLLM) over a stubbed Gemini SDK and a stubbed fetch for Ollama, on a fake clock.
// The first chat call of an answer is the READ whenever the flag is on, so every plan below lists the read first. Each test names its mutation.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('electron', () => ({
    app: { getPath: vi.fn(() => 'C:/tmp'), getName: vi.fn(() => 'test'), on: vi.fn() },
    safeStorage: { isEncryptionAvailable: () => false, encryptString: (s: string) => Buffer.from(s), decryptString: (b: Buffer) => b.toString() },
    ipcMain: { handle: vi.fn(), on: vi.fn() },
}));
vi.mock('@google/genai', async () => (await import('./hedgeTestKit')).sdkModule());

import { LLMHelper, GEMINI_FLASH_MODEL, GEMINI_FLASH_FALLBACK_MODEL } from '../LLMHelper';
import { WhatToAnswerLLM } from './WhatToAnswerLLM';
import { AnswerTimeoutError } from './AnswerTimeoutError';
import { qwenMeetingStart, qwenMeetingEnd, qwenWarmOk, qwenBreakerFailure } from './qwenFallback';
import { qwenChatBody } from './qwenLocal';
import { qwenEarlyReadSig, resetQwenEarlyReadForTest } from './qwenEarlyRead';
import {
    plan, resetSdk, sdkCallTimes, captureConsole, ollamaFetch, ollamaPlan, resetOllama, chatCalls, type SdkStep, type OllamaStep, type OllamaCall,
} from './hedgeTestKit';

const TECHNICAL = { intent: 'general', confidence: 0.9, answerShape: '' } as any;
const MSG = 'How would you shard this?';
const T0 = new Date('2026-12-05T00:00:00Z').getTime();
const ENV = ['NATIVELY_VERBAL_HEDGE', 'NATIVELY_VERBAL_HEDGE_TRIGGER_MS', 'NATIVELY_QWEN_FALLBACK', 'NATIVELY_QWEN_SHADOW', 'NATIVELY_QWEN_START_MS', 'NATIVELY_QWEN_STALL_MS',
    'NATIVELY_GEMINI_THINKING_LEVEL', 'NATIVELY_VERBAL_PRIMARY_MODEL', 'NATIVELY_QWEN_EARLY_READ'];
const saved = Object.fromEntries(ENV.map((k) => [k, process.env[k]]));
let cons: ReturnType<typeof captureConsole>;

beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    for (const k of ENV) delete process.env[k];   // NATIVELY_QWEN_START_MS stays unset: the default 6000 (F6)
    process.env.NATIVELY_QWEN_FALLBACK = '1';
    process.env.NATIVELY_QWEN_EARLY_READ = '1';
    resetSdk(); resetOllama(); resetQwenEarlyReadForTest();
    vi.stubGlobal('fetch', ollamaFetch);
    cons = captureConsole();
    await qwenMeetingStart();   // opens the meeting, resets the breaker, warms the model (the kit answers at once)
    await vi.advanceTimersByTimeAsync(0);
    expect(qwenWarmOk()).toBe(true);
    cons.lines.length = 0;      // after the warm-up (RECHECK2): the capture holds only the test's own lines
});
afterEach(async () => {
    process.env.NATIVELY_QWEN_FALLBACK = '1';
    await qwenMeetingEnd();
    cons.restore();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    for (const k of ENV) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
});

const lines = () => cons.lines;
const has = (re: RegExp) => lines().some((l) => re.test(l));
const elines = () => lines().filter((l) => l.includes('qwen early-read:'));
const skips = () => elines().filter((l) => /skipped reason=/.test(l)).map((l) => l.replace(/^.*skipped reason=/, ''));
const spoken = (chunks: string[]) => chunks.join('').replace(/__model_source:[^_]*__/g, '').trim();
const reqOf = (c: OllamaCall) => ({ model: c.body.model as string, systemInstruction: c.body.messages[0].content as string, userMessage: c.body.messages[1].content as string });
const earlyCalls = () => chatCalls().filter((c) => c.body.options.num_predict === 1);
const sub = (raw: string) => raw.replace('"num_predict":1024', '"num_predict":1');
const rel = (read: OllamaCall, leg: OllamaCall) => read.raw === sub(leg.raw!) && leg.raw!.split('"num_predict":1024').length === 2;
const legSig = () => lines().map((l) => l.match(/qwen early-read: leg early=(\w+) sig=([0-9a-f]{12})$/)).filter(Boolean).map((m) => ({ early: m![1], sig: m![2] }));

type Opts = { sdk: SdkStep[]; ollama?: OllamaStep[]; images?: string[]; signal?: boolean; capMs?: number; primaryFirst?: boolean; sys?: string };
/** A hedge round straight through LLMHelper. `ctl` is the answer's signal. */
function hedge(o: Opts) {
    resetSdk(); resetOllama();
    plan.push(...o.sdk); ollamaPlan.push(...(o.ollama ?? []));
    const ctl = new AbortController();
    const capMs = o.capMs ?? 30000;
    const cap = setTimeout(() => ctl.abort(new AnswerTimeoutError(capMs)), capMs);
    const gen = new LLMHelper('fake-gemini-key').streamVerbalWithGeminiFlash(
        MSG, o.sys ?? 'SYS', o.images, o.primaryFirst ? GEMINI_FLASH_MODEL : undefined, o.primaryFirst ?? false, o.signal === false ? undefined : ctl.signal);
    const chunks: string[] = [];
    const out = { chunks, error: null as Error | null, done: false, ctl };
    const finished = (async () => { try { for await (const c of gen) chunks.push(c); } catch (e) { out.error = e as Error; } out.done = true; clearTimeout(cap); })();
    return { ...out, state: out, finished, advance: (ms: number) => vi.advanceTimersByTimeAsync(ms) };
}
async function runHedge(o: Opts, advanceMs?: number) {
    const h = hedge(o);
    await h.advance(advanceMs ?? (o.capMs ?? 30000) + 1000);
    await h.finished;
    return h;
}
/** The whole answer: WhatToAnswerLLM over the same stubs (redirect round, filter chain). */
async function answer(o: { sdk: SdkStep[]; ollama?: OllamaStep[]; helper?: LLMHelper; advanceMs?: number }) {
    resetSdk(); resetOllama();
    plan.push(...o.sdk); ollamaPlan.push(...(o.ollama ?? []));
    const ctl = new AbortController();
    const cap = setTimeout(() => ctl.abort(new AnswerTimeoutError(30000)), 30000);
    const gen = new WhatToAnswerLLM(o.helper ?? new LLMHelper('fake-gemini-key')).generateStream(MSG, undefined, TECHNICAL, undefined, false, undefined, undefined, undefined, undefined, ctl.signal);
    const chunks: string[] = []; let error: Error | null = null;
    const finished = (async () => { try { for await (const c of gen) chunks.push(c); } catch (e) { error = e as Error; } clearTimeout(cap); })();
    await vi.advanceTimersByTimeAsync(o.advanceMs ?? 31000);
    await finished;
    return { chunks, error: error as Error | null };
}

const READ: OllamaStep = { pieces: ['x'] };   // an early read that answers at once

describe('(a) default off', () => {
    it('flag unset: a front win makes 0 chat calls and logs skipped reason=off', async () => {
        delete process.env.NATIVELY_QWEN_EARLY_READ;
        const h = await runHedge({ sdk: [{ delay: 100, chunks: ['Front.'] }] });
        expect(spoken(h.chunks)).toBe('Front.');
        expect(chatCalls().length).toBe(0);
        expect(skips()).toEqual(['off']);
    });   // mutation: the off check dropped (a read is sent)
    it('flag unset: stall-stall makes exactly one chat call (the leg, num_predict 1024) and logs leg early=off sig=<the ON sig>', async () => {
        delete process.env.NATIVELY_QWEN_EARLY_READ;
        await runHedge({ sdk: ['stall', 'stall'], ollama: [{ pieces: ['Qwen answered.'] }] });
        expect(chatCalls().length).toBe(1);
        expect(chatCalls()[0].body.options.num_predict).toBe(1024);
        const [l] = legSig();
        expect(l.early).toBe('off');
        expect(l.sig).toBe(qwenEarlyReadSig(reqOf(chatCalls()[0])));
        expect(skips()).toEqual(['off']);
    });
    it("fallback '0' + early '1': no chat call and no qwen line at all", async () => {
        process.env.NATIVELY_QWEN_FALLBACK = '0';
        cons.lines.length = 0;
        await runHedge({ sdk: ['stall', 'stall'], ollama: [{ pieces: ['must not run'] }] });
        expect(chatCalls().length).toBe(0);
        expect(lines().filter((l) => /qwen/i.test(l))).toEqual([]);
    });   // mutation: the read ungated from qwenOn
});

describe('(b) byte identity in situ (stall-stall, flag on)', () => {
    it('the read goes out at 1000 with qwenChatBody(req, 1); the leg at 6000 sends qwenChatBody(req); same URL; no not-started warn', async () => {
        const h = await runHedge({ sdk: ['stall', 'stall'], ollama: [READ, { pieces: ['Qwen answered.'] }] });
        expect(spoken(h.chunks)).toBe('Qwen answered.');
        expect(chatCalls().length).toBe(2);
        const [read, leg] = chatCalls();
        expect(read.at - T0).toBe(1000);
        expect(leg.at - T0).toBe(6000);
        const req = reqOf(leg);
        expect(req.userMessage).toContain(MSG);
        expect(leg.raw).toBe(qwenChatBody(req));
        expect(read.raw).toBe(qwenChatBody(req, 1));
        expect(rel(read, leg)).toBe(true);
        expect(read.url).toBe(leg.url);
        expect(has(/qwen early-read: not started:/)).toBe(false);
        expect(elines()[0]).toBe(`[LLMHelper] qwen early-read: sent sig=${qwenEarlyReadSig(req)} round=first at 1000ms`);
    });   // mutation (RECHECK 2): read back.settled in fire -> a TDZ ReferenceError, no chat call at 1000 and a not-started warn line
});

describe('(c) never abort', () => {
    // The read is sent at 1000 and planned delay 3000, so it is done at 4000.
    const READ3 = (): OllamaStep => ({ delay: 3000, pieces: ['x'] });
    const never = async (h: { advance: (ms: number) => Promise<unknown> }, elapsed = 1500, doneAt = 4000) => {
        await h.advance(doneAt - elapsed - 1);   // callers have already advanced `elapsed` (default 1500)
        expect(has(/qwen early-read: done/)).toBe(false);
        await h.advance(1);
        expect(has(/qwen early-read: done ms=3000 ok=true/)).toBe(true);
        expect(earlyCalls().length).toBe(1);
        expect(earlyCalls()[0].signal!.aborted).toBe(false);
    };
    it('a supersede at 1500', async () => {
        const h = hedge({ sdk: ['stall', 'stall'], ollama: [READ3()] });
        await h.advance(1500);
        h.ctl.abort();
        await never(h);
    });
    it('a front win at 1200', async () => {
        const h = hedge({ sdk: [{ delay: 1200, chunks: ['Front.'] }], ollama: [READ3()] });
        await h.advance(1500);
        await never(h);
    });
    it('a Qwen win (breaker-back: the breaker forced OPEN the qwenBreaker.test.ts way), the Qwen back winning at 2500 while the read runs', async () => {
        for (let i = 0; i < 3; i++) qwenBreakerFailure('overload');   // N counted 3.1 failures; the hedge entry opens the breaker
        const h = hedge({ sdk: ['stall'], ollama: [READ3(), { pieces: ['Qwen as back.'] }] });
        await h.advance(2500);
        expect(lines().join('\n')).toMatch(/verbal hedge: won by qwen-local at 2500ms/);
        expect(chatCalls().length).toBe(2);
        await never(h, 2500);
    });
    it('qwenMeetingEnd() at 1500', async () => {
        const h = hedge({ sdk: ['stall', 'stall'], ollama: [READ3()] });
        await h.advance(1500);
        await qwenMeetingEnd();
        await never(h);
    });
    it('the answer cap (capMs 2000)', async () => {
        const h = hedge({ sdk: ['stall', 'stall'], ollama: [READ3()], capMs: 2000 });
        await h.advance(1500);
        await never(h);
        expect(h.state.error).toBeInstanceOf(AnswerTimeoutError);
    });   // mutation: link the read to answerSignal (its fetch gets that signal), or abort it in endOnAbort
});

describe('(d) early= on the real leg', () => {
    it('a read done by 2900 ms of its own: early=hit at 6000', async () => {
        await runHedge({ sdk: ['stall', 'stall'], ollama: [{ delay: 2900, pieces: ['x'] }, { pieces: ['Qwen answered.'] }] });
        expect(has(/qwen leg: start reason=stall round=first model=\S+ at 6000ms$/)).toBe(true);
        expect(legSig().map((l) => l.early)).toEqual(['hit']);
    });
    it('a read still running at 6000 (delay 8000): early=pending and the leg still starts at 6000', async () => {
        await runHedge({ sdk: ['stall', 'stall'], ollama: [{ delay: 8000, pieces: ['x'] }, { pieces: ['Qwen answered.'] }] });
        expect(has(/qwen leg: start reason=stall round=first model=\S+ at 6000ms$/)).toBe(true);
        expect(legSig().map((l) => l.early)).toEqual(['pending']);
    });
    it('a refused read: early=none', async () => {
        await runHedge({ sdk: ['stall', 'stall'], ollama: ['refused', { pieces: ['Qwen answered.'] }] });
        expect(legSig().map((l) => l.early)).toEqual(['none']);
        expect(has(/qwen early-read: done ms=0 ok=false err=.*ECONNREFUSED/)).toBe(true);
    });
    it('flag off: early=off with the sig the ON run logs', async () => {
        await runHedge({ sdk: ['stall', 'stall'], ollama: [READ, { pieces: ['Qwen answered.'] }] });
        const on = legSig()[0];
        expect(on.early).toBe('hit');
        cons.lines.length = 0;
        process.env.NATIVELY_QWEN_EARLY_READ = '0';
        await runHedge({ sdk: ['stall', 'stall'], ollama: [{ pieces: ['Qwen answered.'] }] });
        const off = legSig()[0];
        expect(off.early).toBe('off');
        expect(off.sig).toBe(on.sig);
    });
});

describe('(e) two answers, busy (F7)', () => {
    it('answer 1 stalls and its read (delay 3000) goes out at 1000; superseded at 1500, answer 2 starts; its timer at 2500 skips busy; one early chat call', async () => {
        resetSdk(); resetOllama();
        plan.push('stall', 'stall', 'stall');          // answer 1's front; answer 2's front and back (so a fast answer-2 win cannot log won)
        ollamaPlan.push({ delay: 3000, pieces: ['x'] }, { pieces: ['Qwen answered.'] });
        const start = () => {
            const ctl = new AbortController();
            const gen = new LLMHelper('fake-gemini-key').streamVerbalWithGeminiFlash(MSG, 'SYS', undefined, undefined, false, ctl.signal);
            void (async () => { try { for await (const _ of gen) { /* drain */ } } catch { /* the stall race ends with the cap */ } })();
            return ctl;
        };
        const ctl1 = start();
        await vi.advanceTimersByTimeAsync(1500);
        expect(earlyCalls().length).toBe(1);
        ctl1.abort();
        const ctl2 = start();
        await vi.advanceTimersByTimeAsync(1100);   // t = 2600: answer 2's timer (1500 + 1000) has fired
        expect(skips()).toEqual(['busy']);
        expect(earlyCalls().length).toBe(1);
        await vi.advanceTimersByTimeAsync(2000);   // t = 4600: the read is done
        expect(has(/qwen early-read: done ms=3000 ok=true/)).toBe(true);
        ctl2.abort();
        await vi.advanceTimersByTimeAsync(10);
    });   // mutation: no busy check in sendQwenEarlyRead
});

describe('(f) entry skips: no timer, no call', () => {
    // The timers a hedge round adds (its own, counted from just before it starts to 10 ms in), with the early read's flag as the test sets it.
    const timersAfterStart = async (images: string[] | undefined, signal: boolean) => {
        const before = vi.getTimerCount();
        const h = hedge({ sdk: ['stall', 'stall'], ollama: [READ], images, signal });
        await h.advance(10);
        const n = vi.getTimerCount() - before;
        await h.advance(2000);   // past the early read's 1000 ms
        h.ctl.abort();
        await h.advance(10);
        return n;
    };
    it('images: skipped reason=images, 0 early calls, and the early read adds no timer', async () => {
        const withFlag = await timersAfterStart(['no-such-file.png'], true);
        const skipped = skips();
        cons.lines.length = 0;
        process.env.NATIVELY_QWEN_EARLY_READ = '0';
        const withoutFlag = await timersAfterStart(['no-such-file.png'], true);
        expect(skipped).toEqual(['images']);
        expect(earlyCalls().length).toBe(0);
        expect(withFlag).toBe(withoutFlag);
    });
    it('no answer signal: skipped reason=no-signal, 0 early calls, and the early read adds no timer', async () => {
        const withFlag = await timersAfterStart(undefined, false);
        const skipped = skips();
        cons.lines.length = 0;
        process.env.NATIVELY_QWEN_EARLY_READ = '0';
        const withoutFlag = await timersAfterStart(undefined, false);
        expect(skipped).toEqual(['no-signal']);
        expect(earlyCalls().length).toBe(0);
        expect(withFlag).toBe(withoutFlag);
    });
});

describe('(g) fire-time skips: each logs its reason and sends no early read', () => {
    it('superseded: the answer is aborted at 500', async () => {
        const h = hedge({ sdk: ['stall', 'stall'], ollama: [READ] });
        await h.advance(500);
        h.ctl.abort();
        await h.advance(1500);
        expect(skips()).toEqual(['superseded']);
        expect(earlyCalls().length).toBe(0);
    });   // mutation: the superseded check dropped
    it('won: the front token at 100', async () => {
        const h = await runHedge({ sdk: [{ delay: 100, chunks: ['Front.'] }], ollama: [READ] }, 2000);
        expect(spoken(h.chunks)).toBe('Front.');
        expect(skips()).toEqual(['won']);
        expect(earlyCalls().length).toBe(0);
    });   // mutation: the won check dropped
    it('won (the race winner): the front fails at 100 and the back wins at 500, before the 1000 ms timer', async () => {
        const h = await runHedge({ sdk: [{ delay: 100, failWith: '503' }, { delay: 400, chunks: ['Back.'] }], ollama: [READ] }, 2000);
        expect(spoken(h.chunks)).toBe('Back.');
        expect(has(/verbal hedge: won by \S+ at 500ms/)).toBe(true);
        expect(skips()).toEqual(['won']);
        expect(earlyCalls().length).toBe(0);
    });   // mutation: delete the roundOutcome = 'won' line after the race
    it('round-failed: both legs fail at 300 (the front at 300, the back at ~600), so the round ends before 1000', async () => {
        const h = await runHedge({ sdk: [{ delay: 300, failWith: 'x' }, { delay: 300, failWith: 'x' }], ollama: [READ] }, 2000);
        expect(h.state.error).not.toBeNull();
        expect(has(/verbal hedge: no answer - front error, back error/)).toBe(true);
        expect(skips()).toEqual(['round-failed']);
        expect(earlyCalls().length).toBe(0);
    });   // mutation: the round-failed check dropped
    it('tried: the redirect round both-failed Qwen leg starts at ~600, before the redirect round\'s own 1000-ms timer (~1600)', async () => {
        // Round 1 ends at ~600 (round-failed at 1000, no read). The redirect's legs fail at once, so Qwen starts at ~600; its leg is
        // planned late (RECHECK2) so it does not win and the redirect timer reads `tried`, not `won`.
        const { chunks } = await answer({
            sdk: [{ delay: 300, failWith: 'x' }, { delay: 300, failWith: 'x' }, 'error', 'error'],
            ollama: [{ delay: 3000, pieces: ['late'] }],
        });
        expect(has(/qwen leg: start reason=both-failed round=redirect/)).toBe(true);
        expect(skips()).toEqual(['round-failed', 'tried']);
        expect(earlyCalls().length).toBe(0);
        expect(chatCalls().length).toBe(1);
        expect(spoken(chunks)).toBe('late');
    });   // mutation: the tried check dropped
    it('ended: no meeting is open', async () => {
        await qwenMeetingEnd();
        const h = hedge({ sdk: ['stall', 'stall'], ollama: [READ, { pieces: ['Qwen answered.'] }] });
        await h.advance(2000);
        h.ctl.abort();
        expect(skips()).toEqual(['ended']);
        expect(earlyCalls().length).toBe(0);
    });   // mutation: the ended check dropped
    it('warming: a fresh meeting start whose warm-up /api/generate is held', async () => {
        await qwenMeetingEnd();
        const held = ((_u: unknown, init?: RequestInit) => new Promise<Response>((_, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted')), { once: true }))) as unknown as typeof fetch;
        void qwenMeetingStart(process.env, held);
        const h = hedge({ sdk: ['stall', 'stall'], ollama: [READ] });
        await h.advance(2000);
        expect(skips()).toEqual(['warming']);
        expect(earlyCalls().length).toBe(0);
        h.ctl.abort();
    });   // mutation: the warming check dropped
    it('warm-failed: a warm-up that answers 500 skips every answer of that meeting; a new meeting with a good warm-up sends again', async () => {
        await qwenMeetingEnd();
        const f500 = (async () => new Response('nope', { status: 500 })) as unknown as typeof fetch;
        await qwenMeetingStart(process.env, f500);
        expect(qwenWarmOk()).toBe(false);
        for (let i = 0; i < 2; i++) {
            const h = hedge({ sdk: ['stall', 'stall'], ollama: [READ] });
            await h.advance(2000);
            h.ctl.abort();
            await h.advance(10);
        }
        expect(skips()).toEqual(['warm-failed', 'warm-failed']);
        expect(earlyCalls().length).toBe(0);
        await qwenMeetingEnd();
        await qwenMeetingStart();
        await vi.advanceTimersByTimeAsync(0);
        expect(qwenWarmOk()).toBe(true);
        const h = hedge({ sdk: ['stall', 'stall'], ollama: [READ] });
        await h.advance(2000);
        h.ctl.abort();
        await h.advance(10);
        expect(earlyCalls().length).toBe(1);
        expect(skips()).toEqual(['warm-failed', 'warm-failed']);
    });   // mutation: only qwenWarming() is checked
});

describe('(h) the real leg\'s timing is unchanged (F5)', () => {
    // The ON arm plans its read with delay 300, so an implementation that awaits the read before start(FRONT) shifts every time below.
    const READ300: OllamaStep = { delay: 300, pieces: ['x'] };
    const timing = () => lines().filter((l) => /verbal hedge: back started|qwen leg: start|qwen leg: first token|verbal hedge: won by/.test(l));
    const stall = async (on: boolean, startMs?: string) => {
        cons.lines.length = 0;
        if (on) process.env.NATIVELY_QWEN_EARLY_READ = '1'; else process.env.NATIVELY_QWEN_EARLY_READ = '0';
        if (startMs) process.env.NATIVELY_QWEN_START_MS = startMs; else delete process.env.NATIVELY_QWEN_START_MS;
        const start = Date.now();
        const h = await runHedge({ sdk: ['stall', 'stall'], ollama: on ? [READ300, { pieces: ['Qwen answered.'] }] : [{ pieces: ['Qwen answered.'] }] });
        return { timing: timing(), text: spoken(h.chunks), sdk0: sdkCallTimes[0] - start };
    };
    it.each([[undefined], ['10000']])('stall-stall, start %s: the back-started, leg-start, first-token and won-by lines and the spoken text are identical, flag on vs off', async (startMs) => {
        const off = await stall(false, startMs);
        const on = await stall(true, startMs);
        expect(on.timing).toEqual(off.timing);
        expect(on.text).toBe(off.text);
        expect(on.timing.some((l) => /back started at 2500ms reason=trigger$/.test(l))).toBe(true);
        expect(on.timing.some((l) => new RegExp(`qwen leg: start .* at ${startMs ?? '6000'}ms$`).test(l))).toBe(true);
        expect(on.sdk0).toBe(0);
        expect(off.sdk0).toBe(0);
    });   // mutation: await the read before start(FRONT)
    it('a front win at 100 ms: won by <FRONT> at 100ms, and SDK call 0 is issued at the answer\'s start time, flag on and off', async () => {
        const run = async (on: boolean) => {
            cons.lines.length = 0;
            process.env.NATIVELY_QWEN_EARLY_READ = on ? '1' : '0';
            const start = Date.now();
            const h = await runHedge({ sdk: [{ delay: 100, chunks: ['Front.'] }], ollama: [READ300] }, 3000);
            return { won: lines().filter((l) => /verbal hedge: won by/.test(l)), sdk0: sdkCallTimes[0] - start, text: spoken(h.chunks) };
        };
        const off = await run(false);
        const on = await run(true);
        expect(on.won).toEqual([`[LLMHelper] verbal hedge: won by ${GEMINI_FLASH_FALLBACK_MODEL} at 100ms; other=not-started`]);
        expect(on).toEqual(off);
        expect(on.sdk0).toBe(0);
    });   // mutation: await the read before start(FRONT), or start the front after the timer
    it('breaker-back still starts at the trigger (2500), flag on and off', async () => {
        const run = async (on: boolean) => {
            cons.lines.length = 0;
            process.env.NATIVELY_QWEN_EARLY_READ = on ? '1' : '0';
            await qwenMeetingStart();   // resets the breaker
            await vi.advanceTimersByTimeAsync(0);
            for (let i = 0; i < 3; i++) qwenBreakerFailure('overload');
            await runHedge({ sdk: ['stall'], ollama: on ? [READ300, { pieces: ['Qwen as back.'] }] : [{ pieces: ['Qwen as back.'] }] });
            return timing();
        };
        const off = await run(false);
        const on = await run(true);
        expect(on).toEqual(off);
        expect(on.some((l) => /qwen leg: start reason=breaker-back round=first model=\S+ at 2500ms$/.test(l))).toBe(true);
    });
});

describe('(i) no prompt text in any qwen early-read line', () => {
    it('a read, its skips and its leg line never print the system or user string', async () => {
        await runHedge({ sdk: ['stall', 'stall'], ollama: [READ, { pieces: ['Qwen answered.'] }], sys: 'SECRET-SYSTEM-PROMPT' });
        await runHedge({ sdk: ['stall', 'stall'], ollama: ['refused', { pieces: ['Qwen answered.'] }], sys: 'SECRET-SYSTEM-PROMPT' });
        expect(elines().length).toBeGreaterThan(3);
        const all = elines().join('\n');
        expect(all).not.toContain('SECRET');
        expect(all).not.toContain('shard');
        expect(all).not.toContain(MSG);
    });
});

describe('(k) knowledge mode, WhatToAnswerLLM level (ruling F1)', () => {
    const fakeOrchestrator = () => ({
        isKnowledgeMode: () => true,
        feedForDepthScoring: () => { /* no-op */ },
        processQuestion: async () => ({
            systemPromptInjection: 'You generate interview-ready speech for the candidate.\n<knowledge_engine_rules>\n- speak in first person\n</knowledge_engine_rules>',
            identityHeader: 'You generate interview-ready speech for Ada, who works as an MLOps engineer.',
            contextBlock: '<candidate_skills>Python, Airflow</candidate_skills>',
            isIntroQuestion: false,
        }),
    });
    const knowledgeHelper = () => { const h = new LLMHelper('fake-gemini-key'); h.setKnowledgeOrchestrator(fakeOrchestrator() as any); return h; };

    it('k1: round-1 stall-stall: the read (1000) and the leg (6000) satisfy the byte-identity relation, and the leg carries the CONTEXT: block', async () => {
        await answer({ sdk: ['stall', 'stall'], ollama: [READ, { pieces: ['Qwen answered.'] }], helper: knowledgeHelper(), advanceMs: 8000 });
        expect(chatCalls().length).toBe(2);
        const [read, leg] = chatCalls();
        expect(read.at - T0).toBe(1000);
        expect(leg.at - T0).toBe(6000);
        expect(rel(read, leg)).toBe(true);
        expect(reqOf(leg).userMessage).toContain('CONTEXT:');
    });
    it('k2: round 1 fails at 3000; the redirect (strings without the context) sends its OWN read at 4000 and its leg starts at 6000', async () => {
        const f503: SdkStep = { delay: 1500, failWith: '503' };
        await answer({
            sdk: [f503, f503, f503, f503],
            ollama: [{ delay: 200, pieces: ['x'] }, { delay: 200, pieces: ['y'] }, { pieces: ['Qwen rescued it.'] }],
            helper: knowledgeHelper(),
            advanceMs: 8000,
        });
        expect(chatCalls().length).toBe(3);
        const [read1, read2, leg] = chatCalls();
        expect(read1.at - T0).toBe(1000);
        expect(read2.at - T0).toBe(4000);
        expect(leg.at - T0).toBe(6000);
        expect(rel(read2, leg)).toBe(true);
        expect(qwenEarlyReadSig(reqOf(read1))).not.toBe(qwenEarlyReadSig(reqOf(read2)));   // the F1 premise: the two rounds' strings differ
        expect(reqOf(read1).userMessage).toContain('CONTEXT:');
        expect(reqOf(leg).userMessage).not.toContain('CONTEXT:');
        expect(has(/qwen early-read: sent sig=[0-9a-f]{12} round=redirect at 1000ms$/)).toBe(true);
        expect(has(/qwen early-read: sent sig=[0-9a-f]{12} round=first at 1000ms$/)).toBe(true);
    });   // mutation: the read uses round 1's strings (the req cached at the answer level)
});
