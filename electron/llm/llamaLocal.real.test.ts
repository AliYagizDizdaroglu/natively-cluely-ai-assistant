// @vitest-environment node
// The silence limit with REAL timers, the real fetch and a real HTTP server. The server runs in a worker thread, so it keeps streaming
// while this thread's event loop is blocked (an app stall): its bytes are then waiting in the socket when the overdue timer runs.
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { Worker } from 'worker_threads';

vi.mock('./llamaServer', async (orig) => ({ ...(await orig<typeof import('./llamaServer')>()), checkLlamaFrozen: vi.fn(async () => undefined) }));

import { llamaChatStream } from './llamaLocal';

const SERVER = `
const http = require('http'); const { parentPort } = require('worker_threads');
const line = 'data: ' + JSON.stringify({ choices: [{ delta: { content: 'x' } }] }) + '\\n\\n';
http.createServer((req, res) => {
  let body = ''; req.on('data', (c) => { body += c; }); req.on('end', () => {
    const stall = body.includes('STALL'); res.writeHead(200, { 'content-type': 'text/event-stream' }); res.write(line);
    if (stall) return;
    let n = 1; const t = setInterval(() => { res.write(line); if (++n === 60) { clearInterval(t); res.end('data: [DONE]\\n\\n'); } }, 20);
    res.on('close', () => clearInterval(t));
  });
}).listen(0, '127.0.0.1', function () { parentPort.postMessage(this.address().port); });
`;
let worker: Worker, port: number;
beforeAll(async () => {
    worker = new Worker(SERVER, { eval: true });
    port = await new Promise<number>((ok, no) => { worker.once('message', ok); worker.once('error', no); });
});
afterAll(async () => { await worker.terminate(); });

const SILENCE = 500;
const chat = (userMessage: string) => llamaChatStream({ systemInstruction: 'SYS', userMessage, port, silenceMs: SILENCE });
const block = (ms: number) => { const end = Date.now() + ms; while (Date.now() < end) { /* a stalled app */ } };

describe('the silence limit against a real socket', () => {
    it('a healthy stream survives an event loop blocked longer than the limit', async () => {
        let pieces = 0, blocked = false;
        const g = chat('USER');
        for (;;) {
            const next = g.next();
            if (pieces === 5 && !blocked) { blocked = true; setImmediate(() => block(SILENCE + 300)); }
            if ((await next).done) break;
            pieces++;
        }
        expect(blocked).toBe(true);
        expect(pieces).toBe(60);
    });
    it('a truly stalled stream is still cut', async () => {
        const g = chat('STALL');
        expect((await g.next()).value).toBe('x');
        const t0 = Date.now();
        await expect(g.next()).rejects.toThrow('llama-server silent for 500ms mid-answer');
        expect(Date.now() - t0).toBeGreaterThanOrEqual(SILENCE - 30);
        expect(Date.now() - t0).toBeLessThan(1500);
    });
});
