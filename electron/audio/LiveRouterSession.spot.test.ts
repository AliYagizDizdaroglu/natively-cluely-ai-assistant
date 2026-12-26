// Version 2 (the `spot` option): the 4 Live session also spots the questions. Design: natively-lab/sp/night-1224/DESIGN-v2.md.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createHash } from 'crypto';
import {
  LiveRouterSession, ROUTER4_MODEL, ROUTER_MODEL, ROUTER4_V2_INSTRUCTION_SHA256, ROUTER4_V2_WIDE_INSTRUCTION_SHA256, INSTRUCTION_SHA256,
  type RouterSessionEvent, type SpotAdvice, type SpotEvent, type SpotVoidEvent, type RouterTurnEvent,
} from './LiveRouterSession';
import { ROUTER4_INSTRUCTION, ROUTER4_V2_INSTRUCTION, ROUTER4_V2_WIDE_INSTRUCTION } from './routerInstruction';

// Arm b of the lab (night-1224/e4/e4.mjs), word for word, then the two-notes paragraph of design section 3.
const ARM_B = '\n\nBoth tools also take two fields. Fill them for both show_answer and hand_off:\n'
  + '- question: the question as asked, cleaned up. When it depends on what the interviewer said just before it (a scenario, numbers, constraints, an earlier question), include that too, so the question stands on its own; otherwise one clear sentence.\n'
  + '- category: "coding_heavy" if answering well requires writing code, an algorithm or data structure, complexity analysis, or detailed system design; otherwise "behavioral" for experience, situational or personal questions; otherwise "verbal_technical".'
  + '\n\nYou are also the only one who spots the questions. If what you heard is not a question or a task for the candidate (a greeting, thanks, a remark, an instruction about the call, or a set-up sentence with the question still to come), call not_a_question instead of the other two.';
const NOTES = '\n\nEach call may also carry two short notes. status: "finished" if what you heard can be answered as it stands, "unfinished" if the speaker is clearly still in the middle of it. relation: "continues" if the speaker is still on the same request as your previous call, "new" if this is a request of its own. These notes change nothing else: call the tools exactly as described above.';

beforeEach(() => { vi.useFakeTimers(); delete process.env.NATIVELY_LIVE4_WIDE; });
afterEach(() => { vi.useRealTimers(); delete process.env.NATIVELY_LIVE4_WIDE; });

const flush = () => vi.advanceTimersByTimeAsync(0);
// 100 ms of "speech": 20 ms silent, 80 ms at amplitude 10000. Without the gaps the detector reads 5 s of it as steady noise.
const loud = () => Buffer.alloc(3200).fill(Buffer.from([0x10, 0x27]), 640);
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

  it('NATIVELY_LIVE4_WIDE=0 sends it with three tools; status and relation are optional on all of them', async () => {
    process.env.NATIVELY_LIVE4_WIDE = '0';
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

// Variant "wide3" of the lab (night-1226/variants.mjs), word for word: the lean tools and a wider easy rule.
const EASY_T10 = /- If the interviewer names ONE concept[^\n]*\n- Otherwise call hand_off\.[^\n]*/;
const W3 = '- Call hand_off for: anything with that / this / it / those / your answer / earlier / why that, or that only makes sense after an earlier question; the candidate\'s own past, experience or opinion (tell me about, have you, your); code or an algorithm; the design of a whole system; an incident, a scenario or numbers to work through; a question with several separate parts that each need depth.\n'
  + '- Every other question is yours, also when it asks how, why, when to use something, or for trade-offs between technologies: show_answer. text = a complete, correct answer, 40 to 80 words, first person, plain spoken English. Give the direct answer first, then the concrete mechanism, tool or step, and one trade-off if there is one.';
const NO_PARA = ARM_B.slice(ARM_B.indexOf('\n\nYou are also the only one'));
const CATTXT = '\n\nhand_off takes category: "coding_heavy" if answering well requires writing code, an algorithm or data structure, complexity analysis, or detailed system design; otherwise "behavioral" for experience, situational or personal questions; otherwise "verbal_technical".';
const WIDE_TOOLS = [{ functionDeclarations: [
  { name: 'show_answer', description: 'Shows the text on the screen. The only way to reply.', parameters: { type: 'OBJECT', properties: { text: { type: 'STRING' } }, required: ['text'] } },
  { name: 'hand_off', description: 'Gives the question to the expert. Use it for every question that is not easy.', parameters: { type: 'OBJECT', properties: { category: { type: 'STRING', enum: ['behavioral', 'verbal_technical', 'coding_heavy'] } }, required: ['category'] } },
  { name: 'not_a_question', description: 'Use it when what you heard is not a question or a task for the candidate.' },
] }];

describe('Version 2 wide instruction (default)', () => {
  const connect = (h: { logs: string[] }) => h.logs.filter((l) => l.startsWith('[Router] session connect'));

  it('is the lab bytes, with its own checksum', () => {
    expect(EASY_T10.test(ROUTER4_INSTRUCTION)).toBe(true);
    expect(ROUTER4_V2_WIDE_INSTRUCTION).toBe(ROUTER4_INSTRUCTION.replace(EASY_T10, () => W3) + NO_PARA + CATTXT);
    expect(createHash('sha256').update(ROUTER4_V2_WIDE_INSTRUCTION).digest('hex')).toBe(ROUTER4_V2_WIDE_INSTRUCTION_SHA256);
  });

  it('is what a Version 2 session sends, with the lab tools byte for byte', async () => {
    const h = await started();
    expect(h.system(0)).toBe(ROUTER4_V2_WIDE_INSTRUCTION);
    expect(JSON.stringify(h.conns[0].params.config.tools)).toBe(JSON.stringify(WIDE_TOOLS));
    expect(connect(h)[0]).toContain(`instruction_sha12=${ROUTER4_V2_WIDE_INSTRUCTION_SHA256.slice(0, 12)}`);
    h.s.stop();
  });

  it.each(['0', '1', undefined])('a Version 1 session is untouched with NATIVELY_LIVE4_WIDE=%s', async (v) => {
    if (v !== undefined) process.env.NATIVELY_LIVE4_WIDE = v;
    const h = await started({ enabled: () => false });
    expect(h.system(0)).toBe(ROUTER4_INSTRUCTION);
    expect(h.conns[0].params.config.tools[0].functionDeclarations.map((f: any) => f.name)).toEqual(['show_answer', 'hand_off']);
    h.s.stop();
  });

  it('the variable is read at the start of the session, not on each new socket', async () => {
    process.env.NATIVELY_LIVE4_WIDE = '0';
    const h = await started();
    delete process.env.NATIVELY_LIVE4_WIDE;
    h.s.refresh('silent'); await flush();
    expect(h.system(1)).toBe(ROUTER4_V2_INSTRUCTION);
    h.s.stop();
    await h.s.start();
    expect(h.system(2)).toBe(ROUTER4_V2_WIDE_INSTRUCTION);
    h.s.stop();
  });

  it('its calls: show_answer has no type, hand_off keeps its category, a bare "no" is a no; advice is "-"', async () => {
    const h = await started();
    const answer = Array.from({ length: 80 }, (_, i) => `w${i}`).join(' ');
    h.clock.t = 2000; h.call(0, { id: 'a', name: 'show_answer', args: { text: answer } });
    h.clock.t = 3000; h.call(0, { id: 'b', name: 'hand_off', args: { category: 'behavioral' } });
    h.clock.t = 4000; h.call(0, { id: 'c', name: 'not_a_question' });
    expect(h.spots).toEqual([
      { gen: 1, id: 'a', kind: 'question', easy: true, at: 2000 },
      { gen: 1, id: 'b', kind: 'question', type: 'behavioral', easy: false, at: 3000 },
      { gen: 1, id: 'c', kind: 'no', at: 4000 },
    ]);
    expect(h.turns.map((t) => t.text)).toEqual([answer, 'hard']);
    expect(h.advice.map((a) => `${a.status}${a.relation}`)).toEqual(['--', '--', '--']);
    h.s.stop();
  });

  it.each(['ROUTER4_V2_WIDE_INSTRUCTION', 'ROUTER4_V2_INSTRUCTION'])('a changed %s refuses the session', async (name) => {
    const real = await vi.importActual<Record<string, string>>('./routerInstruction');
    vi.resetModules();
    vi.doMock('./routerInstruction', () => ({ ...real, [name]: `${real[name]} ` }));
    try {
      const mod = await import('./LiveRouterSession');
      expect(mod.ROUTER4_V2_SHA_OK).toBe(false);
      expect([mod.ROUTER4_SHA_OK, mod.INSTRUCTION_SHA256]).toEqual([true, INSTRUCTION_SHA256]);
      const logs: string[] = [];
      const s = new mod.LiveRouterSession({ getApiKey: () => 'k', getContext: () => '', model: ROUTER4_MODEL, spot: { logAdvice: () => {} }, log: (l) => logs.push(l), connectFn: (async () => { throw new Error('must not connect'); }) as any });
      await s.start();
      expect(logs).toEqual(['[Router] session refused reason=sha-mismatch']);
    } finally { vi.doUnmock('./routerInstruction'); vi.resetModules(); }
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

  it('no call is spotted inside a spoken turn', async () => {
    const h = await started();
    h.msg(0, { serverContent: { outputTranscription: { text: 'Well' } } });
    h.call(0, hand('a'));
    expect(h.spots.map((e) => e.id)).toEqual(['spoken-1']);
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

describe('the refresh swap: the last utterance has its call (or 3 s after its stop) and 5 s of quiet', () => {
  /** The ordinary refresh: five calls on the session. */
  const ordinary = async (h: ReturnType<typeof harness>) => { for (const id of ['1', '2', '3', '4', '5']) h.call(0, no(id)); await flush(); };
  /** Its standby ready while the interviewer is speaking. */
  async function speaking() {
    const h = await started();
    await h.feed(1000, loud);
    await ordinary(h);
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

  it.each([['with its call', true], ['with no call', false]])('%s: swaps after 5 s of quiet, not before', async (_n, called) => {
    const h = await speaking();
    await h.feed(1100, zero);
    if (called) h.call(0, no('a'));
    await h.feed(3800, zero);
    expect(h.conns[0].closed).toBe(0);
    await h.feed(100, zero);
    expect(h.conns[0].closed).toBe(1);
    expect(h.logs).toContain('[Router] rotate reason=count setup_ms=0');
    h.s.stop();
  });

  it('both halves of a question split by 4 s are heard by one session', async () => {
    const h = await speaking();
    await h.feed(1100, zero);
    h.call(0, no('lead-in'));
    await h.feed(2900, zero);
    await h.feed(1000, loud);
    h.call(0, hand('second-half'));
    expect(h.spots.filter((e) => e.id.length > 1).map((e) => [e.id, e.gen])).toEqual([['lead-in', 1], ['second-half', 1]]);
    expect(h.conns[0].closed).toBe(0);
    h.s.stop();
  });

  it('no 5 s quiet within 20 s of the new session being ready: 2 s is then enough', async () => {
    const h = await speaking();
    for (let i = 0; i < 4; i++) { await h.feed(1000, loud); h.call(0, hand(`q${i}`)); await h.feed(3000, zero); } // 16 s, gaps of 3 s
    expect(h.conns[0].closed).toBe(0);
    await h.feed(4000, loud); // 20 s
    await h.feed(1100, zero);
    h.call(0, hand('last'));
    await h.feed(800, zero);
    expect(h.conns[0].closed).toBe(0);
    await h.feed(100, zero);
    expect(h.conns[0].closed).toBe(1);
    h.s.stop();
  });

  it('after those 20 s an utterance without its call still gets 3 s', async () => {
    const h = await speaking();
    for (let i = 0; i < 21; i++) await h.feed(1000, loud);
    await h.feed(2900, zero);
    expect(h.conns[0].closed).toBe(0);
    await h.feed(100, zero);
    expect(h.conns[0].closed).toBe(1);
    h.s.stop();
  });

  it('a call less than 0.8 s after the stop belongs to what came before', async () => {
    const h = await speaking();
    for (let i = 0; i < 20; i++) await h.feed(1000, loud);
    await h.feed(500, zero);
    h.call(0, hand('old'));
    await h.feed(1600, zero);
    expect(h.conns[0].closed).toBe(0);
    await h.feed(900, zero);
    expect(h.conns[0].closed).toBe(1);
    h.s.stop();
  });

  it('speech without any break: skipped 40 s after the new session was ready, the live one stays', async () => {
    const h = await speaking();
    await h.feed(39_900, loud);
    expect(h.conns[1].closed).toBe(0);
    await h.feed(100, loud);
    expect([h.conns[0].closed, h.conns[1].closed]).toEqual([0, 1]);
    expect(h.logs).toContain('[Router] rotate skipped reason=busy');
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

  it('the detector also hears while no session is up', async () => {
    const h = await started();
    h.close(0);
    await h.feed(200, loud);
    await h.feed(200, loud); // past the 300 ms reconnect
    h.up(1);
    h.s.refresh('silent'); await flush();
    h.up(2);
    expect(h.conns[1].closed).toBe(0);
    h.s.stop();
  });

  it.each([['1 to 2', false], ['2 to 1', true]])('a version change (%s) swaps by the Version 2 rule', async (_n, from) => {
    let v2 = from;
    const h = await started({ enabled: () => v2 });
    await h.feed(1000, loud);
    v2 = !from; h.s.refresh('version'); await flush();
    h.up(1);
    await h.feed(4900, zero);
    expect(h.conns[0].closed).toBe(0);
    await h.feed(100, zero);
    expect(h.conns[0].closed).toBe(1);
    h.s.stop();
  });

  it('the option present but not enabled: Version 1\'s rule, 2 s', async () => {
    const h = await started({ enabled: () => false });
    await h.feed(1000, loud);
    await ordinary(h);
    h.up(1);
    await h.feed(2000, zero);
    expect(h.conns[0].closed).toBe(1);
    h.s.stop();
  });
});

describe('a refresh asked by reason that cannot happen now is retried by one timer', () => {
  const quota = 'You exceeded your current quota';

  it.each(['silent', 'version'] as const)('%s: a failed new session is retried after 5 s, without any call', async (reason) => {
    const h = await started();
    h.s.refresh(reason); await flush();
    h.close(1);
    await h.feed(4900);
    expect(h.conns.length).toBe(2);
    await h.feed(100);
    expect(h.conns.length).toBe(3);
    h.up(2);
    expect(h.sessions.at(-1)).toMatchObject({ why: 'swap' });
    await h.feed(120_000);
    expect(h.conns.length).toBe(3);
    h.s.stop();
  });

  it('a quota refusal waits for the back-off, which doubles', async () => {
    const h = await started();
    h.s.refresh('silent'); await flush();
    h.close(1, quota);
    await h.feed(5000);
    expect(h.conns.length).toBe(3);
    h.close(2, quota);
    await h.feed(9900);
    expect(h.conns.length).toBe(3);
    await h.feed(100);
    expect(h.conns.length).toBe(4);
    h.s.stop();
  });

  it('skipped as busy, and asked again inside the 60 s back-off: one new session when it ends', async () => {
    const h = await started();
    h.s.refresh('version'); await flush();
    h.up(1); // nothing heard yet: swaps, so the busy case starts from here
    await h.feed(1000, loud);
    h.s.refresh('version'); await flush();
    h.up(2);
    await h.feed(40_000, loud);
    expect(h.conns[2].closed).toBe(1);
    await h.feed(12_000, zero); // not a multiple of the 5 s retry: the timer must aim at the end of the back-off
    h.s.refresh('version'); h.s.refresh('version'); await flush();
    expect([h.conns.length, vi.getTimerCount()]).toEqual([3, 2]); // the pad timer and one retry
    await h.feed(47_900, zero);
    expect(h.conns.length).toBe(3);
    await h.feed(100, zero);
    expect(h.conns.length).toBe(4);
    h.s.stop();
  });

  it('a skip with nothing asked again is retried too', async () => {
    const h = await started();
    await h.feed(1000, loud);
    h.s.refresh('version'); await flush();
    h.up(1);
    await h.feed(40_000, loud);
    await h.feed(59_900, zero);
    expect(h.conns.length).toBe(2);
    await h.feed(100, zero);
    expect(h.conns.length).toBe(3);
    h.s.stop();
  });

  it('a spoken turn does not make it forget the reason', async () => {
    const h = await started();
    h.s.refresh('version'); await flush();
    h.close(1);
    h.msg(0, { serverContent: { outputTranscription: { text: 'Well' } } }); await flush();
    h.msg(0, { serverContent: { turnComplete: true } });
    h.close(2); // the second failure: 10 s
    await h.feed(10_000);
    expect(h.conns.length).toBe(4);
    h.s.stop();
  });

  it('a failing new session is tried less and less often: 5, 10, 20, 40, then every 60 s; a session up resets it', async () => {
    const h = await started();
    h.s.refresh('silent'); await flush();
    for (const [i, wait] of [5000, 10_000, 20_000, 40_000, 60_000, 60_000].entries()) {
      h.close(i + 1);
      await h.feed(wait - 100);
      expect([wait, h.conns.length]).toEqual([wait, i + 2]);
      await h.feed(100);
      expect([wait, h.conns.length]).toEqual([wait, i + 3]);
    }
    h.up(7);
    h.s.refresh('silent'); await flush();
    h.close(8);
    await h.feed(5000);
    expect(h.conns.length).toBe(10);
    h.s.stop();
  });

  it('a reconnected session resets it too', async () => {
    const h = await started();
    h.s.refresh('silent'); await flush();
    h.close(1);
    await h.feed(5000);
    h.close(2);
    h.close(0); await h.feed(300);
    h.up(3);
    h.s.refresh('silent'); await flush();
    h.close(4);
    await h.feed(5000);
    expect(h.conns.length).toBe(6);
    h.s.stop();
  });

  it('cleared by a swap that happened meanwhile', async () => {
    const h = await started();
    h.s.refresh('silent'); await flush();
    h.close(1);
    h.call(0, hand('a')); await flush(); // the next call opens it at once
    h.up(2);
    expect(vi.getTimerCount()).toBe(1); // the pad timer
    await h.feed(60_000);
    expect(h.conns.length).toBe(3);
    h.s.stop();
  });

  it('cleared by stop', async () => {
    const h = await started();
    h.s.refresh('silent'); await flush();
    h.close(1);
    h.s.stop();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('a session replaced because it speaks or is deaf: 2 s of quiet, and never skipped', () => {
  const spoke = (h: ReturnType<typeof harness>) => { h.msg(0, { serverContent: { outputTranscription: { text: 'Well' } } }); h.msg(0, { serverContent: { turnComplete: true } }); };
  const calls = (h: ReturnType<typeof harness>) => { for (const id of ['1', '2', '3', '4', '5']) h.call(0, no(id)); };
  const cases: [string, (h: ReturnType<typeof harness>) => unknown][] = [
    ['deaf', (h) => h.s.refresh('silent')],
    ['found deaf while an ordinary refresh waits', async (h) => { calls(h); await flush(); h.s.refresh('silent'); }],
    ['it spoke and the first new session failed', async (h) => { spoke(h); await flush(); h.close(1); await h.feed(5000, loud); }],
  ];
  async function waiting(why: (h: ReturnType<typeof harness>) => unknown) {
    const h = await started();
    await h.feed(1000, loud);
    await why(h); await flush();
    h.up(h.conns.length - 1);
    return h;
  }

  it.each(cases)('%s: swaps after 2 s of quiet, not before', async (_n, why) => {
    const h = await waiting(why);
    await h.feed(1900, zero);
    expect(h.conns[0].closed).toBe(0);
    await h.feed(100, zero);
    expect(h.conns[0].closed).toBe(1);
    h.s.stop();
  });

  it.each(cases)('%s: not skipped at 40 s of speech, and swaps at the first 2 s of quiet', async (_n, why) => {
    const h = await waiting(why);
    await h.feed(60_000, loud);
    expect([h.conns[0].closed, h.conns.at(-1).closed]).toEqual([0, 0]);
    await h.feed(2000, zero);
    expect(h.conns[0].closed).toBe(1);
    h.s.stop();
  });

  it('the next session is an ordinary one again: 5 s', async () => {
    const h = await waiting((x) => x.s.refresh('silent'));
    await h.feed(2000, zero);
    await h.feed(1000, loud);
    for (const id of ['a', 'b', 'c', 'd', 'e']) h.call(1, no(id));
    await flush();
    h.up(2);
    await h.feed(4900, zero);
    expect(h.conns[1].closed).toBe(0);
    await h.feed(100, zero);
    expect(h.conns[1].closed).toBe(1);
    h.s.stop();
  });
});

describe('a session that speaks: the speech is spotted as a question', () => {
  const speak = (h: ReturnType<typeof harness>, i = 0, text = 'secret words') => h.msg(i, { serverContent: { outputTranscription: { text } } });

  it('one spot per spoken turn, before its "hard" answer event, with a log line of ids and times', async () => {
    const h = await started();
    const order: string[] = [];
    h.s.on('spot', () => order.push('spot'));
    h.s.on('turn', () => order.push('turn'));
    h.clock.t = 3000;
    speak(h); speak(h);
    expect(h.spots).toStrictEqual([{ gen: 1, id: 'spoken-1', kind: 'question', easy: false, at: 3000 }]);
    expect(order).toEqual(['spot', 'turn']);
    expect(h.logs).toContain('[Router] spot spoken gen=1 id=spoken-1 at=3000');
    expect(h.logs.join()).not.toContain('secret');
    expect(h.advice).toEqual([]);
    h.s.stop();
  });

  it.each([
    ['a question call since the last voice stop', hand('a'), ['a']],
    ['a "no" since the last voice stop', no('a'), ['a', 'spoken-1']],
  ])('after %s', async (_n, c, ids) => {
    const h = await started();
    await h.feed(1000, loud); await h.feed(1100, zero);
    h.call(0, c);
    speak(h);
    expect(h.spots.map((e) => e.id)).toEqual(ids);
    h.s.stop();
  });

  it('a question call from before the last voice stop does not count', async () => {
    const h = await started();
    h.call(0, hand('a'));
    await h.feed(1000, loud); await h.feed(1000, zero);
    speak(h);
    expect(h.spots.map((e) => e.id)).toEqual(['a', 'spoken-2']);
    h.s.stop();
  });

  it('a second spoken turn gets its own', async () => {
    const h = await started();
    speak(h); h.msg(0, { serverContent: { turnComplete: true } }); speak(h);
    expect(h.spots.map((e) => e.id)).toEqual(['spoken-1', 'spoken-2']);
    h.s.stop();
  });

  it.each([['spot absent', { spot: false }], ['not enabled', { enabled: () => false }]])('%s: no spot, and the swap still waits for the turn to end', async (_n, o) => {
    const h = await started(o);
    speak(h); await flush();
    h.up(1);
    expect([h.spots.length, h.conns[0].closed]).toEqual([0, 0]);
    h.msg(0, { serverContent: { turnComplete: true } });
    expect(h.conns[0].closed).toBe(1);
    h.s.stop();
  });
});

describe('a session that speaks: replaced at once', () => {
  const speak = (h: ReturnType<typeof harness>, i = 0) => h.msg(i, { serverContent: { outputTranscription: { text: 'Well' } } });
  const turnEnd = (h: ReturnType<typeof harness>) => h.msg(0, { serverContent: { turnComplete: true } });
  const fiveCalls = (h: ReturnType<typeof harness>) => { for (const id of ['1', '2', '3', '4', '5']) h.call(0, no(id)); };

  it('opens a new session and swaps as soon as it is ready, during speech and before the turn ends', async () => {
    const h = await started();
    await h.feed(1000, loud);
    speak(h); await flush();
    expect(h.conns.length).toBe(2);
    h.up(1);
    expect(h.conns[0].closed).toBe(1);
    expect(h.sessions.at(-1)).toMatchObject({ gen: 2, why: 'swap' });
    expect(h.logs).toContain('[Router] rotate reason=spoken setup_ms=0');
    h.call(1, hand('b'));
    expect(h.spots.at(-1)).toMatchObject({ id: 'b', gen: 2 });
    h.s.stop();
  });

  it('also when the spoken turn ended before the new session was ready', async () => {
    const h = await started();
    await h.feed(1000, loud);
    speak(h); turnEnd(h); await flush();
    h.up(1);
    expect(h.conns[0].closed).toBe(1);
    h.s.stop();
  });

  it('a new session already waiting for quiet takes over at that moment; the rest of the old message is ignored', async () => {
    const h = await started();
    await h.feed(1000, loud);
    fiveCalls(h); await flush();
    h.up(1);
    expect(h.conns[0].closed).toBe(0);
    h.msg(0, { serverContent: { outputTranscription: { text: 'Well' } }, toolCall: { functionCalls: [hand('same')] } });
    expect(h.conns[0].closed).toBe(1);
    expect(h.spots.map((e) => e.id)).not.toContain('same');
    expect(h.turns.map((t) => t.text)).toEqual(['hard']);
    h.s.stop();
  });

  it('a new session still opening is taken as soon as it is ready', async () => {
    const h = await started();
    await h.feed(1000, loud);
    fiveCalls(h); await flush();
    speak(h); turnEnd(h);
    h.up(1);
    expect(h.conns[0].closed).toBe(1);
    h.s.stop();
  });

  it('with no new session ready the 8 s drop stays', async () => {
    const h = await started();
    speak(h); await flush();
    await h.feed(7900);
    expect(h.conns[0].closed).toBe(0);
    await h.feed(100);
    expect(h.conns[0].closed).toBe(1);
    expect(h.logs.some((l) => l.includes('reason=spoken-stuck'))).toBe(true);
    h.s.stop();
  });

  it('a failed new session is retried; while still speaking the retry is taken at once', async () => {
    const h = await started();
    speak(h); await flush();
    await h.feed(1000, loud);
    h.close(1);
    await h.feed(5000, loud);
    expect(h.conns.length).toBe(3);
    h.up(2);
    expect(h.conns[0].closed).toBe(1);
    h.s.stop();
  });

  it('a retry after the turn ended waits for 2 s of quiet: the old session hears again', async () => {
    const h = await started();
    speak(h); turnEnd(h); await flush();
    await h.feed(1000, loud);
    h.close(1);
    await h.feed(5000, loud);
    h.up(2);
    expect(h.conns[0].closed).toBe(0);
    await h.feed(2000, zero);
    expect(h.conns[0].closed).toBe(1);
    h.s.stop();
  });
});

describe('a listener that throws', () => {
  it('spot: the answer event still comes, and both calls are spotted', async () => {
    const h = await started();
    let seen = 0;
    h.s.on('spot', () => { seen++; throw new Error('boom'); });
    h.call(0, hand('a'), no('b'));
    expect(seen).toBe(2);
    expect(h.turns.map((t) => t.text)).toEqual(['hard']);
    expect(h.advice.length).toBe(2);
    expect(h.logs).toContain('[Router] spot listener failed: boom');
    h.s.stop();
  });

  it('spotVoid: the cancelled question in the same message still gives "hard"', async () => {
    const h = await started();
    h.s.on('spotVoid', () => { throw new Error('boom'); });
    h.call(0, no('n')); h.call(0, hand('q'));
    h.cancel(0, 'n', 'q');
    expect(h.turns.map((t) => t.text)).toEqual(['hard', 'hard']);
    h.s.stop();
  });
  it.each([
    ['a close', (h: any) => h.close(0)],
    ['goAway', (h: any) => h.msg(0, { goAway: {} })],
  ])('session: on "closed" (%s) the reconnect still happens', async (_n, die) => {
    const h = await started();
    h.s.on('session', () => { throw new Error('boom'); });
    die(h);
    await vi.advanceTimersByTimeAsync(300);
    expect(h.conns.length).toBe(2);
    expect(h.logs).toContain('[Router] session listener failed: boom');
    h.s.stop();
  });
});

describe('a cancellation after a swap', () => {
  it('does not void a "no" of the session before', async () => {
    const h = await started();
    h.call(0, no('n'));
    h.s.refresh('silent'); await flush();
    h.up(1);
    h.cancel(1, 'n');
    expect(h.voids).toEqual([]);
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
    expect(h.system(1)).toBe(ROUTER4_V2_WIDE_INSTRUCTION);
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
    expect(h.system(2)).toBe(ROUTER4_V2_WIDE_INSTRUCTION);
    h.s.stop();
  });

  it('version changed while the session was still connecting: refreshed once it is up', async () => {
    let v2 = false;
    const h = harness({ enabled: () => v2 });
    await h.s.start();
    v2 = true; h.s.refresh('version');
    h.up(0); await flush();
    expect(h.conns.length).toBe(2);
    expect(h.system(1)).toBe(ROUTER4_V2_WIDE_INSTRUCTION);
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
