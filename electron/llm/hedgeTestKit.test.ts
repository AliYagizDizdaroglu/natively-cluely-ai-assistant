// The test kit's own additions (er-1205 PLAN Task 1b): OllamaCall.raw, sdkCallTimes, and the Ollama step field rawLines. Fake timers.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ollamaFetch, ollamaPlan, ollamaCalls, resetOllama, chatCalls, generateContentStream, plan, resetSdk, sdkCallTimes } from './hedgeTestKit';

const CHAT = 'http://127.0.0.1:11434/api/chat';
const T = new Date('2026-12-05T00:00:00Z').getTime();

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(T); resetOllama(); resetSdk(); });
afterEach(() => { vi.useRealTimers(); });

describe('OllamaCall.raw', () => {
    it('(a) records the request body string verbatim beside the parsed body', async () => {
        await ollamaFetch(CHAT, { method: 'POST', body: '{"a":1}' });
        const c = chatCalls()[0];
        expect(c.raw).toBe('{"a":1}');
        expect(c.body).toEqual({ a: 1 });
        expect(ollamaCalls.length).toBe(1);
    });
});

describe('sdkCallTimes', () => {
    it('(b) holds the fake time of each SDK call, taken when the call is made (also for a delayed failing step); resetSdk() empties it', async () => {
        plan.push({ delay: 100, failWith: 'boom' }, ['ok']);
        vi.setSystemTime(T);
        const first = generateContentStream({ model: 'm' }).catch((): void => { /* the planned failure */ });
        await vi.advanceTimersByTimeAsync(250);
        await first;
        await generateContentStream({ model: 'm' });
        expect(sdkCallTimes).toEqual([T, T + 250]);
        resetSdk();
        expect(sdkCallTimes).toEqual([]);
    });
});

describe('rawLines', () => {
    const readAll = async (step: Parameters<typeof ollamaPlan.push>[0]) => {
        ollamaPlan.push(step);
        const res = await ollamaFetch(CHAT, { method: 'POST', body: '{}' });
        const text = res.text();
        await vi.advanceTimersByTimeAsync(500);
        return text;
    };
    it('(c) are emitted verbatim after the pieces and before the done line, then the stream closes', async () => {
        const raw = ['{"error":"boom"}', 'not json', '{"message":{"content":"b"}}'];
        const text = await readAll({ pieces: ['a'], rawLines: raw, pieceGap: 10 });
        const lines = text.split('\n');
        expect(lines.pop()).toBe('');   // every line ends with \n
        expect(lines.length).toBe(5);
        expect(JSON.parse(lines[0])).toEqual({ message: { content: 'a' } });
        expect(lines.slice(1, 4)).toEqual(raw);
        expect(JSON.parse(lines[4])).toMatchObject({ done: true, prompt_eval_count: 100 });
    });
    it('(c) the done line is not sent before the raw lines have been (pieceGap between lines)', async () => {
        ollamaPlan.push({ pieces: ['a'], rawLines: ['x1', 'x2'], pieceGap: 100 });
        const res = await ollamaFetch(CHAT, { method: 'POST', body: '{}' });
        const reader = res.body!.getReader();
        const dec = new TextDecoder();
        let seen = '';
        let closed = false;
        void (async () => { for (;;) { const { value, done } = await reader.read(); if (done) { closed = true; return; } seen += dec.decode(value); } })();
        await vi.advanceTimersByTimeAsync(150);
        expect(seen).not.toContain('"done":true');
        expect(closed).toBe(false);
        await vi.advanceTimersByTimeAsync(300);
        expect(seen).toContain('"done":true');
        expect(closed).toBe(true);
    });
    it('(d) back-compat: the error field still closes right after its error line, with no done line', async () => {
        const text = await readAll({ pieces: ['a'], error: 'x' });
        expect(text).toBe(JSON.stringify({ message: { content: 'a' } }) + '\n' + JSON.stringify({ error: 'x' }) + '\n');
    });
});
