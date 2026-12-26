import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createHash } from 'crypto';
import {
  LiveRouterSession,
  ROUTER_MODEL,
  ROUTER_SHAS_OK,
  INSTRUCTION_SHA256,
  BLOCK_B_SHA256,
  buildRouterSystem,
  ROUTER4_MODEL,
  ROUTER4_INSTRUCTION_SHA256,
  readRouterModel,
  type RouterTurnEvent,
} from './LiveRouterSession';
import { ROUTER_INSTRUCTION, ROUTER_BLOCK_B, ROUTER4_INSTRUCTION } from './routerInstruction';
import type { LiveConnectFn } from './GeminiLiveRouter';

const sha12 = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 12);

interface Conn { params: any; sent: any[]; closed: number }

function harness(o: { context?: string; getContext?: () => string; connectFn?: LiveConnectFn; model?: string; shasOk?: boolean } = {}) {
  const logs: string[] = [];
  const conns: Conn[] = [];
  const clock = { t: 1000 };
  const connectFn: LiveConnectFn =
    o.connectFn ??
    (async (params: any) => {
      const rec: Conn = { params, sent: [], closed: 0 };
      conns.push(rec);
      return { sendRealtimeInput: (i: any) => rec.sent.push(i), sendToolResponse: () => {}, close: () => { rec.closed++; } };
    });
  const getContext = vi.fn(o.getContext ?? (() => (o.context ?? 'CTX')));
  const s = new LiveRouterSession({
    getApiKey: () => 'test-key',
    getContext,
    connectFn,
    model: o.model,
    log: (l) => logs.push(l),
    now: () => clock.t,
    shasOk: o.shasOk,
  });
  const turns: RouterTurnEvent[] = [];
  const states: { up: boolean; at: number }[] = [];
  const failed: { reason: string }[] = [];
  s.on('turn', (e) => turns.push(e));
  s.on('state', (e) => states.push(e));
  s.on('failed', (e) => failed.push(e));
  const cb = (i: number) => conns[i].params.callbacks;
  const up = (i: number) => cb(i).onmessage({ setupComplete: {} });
  const text = (i: number, t: string) => cb(i).onmessage({ serverContent: { outputTranscription: { text: t } } });
  return { s, logs, conns, clock, getContext, turns, states, failed, cb, up, text, connectFn };
}

const PCM = Buffer.alloc(3200);

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('constants', () => {
  it('the generated instruction constants match the registered sha256 values', () => {
    expect(createHash('sha256').update(ROUTER_INSTRUCTION).digest('hex')).toBe('e29bf3810128854c115214a50205ac7aa992e84bfcf35dd13147340a8cd41f3f');
    expect(createHash('sha256').update(ROUTER_BLOCK_B).digest('hex')).toBe('e11c240063eae0f258a1424fe49224aff5e6ffda0aafd2d6be6b553379379ad8');
    expect(INSTRUCTION_SHA256).toBe('e29bf3810128854c115214a50205ac7aa992e84bfcf35dd13147340a8cd41f3f');
    expect(BLOCK_B_SHA256).toBe('e11c240063eae0f258a1424fe49224aff5e6ffda0aafd2d6be6b553379379ad8');
    expect(ROUTER_SHAS_OK).toBe(true);
    expect(ROUTER_MODEL).toBe('gemini-3.8-live');
  });
});

describe('LiveRouterSession', () => {
  it('1. refuses a model that is not gemini-3.8-live', async () => {
    const h = harness({ model: 'gemini-3.1-flash-live-preview' });
    await h.s.start();
    expect(h.conns.length).toBe(0);
    expect(h.logs).toContain('[Router] session refused reason=model-mismatch');
  });

  it('2. refuses when the sha check failed', async () => {
    const h = harness({ shasOk: false });
    await h.s.start();
    expect(h.conns.length).toBe(0);
    expect(h.logs).toContain('[Router] session refused reason=sha-mismatch');
  });

  it('3. logs the connect line and sends the router40 config', async () => {
    const h = harness({ context: 'Candidate: Ada.' });
    await h.s.start();
    expect(h.conns.length).toBe(1);
    expect(h.logs).toContain(
      `[Router] session connect model=gemini-3.8-live block_sha12=e11c240063ea instruction_sha12=e29bf3810128 context_sha12=${sha12('Candidate: Ada.')} context_chars=15`
    );
    const p = h.conns[0].params;
    expect(p.model).toBe('gemini-3.8-live');
    expect(p.config.responseModalities).toEqual(['AUDIO']);
    expect(p.config.inputAudioTranscription).toEqual({});
    expect(p.config.outputAudioTranscription).toEqual({});
    expect(p.config.contextWindowCompression).toEqual({ slidingWindow: {} });
    expect(p.config.systemInstruction.parts[0].text).toBe(buildRouterSystem('Candidate: Ada.'));
    expect('sessionResumption' in p.config).toBe(false);
    expect(h.s.contextInfo()).toEqual({ sha12: sha12('Candidate: Ada.'), chars: 15 });
  });

  it('4. is up only on setupComplete, not on open', async () => {
    const h = harness();
    await h.s.start();
    h.cb(0).onopen();
    expect(h.s.isUp()).toBe(false);
    expect(h.states.length).toBe(0);
    h.clock.t = 1250;
    h.up(0);
    expect(h.s.isUp()).toBe(true);
    expect(h.states).toEqual([{ up: true, at: 1250 }]);
    expect(h.logs).toContain('[Router] session up setup_ms=250');
  });

  it('5. streams a turn: same seq, growing text, then generationComplete, then late text, then the next seq', async () => {
    const h = harness();
    await h.s.start(); h.up(0);
    h.text(0, 'Mut');
    h.text(0, 'able is');
    expect(h.turns.length).toBe(2);
    expect(h.turns[0]).toMatchObject({ seq: 1, text: 'Mut', completed: false });
    expect(h.turns[1]).toMatchObject({ seq: 1, text: 'Mutable is', completed: false });
    expect(h.turns[1].endKind).toBeUndefined();
    h.clock.t = 2000;
    h.cb(0).onmessage({ serverContent: { generationComplete: true } });
    expect(h.turns.length).toBe(3);
    expect(h.turns[2]).toMatchObject({ seq: 1, text: 'Mutable is', completed: true, endKind: 'generationComplete', endedAt: 2000, firstTextAt: 1000 });
    h.text(0, ' mutable');
    expect(h.turns.length).toBe(4);
    expect(h.turns[3]).toMatchObject({ seq: 1, text: 'Mutable is mutable', afterComplete: true, firstTextAt: 1000, completed: true, endKind: 'generationComplete', endedAt: 2000 });
    h.cb(0).onmessage({ serverContent: { turnComplete: true } });
    expect(h.turns.length).toBe(4);
    h.text(0, 'Next');
    expect(h.turns[4]).toMatchObject({ seq: 2, text: 'Next', completed: false });
    expect(h.turns[4].afterComplete).toBeUndefined();
  });

  it('6. interrupted ends the turn as not completed', async () => {
    const h = harness();
    await h.s.start(); h.up(0);
    h.text(0, 'Half');
    h.cb(0).onmessage({ serverContent: { interrupted: true } });
    expect(h.turns[h.turns.length - 1]).toMatchObject({ seq: 1, text: 'Half', completed: false, endKind: 'interrupted' });
    expect(typeof h.turns[h.turns.length - 1].endedAt).toBe('number');
  });

  it('7. a close mid-turn ends the turn as closed and the state goes down', async () => {
    const h = harness();
    await h.s.start(); h.up(0);
    h.text(0, 'Half');
    h.cb(0).onclose({ code: 1006, reason: 'boom' });
    expect(h.turns[h.turns.length - 1]).toMatchObject({ seq: 1, completed: false, endKind: 'closed' });
    expect(h.states[h.states.length - 1].up).toBe(false);
    h.s.stop();
  });

  it('8. audio out is counted and emits nothing', async () => {
    const h = harness();
    await h.s.start(); h.up(0);
    h.cb(0).onmessage({ serverContent: { modelTurn: { parts: [{ inlineData: { data: 'AAAA' } }] } } });
    expect(h.turns.length).toBe(0);
  });

  it('9. generation guard: goAway reconnects once; stale callbacks do nothing', async () => {
    const h = harness();
    await h.s.start(); h.up(0);
    h.cb(0).onmessage({ goAway: {} });
    expect(h.s.isUp()).toBe(false);
    // the goAway'd session's own close arrives, and a late message too: both stale
    h.cb(0).onclose({ code: 1000, reason: 'goaway close' });
    h.cb(0).onmessage({ serverContent: { outputTranscription: { text: 'zz' } } });
    expect(h.turns.length).toBe(0);
    await vi.advanceTimersByTimeAsync(300);
    expect(h.conns.length).toBe(2); // exactly 1 reconnect
    h.up(1);
    expect(h.s.isUp()).toBe(true);
    // a stale close of gen 1 after gen 2 is up: no reconnect, state and write target unchanged
    h.cb(0).onclose({ code: 1006, reason: 'late' });
    await vi.advanceTimersByTimeAsync(20000);
    expect(h.conns.length).toBe(2);
    expect(h.s.isUp()).toBe(true);
    h.s.write(PCM, 16000);
    expect(h.conns[1].sent.length).toBe(1);
    expect(h.conns[0].sent.length).toBe(0);
    expect(h.logs).toContain('[Router] session close gen=1 code=1000 reason=goaway close stale=yes quota=no');
    expect(h.logs).toContain('[Router] session close gen=1 code=1006 reason=late stale=yes quota=no');
    h.cb(1).onclose({ code: 1011, reason: 'You exceeded your current quota' });
    expect(h.logs).toContain('[Router] session close gen=3 code=1011 reason=You exceeded your current quota stale=no quota=yes');
    h.s.stop();
  });

  it('10a. four consecutive connect throws give one failed event, then a slow retry at 15 s', async () => {
    let n = 0;
    const h = harness({ connectFn: async () => { n++; throw new Error('down'); } });
    await h.s.start(); // throw 1 -> attempt 1
    await vi.advanceTimersByTimeAsync(300); // throw 2
    await vi.advanceTimersByTimeAsync(600); // throw 3
    expect(h.failed.length).toBe(0);
    await vi.advanceTimersByTimeAsync(900); // throw 4 -> transition
    expect(n).toBe(4);
    expect(h.failed).toEqual([{ reason: 'down' }]);
    await vi.advanceTimersByTimeAsync(14999);
    expect(n).toBe(4);
    await vi.advanceTimersByTimeAsync(1); // slow retry throws again
    expect(n).toBe(5);
    await vi.advanceTimersByTimeAsync(15000);
    expect(n).toBe(6);
    expect(h.failed.length).toBe(1); // not on every slow retry
    h.s.stop();
  });

  it('10b. quota closes never emit failed and back off 5 s, 10 s, 20 s', async () => {
    const h = harness();
    await h.s.start();
    const quota = { code: 1011, reason: 'You exceeded your current quota' };
    h.cb(0).onclose(quota);
    await vi.advanceTimersByTimeAsync(4999);
    expect(h.conns.length).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(h.conns.length).toBe(2);
    h.cb(1).onclose(quota);
    await vi.advanceTimersByTimeAsync(9999);
    expect(h.conns.length).toBe(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(h.conns.length).toBe(3);
    h.cb(2).onclose(quota);
    await vi.advanceTimersByTimeAsync(19999);
    expect(h.conns.length).toBe(3);
    await vi.advanceTimersByTimeAsync(1);
    expect(h.conns.length).toBe(4);
    expect(h.failed.length).toBe(0);
    h.s.stop();
  });

  it('11. the context is read once per meeting, across reconnects; stop() then start() rereads', async () => {
    let n = 0;
    const h = harness({ getContext: () => `ctx-${++n}` });
    await h.s.start(); h.up(0);
    h.cb(0).onmessage({ goAway: {} });
    await vi.advanceTimersByTimeAsync(300);
    h.up(1);
    h.cb(1).onmessage({ goAway: {} });
    await vi.advanceTimersByTimeAsync(300);
    expect(h.conns.length).toBe(3);
    expect(h.getContext).toHaveBeenCalledTimes(1);
    const connectLines = h.logs.filter((l) => l.startsWith('[Router] session connect'));
    expect(connectLines.length).toBe(3);
    expect(new Set(connectLines.map((l) => /context_sha12=(\w+)/.exec(l)![1])).size).toBe(1);
    h.s.stop();
    expect(h.s.contextInfo()).toBeNull();
    await h.s.start();
    expect(h.getContext).toHaveBeenCalledTimes(2);
    expect(h.logs.filter((l) => l.startsWith('[Router] session connect')).pop()).toContain(`context_sha12=${sha12('ctx-2')}`);
    h.s.stop();
  });

  it('12. write() sends nothing while the session is not up (no gap buffer)', async () => {
    const h = harness();
    await h.s.start();
    h.s.write(PCM, 16000);
    expect(h.conns[0].sent.length).toBe(0);
    h.up(0);
    h.s.write(PCM, 16000); // control: the same call sends once it is up
    expect(h.conns[0].sent.length).toBe(1);
    expect(h.conns[0].sent[0].audio.mimeType).toBe('audio/pcm;rate=16000');
  });

  it('13. an empty context at start is retried 1 s apart, then the third read is used', async () => {
    let n = 0;
    const h = harness({ getContext: () => (++n < 3 ? '' : 'X') });
    const p = h.s.start();
    await vi.advanceTimersByTimeAsync(1000);
    await vi.advanceTimersByTimeAsync(1000);
    await p;
    expect(h.logs.filter((l) => l.startsWith('[Router] context empty at start'))).toEqual([
      '[Router] context empty at start attempt=1',
      '[Router] context empty at start attempt=2',
    ]);
    expect(h.conns.length).toBe(1);
    expect(h.logs.find((l) => l.startsWith('[Router] session connect'))).toContain('context_chars=1');
    h.s.stop();
  });

  it('14. stop(): the open turn gets its closed end; a late setupComplete, text and close from the old session do nothing', async () => {
    const h = harness();
    await h.s.start(); h.up(0);
    h.text(0, 'Half');
    const old = h.cb(0);
    const before = h.turns.length;
    h.s.stop();
    expect(h.turns.length).toBe(before + 1);
    expect(h.turns[before]).toMatchObject({ seq: 1, text: 'Half', completed: false, endKind: 'closed' });
    expect(h.states[h.states.length - 1].up).toBe(false);
    expect(h.conns[0].closed).toBe(1);
    const nTurns = h.turns.length, nStates = h.states.length;
    old.onmessage({ setupComplete: {} });
    expect(h.s.isUp()).toBe(false);
    old.onmessage({ serverContent: { outputTranscription: { text: 'late' } } });
    old.onclose({ code: 1006, reason: 'late' });
    await vi.advanceTimersByTimeAsync(20000);
    expect(h.turns.length).toBe(nTurns);
    expect(h.states.length).toBe(nStates);
    expect(h.conns.length).toBe(1);
  });

  it('15. a setupComplete between quota closes does not reset the backoff: it still doubles', async () => {
    const h = harness();
    await h.s.start(); h.up(0);
    const quota = { code: 1011, reason: 'You exceeded your current quota' };
    h.cb(0).onclose(quota);
    await vi.advanceTimersByTimeAsync(5000);
    expect(h.conns.length).toBe(2);
    h.up(1);
    h.cb(1).onclose(quota);
    await vi.advanceTimersByTimeAsync(9999);
    expect(h.conns.length).toBe(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(h.conns.length).toBe(3);
    h.s.stop();
  });

  it('16a. spec 5 lines: ws error in the log, a stale=no close on goAway, attempt=<n> on a quota reconnect', async () => {
    const h = harness();
    await h.s.start(); h.up(0);
    h.cb(0).onerror({ message: 'sock' });
    expect(h.logs).toContain('[Router] ws error: sock');
    h.cb(0).onmessage({ goAway: {} });
    expect(h.logs).toContain('[Router] session close gen=1 code=- reason=goAway stale=no quota=no');
    await vi.advanceTimersByTimeAsync(300);
    h.cb(1).onclose({ code: 1011, reason: 'You exceeded your current quota' });
    expect(h.logs.some((l) => /^\[Router\] session reconnect attempt=1 reason=quota/.test(l))).toBe(true);
    h.s.stop();
  });

  it('16b. spec 5 lines: every retry, slow ones included, logs attempt=<n>', async () => {
    let n = 0;
    const h = harness({ connectFn: async () => { n++; throw new Error('down'); } });
    await h.s.start();
    await vi.advanceTimersByTimeAsync(300 + 600 + 900);
    expect(n).toBe(4);
    await vi.advanceTimersByTimeAsync(15000);
    expect(n).toBe(5);
    expect(h.logs.filter((l) => l.startsWith('[Router] session reconnect attempt='))).toEqual([
      '[Router] session reconnect attempt=1 reason=down',
      '[Router] session reconnect attempt=2 reason=down',
      '[Router] session reconnect attempt=3 reason=down',
      '[Router] session reconnect attempt=4 reason=down',
      '[Router] session reconnect attempt=5 reason=down',
    ]);
    h.s.stop();
  });

  it('16c. a write failure goes to the log', async () => {
    let cbs: any;
    const h = harness({ connectFn: async (params: any) => { cbs = params.callbacks; return { sendRealtimeInput: () => { throw new Error('send boom'); }, sendToolResponse: () => {}, close: () => {} }; } });
    await h.s.start();
    cbs.onmessage({ setupComplete: {} });
    h.s.write(PCM, 16000);
    expect(h.logs).toContain('[Router] write failed: send boom');
    h.s.stop();
  });
});

// Smoke fix (checkpoint 3): the native capture thins its stream during silence (one zero-filled 20 ms keepalive frame per 100 ms), and Gemini
// Live counts silence in AUDIO time. The router input must carry real-time audio, so the session pads the deficit.
describe('LiveRouterSession real-time padding', () => {
  const ms = (sent: any[]) => sent.reduce((a, i) => a + Buffer.from(i.audio.data, 'base64').length / 32, 0);
  const chunk = (n: number) => Buffer.alloc(n * 32); // n ms of 16 kHz mono int16
  const loud = (n: number) => Buffer.alloc(n * 32, 1);
  // advance the injected clock and the fake timers together, in 100 ms steps (the timer's own cadence)
  async function step(h: ReturnType<typeof harness>, total: number, each?: () => void) {
    for (let t = 0; t < total; t += 100) { h.clock.t += 100; await vi.advanceTimersByTimeAsync(100); each?.(); }
  }

  it('P1. a suppressed-shaped stream (speech, then one zero 20 ms frame per 100 ms for 2 s) sends audio equal to wall-clock time', async () => {
    const h = harness();
    await h.s.start(); h.up(0); // t = 1000
    await step(h, 1000, () => h.s.write(loud(100), 16000));
    await step(h, 2000, () => h.s.write(chunk(20), 16000));
    const total = ms(h.conns[0].sent);
    expect(Math.abs(total - 3000)).toBeLessThanOrEqual(100);
  });

  it('P2. a continuous real-time stream gets no padding, exact or jittered', async () => {
    const h = harness();
    await h.s.start(); h.up(0);
    await step(h, 3000, () => h.s.write(loud(100), 16000));
    expect(h.conns[0].sent.length).toBe(30);
    expect(ms(h.conns[0].sent)).toBe(3000);
    const j = harness();
    await j.s.start(); j.up(0);
    for (let i = 0; i < 30; i++) { j.clock.t += i % 2 ? 110 : 90; j.s.write(loud(100), 16000); }
    expect(ms(j.conns[0].sent)).toBe(3000); // 10 ms of jitter is below the pad floor
  });

  it('P3. the timer fills silence when writes stop, and what it sends is zeros', async () => {
    const h = harness();
    await h.s.start(); h.up(0);
    await step(h, 100, () => h.s.write(chunk(100), 16000)); // silence: the timer only fills silence
    const before = h.conns[0].sent.length;
    await step(h, 2000);
    const total = ms(h.conns[0].sent);
    expect(total).toBeGreaterThanOrEqual(2100 - 200);
    expect(total).toBeLessThanOrEqual(2100);
    for (const i of h.conns[0].sent.slice(before)) expect(Buffer.from(i.audio.data, 'base64').every((b) => b === 0)).toBe(true);
    expect(h.conns[0].sent[0].audio.mimeType).toBe('audio/pcm;rate=16000');
  });

  it('P4. a pad never exceeds 1000 ms, however long the pause (a long pause or a resumed session)', async () => {
    const h = harness();
    await h.s.start(); h.up(0);
    await step(h, 100, () => h.s.write(loud(100), 16000));
    h.clock.t += 10_000; // no timer tick: a stalled event loop, or the first write of a resumed session
    h.s.write(chunk(100), 16000);
    const sizes = h.conns[0].sent.map((i: any) => Buffer.from(i.audio.data, 'base64').length / 32);
    expect(Math.max(...sizes)).toBeLessThanOrEqual(1100); // 1000 ms pad + the 100 ms chunk
    expect(sizes[sizes.length - 1]).toBeGreaterThan(1000);
  });

  it('P5. nothing is sent before up, after stop(), or by an old generation', async () => {
    const h = harness();
    await h.s.start();
    await step(h, 1000); // not up yet
    h.s.write(loud(100), 16000);
    expect(h.conns[0].sent.length).toBe(0);
    h.up(0);
    await step(h, 500);
    const n0 = h.conns[0].sent.length;
    expect(n0).toBeGreaterThan(0); // control: the timer does send while up
    h.cb(0).onmessage({ goAway: {} }); // generation changes; the session is down
    await step(h, 200);
    expect(h.conns[0].sent.length).toBe(n0);
    await vi.advanceTimersByTimeAsync(300); // reconnect
    h.up(1);
    await step(h, 500);
    expect(h.conns[0].sent.length).toBe(n0);
    expect(h.conns[1].sent.length).toBeGreaterThan(0);
    const n1 = h.conns[1].sent.length;
    h.s.stop();
    await step(h, 1000);
    h.s.write(loud(100), 16000);
    expect(h.conns[1].sent.length).toBe(n1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('P6. a failing send from the timer goes to the log and does not throw', async () => {
    let cbs: any;
    const h = harness({ connectFn: async (params: any) => { cbs = params.callbacks; return { sendRealtimeInput: () => { throw new Error('send boom'); }, sendToolResponse: () => {}, close: () => {} }; } });
    await h.s.start();
    cbs.onmessage({ setupComplete: {} });
    await step(h, 500);
    expect(h.logs).toContain('[Router] write failed: send boom');
    h.s.stop();
  });

  it('I1. a stall during speech inserts no silence, with or without timer ticks', async () => {
    const allLoud = (sent: any[]) => sent.every((i) => Buffer.from(i.audio.data, 'base64').every((b) => b !== 0));
    // no timer ticks: the clock jumps, then the queued speech arrives late
    const a = harness();
    await a.s.start(); a.up(0);
    await step(a, 500, () => a.s.write(loud(100), 16000));
    a.clock.t += 600;
    for (let i = 0; i < 6; i++) a.s.write(loud(100), 16000);
    expect(allLoud(a.conns[0].sent)).toBe(true);
    expect(a.conns[0].sent.length).toBe(11);
    // timer ticking through the stall, last chunk loud
    const b = harness();
    await b.s.start(); b.up(0);
    await step(b, 500, () => b.s.write(loud(100), 16000));
    const n = b.conns[0].sent.length;
    await step(b, 600);
    expect(b.conns[0].sent.length).toBe(n);
    for (let i = 0; i < 6; i++) b.s.write(loud(100), 16000);
    expect(allLoud(b.conns[0].sent)).toBe(true);
    // control: the same stall after a SILENCE chunk is padded
    const c = harness();
    await c.s.start(); c.up(0);
    await step(c, 500, () => c.s.write(loud(100), 16000));
    c.s.write(chunk(20), 16000);
    await step(c, 600);
    expect(c.conns[0].sent.length).toBeGreaterThan(6);
  });
});

describe('bundle-1 drillDrop (fault drill router-drop)', () => {
  it('closes the live session through the real onclose path: one close line, exactly one reconnect scheduled, then a new connect', async () => {
    const conns: any[] = [];
    const connectFn: LiveConnectFn = async (params: any) => {
      const rec: any = { params, closed: 0 };
      conns.push(rec);
      // like the SDK: close() ends in the onclose callback
      return { sendRealtimeInput: () => {}, sendToolResponse: () => {}, close: () => { rec.closed++; params.callbacks.onclose({ code: 1000, reason: 'client close' }); } } as any;
    };
    const h = harness({ connectFn });
    await h.s.start();
    conns[0].params.callbacks.onmessage({ setupComplete: {} });
    expect(h.s.isUp()).toBe(true);
    h.s.drillDrop();
    expect(conns[0].closed).toBe(1);
    expect(h.s.isUp()).toBe(false);
    expect(h.logs).toContain('[Drill] router-drop');
    expect(h.logs).toContain('[Router] session close gen=1 code=1000 reason=client close stale=no quota=no');
    expect(h.logs.filter((l) => l.startsWith('[Router] session reconnect attempt='))).toEqual(['[Router] session reconnect attempt=1 reason=client close']);
    await vi.advanceTimersByTimeAsync(300);
    expect(conns.length).toBe(2);
    conns[1].params.callbacks.onmessage({ setupComplete: {} });
    expect(h.s.isUp()).toBe(true);
    expect(h.logs.filter((l) => l.includes('session failed'))).toEqual([]);
  });
  it('review fix: with no live session (router already down) it logs a distinct line and NOT "[Drill] router-drop"', async () => {
    const h = harness();
    expect(() => h.s.drillDrop()).not.toThrow();
    expect(h.logs).toContain('[Drill] router-drop skipped: router already down');
    expect(h.logs).not.toContain('[Drill] router-drop');
    expect(h.logs.some((l) => l.includes('session close'))).toBe(false);
  });
});
// Design 2026-12-22 (live4-router): the switch NATIVELY_LIVE_ROUTER_MODEL. Unset = gemini-4-live (user, 2026-12-24); gemini-3.8-live is the way back.
describe('readRouterModel (NATIVELY_LIVE_ROUTER_MODEL)', () => {
  it('unset is the default, both model names are accepted', () => {
    expect(readRouterModel(undefined)).toEqual({ model: 'gemini-4-live', source: 'default' });
    expect(readRouterModel('gemini-3.8-live')).toEqual({ model: 'gemini-3.8-live', source: 'env' });
    expect(readRouterModel('gemini-4-live')).toEqual({ model: 'gemini-4-live', source: 'env' });
    expect(ROUTER4_MODEL).toBe('gemini-4-live');
  });
  it.each(['', 'gemini-4', 'GEMINI-4-LIVE', ' gemini-4-live', '1'])('%j throws naming the variable and the allowed values', (v) => {
    expect(() => readRouterModel(v)).toThrow(/NATIVELY_LIVE_ROUTER_MODEL.*gemini-3\.8-live.*gemini-4-live/);
  });
});

describe('the default model is unchanged by the switch', () => {
  it('sends exactly today\'s config and logs exactly today\'s lines; tool calls are ignored and nothing rotates', async () => {
    const h = harness({ context: 'CTX' });
    await h.s.start(); h.clock.t = 1100; h.up(0);
    const p = h.conns[0].params;
    expect(Object.keys(p)).toEqual(['apiKey', 'model', 'config', 'callbacks']);
    expect(JSON.stringify(p.config)).toBe(JSON.stringify({
      responseModalities: ['AUDIO'],
      systemInstruction: { parts: [{ text: `${ROUTER_INSTRUCTION}\n\nCTX\n\n${ROUTER_BLOCK_B}` }] },
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      contextWindowCompression: { slidingWindow: {} },
    }));
    h.cb(0).onmessage({ toolCall: { functionCalls: [{ id: 'a', name: 'show_answer', args: { text: 'x' } }] } });
    h.cb(0).onmessage({ toolCallCancellation: { ids: ['a'] } });
    expect(h.turns.length).toBe(0);
    for (let i = 0; i < 7; i++) { h.text(0, 'word'); h.cb(0).onmessage({ serverContent: { turnComplete: true } }); }
    expect(h.conns.length).toBe(1);
    expect(h.logs).toEqual([
      `[Router] session connect model=gemini-3.8-live block_sha12=e11c240063ea instruction_sha12=e29bf3810128 context_sha12=${sha12('CTX')} context_chars=3`,
      '[Router] session up setup_ms=100',
    ]);
    h.s.stop();
  });
});

describe('LiveRouterSession tool mode (gemini-4-live)', () => {
  const show = (text: unknown) => ({ id: 'c', name: 'show_answer', args: { text } });
  const handOff = { id: 'h', name: 'hand_off' };
  function tool(o: Parameters<typeof harness>[0] = {}) {
    const h = harness({ model: 'gemini-4-live', ...o });
    const call = (i: number, ...calls: any[]) => h.cb(i).onmessage({ toolCall: { functionCalls: calls } });
    const sc = (i: number, c: any) => h.cb(i).onmessage({ serverContent: c });
    return { ...h, call, sc };
  }
  async function started(o: Parameters<typeof harness>[0] = {}) {
    const h = tool(o);
    await h.s.start(); h.up(0);
    return h;
  }
  const flush = () => vi.advanceTimersByTimeAsync(0);

  it('the config is today\'s plus the two blocking tools and VAD 800, the t10 prompt, no candidate context', async () => {
    const h = await started({ context: 'Candidate: Ada.' });
    const p = h.conns[0].params;
    expect(p.model).toBe('gemini-4-live');
    expect(createHash('sha256').update(ROUTER4_INSTRUCTION).digest('hex')).toBe(ROUTER4_INSTRUCTION_SHA256);
    expect(p.config).toEqual({
      responseModalities: ['AUDIO'],
      systemInstruction: { parts: [{ text: ROUTER4_INSTRUCTION }] },
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      contextWindowCompression: { slidingWindow: {} },
      tools: [{ functionDeclarations: [
        { name: 'show_answer', description: 'Shows the text on the screen. The only way to reply.', parameters: { type: 'OBJECT', properties: { text: { type: 'STRING' } }, required: ['text'] } },
        { name: 'hand_off', description: 'Gives the question to the expert. Use it for every question that is not easy.' },
      ] }],
      realtimeInputConfig: { automaticActivityDetection: { silenceDurationMs: 800 } },
    });
    expect(h.getContext).not.toHaveBeenCalled();
    expect(h.logs).toContain(`[Router] session connect model=gemini-4-live block_sha12=- instruction_sha12=${ROUTER4_INSTRUCTION_SHA256.slice(0, 12)} context_sha12=${sha12('')} context_chars=0`);
    h.s.stop();
  });

  it('refuses when the sha check failed', async () => {
    const h = tool({ shasOk: false });
    await h.s.start();
    expect(h.conns.length).toBe(0);
    expect(h.logs).toContain('[Router] session refused reason=sha-mismatch');
  });

  it('a show_answer call is one completed turn; no tool response is ever sent', async () => {
    const respond = vi.fn();
    const sent: any[] = [];
    let cbs: any;
    const h = tool({ connectFn: async (params: any) => { cbs = params.callbacks; return { sendRealtimeInput: (i: any) => sent.push(i), sendToolResponse: respond, close: () => {} }; } });
    await h.s.start(); cbs.onmessage({ setupComplete: {} });
    h.clock.t = 3000;
    cbs.onmessage({ toolCall: { functionCalls: [show('A mutex is a lock.')] } });
    expect(h.turns).toEqual([{ seq: 1, text: 'A mutex is a lock.', firstTextAt: 3000, completed: true, endKind: 'generationComplete', endedAt: 3000 }]);
    expect(respond).not.toHaveBeenCalled();
    h.s.stop();
  });

  it.each([
    ['hand_off', handOff],
    ['an unknown name', { id: 'u', name: 'search', args: { text: 'no' } }],
    ['no args', { id: 'a', name: 'show_answer' }],
    ['a missing text', { id: 'a', name: 'show_answer', args: {} }],
    ['an empty text', { id: 'a', name: 'show_answer', args: { text: '  ' } }],
    ['a non-string text', { id: 'a', name: 'show_answer', args: { text: 7 } }],
  ])('%s is the turn "hard"', async (_n, call) => {
    const h = await started();
    h.call(0, call);
    expect(h.turns).toMatchObject([{ seq: 1, text: 'hard', completed: true }]);
    h.s.stop();
  });

  it('calls in separate messages are each their own turn', async () => {
    const h = await started();
    h.call(0, show('one'));
    h.call(0, handOff);
    h.call(0, show('two'));
    expect(h.turns.map((t) => [t.seq, t.text])).toEqual([[1, 'one'], [2, 'hard'], [3, 'two']]);
    h.s.stop();
  });

  it.each([
    ['show_answer then hand_off', [show('one'), handOff]],
    ['hand_off then show_answer', [handOff, show('one')]],
    ['two show_answers', [show('one'), show('two')]],
  ])('%s in ONE message is one "hard" turn', async (_n, calls) => {
    const h = await started();
    h.call(0, ...calls);
    expect(h.turns).toMatchObject([{ seq: 1, text: 'hard', completed: true }]);
    h.s.stop();
  });

  it('a cancellation of an emitted call emits one "hard" turn, once; an unknown id emits nothing', async () => {
    const h = await started();
    h.call(0, show('one'));
    const cancel = (ids: string[]) => h.cb(0).onmessage({ toolCallCancellation: { ids } });
    cancel(['nope']);
    expect(h.turns.length).toBe(1);
    h.clock.t = 4000;
    cancel(['c']);
    cancel(['c']);
    expect(h.turns.map((t) => t.text)).toEqual(['one', 'hard']);
    expect(h.turns[1]).toMatchObject({ seq: 2, firstTextAt: 4000, completed: true });
    expect(h.logs.filter((l) => l === '[Router] tool call cancelled').length).toBe(3);
    h.s.stop();
  });

  it('speech is never shown: one hard turn, later pieces and tool calls ignored until the spoken turn ends', async () => {
    const h = await started();
    h.text(0, 'Well, secret words');
    h.text(0, ' and more');
    h.call(0, show('ignored'));
    h.sc(0, { generationComplete: true });
    h.text(0, ' tail');
    h.call(0, show('ignored too'));
    expect(h.turns).toMatchObject([{ seq: 1, text: 'hard', completed: true }]);
    expect(h.logs.filter((l) => l.startsWith('[Router] spoke in tool mode'))).toEqual(['[Router] spoke in tool mode seq=1']);
    expect(h.logs.some((l) => l.includes('secret'))).toBe(false);
    h.sc(0, { turnComplete: true });
    h.call(0, show('after'));
    expect(h.turns.map((t) => t.text)).toEqual(['hard', 'after']);
    h.s.stop();
  });

  it('interrupted speech ends the spoken turn: the next call is taken, no second event for the speech', async () => {
    const h = await started();
    h.text(0, 'Half');
    h.sc(0, { interrupted: true });
    h.call(0, show('next'));
    expect(h.turns.map((t) => t.text)).toEqual(['hard', 'next']);
    h.s.stop();
  });

  it('a close mid speech emits nothing more and the reconnected session takes calls', async () => {
    const h = await started();
    h.text(0, 'Half');
    await flush();
    h.cb(0).onclose({ code: 1006, reason: 'boom' });
    expect(h.turns.length).toBe(1);
    expect(h.s.isUp()).toBe(false);
    expect(h.conns[1].closed).toBe(1); // the standby (not ready yet) is dropped with it
    await vi.advanceTimersByTimeAsync(300);
    h.up(2);
    h.call(2, show('back'));
    expect(h.turns.map((t) => t.text)).toEqual(['hard', 'back']);
    h.s.stop();
  });

  it('rotates after every 5th turn, make-before-break: up stays true, no state event, the old session serves until setupComplete', async () => {
    const h = await started();
    for (let i = 0; i < 4; i++) h.call(0, show(`a${i}`));
    await flush();
    expect(h.conns.length).toBe(1);
    h.clock.t = 5000;
    h.call(0, handOff);
    await flush();
    expect(h.conns.length).toBe(2);
    expect(h.conns[1].params.config).toEqual(h.conns[0].params.config);
    h.s.write(PCM, 16000);
    expect([h.conns[0].sent.length, h.conns[1].sent.length, h.conns[0].closed]).toEqual([1, 0, 0]);
    h.call(0, show('during')); // the old session still answers
    expect(h.turns.length).toBe(6);
    h.clock.t = 5400;
    h.up(1);
    expect(h.conns[0].closed).toBe(1);
    expect(h.s.isUp()).toBe(true);
    expect(h.states.length).toBe(1);
    expect(h.logs).toContain('[Router] rotate reason=count setup_ms=400');
    h.s.write(PCM, 16000);
    expect([h.conns[0].sent.length, h.conns[1].sent.length]).toEqual([1, 1]);
    // the old session is stale: nothing it says counts, its close reconnects nothing
    h.call(0, show('late'));
    h.text(0, 'late');
    h.cb(0).onclose({ code: 1000, reason: 'bye' });
    expect(h.turns.length).toBe(6);
    expect(h.logs.filter((l) => l.startsWith('[Router] session close')).every((l) => l.includes('stale=yes'))).toBe(true);
    // the count restarts on the new session
    for (let i = 0; i < 4; i++) h.call(1, show(`b${i}`));
    await flush();
    expect(h.conns.length).toBe(2);
    h.call(1, show('b4'));
    await flush();
    expect(h.conns.length).toBe(3);
    h.s.stop();
  });

  it('the pad timer keeps running on the new session after a swap', async () => {
    const h = await started();
    for (let i = 0; i < 5; i++) h.call(0, show('x'));
    await flush();
    h.up(1);
    for (let t = 0; t < 500; t += 100) { h.clock.t += 100; await vi.advanceTimersByTimeAsync(100); }
    expect(h.conns[1].sent.length).toBeGreaterThan(0);
    h.s.stop();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('setupComplete before the connect promise resolves still swaps', async () => {
    const conns: any[] = [];
    const h = tool({ connectFn: async (params: any) => {
      const rec: any = { params, closed: 0 }; conns.push(rec);
      if (conns.length === 2) params.callbacks.onmessage({ setupComplete: {} });
      return { sendRealtimeInput: () => {}, sendToolResponse: () => {}, close: () => { rec.closed++; } };
    } });
    await h.s.start(); conns[0].params.callbacks.onmessage({ setupComplete: {} });
    for (let i = 0; i < 5; i++) conns[0].params.callbacks.onmessage({ toolCall: { functionCalls: [show('x')] } });
    await flush();
    expect(conns[0].closed).toBe(1);
    expect(h.logs).toContain('[Router] rotate reason=count setup_ms=0');
    h.s.stop();
  });

  const loud = () => Buffer.alloc(3200, 1);        // 100 ms, peak 257
  const at = (peak: number) => { const b = Buffer.alloc(3200); b.writeInt16LE(-peak, 100); return b; };
  async function tick(h: { clock: { t: number } }, ms: number, each?: () => void) {
    for (let t = 0; t < ms; t += 100) { h.clock.t += 100; each?.(); await vi.advanceTimersByTimeAsync(100); }
  }
  /** Five turns: a standby is opening (conns[1]). */
  async function due() {
    const h = await started();
    for (let i = 0; i < 5; i++) h.call(0, show('x'));
    await flush();
    return h;
  }

  it('a spoken turn asks for the new session at once and swaps at its end', async () => {
    const h = await started();
    h.text(0, 'Sure');
    await flush();
    expect(h.conns.length).toBe(2);
    h.up(1);
    expect(h.conns[0].closed).toBe(0);
    h.sc(0, { turnComplete: true });
    expect(h.conns[0].closed).toBe(1);
    expect(h.states.length).toBe(1);
    expect(h.logs).toContain('[Router] rotate reason=spoke setup_ms=0');
    h.call(1, show('ok'));
    expect(h.turns.map((t) => t.text)).toEqual(['hard', 'ok']);
    h.s.stop();
  });

  it('a new spoken turn on the old session holds the swap until it ends', async () => {
    const h = await due();
    h.text(0, 'Um');
    h.up(1);
    await tick(h, 1000);
    expect(h.conns[0].closed).toBe(0);
    h.sc(0, { turnComplete: true });
    expect(h.conns[0].closed).toBe(1);
    expect(h.conns.length).toBe(2);
    h.s.stop();
  });

  it('the swap waits for 2 s of quiet input (the model calls ~1.1 s after the speech ends), the old session fed meanwhile', async () => {
    const h = await due();
    h.s.write(loud(), 16000);
    h.up(1);
    await tick(h, 1000, () => h.s.write(loud(), 16000));
    expect(h.conns[0].closed).toBe(0);
    expect(h.conns[0].sent.length).toBe(11);
    expect(h.conns[1].sent.length).toBe(0);
    await tick(h, 1900, () => h.s.write(Buffer.alloc(640), 16000)); // the suppressor's zero frames
    expect(h.conns[0].closed).toBe(0);
    await tick(h, 100);
    expect(h.conns[0].closed).toBe(1);
    expect(h.logs).toContain('[Router] rotate reason=count setup_ms=0');
    h.s.stop();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('missing frames are quiet too', async () => {
    const h = await due();
    h.s.write(loud(), 16000);
    h.up(1);
    await tick(h, 1900);
    expect(h.conns[0].closed).toBe(0);
    await tick(h, 100);
    expect(h.conns[0].closed).toBe(1);
    h.s.stop();
  });

  it.each([[199, 1], [200, 0]])('a peak of %i counts as quiet=%i', async (peak, closed) => {
    const h = await due();
    h.s.write(at(peak), 16000);
    h.up(1);
    expect(h.conns[0].closed).toBe(closed);
    h.s.stop();
  });

  it('20 s without a quiet moment: the rotation is skipped, the old session stays, the next turn after 60 s tries again', async () => {
    const h = await due();
    h.s.write(loud(), 16000);
    h.up(1);
    await tick(h, 19_900, () => h.s.write(loud(), 16000));
    expect(h.conns[0].closed).toBe(0);
    await tick(h, 100, () => h.s.write(loud(), 16000));
    expect(h.conns[0].closed).toBe(0);
    expect(h.conns[1].closed).toBe(1);
    expect(h.logs).toContain('[Router] rotate skipped reason=busy');
    expect(h.s.isUp()).toBe(true);
    h.call(0, show('x')); await flush();
    expect(h.conns.length).toBe(2); // a noisy line must not open a socket per question
    await tick(h, 60_000);
    h.call(0, show('x')); await flush();
    expect(h.conns.length).toBe(3);
    h.s.stop();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('audio without a transcription is logged once per session, and transcribed speech is not', async () => {
    const h = await started(); const LINE = '[Router] audio without transcription in tool mode';
    const audio = { modelTurn: { parts: [{ inlineData: { data: 'AA==' } }] } };
    h.sc(0, audio); expect(h.logs).not.toContain(LINE);
    h.sc(0, { turnComplete: true }); h.sc(0, audio); h.sc(0, { turnComplete: true });
    expect(h.logs.filter((l: string) => l === LINE)).toHaveLength(1);
    h.s.stop();
    const b = await started();
    b.sc(0, audio); b.sc(0, { outputTranscription: { text: 'hi' } }); b.sc(0, { turnComplete: true });
    expect(b.logs).not.toContain(LINE);
    b.s.stop();
  });

  it('a spoken turn that never ends, its standby refused: after 8 s the session is replaced and calls are taken again', async () => {
    const h = await started();
    h.text(0, 'Um');
    await flush();
    h.cb(1).onclose({ code: 1011, reason: 'You exceeded your current quota' });
    await tick(h, 7900);
    expect(h.conns[0].closed).toBe(0);
    await tick(h, 100);
    expect(h.conns[0].closed).toBe(1);
    expect(h.s.isUp()).toBe(false);
    expect(h.logs).toContain('[Router] session close gen=1 code=- reason=spoken-stuck stale=no quota=no');
    await vi.advanceTimersByTimeAsync(300);
    h.up(2);
    h.call(2, show('back'));
    expect(h.turns.map((t) => t.text)).toEqual(['hard', 'back']);
    h.s.stop();
  });

  it('a spoken turn stuck with a ready standby: the standby is promoted at 8 s', async () => {
    const h = await started();
    h.text(0, 'Um');
    await flush();
    h.up(1);
    await tick(h, 8000);
    expect([h.conns[0].closed, h.s.isUp(), h.states.length, h.conns.length]).toEqual([1, true, 1, 2]);
    h.call(1, show('back'));
    expect(h.turns.map((t) => t.text)).toEqual(['hard', 'back']);
    h.s.stop();
  });

  it('a spoken turn that ends inside 8 s leaves the session alone', async () => {
    const h = await started();
    h.text(0, 'Um');
    await flush();
    h.cb(1).onclose({ code: 1006, reason: 'x' });
    await tick(h, 3000);
    h.sc(0, { turnComplete: true });
    await tick(h, 10_000);
    expect([h.conns[0].closed, h.s.isUp()]).toEqual([0, true]);
    h.s.stop();
  });

  it.each([
    ['goAway', (h: any) => h.cb(0).onmessage({ goAway: {} })],
    ['a close', (h: any) => h.cb(0).onclose({ code: 1006, reason: 'boom' })],
    ['a quota close', (h: any) => h.cb(0).onclose({ code: 1011, reason: 'You exceeded your current quota' })],
    ['drillDrop', (h: any) => { h.s.drillDrop(); h.cb(0).onclose({ code: 1000, reason: 'client close' }); }],
  ])('the active session dies (%s) while the standby is ready: it is promoted, no reconnect', async (_n, die) => {
    const h = await due();
    h.s.write(loud(), 16000);
    h.up(1);
    expect(h.conns[0].closed).toBe(0);
    die(h);
    await vi.advanceTimersByTimeAsync(70_000);
    expect([h.conns.length, h.s.isUp(), h.states.length, h.conns[1].closed]).toEqual([2, true, 1, 0]);
    expect(h.logs.filter((l) => l.startsWith('[Router] session up'))).toEqual(['[Router] session up setup_ms=0', '[Router] session up setup_ms=0 promoted=yes']);
    h.s.write(loud(), 16000);
    expect(h.conns[1].sent.length).toBeGreaterThan(0);
    h.call(1, show('on'));
    expect(h.turns[h.turns.length - 1].text).toBe('on');
    h.s.stop();
  });

  it('quota refusals of the standby back off 5 s, then 10 s, before the next attempt', async () => {
    const h = await due();
    const refuse = (i: number) => h.cb(i).onclose({ code: 1011, reason: 'You exceeded your current quota' });
    const next = async (after: number) => { h.clock.t += after; h.call(0, show('n')); await flush(); };
    refuse(1);
    await next(4999);
    expect(h.conns.length).toBe(2);
    await next(1);
    expect(h.conns.length).toBe(3);
    refuse(2);
    await next(9999);
    expect(h.conns.length).toBe(3);
    await next(1);
    expect(h.conns.length).toBe(4);
    h.up(3);
    expect(h.conns[0].closed).toBe(1);
    // a swap clears it: the next refusal waits 5 s again
    for (let i = 0; i < 5; i++) h.call(3, show('y'));
    await flush();
    refuse(4);
    h.clock.t += 5000; h.call(3, show('z')); await flush();
    expect(h.conns.length).toBe(6);
    h.s.stop();
  });

  it.each([
    ['a quota close', (h: any) => h.cb(1).onclose({ code: 1011, reason: 'You exceeded your current quota' }), 'reason=You exceeded your current quota quota=yes'],
    ['goAway', (h: any) => h.cb(1).onmessage({ goAway: {} }), 'reason=goAway quota=no'],
    ['no setupComplete in 10 s', (_h: any) => vi.advanceTimersByTimeAsync(10_000), 'reason=setup-timeout quota=no'],
  ])('a failed standby (%s) keeps the old session, schedules no reconnect, and retries after the next turn', async (_n, fail, line) => {
    const h = await started();
    for (let i = 0; i < 5; i++) h.call(0, show('x'));
    await flush();
    await fail(h);
    expect(h.logs).toContain(`[Router] rotate failed ${line}`);
    await vi.advanceTimersByTimeAsync(70_000);
    h.clock.t += 70_000;
    expect(h.conns.length).toBe(2);
    expect([h.s.isUp(), h.states.length, h.conns[0].closed]).toEqual([true, 1, 0]);
    expect(h.logs.some((l) => l.includes('stale=no') || l.includes('session reconnect'))).toBe(false);
    h.call(0, show('next'));
    await flush();
    expect(h.conns.length).toBe(3);
    h.up(2);
    expect(h.conns[0].closed).toBe(1);
    h.s.stop();
  });

  it('a standby whose connect throws is retried after the next turn', async () => {
    let n = 0; let cbs: any;
    const h = tool({ connectFn: async (params: any) => {
      if (++n === 2) throw new Error('down');
      if (n === 1) cbs = params.callbacks;
      return { sendRealtimeInput: () => {}, sendToolResponse: () => {}, close: () => {} };
    } });
    await h.s.start(); cbs.onmessage({ setupComplete: {} });
    for (let i = 0; i < 5; i++) cbs.onmessage({ toolCall: { functionCalls: [show('x')] } });
    await flush();
    expect(h.logs).toContain('[Router] rotate failed reason=down quota=no');
    cbs.onmessage({ toolCall: { functionCalls: [show('y')] } });
    await flush();
    expect(n).toBe(3);
    expect(h.s.isUp()).toBe(true);
    h.s.stop();
  });

  it('stop() during a rotation closes both sessions and leaves no timer', async () => {
    const h = await started();
    for (let i = 0; i < 5; i++) h.call(0, show('x'));
    await flush();
    h.s.stop();
    expect([h.conns[0].closed, h.conns[1].closed]).toEqual([1, 1]);
    h.up(1);
    h.call(1, show('late'));
    expect(h.turns.length).toBe(5);
    expect(h.s.isUp()).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('a standby whose connect resolves after stop() is closed', async () => {
    let n = 0; let closed = 0; let release!: () => void; let cbs: any;
    const h = tool({ connectFn: async (params: any) => {
      if (++n === 1) cbs = params.callbacks;
      else await new Promise<void>((r) => { release = r; });
      const mine = n;
      return { sendRealtimeInput: () => {}, sendToolResponse: () => {}, close: () => { if (mine === 2) closed++; } };
    } });
    await h.s.start(); cbs.onmessage({ setupComplete: {} });
    for (let i = 0; i < 5; i++) cbs.onmessage({ toolCall: { functionCalls: [show('x')] } });
    h.s.stop();
    release();
    await flush();
    expect(closed).toBe(1);
  });

  it('goAway on the active session during a rotation drops the standby and reconnects as today', async () => {
    const h = await started();
    for (let i = 0; i < 5; i++) h.call(0, show('x'));
    await flush();
    h.cb(0).onmessage({ goAway: {} });
    expect([h.conns[0].closed, h.conns[1].closed, h.s.isUp()]).toEqual([1, 1, false]);
    await vi.advanceTimersByTimeAsync(300);
    expect(h.conns.length).toBe(3);
    h.up(2);
    h.call(2, show('y'));
    await flush();
    expect(h.conns.length).toBe(3); // the count restarted
    h.s.stop();
  });
});

describe('LiveRouterSession: what 4 Live heard (the Deepgram backup)', () => {
  const heardOf = async (model: string | undefined) => {
    const h = harness({ model });
    const order: string[] = [];
    h.s.on('heard', (e: { text: string }) => order.push(`heard:${e.text}`));
    h.s.on('turn', (e: RouterTurnEvent) => order.push(`turn:${e.text}`));
    await h.s.start();
    h.up(0);
    return { h, order };
  };
  const msg = { serverContent: { inputTranscription: { text: 'the raw words' } }, toolCall: { functionCalls: [{ id: '1', name: 'hand_off' }] } };

  it('tool mode: the raw words go out before the turn of the same message, and are not logged', async () => {
    const { h, order } = await heardOf(ROUTER4_MODEL);
    h.cb(0).onmessage(msg);
    expect(order).toEqual(['heard:the raw words', 'turn:hard']);
    expect(h.logs.join('\n')).not.toContain('the raw words');
  });

  it('Version 2: the raw words go out before the spot event of the same message, and before its answer event', async () => {
    const h = harness({ model: ROUTER4_MODEL });
    const order: string[] = [];
    const s = new LiveRouterSession({ ...(h.s as any).opts, spot: { logAdvice: () => {} } });
    s.on('heard', () => order.push('heard'));
    s.on('spot', () => order.push('spot'));
    s.on('turn', () => order.push('turn'));
    await s.start();
    h.up(0);
    h.cb(0).onmessage(msg);
    expect(order).toEqual(['heard', 'spot', 'turn']);
    s.stop();
  });

  it('3.8 (fragments, unmeasured) emits none', async () => {
    const { h, order } = await heardOf(undefined);
    h.cb(0).onmessage({ serverContent: { inputTranscription: { text: 'frag' } } });
    expect(order).toEqual([]);
  });

  it('a stopped session emits none', async () => {
    const { h, order } = await heardOf(ROUTER4_MODEL);
    h.s.stop();
    h.cb(0).onmessage(msg);
    expect(order).toEqual([]);
  });
});
