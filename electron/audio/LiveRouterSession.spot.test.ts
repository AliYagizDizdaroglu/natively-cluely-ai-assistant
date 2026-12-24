// Version 2 (the `spot` option): the 4 Live session also spots the questions. Design: natively-lab/sp/night-1224/DESIGN-v2.md.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createHash } from 'crypto';
import {
  LiveRouterSession, ROUTER4_MODEL, ROUTER_MODEL, ROUTER4_V2_INSTRUCTION_SHA256,
  type RouterSessionEvent, type SpotAdvice, type SpotEvent, type SpotVoidEvent, type RouterTurnEvent,
} from './LiveRouterSession';
import { ROUTER4_INSTRUCTION, ROUTER4_V2_INSTRUCTION } from './routerInstruction';

// Arm b of the lab (night-1224/e4/e4.mjs), word for word, then the two-notes paragraph of design section 3.
const ARM_B = '\n\nBoth tools also take two fields. Fill them for both show_answer and hand_off:\n'
  + '- question: the question as asked, cleaned up. When it depends on what the interviewer said just before it (a scenario, numbers, constraints, an earlier question), include that too, so the question stands on its own; otherwise one clear sentence.\n'
  + '- category: "coding_heavy" if answering well requires writing code, an algorithm or data structure, complexity analysis, or detailed system design; otherwise "behavioral" for experience, situational or personal questions; otherwise "verbal_technical".'
  + '\n\nYou are also the only one who spots the questions. If what you heard is not a question or a task for the candidate (a greeting, thanks, a remark, an instruction about the call, or a set-up sentence with the question still to come), call not_a_question instead of the other two.';
const NOTES = '\n\nEach call may also carry two short notes. status: "finished" if what you heard can be answered as it stands, "unfinished" if the speaker is clearly still in the middle of it. relation: "continues" if the speaker is still on the same request as your previous call, "new" if this is a request of its own. These notes change nothing else: call the tools exactly as described above.';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

const flush = () => vi.advanceTimersByTimeAsync(0);
const loud = () => Buffer.alloc(3200, 0).fill(Buffer.from([0x10, 0x27])); // 100 ms at amplitude 10000
const zero = () => Buffer.alloc(3200);
const show = (id: string, more: Record<string, unknown> = {}) => ({ id, name: 'show_answer', args: { question: 'q', category: 'verbal_technical', text: 'An answer.', ...more } });
const hand = (id: string, more: Record<string, unknown> = {}) => ({ id, name: 'hand_off', args: { question: 'q', category: 'behavioral', ...more } });
const no = (id: string, more: Record<string, unknown> = {}) => ({ id, name: 'not_a_question', args: { ...more } });

function harness(o: { model?: string; spot?: boolean; enabled?: () => boolean; shasOk?: boolean } = {}) {
  const conns: any[] = [];
  const logs: string[] = [];
  const clock = { t: 1000 };
  const advice: SpotAdvice[] = [];
  const spots: SpotEvent[] = [];
  const voids: SpotVoidEvent[] = [];
  const sessions: RouterSessionEvent[] = [];
  const turns: RouterTurnEvent[] = [];
  const s = new LiveRouterSession({
    getApiKey: () => 'test-key', getContext: () => 'CTX', model: o.model ?? ROUTER4_MODEL, shasOk: o.shasOk,
    log: (l) => logs.push(l), now: () => clock.t,
    spot: o.spot === false ? undefined : { logAdvice: (a) => advice.push(a), enabled: o.enabled },
    connectFn: (async (params: any) => {
      const rec = { params, sent: 0, closed: 0 };
      conns.push(rec);
      return { sendRealtimeInput: () => { rec.sent++; }, sendToolResponse: () => {}, close: () => { rec.closed++; } };
    }) as any,
  });
  s.on('spot', (e) => spots.push(e));
  s.on('spotVoid', (e) => voids.push(e));
  s.on('session', (e) => sessions.push(e));
  s.on('turn', (e) => turns.push(e));
  const up = (i: number) => conns[i].params.callbacks.onmessage({ setupComplete: {} });
  const call = (i: number, ...functionCalls: any[]) => conns[i].params.callbacks.onmessage({ toolCall: { functionCalls } });
  const cancel = (i: number, ...ids: string[]) => conns[i].params.callbacks.onmessage({ toolCallCancellation: { ids } });
  const msg = (i: number, m: any) => conns[i].params.callbacks.onmessage(m);
  const close = (i: number, reason = 'boom') => conns[i].params.callbacks.onclose({ code: 1006, reason });
  /** `ms` of audio in 100 ms chunks, the clock and the timers moving with it; `chunk` absent = capture sends nothing. */
  const feed = async (ms: number, chunk?: () => Buffer) => {
    for (let t = 0; t < ms; t += 100) { clock.t += 100; if (chunk) s.write(chunk(), 16000); await vi.advanceTimersByTimeAsync(100); }
  };
  const system = (i: number) => conns[i].params.config.systemInstruction.parts[0].text as string;
  return { s, conns, logs, clock, advice, spots, voids, sessions, turns, up, call, cancel, msg, close, feed, system };
}
async function started(o: Parameters<typeof harness>[0] = {}) {
  const h = harness(o);
  await h.s.start(); h.up(0);
  return h;
}

describe('Version 2 instruction and tools', () => {
  it('is the app prompt, lab arm b word for word, then the notes paragraph; with its own checksum', () => {
    expect(ROUTER4_V2_INSTRUCTION).toBe(ROUTER4_INSTRUCTION + ARM_B + NOTES);
    expect(createHash('sha256').update(ROUTER4_V2_INSTRUCTION).digest('hex')).toBe(ROUTER4_V2_INSTRUCTION_SHA256);
  });

  it('sends it with three tools; status and relation are optional on all of them', async () => {
    const h = await started();
    expect(h.system(0)).toBe(ROUTER4_V2_INSTRUCTION);
    const config = h.conns[0].params.config;
    expect(config.realtimeInputConfig).toEqual({ automaticActivityDetection: { silenceDurationMs: 800 } });
    const [show_, hand_, no_] = config.tools[0].functionDeclarations;
    expect(config.tools[0].functionDeclarations.map((f: any) => f.name)).toEqual(['show_answer', 'hand_off', 'not_a_question']);
    const notes = { status: { type: 'STRING', enum: ['finished', 'unfinished'] }, relation: { type: 'STRING', enum: ['new', 'continues'] } };
    const qp = { question: { type: 'STRING' }, category: { type: 'STRING', enum: ['behavioral', 'verbal_technical', 'coding_heavy'] } };
    expect(show_.description).toBe('Shows the text on the screen. The only way to reply.');
    expect(show_.parameters).toEqual({ type: 'OBJECT', properties: { ...qp, text: { type: 'STRING' }, ...notes }, required: ['question', 'category', 'text'] });
    expect(hand_.description).toBe('Gives the question to the expert. Use it for every question that is not easy.');
    expect(hand_.parameters).toEqual({ type: 'OBJECT', properties: { ...qp, ...notes }, required: ['question', 'category'] });
    expect(no_).toEqual({ name: 'not_a_question', description: 'Use it when what you heard is not a question or a task for the candidate.', parameters: { type: 'OBJECT', properties: notes } });
    expect(h.logs.find((l) => l.startsWith('[Router] session connect'))).toContain(`instruction_sha12=${ROUTER4_V2_INSTRUCTION_SHA256.slice(0, 12)}`);
    h.s.stop();
  });

  it('refuses on gemini-3.8-live, and on a failed checksum', async () => {
    const a = harness({ model: ROUTER_MODEL });
    await a.s.start();
    expect(a.conns.length).toBe(0);
    expect(a.logs).toContain('[Router] session refused reason=spot-needs-tool-mode');
    const b = harness({ shasOk: false });
    await b.s.start();
    expect(b.conns.length).toBe(0);
    expect(b.logs).toContain('[Router] session refused reason=sha-mismatch');
  });
});

describe('spot events', () => {
  it('one per call, with gen, id, kind, type, easy and at; the answer events are as before', async () => {
    const h = await started();
    h.clock.t = 2000; h.call(0, show('a'));
    h.clock.t = 3000; h.call(0, hand('b'));
    h.clock.t = 4000; h.call(0, no('c'));
    expect(h.spots).toEqual([
      { gen: 1, id: 'a', kind: 'question', type: 'verbal_technical', easy: true, at: 2000 },
      { gen: 1, id: 'b', kind: 'question', type: 'behavioral', easy: false, at: 3000 },
      { gen: 1, id: 'c', kind: 'no', at: 4000 },
    ]);
    expect(h.turns.map((t) => t.text)).toEqual(['An answer.', 'hard']); // "no": no answer event
    h.s.stop();
  });

  it.each([
    ['an unknown name', { id: 'x', name: 'search', args: {} }],
    ['no args at all', { id: 'x', name: 'show_answer' }],
    ['an empty text', { id: 'x', name: 'show_answer', args: { text: ' ' } }],
    ['a wrong category', { id: 'x', name: 'hand_off', args: { category: 'other' } }],
    ['no name', { id: 'x' }],
  ])('a malformed call (%s) counts as a question and is "hard"', async (_n, bad) => {
    const h = await started();
    h.call(0, bad);
    expect(h.spots).toMatchObject([{ id: 'x', kind: 'question' }]);
    expect(h.spots[0]).not.toHaveProperty('type');
    expect(h.turns.map((t) => t.text)).toEqual(['hard']);
    h.s.stop();
  });

  it('two calls in one message are two events', async () => {
    const h = await started();
    h.call(0, show('a'), hand('b'));
    expect(h.spots.map((e) => e.id)).toEqual(['a', 'b']);
    expect(h.turns.map((t) => t.text)).toEqual(['hard']);
    h.s.stop();
  });

  it('a "no" does not hide a good answer in the same message', async () => {
    const h = await started();
    h.call(0, no('c'), show('a'));
    expect(h.spots.map((e) => e.kind)).toEqual(['no', 'question']);
    expect(h.turns.map((t) => t.text)).toEqual(['An answer.']);
    h.s.stop();
  });

  it('a call without an id still gets one, unique', async () => {
    const h = await started();
    h.call(0, { name: 'hand_off' }, { name: 'hand_off' });
    expect(new Set(h.spots.map((e) => e.id)).size).toBe(2);
    h.s.stop();
  });

  it('nothing is spotted inside a spoken turn', async () => {
    const h = await started();
    h.msg(0, { serverContent: { outputTranscription: { text: 'Well' } } });
    h.call(0, hand('a'));
    expect(h.spots).toEqual([]);
    h.s.stop();
  });

  it('"no" counts toward the refresh of 5', async () => {
    const h = await started();
    for (const id of ['a', 'b', 'c', 'd']) h.call(0, no(id));
    await flush();
    expect(h.conns.length).toBe(1);
    h.call(0, no('e'));
    await flush();
    expect(h.conns.length).toBe(2);
    expect(h.turns).toEqual([]);
    h.s.stop();
  });

  it('a cancelled "no" is voided: no answer event; a cancelled question gives "hard" as today', async () => {
    const h = await started();
    h.call(0, no('n'));
    h.call(0, hand('q'));
    h.clock.t = 5000; h.cancel(0, 'n'); h.cancel(0, 'n');
    expect(h.voids).toEqual([{ gen: 1, id: 'n', at: 5000 }]);
    expect(h.turns.map((t) => t.text)).toEqual(['hard']); // only q's own
    h.cancel(0, 'q');
    expect(h.turns.map((t) => t.text)).toEqual(['hard', 'hard']);
    expect(h.voids.length).toBe(1);
    h.s.stop();
  });
});

describe('advice (status, relation)', () => {
  it('goes to the log writer only, never on the spot event; missing or odd values are "-"', async () => {
    const h = await started();
    h.clock.t = 2000;
    h.call(0, show('a', { status: 'unfinished', relation: 'continues' }), no('b'), hand('c', { status: 'maybe', relation: 5 }), { id: 'd', name: 'junk' });
    expect(h.advice).toEqual([
      { gen: 1, id: 'a', status: 'unfinished', relation: 'continues', at: 2000 },
      { gen: 1, id: 'b', status: '-', relation: '-', at: 2000 },
      { gen: 1, id: 'c', status: '-', relation: '-', at: 2000 },
      { gen: 1, id: 'd', status: '-', relation: '-', at: 2000 },
    ]);
    for (const e of h.spots) { expect(e).not.toHaveProperty('status'); expect(e).not.toHaveProperty('relation'); }
    h.s.stop();
  });

  it('every combination of values gives identical events', async () => {
    const run = async (notes: Record<string, unknown>) => {
      const h = await started();
      h.call(0, show('a', notes)); h.call(0, hand('b', notes)); h.call(0, no('c', notes)); h.call(0, no('d', notes), show('e', notes));
      h.cancel(0, 'c', 'b');
      h.call(0, hand('f', notes));
      await flush();
      const out = JSON.stringify([h.spots, h.voids, h.turns, h.sessions, h.conns.length]);
      h.s.stop();
      return out;
    };
    const base = await run({});
    for (const status of [undefined, 'finished', 'unfinished', 'zz']) {
      for (const relation of [undefined, 'new', 'continues', 'zz']) expect(await run({ status, relation })).toBe(base);
    }
  });

  it('a log writer that throws loses nothing', async () => {
    const h = harness();
    (h.s as any).opts.spot.logAdvice = () => { throw new Error('disk'); };
    await h.s.start(); h.up(0);
    h.call(0, hand('a'), hand('b'));
    expect(h.spots.length).toBe(2);
    expect(h.turns.length).toBe(1);
    expect(h.logs).toContain('[Router] advice log failed: disk');
    h.s.stop();
  });
});

describe('session events', () => {
  it('up, swap, and closed on stop, each with the generation that spot events carry', async () => {
    const h = harness();
    await h.s.start();
    h.clock.t = 1200; h.up(0);
    for (const id of ['a', 'b', 'c', 'd', 'e']) h.call(0, no(id));
    await flush();
    h.clock.t = 1500; h.up(1);
    h.call(1, hand('f'));
    h.clock.t = 1900; h.s.stop();
    expect(h.sessions).toEqual([{ gen: 1, at: 1200, why: 'up' }, { gen: 2, at: 1500, why: 'swap' }, { gen: 2, at: 1900, why: 'closed' }]);
    expect(h.spots.at(-1)!.gen).toBe(2);
  });

  it.each([
    ['a close', (h: any) => h.close(0)],
    ['goAway', (h: any) => h.msg(0, { goAway: {} })],
  ])('the live session dies (%s) with a ready standby: promoted', async (_n, die) => {
    const h = await started();
    await h.feed(300, loud); // speaking: the ready standby waits
    for (const id of ['a', 'b', 'c', 'd', 'e']) h.call(0, no(id));
    await flush();
    h.up(1);
    expect(h.sessions.length).toBe(1);
    die(h);
    expect(h.sessions.map((e) => [e.gen, e.why])).toEqual([[1, 'up'], [2, 'promoted']]);
    h.s.stop();
  });

  it.each([
    ['a close', (h: any) => h.close(0), 1],
    ['goAway', (h: any) => h.msg(0, { goAway: {} }), 1],
  ])('the live session dies (%s) with no standby: closed, then up again', async (_n, die, gen) => {
    const h = await started();
    die(h);
    expect(h.sessions.map((e) => [e.gen, e.why])).toEqual([[gen, 'up'], [gen, 'closed']]);
    await vi.advanceTimersByTimeAsync(300);
    h.up(1);
    expect(h.sessions.at(-1)).toMatchObject({ why: 'up' });
    expect(h.sessions.at(-1)!.gen).toBeGreaterThan(gen);
    h.s.stop();
    expect(h.sessions.map((e) => e.why)).toEqual(['up', 'closed', 'up', 'closed']);
  });
});

describe('the refresh swap waits for the last utterance\'s call, or 3 s after its voice stop', () => {
  /** A refresh asked for and its standby ready while the interviewer is speaking. */
  async function speaking() {
    const h = await started();
    await h.feed(1000, loud);
    h.s.refresh('silent'); await flush();
    h.up(1);
    return h;
  }

  it('holds while the detector hears speech', async () => {
    const h = await speaking();
    h.call(0, hand('early'));
    await h.feed(1000, loud);
    expect(h.conns[0].closed).toBe(0);
    h.s.stop();
  });

  it('with no call: swaps 3 s after the voice stop, not before', async () => {
    const h = await speaking();
    await h.feed(2900, zero);
    expect(h.conns[0].closed).toBe(0);
    await h.feed(100, zero);
    expect(h.conns[0].closed).toBe(1);
    expect(h.logs).toContain('[Router] rotate reason=silent setup_ms=0');
    h.s.stop();
  });

  it.each([['a question', hand('a')], ['a "no"', no('a')]])('swaps as soon as the utterance got its call (%s)', async (_n, c) => {
    const h = await speaking();
    await h.feed(1100, zero);
    expect(h.conns[0].closed).toBe(0);
    h.call(0, c);
    await h.feed(100, zero);
    expect(h.conns[0].closed).toBe(1);
    h.s.stop();
  });

  it('a call less than 0.8 s after the stop belongs to what came before: the swap still waits', async () => {
    const h = await speaking();
    await h.feed(500, zero);
    h.call(0, hand('old'));
    await h.feed(1000, zero);
    expect(h.conns[0].closed).toBe(0);
    await h.feed(1500, zero);
    expect(h.conns[0].closed).toBe(1);
    h.s.stop();
  });

  it('nothing heard yet: swaps at once', async () => {
    const h = await started();
    h.s.refresh('silent'); await flush();
    h.up(1);
    expect(h.conns[0].closed).toBe(1);
    h.s.stop();
  });

  it('is our detector, not the peak level: a quiet but non-zero hum does not hold it', async () => {
    const h = await started();
    const hum = () => { const b = Buffer.alloc(3200); b.writeInt16LE(300, 100); return b; }; // one peak of 300: "loud" for Version 1, far under the detector's -45 dBFS
    await h.feed(300, hum);
    h.s.refresh('silent'); await flush();
    h.up(1);
    expect(h.conns[0].closed).toBe(1);
    h.s.stop();
  });
});

describe('refresh by reason', () => {
  it('silent: opens a standby and swaps', async () => {
    const h = await started();
    h.s.refresh('silent'); await flush();
    expect(h.conns.length).toBe(2);
    h.up(1);
    expect(h.sessions.at(-1)).toMatchObject({ gen: 2, why: 'swap' });
    h.s.stop();
  });

  it('version: 1 to 2 and back, each on a new session; the old one behaves as it was opened', async () => {
    let v2 = false;
    const h = await started({ enabled: () => v2 });
    expect(h.system(0)).toBe(ROUTER4_INSTRUCTION);
    h.call(0, no('old'));
    expect([h.spots.length, h.turns.map((t) => t.text).join()]).toEqual([0, 'hard']); // Version 1: no spotting
    v2 = true; h.s.refresh('version'); await flush();
    expect(h.system(1)).toBe(ROUTER4_V2_INSTRUCTION);
    h.call(0, hand('still-old'));
    expect(h.spots.length).toBe(0);
    h.up(1);
    h.call(1, no('new'));
    expect(h.spots.map((e) => e.id)).toEqual(['new']);
    expect(h.logs.some((l) => l.startsWith('[Router] rotate reason=version'))).toBe(true);
    v2 = false; h.s.refresh('version'); await flush();
    expect(h.system(2)).toBe(ROUTER4_INSTRUCTION);
    h.up(2);
    h.call(2, no('back'));
    expect(h.spots.length).toBe(1);
    h.s.stop();
  });

  it('version: a standby already opening with the old instruction is replaced', async () => {
    let v2 = false;
    const h = await started({ enabled: () => v2 });
    for (let i = 0; i < 5; i++) h.call(0, hand(`a${i}`));
    await flush();
    v2 = true; h.s.refresh('version'); await flush();
    expect(h.conns.length).toBe(3);
    expect(h.conns[1].closed).toBe(1);
    expect(h.system(2)).toBe(ROUTER4_V2_INSTRUCTION);
    h.s.stop();
  });

  it('version changed while the session was still connecting: refreshed once it is up', async () => {
    let v2 = false;
    const h = harness({ enabled: () => v2 });
    await h.s.start();
    v2 = true; h.s.refresh('version');
    h.up(0); await flush();
    expect(h.conns.length).toBe(2);
    expect(h.system(1)).toBe(ROUTER4_V2_INSTRUCTION);
    h.s.stop();
  });

  it('does nothing without the option, or before start', async () => {
    const h = await started({ spot: false });
    h.s.refresh('silent'); await flush();
    expect(h.conns.length).toBe(1);
    h.s.stop();
    const b = harness();
    b.s.refresh('version'); await flush();
    expect(b.conns.length).toBe(0);
  });
});
