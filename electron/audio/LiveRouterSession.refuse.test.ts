// Version 2 T6: `router-refuse` as a unit test (the ruling: no drill for it), and Version 2's option given but off = Version 1.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { LiveRouterSession, ROUTER4_MODEL, type RouterSessionEvent, type SpotOpts } from './LiveRouterSession';
import { createSpotter } from '../services/spotter';

beforeEach(() => { vi.useFakeTimers({ now: 1000 }); });
afterEach(() => { vi.useRealTimers(); });

const loud = () => Buffer.alloc(3200).fill(Buffer.from([0x10, 0x27]), 640);
const zero = () => Buffer.alloc(3200);

describe('a session refused for quota', () => {
    it('backs off 5, 10, 20 s as before and never says up; the spotter asks Groq at once, why=not-whole', async () => {
        const connects: number[] = [];
        const events: RouterSessionEvent[] = [];
        const logs: string[] = [];
        const s = new LiveRouterSession({
            getApiKey: () => 'test-key', getContext: () => '', model: ROUTER4_MODEL, log: (l) => logs.push(l),
            spot: { logAdvice: () => {} },
            connectFn: (async () => { connects.push(Date.now()); throw new Error('RESOURCE_EXHAUSTED: quota exceeded'); }) as any,
        });
        const asked: string[] = [];
        const spot = createSpotter({
            now: Date.now, setTimer: (fn, ms) => setTimeout(fn, ms), clearTimer: (h) => clearTimeout(h as never),
            markSpotted: () => 'marked', onMarked: () => {}, askGroq: async (t) => { asked.push(t); return null; },
            noEasyAnswer: () => {}, reopen: () => {}, assumeStop: () => {}, resume: () => {}, log: (l) => logs.push(l),
        });
        s.on('session', (e: RouterSessionEvent) => { events.push(e); spot.session(e); });
        await s.start();
        await vi.advanceTimersByTimeAsync(36_000);
        expect(connects.map((t) => t - connects[0])).toEqual([0, 5000, 15_000, 35_000]);
        expect(events).toEqual([]);

        spot.turnIs(null, 1, Date.now());
        spot.voice(true, Date.now());
        await vi.advanceTimersByTimeAsync(1500);
        spot.voice(false, Date.now());
        spot.final(1, 'your thoughts on zebraword', Date.now());
        spot.ruleNo(1, Date.now());
        expect(asked).toHaveLength(1);                     // no timer advanced: at once
        await vi.advanceTimersByTimeAsync(0);
        expect(logs.some((l) => l.startsWith('[Spot] groq asked turn=1 why=not-whole result=none'))).toBe(true);
        s.stop();
    });
});

/** One script: five turns (so a rotation), its swap, a dropped socket and the reconnect. Returns everything Version 1 could see. */
async function script(spot: SpotOpts | undefined) {
    const t0 = Date.now();
    const conns: any[] = [];
    const logs: string[] = [];
    const turns: unknown[] = [];
    const swaps: number[] = [];
    const s = new LiveRouterSession({
        getApiKey: () => 'test-key', getContext: () => '', model: ROUTER4_MODEL,
        log: (l) => { logs.push(l); if (l.startsWith('[Router] rotate reason=')) swaps.push(Date.now() - t0); },
        spot,
        connectFn: (async (params: any) => {
            const rec = { params, closed: 0 };
            conns.push(rec);
            return { sendRealtimeInput: () => {}, sendToolResponse: () => {}, close: () => { rec.closed++; } };
        }) as any,
    });
    s.on('turn', (e: any) => turns.push({ ...e, firstTextAt: e.firstTextAt - t0, endedAt: e.endedAt - t0 }));
    const msg = (i: number, m: any) => conns[i].params.callbacks.onmessage(m);
    const feed = async (ms: number, chunk: () => Buffer) => { for (let t = 0; t < ms; t += 100) { s.write(chunk(), 16000); await vi.advanceTimersByTimeAsync(100); } };
    await s.start(); msg(0, { setupComplete: {} });
    for (let n = 1; n <= 5; n++) {
        await feed(1500, loud);
        await feed(1200, zero);
        msg(0, { toolCall: { functionCalls: [{ id: `c${n}`, name: n % 2 ? 'hand_off' : 'show_answer', args: n % 2 ? {} : { text: 'An answer.' } }] } });
    }
    await vi.advanceTimersByTimeAsync(0);
    msg(1, { setupComplete: {} });
    await feed(6000, zero);
    conns[1].params.callbacks.onclose({ code: 1006, reason: 'boom' });
    await vi.advanceTimersByTimeAsync(1000);
    const setups = conns.map((c) => c.params.config);
    s.stop();
    return { setups, logs: logs.map((l) => l.replace(/setup_ms=\d+/, 'setup_ms=-')), turns, swaps, closed: conns.map((c) => c.closed) };
}

describe('spot given but not enabled (Version 1 on 4 Live with the option)', () => {
    it('same setup, turn events, logs and swap times as with the option absent', async () => {
        const without = await script(undefined);
        const off = await script({ logAdvice: () => { throw new Error('no advice in Version 1'); }, enabled: () => false });
        expect(without.swaps).toHaveLength(1);
        expect(without.turns).toHaveLength(5);
        expect(off).toEqual(without);
    });
});
