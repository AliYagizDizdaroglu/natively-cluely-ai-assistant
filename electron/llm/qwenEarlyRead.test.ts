// The early-read module (er-1205 PLAN Task 3): one request, num_predict 1, read to the end, never aborted except by its own 60 s timer.
// Fake fetch (the kit) + fake clock. Each test names the mutation that must turn it red.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createHash } from 'node:crypto';
import { sendQwenEarlyRead, noteQwenEarlyReadSkipped, qwenEarlyReadSig, qwenEarlyReadStatus, resetQwenEarlyReadForTest } from './qwenEarlyRead';
import { qwenChatBody } from './qwenLocal';
import { QWEN_EARLY_READ_TIMEOUT_MS, qwenMeetingStart, qwenMeetingEnd } from './qwenFallback';
import { ollamaFetch, ollamaPlan, resetOllama, chatCalls, captureConsole } from './hedgeTestKit';

const REQ = { model: 'm:tag', systemInstruction: 'SECRET-SYSTEM-TEXT', userMessage: 'SECRET-USER-TEXT' };
const SIG = qwenEarlyReadSig(REQ);
const F = ollamaFetch as unknown as typeof fetch;
let cons: ReturnType<typeof captureConsole>;

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-05T00:00:00Z')); resetOllama(); resetQwenEarlyReadForTest(); cons = captureConsole(); });
afterEach(() => { cons.restore(); vi.useRealTimers(); });

const lines = () => cons.lines.filter((l) => l.includes('qwen early-read:'));
const has = (re: RegExp) => lines().some((l) => re.test(l));
const send = (r = REQ, round = 'first', since = 0) => sendQwenEarlyRead(r, round, since, F);

describe('(a) a success', () => {
    it('logs sent then done ok=true with the figures; the status goes none -> pending -> hit', async () => {
        ollamaPlan.push({ pieces: ['x'] });
        expect(qwenEarlyReadStatus(SIG)).toBe('none');
        const p = sendQwenEarlyRead(REQ, 'first', 0, F);
        expect(qwenEarlyReadStatus(SIG)).toBe('pending');
        await p;
        expect(qwenEarlyReadStatus(SIG)).toBe('hit');
        expect(lines()).toEqual([
            `[LLMHelper] qwen early-read: sent sig=${SIG} round=first at 0ms`,
            '[LLMHelper] qwen early-read: done ms=0 ok=true promptTok=100 promptMs=500',
        ]);
        expect(qwenEarlyReadStatus('0123456789ab')).toBe('none');   // another sig
    });
    it('posts exactly qwenChatBody(req, 1), the leg URL, and logs the since-t0 time it was given', async () => {
        ollamaPlan.push({ pieces: ['x'] });
        await sendQwenEarlyRead(REQ, 'redirect', 1000, F);
        expect(chatCalls()[0].raw).toBe(qwenChatBody(REQ, 1));
        expect(chatCalls()[0].url).toBe('http://127.0.0.1:11434/api/chat');
        expect(has(/sent sig=\S+ round=redirect at 1000ms$/)).toBe(true);
    });
});

describe('(b) unit busy', () => {
    it('a second call during a read is skipped (busy, one chat call); a third call after it sends', async () => {
        ollamaPlan.push({ delay: 3000, pieces: ['x'] }, { pieces: ['y'] });
        const first = send();
        await send();
        expect(chatCalls().length).toBe(1);
        expect(lines().filter((l) => /skipped reason=busy$/.test(l)).length).toBe(1);
        await vi.advanceTimersByTimeAsync(3000);
        await first;
        await send();
        expect(chatCalls().length).toBe(2);
        expect(lines().filter((l) => /sent sig=/.test(l)).length).toBe(2);
    });   // mutation: no busy check
});

describe('(c) failures: read to the end, never throw, never abort', () => {
    it('refused: ok=false with the error, resolves, busy cleared, status none', async () => {
        ollamaPlan.push('refused', { pieces: ['x'] });
        await expect(send()).resolves.toBeUndefined();
        expect(has(/done ms=0 ok=false err=.*ECONNREFUSED$/)).toBe(true);
        expect(qwenEarlyReadStatus(SIG)).toBe('none');
        await send();
        expect(chatCalls().length).toBe(2);   // busy was cleared
    });
    it('a 500 is drained (its body read) and not aborted: ok=false err=HTTP 500', async () => {
        ollamaPlan.push({ status: 500 }, { pieces: ['x'] });
        await expect(send()).resolves.toBeUndefined();
        expect(has(/done ms=0 ok=false err=HTTP 500$/)).toBe(true);
        expect(chatCalls()[0].signal!.aborted).toBe(false);
        expect(qwenEarlyReadStatus(SIG)).toBe('none');
        await send();
        expect(chatCalls().length).toBe(2);
    });
    it.each([
        ['an error line followed by more lines', ['{"error":"boom"}', '{"message":{"content":"x"}}'], /err=boom$/],
        ['a malformed line followed by more lines', ['not json', '{"message":{"content":"x"}}'], /err=malformed line$/],
    ])('%s: ok=false, the body is read to its end (done logged only after the done line), the signal is never aborted', async (_n, rawLines, errRe) => {
        ollamaPlan.push({ pieces: [], rawLines, pieceGap: 100 }, { pieces: ['x'] });
        const p = send();
        await vi.advanceTimersByTimeAsync(150);   // first raw line sent at 0, second at 100; the done line only at 200
        expect(has(/qwen early-read: done/)).toBe(false);
        expect(chatCalls()[0].signal!.aborted).toBe(false);
        await vi.advanceTimersByTimeAsync(100);
        await expect(p).resolves.toBeUndefined();
        expect(has(/done ms=200 ok=false/)).toBe(true);
        expect(lines().some((l) => errRe.test(l))).toBe(true);
        expect(chatCalls()[0].signal!.aborted).toBe(false);
        expect(qwenEarlyReadStatus(SIG)).toBe('none');
        await send();
        expect(chatCalls().length).toBe(2);
    });   // mutation: throw inside the loop and abort() in finally (a copy of ollamaChatStream)
});

describe('(a2) the status does not outlive its meeting', () => {
    const ON = { NATIVELY_QWEN_FALLBACK: '1' };
    it('a hit is none after qwenMeetingEnd (the model was released), and after a new qwenMeetingStart', async () => {
        ollamaPlan.push({ pieces: ['x'] }, { pieces: ['y'] });
        await send();
        expect(qwenEarlyReadStatus(SIG)).toBe('hit');
        await qwenMeetingEnd(ON, F);
        expect(qwenEarlyReadStatus(SIG)).toBe('none');
        await send();
        expect(qwenEarlyReadStatus(SIG)).toBe('hit');
        await qwenMeetingStart(ON, F);
        expect(qwenEarlyReadStatus(SIG)).toBe('none');
    });   // mutation: the status ignores the meeting epoch
});

describe('(c2) a body that ends without a done line is a failure', () => {
    it('ok=false err=no done line, status none, resolves, busy cleared', async () => {
        ollamaPlan.push({ pieces: ['x'], done: false }, { pieces: ['y'] });
        await expect(send()).resolves.toBeUndefined();
        expect(has(/done ms=0 ok=false err=no done line$/)).toBe(true);
        expect(qwenEarlyReadStatus(SIG)).toBe('none');
        await send();
        expect(chatCalls().length).toBe(2);
    });   // mutation: drop the no-done-line check
});

describe('(d) the safety-net timeout', () => {
    it('a read that never ends is not aborted at 59 999 ms, is aborted at 60 000 ms, logs ok=false, and clears busy', async () => {
        expect(QWEN_EARLY_READ_TIMEOUT_MS).toBe(60_000);
        ollamaPlan.push({ pieces: ['a'], neverEnds: true }, { pieces: ['x'] });
        const p = send();
        await vi.advanceTimersByTimeAsync(59_999);
        expect(chatCalls()[0].signal!.aborted).toBe(false);
        expect(has(/qwen early-read: done/)).toBe(false);
        await vi.advanceTimersByTimeAsync(1);
        expect(chatCalls()[0].signal!.aborted).toBe(true);
        await p;
        expect(has(/done ms=60000 ok=false err=.*abort/i)).toBe(true);
        expect(qwenEarlyReadStatus(SIG)).toBe('none');
        await send();
        expect(chatCalls().length).toBe(2);
    });   // mutation: no timer, or a timer on another constant
});

describe('(e) no prompt text in any line', () => {
    it('a success, a failure and a skip never print the system or user string', async () => {
        ollamaPlan.push({ pieces: ['x'] }, { pieces: [], rawLines: ['{"error":"boom"}'] });
        await send();
        await send();
        noteQwenEarlyReadSkipped('won');
        const all = cons.lines.join('\n');
        expect(all).not.toContain('SECRET');
        expect(all).not.toContain('SYSTEM-TEXT');
        expect(all).not.toContain('USER-TEXT');
        expect(lines().length).toBeGreaterThan(3);
    });
});

describe('(f) the sig', () => {
    it('is the first 12 hex of sha256(qwenChatBody(req, 1))', () => {
        expect(SIG).toMatch(/^[0-9a-f]{12}$/);
        expect(SIG).toBe(createHash('sha256').update(qwenChatBody(REQ, 1)).digest('hex').slice(0, 12));
    });
    it('changes with the model, the system string and the user string, and is stable otherwise', () => {
        expect(qwenEarlyReadSig({ ...REQ })).toBe(SIG);
        expect(qwenEarlyReadSig({ ...REQ, model: 'other:tag' })).not.toBe(SIG);
        expect(qwenEarlyReadSig({ ...REQ, systemInstruction: REQ.systemInstruction + '.' })).not.toBe(SIG);
        expect(qwenEarlyReadSig({ ...REQ, userMessage: REQ.userMessage + '.' })).not.toBe(SIG);
    });
    it('the status is per sig: a read of another request does not make this one a hit', async () => {
        ollamaPlan.push({ pieces: ['x'] });
        await send({ ...REQ, userMessage: 'another question' });
        expect(qwenEarlyReadStatus(SIG)).toBe('none');
        expect(qwenEarlyReadStatus(qwenEarlyReadSig({ ...REQ, userMessage: 'another question' }))).toBe('hit');
    });
});

describe('skips', () => {
    it('noteQwenEarlyReadSkipped writes one skipped line with the reason', () => {
        noteQwenEarlyReadSkipped('round-failed');
        expect(lines()).toEqual(['[LLMHelper] qwen early-read: skipped reason=round-failed']);
    });
});
