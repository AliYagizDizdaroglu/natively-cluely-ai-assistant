// Version 1 = the `spot` option absent. The snapshot was written on the code BEFORE Version 2 (48dc636c): setup
// messages, every emitted event, log lines and the audio sent must stay byte-identical. Never update it with -u.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { LiveRouterSession } from './LiveRouterSession';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

async function run(model: string) {
  const trace: string[] = [];
  const conns: any[] = [];
  const clock = { t: 1000 };
  const note = (kind: string, v: unknown) => trace.push(`${clock.t} ${kind} ${JSON.stringify(v)}`);
  const s = new LiveRouterSession({
    getApiKey: () => 'test-key', getContext: () => 'CTX', model,
    log: (l) => note('log', l), now: () => clock.t,
    connectFn: (async (params: any) => {
      const n = conns.length;
      conns.push(params);
      const { callbacks: _c, ...setup } = params;
      note(`open${n}`, setup);
      return { sendRealtimeInput: (i: any) => note(`sent${n}`, Buffer.from(i.audio.data, 'base64').length), sendToolResponse: () => note(`response${n}`, 1), close: () => note(`close${n}`, 1) };
    }) as any,
  });
  const emit = s.emit.bind(s);
  (s as any).emit = (name: string, e: unknown) => { note(`event:${name}`, e); return emit(name, e); };
  const msg = (i: number, m: any) => conns[i]?.callbacks.onmessage(m);
  const call = (i: number, ...functionCalls: any[]) => msg(i, { toolCall: { functionCalls } });
  const step = async (ms: number, chunk?: Buffer) => {
    for (let t = 0; t < ms; t += 100) { clock.t += 100; if (chunk) s.write(chunk, 16000); await vi.advanceTimersByTimeAsync(100); }
  };
  const loud = Buffer.alloc(3200, 1), zero = Buffer.alloc(640);
  const show = (id: string) => ({ id, name: 'show_answer', args: { text: `answer ${id}`, status: 'finished' } });

  await s.start(); msg(0, { setupComplete: {} });
  await step(500, loud);
  call(0, show('a'));
  call(0, { id: 'b', name: 'hand_off', args: {} });
  call(0, { id: 'c', name: 'not_a_question' });
  call(0, show('d'), show('e'));
  msg(0, { toolCallCancellation: { ids: ['a', 'c', 'zz'] } });
  msg(0, { serverContent: { outputTranscription: { text: 'spoken' } } });
  msg(0, { serverContent: { turnComplete: true } });
  call(0, show('f'));                 // the 5th counted message: a refresh is due
  await step(300, loud);
  msg(1, { setupComplete: {} });
  await step(2500, zero);             // quiet: the swap
  for (const id of ['g', 'h', 'i', 'j', 'k']) call(1, show(id));
  await step(100);
  s.write(loud, 16000);
  msg(2, { setupComplete: {} });
  msg(1, { goAway: {} });             // the ready standby is promoted
  conns[2]?.callbacks.onclose({ code: 1006, reason: 'boom' });   // no standby: reconnect
  await step(500);
  msg(conns.length - 1, { setupComplete: {} });
  msg(conns.length - 1, { serverContent: { outputTranscription: { text: 'words' } } });
  msg(conns.length - 1, { serverContent: { generationComplete: true } });
  await step(200, zero);
  s.stop();
  return trace;
}

describe('LiveRouterSession Version 1 is unchanged (spot option absent)', () => {
  it.each(['gemini-4-live', 'gemini-3.8-live'])('%s: setup, events, logs and audio', async (model) => {
    const trace = await run(model);
    expect(trace.length).toBeGreaterThan(20);
    expect(trace).toMatchSnapshot();
  });
});
