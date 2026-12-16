import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  GeminiLiveRouter,
  liveCategoryToIntent,
  resampleTo16kMono,
  LIVE_LISTENER_PROMPT,
  HANDLE_QUESTION_TOOL,
  hasQuestionSubstance,
  parseTimeLeftMs,
  type LiveConnectFn,
  type LiveSessionLike,
} from './GeminiLiveRouter';

function makeHarness(opts?: { apiKey?: string | undefined; connectFn?: LiveConnectFn }) {
  const sentAudio: any[] = [];
  const toolResponses: any[] = [];
  let closeCount = 0;
  const session: LiveSessionLike = {
    sendRealtimeInput: (i) => sentAudio.push(i),
    sendToolResponse: (p) => toolResponses.push(p),
    close: () => {
      closeCount++;
    },
  };
  const connectCalls: any[] = [];
  let cbs: any = null;
  const connectFn: LiveConnectFn =
    opts?.connectFn ??
    (vi.fn(async (params: any) => {
      connectCalls.push(params);
      cbs = params.callbacks;
      return session;
    }) as any);
  const hasKey = !opts || !('apiKey' in opts) || opts.apiKey !== undefined;
  const router = new GeminiLiveRouter(
    () => (hasKey ? (opts?.apiKey ?? 'test-key') : undefined),
    connectFn
  );
  const statuses: any[] = [];
  const questions: any[] = [];
  const captions: any[] = [];
  router.on('status', (s) => statuses.push(s));
  router.on('question', (q) => questions.push(q));
  router.on('caption', (c) => captions.push(c));
  return {
    router,
    session,
    connectFn,
    connectCalls,
    statuses,
    questions,
    captions,
    sentAudio,
    toolResponses,
    getCbs: () => cbs,
    getCloseCount: () => closeCount,
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('hasQuestionSubstance', () => {
  it('rejects the mid-turn fragment that produced a junk answer', () => {
    // realistic-paths V5: "Um, so, what is... [2s pause] how would you explain
    // eventual consistency" fired "What is?" during the pause and answered it.
    expect(hasQuestionSubstance('What is?')).toBe(false);
    expect(hasQuestionSubstance('Um, so what is')).toBe(false);
    expect(hasQuestionSubstance('So?')).toBe(false);
  });

  it('keeps a terse but real prompt', () => {
    // Why content words and not a word-count floor.
    expect(hasQuestionSubstance('Reverse a linked list.')).toBe(true);
  });

  it('keeps every shape of real question we have observed', () => {
    for (const q of [
      'Tell me about a time you genuinely failed at something.',
      'How would you explain eventual consistency to a junior engineer?',
      'Write a function that checks whether a string is a palindrome.',
      'How would you scale out the database?',
      'I want to understand how you handle sustained pressure.',
    ]) {
      expect(hasQuestionSubstance(q), q).toBe(true);
    }
  });
});

describe('hasQuestionSubstance: one-topic questions (2026-12-15 flights)', () => {
  it.each([
    'What is overfitting?',
    "What's the downside?",
    'Example?',
    'Redis or Memcached?',
    'What is a Docker image?',
    'When is PR AUC better?',
    'Tell me about yourself.',
  ])('keeps %s (one content word is enough)', (q) => {
    expect(hasQuestionSubstance(q), q).toBe(true);
  });

  // One per added back-channel / placeholder word, so removing any of them from FUNCTION_WORDS fails here.
  it.each([
    'Yeah.', 'Yep.', 'Yup.', 'Yes.', 'No.', 'Sure.', 'Thanks.', 'Thank you.', 'Uh-huh?', 'Uh?', 'Mhm.', 'Mm.', 'Hm.',
    'Gotcha.', 'Nice.', 'Great.', 'Good.', 'Fine.', 'Exactly.', 'Indeed.', 'Alright.', 'Ok.', 'Oh?', 'Ah.', 'Huh?',
    'Well?', 'Pardon?', 'Such?', 'Anything?', 'Something?', 'Ones?', 'Else?',
  ])('drops the lone back-channel %s', (q) => {
    expect(hasQuestionSubstance(q), q).toBe(false);
  });

  it.each([
    'What is?', 'What?', 'And the?', 'Okay.', 'Hmm?', 'Right?', 'So?', 'Um, so what is',
    'Okay, cool.', 'Hmm, interesting.', 'Sorry?', 'Really?', 'Go on?',
    'Why?', 'How so?', 'And then?', 'Then what?', 'Like what?', 'What is not?',
  ])('still drops contentless %s', (q) => {
    expect(hasQuestionSubstance(q), q).toBe(false);
  });
});

describe('GeminiLiveRouter fragment suppression', () => {
  it('does not emit a question for a contentless fragment, but still acks it', async () => {
    const h = makeHarness();
    await h.router.start();
    h.getCbs().onopen();
    h.getCbs().onmessage({
      toolCall: {
        functionCalls: [
          { id: 'c1', name: 'handle_question', args: { question: 'What is?', category: 'verbal_technical' } },
        ],
      },
    });
    expect(h.questions).toHaveLength(0);
    // The model's turn must still complete or the session stalls.
    expect(h.toolResponses).toHaveLength(1);
  });
});

describe('liveCategoryToIntent', () => {
  it('maps live categories onto the chip intent union', () => {
    expect(liveCategoryToIntent('coding_heavy')).toBe('coding');
    expect(liveCategoryToIntent('behavioral')).toBe('behavioral');
    expect(liveCategoryToIntent('verbal_technical')).toBe('verbal');
    expect(liveCategoryToIntent('anything-else')).toBe('verbal');
  });
});

describe('resampleTo16kMono', () => {
  it('passes 16kHz mono through unchanged', () => {
    const raw = Buffer.alloc(8);
    raw.writeInt16LE(100, 0);
    raw.writeInt16LE(-200, 2);
    raw.writeInt16LE(300, 4);
    raw.writeInt16LE(-400, 6);
    const out = resampleTo16kMono(raw, 16_000, 1);
    expect(out.length).toBe(8);
    expect(out.readInt16LE(0)).toBe(100);
    expect(out.readInt16LE(6)).toBe(-400);
  });

  it('decimates 48kHz mono to one third the samples', () => {
    const samples = 48; // 48 samples of int16
    const raw = Buffer.alloc(samples * 2);
    for (let i = 0; i < samples; i++) raw.writeInt16LE(i, i * 2);
    const out = resampleTo16kMono(raw, 48_000, 1);
    expect(out.length / 2).toBe(16);
    // Every 3rd input sample survives
    expect(out.readInt16LE(0)).toBe(0);
    expect(out.readInt16LE(2)).toBe(3);
    expect(out.readInt16LE(4)).toBe(6);
  });

  it('mixes stereo down to mono before decimating', () => {
    // 2 stereo frames at 16kHz: (100,300) and (-50,-150) → mono 200, -100
    const raw = Buffer.alloc(8);
    raw.writeInt16LE(100, 0);
    raw.writeInt16LE(300, 2);
    raw.writeInt16LE(-50, 4);
    raw.writeInt16LE(-150, 6);
    const out = resampleTo16kMono(raw, 16_000, 2);
    expect(out.length / 2).toBe(2);
    expect(out.readInt16LE(0)).toBe(200);
    expect(out.readInt16LE(2)).toBe(-100);
  });
});

describe('GeminiLiveRouter connection lifecycle', () => {
  it('goes connecting → connected on start + onopen', async () => {
    const h = makeHarness();
    await h.router.start();
    expect(h.statuses.map((s) => s.state)).toEqual(['connecting']);
    h.getCbs().onopen();
    expect(h.statuses.map((s) => s.state)).toEqual(['connecting', 'connected']);
    expect(h.router.getState()).toBe('connected');
  });

  it('hard-fails immediately (visible) when no API key is configured', async () => {
    const h = makeHarness({ apiKey: undefined });
    await h.router.start();
    expect(h.statuses).toEqual([
      { state: 'failed', reason: 'No Gemini API key configured' },
    ]);
    expect((h.connectFn as any).mock?.calls?.length ?? 0).toBe(0);
  });

  it('sends the silent-listener prompt and handle_question tool in config', async () => {
    const h = makeHarness();
    await h.router.start();
    const cfg = h.connectCalls[0].config;
    expect(cfg.systemInstruction.parts[0].text).toBe(LIVE_LISTENER_PROMPT);
    expect(cfg.tools).toEqual([HANDLE_QUESTION_TOOL]);
    expect(cfg.responseModalities).toEqual(['AUDIO']);
    expect(cfg.inputAudioTranscription).toEqual({});
  });

  it('retries with backoff and hard-fails VISIBLY after exhausting quick attempts', async () => {
    vi.useFakeTimers();
    const failingConnect: LiveConnectFn = vi.fn(async () => {
      throw new Error('boom 503');
    }) as any;
    const h = makeHarness({ connectFn: failingConnect });
    await h.router.start();
    // initial attempt + 3 scheduled retries, then visible 'failed'
    await vi.advanceTimersByTimeAsync(300);
    await vi.advanceTimersByTimeAsync(600);
    await vi.advanceTimersByTimeAsync(900);
    const states = h.statuses.map((s) => s.state);
    expect(states.filter((s) => s === 'reconnecting').length).toBe(3);
    expect(states[states.length - 1]).toBe('failed');
    expect(h.statuses[h.statuses.length - 1].reason).toContain('boom 503');
    expect(h.router.getState()).toBe('failed');
  });

  it('keeps retrying slowly after visible failure and resurrects on success', async () => {
    vi.useFakeTimers();
    let failCount = 0;
    let cbs: any = null;
    const session = {
      sendRealtimeInput: () => {},
      sendToolResponse: () => {},
      close: () => {},
    };
    const connectFn: LiveConnectFn = vi.fn(async (params: any) => {
      if (failCount < 5) {
        failCount++;
        throw new Error('offline');
      }
      cbs = params.callbacks;
      return session as any;
    }) as any;
    const h = makeHarness({ connectFn });
    await h.router.start();
    await vi.advanceTimersByTimeAsync(300);
    await vi.advanceTimersByTimeAsync(600);
    await vi.advanceTimersByTimeAsync(900); // quick attempts exhausted (4 fails)
    expect(h.router.getState()).toBe('failed');
    await vi.advanceTimersByTimeAsync(15_000); // slow retry #1 → fails (5th)
    expect(h.router.getState()).toBe('failed');
    // 'failed' emitted exactly once — no status flapping during slow retries
    expect(h.statuses.filter((s) => s.state === 'failed').length).toBe(1);
    await vi.advanceTimersByTimeAsync(15_000); // slow retry #2 → succeeds
    cbs.onopen();
    expect(h.router.getState()).toBe('connected');
  });

  it('reconnects on unexpected close and reuses the stored resumption handle', async () => {
    vi.useFakeTimers();
    const h = makeHarness();
    await h.router.start();
    h.getCbs().onopen();
    // Server hands us a resumption handle mid-session
    h.getCbs().onmessage({
      sessionResumptionUpdate: { resumable: true, newHandle: 'handle-abc' },
    });
    // Connection drops unexpectedly
    h.getCbs().onclose({ reason: 'network reset' });
    await vi.advanceTimersByTimeAsync(300);
    expect(h.connectCalls.length).toBe(2);
    expect(h.connectCalls[1].config.sessionResumption).toEqual({
      handle: 'handle-abc',
    });
    // Second connect succeeds → attempts reset, state connected again
    h.getCbs().onopen();
    expect(h.router.getState()).toBe('connected');
  });

  it('handles goAway by draining, reconnecting proactively and closing the old session at timeLeft', async () => {
    vi.useFakeTimers();
    const h = makeHarness();
    await h.router.start();
    h.getCbs().onopen();
    h.getCbs().onmessage({ goAway: { timeLeft: '5s' } });
    expect(h.getCloseCount()).toBe(0);                 // drain: the old session stays open until timeLeft
    await vi.advanceTimersByTimeAsync(300);
    expect(h.connectCalls.length).toBe(2);
    await vi.advanceTimersByTimeAsync(5000);
    expect(h.getCloseCount()).toBe(1);
  });

  it('stop() closes the session, reports stopped, and never reconnects', async () => {
    vi.useFakeTimers();
    const h = makeHarness();
    await h.router.start();
    h.getCbs().onopen();
    h.router.stop();
    expect(h.getCloseCount()).toBe(1);
    expect(h.router.getState()).toBe('stopped');
    // The close callback that follows stop() must not trigger a reconnect
    h.getCbs().onclose({ reason: 'client closed' });
    await vi.advanceTimersByTimeAsync(5_000);
    expect(h.connectCalls.length).toBe(1);
  });
});

describe('GeminiLiveRouter question routing', () => {
  async function connected() {
    const h = makeHarness();
    await h.router.start();
    h.getCbs().onopen();
    return h;
  }

  it('emits question with mapped intent and acks the tool call', async () => {
    const h = await connected();
    h.getCbs().onmessage({
      toolCall: {
        functionCalls: [
          {
            id: 'fc-1',
            name: 'handle_question',
            args: { question: 'Implement an LRU cache.', category: 'coding_heavy' },
          },
        ],
      },
    });
    expect(h.questions).toEqual([
      {
        question: 'Implement an LRU cache.',
        category: 'coding_heavy',
        intent: 'coding',
      },
    ]);
    expect(h.toolResponses.length).toBe(1);
    expect(h.toolResponses[0].functionResponses[0].name).toBe('handle_question');
  });

  it('suppresses duplicate questions inside the dedupe window', async () => {
    const h = await connected();
    const msg = {
      toolCall: {
        functionCalls: [
          {
            id: 'fc-1',
            name: 'handle_question',
            args: { question: 'Implement an LRU cache.', category: 'coding_heavy' },
          },
        ],
      },
    };
    h.getCbs().onmessage(msg);
    h.getCbs().onmessage(msg);
    expect(h.questions.length).toBe(1);
    // Both tool calls still get acked so the model's turns complete
    expect(h.toolResponses.length).toBe(2);
  });

  it('defaults unknown categories to verbal_technical / verbal', async () => {
    const h = await connected();
    h.getCbs().onmessage({
      toolCall: {
        functionCalls: [
          {
            id: 'fc-2',
            name: 'handle_question',
            args: { question: 'What is your favorite color?', category: 'weird' },
          },
        ],
      },
    });
    expect(h.questions[0].category).toBe('verbal_technical');
    expect(h.questions[0].intent).toBe('verbal');
  });

  it('ignores empty questions and unrelated tool names', async () => {
    const h = await connected();
    h.getCbs().onmessage({
      toolCall: {
        functionCalls: [
          { id: 'a', name: 'handle_question', args: { question: '  ', category: 'behavioral' } },
          { id: 'b', name: 'other_tool', args: { question: 'hi', category: 'behavioral' } },
        ],
      },
    });
    expect(h.questions.length).toBe(0);
  });

  it('forwards input transcription as captions', async () => {
    const h = await connected();
    h.getCbs().onmessage({
      serverContent: { inputTranscription: { text: 'tell me about ' } },
    });
    expect(h.captions).toEqual([{ text: 'tell me about ' }]);
  });
});

describe('GeminiLiveRouter audio write path', () => {
  it('buffers audio while disconnected and replays it on open', async () => {
    // Delayed connect so the disconnected window is observable
    let resolveConnect: ((s: any) => void) | null = null;
    let cbs: any = null;
    const sentAudio: any[] = [];
    const session = {
      sendRealtimeInput: (i: any) => sentAudio.push(i),
      sendToolResponse: () => {},
      close: () => {},
    };
    const connectFn: LiveConnectFn = vi.fn((params: any) => {
      cbs = params.callbacks;
      return new Promise((res) => {
        resolveConnect = () => res(session);
      });
    }) as any;
    const h = makeHarness({ connectFn });
    const startP = h.router.start(); // connect pending
    const raw = Buffer.alloc(320); // 10ms @ 16kHz
    raw.writeInt16LE(1234, 0);
    h.router.write(raw, 16_000); // no session yet → buffered
    expect(sentAudio.length).toBe(0);
    cbs.onopen(); // connected, session still unassigned → flush deferred
    resolveConnect!(session);
    await startP; // session assigned → buffered audio replayed
    expect(sentAudio.length).toBe(1);
    expect(Buffer.from(sentAudio[0].audio.data, 'base64').readInt16LE(0)).toBe(1234);
    // Live audio flows directly from here
    h.router.write(raw, 16_000);
    expect(sentAudio.length).toBe(2);
  });

  it('replays audio spoken during a goAway reconnect gap', async () => {
    vi.useFakeTimers();
    const h = makeHarness();
    await h.router.start();
    h.getCbs().onopen();
    h.getCbs().onmessage({ goAway: {} }); // session dropped, reconnect pending
    const raw = Buffer.alloc(320);
    raw.writeInt16LE(-77, 0);
    h.router.write(raw, 16_000); // during the gap → buffered (and tee'd to the draining old session: this harness shares one fake session)
    expect(h.sentAudio.length).toBe(1);
    await vi.advanceTimersByTimeAsync(300); // reconnect fires
    h.getCbs().onopen(); // → flush
    expect(h.sentAudio.length).toBe(2);
    expect(Buffer.from(h.sentAudio[1].audio.data, 'base64').readInt16LE(0)).toBe(-77);
  });

  it('caps the gap buffer at 20s, dropping the oldest audio', async () => {
    const h = makeHarness();
    await h.router.start(); // connecting — everything buffers
    for (let i = 0; i < 25; i++) {
      const chunk = Buffer.alloc(16_000 * 2); // 1s of 16kHz PCM16
      chunk.writeInt16LE(i, 0); // tag each second
      h.router.write(chunk, 16_000);
    }
    h.getCbs().onopen(); // → flush what survived
    const total = h.sentAudio.reduce(
      (n: number, s: any) => n + Buffer.from(s.audio.data, 'base64').length,
      0
    );
    expect(total).toBe(16_000 * 2 * 20); // exactly 20s kept
    // seconds 0-4 were dropped — the first surviving chunk is tagged 5
    expect(Buffer.from(h.sentAudio[0].audio.data, 'base64').readInt16LE(0)).toBe(5);
  });

  it('resamples and forwards PCM as base64 16kHz once connected', async () => {
    const h = makeHarness();
    await h.router.start();
    h.getCbs().onopen();
    const samples = 480; // 10ms at 48kHz
    const raw = Buffer.alloc(samples * 2);
    for (let i = 0; i < samples; i++) raw.writeInt16LE(i % 100, i * 2);
    h.router.write(raw, 48_000);
    expect(h.sentAudio.length).toBe(1);
    const sent = h.sentAudio[0].audio;
    expect(sent.mimeType).toBe('audio/pcm;rate=16000');
    const decoded = Buffer.from(sent.data, 'base64');
    expect(decoded.length / 2).toBe(160); // 480 / 3
  });
});

describe('GeminiLiveRouter expired-resumption recovery', () => {
  /**
   * Observed in the wild after long uptime: ~1 reconnect/second forever, every
   * one closing with "BidiGenerateContent session expired", no questions
   * detected. The resumption handle had itself expired, so each reconnect
   * resumed a dead session — and because each attempt did briefly reach
   * 'connected', reconnectAttempts reset and the loop never escalated.
   */
  it('drops an expired resumption handle so the next connect starts fresh', async () => {
    const h = makeHarness();
    await h.router.start();
    h.getCbs().onopen();

    // Server issues a resumption handle, as it does in normal operation.
    h.getCbs().onmessage({ sessionResumptionUpdate: { resumable: true, newHandle: 'handle-1' } });

    // Session hard-expires.
    h.getCbs().onclose({ reason: 'BidiGenerateContent session expired' });
    await vi.waitFor(() => expect(h.connectCalls.length).toBe(2));

    // The reconnect must NOT carry the dead handle.
    const resumed = h.connectCalls[1]?.config?.sessionResumption;
    expect(resumed?.handle ?? null).toBe(null);
  });

  it('still resumes with the handle for an ordinary (non-expiry) drop', async () => {
    const h = makeHarness();
    await h.router.start();
    h.getCbs().onopen();
    h.getCbs().onmessage({ sessionResumptionUpdate: { resumable: true, newHandle: 'handle-1' } });

    // A transient network drop is exactly what resumption exists for.
    h.getCbs().onclose({ reason: 'connection reset' });
    await vi.waitFor(() => expect(h.connectCalls.length).toBe(2));

    expect(h.connectCalls[1]?.config?.sessionResumption?.handle).toBe('handle-1');
  });
});

describe('GeminiLiveRouter quota backoff', () => {
  /**
   * Live-only hour 2026-09-03 13:45–13:54 UTC on gemini-2.5-flash-native-audio-latest:
   * the 13:45 goAway reconnect was closed with code 1011 "You exceeded your current
   * quota"; the 300 ms quick retry resumed the ~10K-token session, was closed again,
   * and — each attempt briefly reaching connected — never escalated: 311 quota closes
   * in nine minutes (65–78/min at the peak) and four questions lost. One quota close
   * must become a growing pause and a fresh session, not a storm.
   */
  const QUOTA = 'You exceeded your current quota, please check your plan and billing details.';

  it('backs off 5 s on a quota close and reconnects without the resumption handle', async () => {
    vi.useFakeTimers();
    const h = makeHarness();
    await h.router.start();
    h.getCbs().onopen();
    h.getCbs().onmessage({ sessionResumptionUpdate: { resumable: true, newHandle: 'handle-1' } });
    h.getCbs().onclose({ code: 1011, reason: QUOTA });
    expect(h.statuses.at(-1)).toEqual({ state: 'reconnecting', reason: 'quota backoff' });

    await vi.advanceTimersByTimeAsync(2000); // inside the old quick-retry window
    expect(h.connectCalls.length).toBe(1);
    await vi.advanceTimersByTimeAsync(3001); // 5 s total
    expect(h.connectCalls.length).toBe(2);
    expect(h.connectCalls[1]?.config?.sessionResumption?.handle ?? null).toBe(null);
  });

  it('doubles the pause on consecutive quota closes and clears it once real messages flow', async () => {
    vi.useFakeTimers();
    const h = makeHarness();
    await h.router.start();
    h.getCbs().onopen();
    h.getCbs().onclose({ code: 1011, reason: QUOTA });
    await vi.advanceTimersByTimeAsync(5001);
    expect(h.connectCalls.length).toBe(2);

    // Second consecutive quota close: 10 s.
    h.getCbs().onopen();
    h.getCbs().onclose({ code: 1011, reason: QUOTA });
    await vi.advanceTimersByTimeAsync(9000);
    expect(h.connectCalls.length).toBe(2);
    await vi.advanceTimersByTimeAsync(1001);
    expect(h.connectCalls.length).toBe(3);

    // A session that does real work resets the backoff to 5 s.
    h.getCbs().onopen();
    h.getCbs().onmessage({ serverContent: { inputTranscription: { text: 'hello' } } });
    h.getCbs().onclose({ code: 1011, reason: QUOTA });
    await vi.advanceTimersByTimeAsync(5001);
    expect(h.connectCalls.length).toBe(4);
  });

  it('an ordinary close still quick-retries', async () => {
    vi.useFakeTimers();
    const h = makeHarness();
    await h.router.start();
    h.getCbs().onopen();
    h.getCbs().onclose({ code: 1000, reason: 'connection closed' });
    await vi.advanceTimersByTimeAsync(301);
    expect(h.connectCalls.length).toBe(2);
  });
});

describe('GeminiLiveRouter generation guard (DIAG Q1)', () => {
  function multiSessionHarness() {
    const sessions: Array<{ cbs: any; closed: number; sent: number }> = [];
    const connectFn: LiveConnectFn = vi.fn(async (params: any) => {
      const rec = { cbs: params.callbacks, closed: 0, sent: 0 };
      sessions.push(rec);
      return { sendRealtimeInput: () => { rec.sent++; }, sendToolResponse: () => {}, close: () => { rec.closed++; rec.cbs.onclose({ reason: 'connection closed', code: 1000 }); } } as LiveSessionLike;
    }) as any;
    const router = new GeminiLiveRouter(() => 'k', connectFn);
    return { router, sessions, connectFn };
  }

  it('a goAway gives exactly one reconnect, not two', async () => {
    vi.useFakeTimers();
    const h = multiSessionHarness();
    await h.router.start();
    h.sessions[0].cbs.onopen();
    h.sessions[0].cbs.onmessage({ goAway: { timeLeft: '10s' } });   // closes s0 -> its onclose must be stale
    await vi.advanceTimersByTimeAsync(5000);
    expect(h.connectFn).toHaveBeenCalledTimes(2);                   // start + ONE reconnect
  });

  it("a stale session's onclose schedules no reconnect and leaves the live session in place", async () => {
    vi.useFakeTimers();
    const h = multiSessionHarness();
    await h.router.start();
    h.sessions[0].cbs.onmessage({ goAway: {} });
    await vi.advanceTimersByTimeAsync(1000);
    h.sessions[1].cbs.onopen();
    h.sessions[0].cbs.onclose({ reason: 'The operation was aborted.', code: 1006 }); // the orphan dies later
    await vi.advanceTimersByTimeAsync(20000);
    expect(h.connectFn).toHaveBeenCalledTimes(2);
    expect(h.router.getState()).toBe('connected');
    h.router.write(Buffer.alloc(320), 16000);
    expect(h.sessions[1].sent).toBe(1);                              // audio still reaches the live session
  });

  // regression pin of the `stopping` path only: passes without the generation terms; S1/S2 below isolate those
  it('a late session from a stale connect is closed, never adopted', async () => {
    let resolveFirst: (s: LiveSessionLike) => void = () => {};
    const late = { sendRealtimeInput: vi.fn(), sendToolResponse: vi.fn(), close: vi.fn() };
    const connectFn: LiveConnectFn = vi.fn()
      .mockImplementationOnce(() => new Promise<LiveSessionLike>((r) => { resolveFirst = r; }))
      .mockImplementation(async () => ({ sendRealtimeInput: vi.fn(), sendToolResponse: vi.fn(), close: vi.fn() })) as any;
    const router = new GeminiLiveRouter(() => 'k', connectFn);
    const p = router.start();
    router.stop();                    // generation moves on
    resolveFirst(late as any); await p;
    expect(late.close).toHaveBeenCalledTimes(1);
  });

  // regression pin of the `stopping` path only: passes without the generation terms; S1/S2 below isolate those
  it('stop makes late callbacks stale (Review Focus 5)', async () => {
    vi.useFakeTimers();
    const h = multiSessionHarness();
    await h.router.start();
    const cbs = h.sessions[0].cbs;
    h.router.stop();
    cbs.onclose({ reason: 'x', code: 1006 });
    await vi.advanceTimersByTimeAsync(20000);
    expect(h.connectFn).toHaveBeenCalledTimes(1);
  });

  it('logs the close code', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const h = multiSessionHarness();
    await h.router.start();
    h.sessions[0].cbs.onclose({ reason: 'boom', code: 1011 });
    expect(log.mock.calls.map((c) => String(c[0])).some((l) => /^\[LiveRouter\] close gen=1 code=1011 reason=boom stale=no$/.test(l))).toBe(true);
    log.mockRestore();
  });

  it('takes the model from its constructor', async () => {
    const calls: any[] = [];
    const r = new GeminiLiveRouter(() => 'k', (async (p: any) => { calls.push(p); return { sendRealtimeInput() {}, sendToolResponse() {}, close() {} }; }) as any, 'gemini-2.5-flash-native-audio-latest');
    await r.start();
    expect(calls[0].model).toBe('gemini-2.5-flash-native-audio-latest');
    expect(r.getModel()).toBe('gemini-2.5-flash-native-audio-latest');
  });

  const mk = () => ({ sendRealtimeInput: vi.fn(), sendToolResponse: vi.fn(), close: vi.fn() });

  it('S1 a connect that resolves after a newer connect started is closed, not adopted (no stop involved)', async () => {
    vi.useFakeTimers();
    let resolveFirst: (s: LiveSessionLike) => void = () => {};
    let firstCbs: any;
    const B = mk(); const A = mk();
    const connectFn: LiveConnectFn = vi.fn()
      .mockImplementationOnce((p: any) => { firstCbs = p.callbacks; return new Promise<LiveSessionLike>((r) => { resolveFirst = r; }); })
      .mockImplementation(async (p: any) => { setTimeout(() => p.callbacks.onopen(), 0); return B as any; }) as any;
    const router = new GeminiLiveRouter(() => 'k', connectFn);
    const p = router.start();
    firstCbs.onclose({ reason: 'setup failed', code: 1011 });
    await vi.advanceTimersByTimeAsync(400);
    expect(connectFn).toHaveBeenCalledTimes(2);
    resolveFirst(A as any); await p;
    expect(A.close).toHaveBeenCalledTimes(1);
    router.write(Buffer.alloc(320), 16000);
    expect(B.sendRealtimeInput).toHaveBeenCalled();
    expect(A.sendRealtimeInput).not.toHaveBeenCalled();
  });

  it('S2 after stop, a late onopen and a late toolCall do nothing', async () => {
    let cbs: any;
    const connectFn: LiveConnectFn = vi.fn(async (p: any) => { cbs = p.callbacks; return mk() as any; }) as any;
    const router = new GeminiLiveRouter(() => 'k', connectFn);
    await router.start();
    cbs.onopen();
    router.stop();
    const q = vi.fn(); router.on('question', q);
    cbs.onopen();
    cbs.onmessage({ toolCall: { functionCalls: [{ id: '1', name: 'handle_question', args: { question: 'How does a hash map handle collisions?', category: 'verbal_technical' } }] } });
    expect(router.getState()).toBe('stopped');
    expect(q).not.toHaveBeenCalled();
  });

  it('S4 our own close of the drained session at its end logs stale=yes and touches nothing', async () => {
    vi.useFakeTimers();
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    let cbs: any[] = [];
    const connectFn: LiveConnectFn = vi.fn(async (p: any) => { const i = cbs.length; cbs.push(p.callbacks); return { ...mk(), close: () => cbs[i].onclose({ reason: 'connection closed', code: 1000 }) } as any; }) as any;
    const router = new GeminiLiveRouter(() => 'k', connectFn);
    await router.start();
    cbs[0].onopen();
    cbs[0].onmessage({ goAway: {} });
    await vi.advanceTimersByTimeAsync(15_000);
    const lines = log.mock.calls.map((c) => String(c[0]));
    log.mockRestore();
    expect(lines.some((l) => /^\[LiveRouter\] close gen=1 code=1000 reason=connection closed stale=yes$/.test(l))).toBe(true);
  });

  it('S3a second scheduleReconnect while one is pending adds no connect', async () => {
    vi.useFakeTimers();
    const connectFn: LiveConnectFn = vi.fn(async () => mk() as any) as any;
    const router = new GeminiLiveRouter(() => 'k', connectFn);
    await router.start();
    (router as any).scheduleReconnect('a'); (router as any).scheduleReconnect('b');
    await vi.advanceTimersByTimeAsync(5000);
    expect(connectFn).toHaveBeenCalledTimes(2);
  });
});


describe('parseTimeLeftMs', () => {
  it('reads a protobuf Duration in seconds, anything else is null', () => {
    expect(parseTimeLeftMs('5s')).toBe(5000);
    expect(parseTimeLeftMs('0.5s')).toBe(500);
    expect(parseTimeLeftMs('')).toBeNull();
    expect(parseTimeLeftMs('abc')).toBeNull();
    expect(parseTimeLeftMs('5')).toBeNull();
    expect(parseTimeLeftMs(undefined)).toBeNull();
  });
});

describe('GeminiLiveRouter goAway drain', () => {
  interface Rec { cbs: any; closed: number; sent: number; acks: any[]; }
  /** Sessions whose close() calls onclose synchronously (as the existing generation harness does). */
  function drainHarness(opts?: { connect?: (n: number, params: any) => Promise<void> | void }) {
    const sessions: Rec[] = [];
    const connectFn: LiveConnectFn = vi.fn(async (params: any) => {
      const rec: Rec = { cbs: params.callbacks, closed: 0, sent: 0, acks: [] };
      sessions.push(rec);
      await opts?.connect?.(sessions.length, params);
      return {
        sendRealtimeInput: () => { rec.sent++; },
        sendToolResponse: (p: any) => { rec.acks.push(p); },
        close: () => { rec.closed++; rec.cbs.onclose({ reason: 'connection closed', code: 1000 }); },
      } as LiveSessionLike;
    }) as any;
    const router = new GeminiLiveRouter(() => 'k', connectFn);
    const questions: any[] = [];
    const captions: any[] = [];
    router.on('question', (q) => questions.push(q));
    router.on('caption', (c) => captions.push(c));
    return { router, sessions, connectFn, questions, captions };
  }
  const toolCall = (q: string, id = 'fc') => ({
    toolCall: { functionCalls: [{ id, name: 'handle_question', args: { question: q, category: 'verbal_technical' } }] },
  });
  const Q = 'How does a hash map handle collisions?';
  let logSpy: ReturnType<typeof vi.spyOn>;
  const lines = () => logSpy.mock.calls.map((c) => String(c[0]));
  const setup = () => { logSpy = vi.spyOn(console, 'log').mockImplementation(() => {}); vi.spyOn(console, 'warn').mockImplementation(() => {}); };
  afterEach(() => { vi.restoreAllMocks(); });

  async function drainStarted(timeLeft: string | null = '5s') {
    vi.useFakeTimers();
    setup();
    const h = drainHarness();
    await h.router.start();
    h.sessions[0].cbs.onopen();
    h.sessions[0].cbs.onmessage({ goAway: timeLeft === null ? {} : { timeLeft } });
    return h;
  }

  it('a question the old session reports after goAway is emitted once and acked on the OLD session', async () => {
    const h = await drainStarted();
    h.sessions[0].cbs.onmessage(toolCall(Q));
    expect(h.questions.length).toBe(1);
    expect(h.questions[0].question).toBe(Q);
    expect(h.sessions[0].acks.length).toBe(1);
    expect(h.sessions[0].closed).toBe(0);
  });

  it('a drain question is tagged src=drain, a normal one is not', async () => {
    const h = await drainStarted();
    h.sessions[0].cbs.onmessage(toolCall(Q));
    await vi.advanceTimersByTimeAsync(300);
    h.sessions[1].cbs.onopen();
    h.sessions[1].cbs.onmessage(toolCall('Explain eventual consistency to a junior engineer.'));
    expect(h.questions[0].src).toBe('drain');
    expect(h.questions[1].src).toBeUndefined();
  });

  it('the same question from both sessions is emitted once, each acked on its own session', async () => {
    const h = await drainStarted();
    await vi.advanceTimersByTimeAsync(300);
    h.sessions[1].cbs.onopen();
    h.sessions[0].cbs.onmessage(toolCall(Q, 'a'));
    h.sessions[1].cbs.onmessage(toolCall(Q, 'b'));
    expect(h.questions.length).toBe(1);
    expect(h.sessions[0].acks.length).toBe(1);
    expect(h.sessions[1].acks.length).toBe(1);
  });

  it('the drain ends at timeLeft: one close, one end line, the reconnect untouched', async () => {
    const h = await drainStarted('5s');
    await vi.advanceTimersByTimeAsync(4999);
    expect(h.sessions[0].closed).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(h.sessions[0].closed).toBe(1);
    expect(h.connectFn).toHaveBeenCalledTimes(2);
    const ends = lines().filter((l) => l.startsWith('[LiveRouter] drain end'));
    expect(ends.length).toBe(1);
    expect(ends[0]).toMatch(/^\[LiveRouter\] drain end gen=1 reason=timeLeft after=5000ms reports=0$/);
  });

  it('the drain is capped at 30 s; a shorter timeLeft is honoured', async () => {
    const a = await drainStarted('60s');
    await vi.advanceTimersByTimeAsync(29_999);
    expect(a.sessions[0].closed).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(a.sessions[0].closed).toBe(1);
    expect(lines().some((l) => /drain end gen=1 reason=cap after=30000ms/.test(l))).toBe(true);
    vi.restoreAllMocks();
    const b = await drainStarted('12s');
    await vi.advanceTimersByTimeAsync(11_999);
    expect(b.sessions[0].closed).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(b.sessions[0].closed).toBe(1);
  });

  it('without timeLeft the drain ends at 15 s', async () => {
    const h = await drainStarted(null);
    await vi.advanceTimersByTimeAsync(14_999);
    expect(h.sessions[0].closed).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(h.sessions[0].closed).toBe(1);
  });

  it('the log line for goAway names the real timeLeft and whether a drain started', async () => {
    await drainStarted('50s');
    expect(lines().some((l) => /^\[LiveRouter\] goAway gen=1 timeLeft=50s drain=on/.test(l))).toBe(true);
  });

  it('the old session closing by itself (before the new one opens) ends the drain and schedules no reconnect', async () => {
    const h = await drainStarted();
    h.sessions[0].cbs.onclose({ reason: 'The operation was aborted.', code: 1006 });
    await vi.advanceTimersByTimeAsync(300);
    h.sessions[1].cbs.onopen();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(h.connectFn).toHaveBeenCalledTimes(2);
    expect(h.router.getState()).toBe('connected');
    expect(h.sessions[0].closed).toBe(0);                 // the server closed it, so we do not close again
    expect(lines().some((l) => /close gen=1 code=1006 reason=The operation was aborted\. stale=drain$/.test(l))).toBe(true);
    expect(lines().filter((l) => l.startsWith('[LiveRouter] drain end')).length).toBe(1);
  });

  it('the old session closing by itself (after the new one opens) leaves the new one connected', async () => {
    const h = await drainStarted();
    await vi.advanceTimersByTimeAsync(300);
    h.sessions[1].cbs.onopen();
    h.sessions[0].cbs.onclose({ reason: 'connection closed', code: 1000 });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(h.connectFn).toHaveBeenCalledTimes(2);
    expect(h.router.getState()).toBe('connected');
    h.router.write(Buffer.alloc(320), 16000);
    expect(h.sessions[1].sent).toBe(1);
    expect(lines().some((l) => /stale=drain$/.test(l))).toBe(true);
  });

  it('audio is tee\'d to the draining session and replayed to the new one; nothing after the drain ends', async () => {
    const h = await drainStarted('5s');
    h.router.write(Buffer.alloc(320), 16000);              // new session not assigned yet: buffered
    expect(h.sessions[0].sent).toBe(1);
    await vi.advanceTimersByTimeAsync(300);
    h.sessions[1].cbs.onopen();
    expect(h.sessions[1].sent).toBe(1);                    // replayed from the gap buffer
    await vi.advanceTimersByTimeAsync(5000);               // drain ends
    h.router.write(Buffer.alloc(320), 16000);
    expect(h.sessions[0].sent).toBe(1);
    expect(h.sessions[1].sent).toBe(2);
  });

  it('the tee stops after the old session\'s first report', async () => {
    const h = await drainStarted('30s');
    h.router.write(Buffer.alloc(320), 16000);
    h.sessions[0].cbs.onmessage(toolCall(Q));
    h.router.write(Buffer.alloc(320), 16000);
    expect(h.sessions[0].sent).toBe(1);
    h.sessions[0].cbs.onmessage(toolCall('Explain eventual consistency to a junior engineer.'));   // still listened to
    expect(h.questions.length).toBe(2);
  });

  it('a dropped fragment report from the old session does not stop the tee; the next real question is emitted (SF1)', async () => {
    const h = await drainStarted('30s');
    h.router.write(Buffer.alloc(320), 16000);
    expect(h.sessions[0].sent).toBe(1);
    h.sessions[0].cbs.onmessage(toolCall('um okay so'));
    expect(h.questions.length).toBe(0);
    h.router.write(Buffer.alloc(320), 16000);
    expect(h.sessions[0].sent).toBe(2);                   // still tee'd
    h.sessions[0].cbs.onmessage(toolCall(Q));
    expect(h.questions.length).toBe(1);
    h.router.write(Buffer.alloc(320), 16000);
    expect(h.sessions[0].sent).toBe(2);                   // stopped once a question was emitted
  });

  it('the tee stops 10 s into the drain while the listener stays until the drain ends', async () => {
    const h = await drainStarted('30s');
    await vi.advanceTimersByTimeAsync(9_999);
    h.router.write(Buffer.alloc(320), 16000);
    expect(h.sessions[0].sent).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    h.router.write(Buffer.alloc(320), 16000);
    expect(h.sessions[0].sent).toBe(1);
    h.sessions[0].cbs.onmessage(toolCall(Q));
    expect(h.questions.length).toBe(1);
  });

  it('drain captions and a drain goAway are ignored', async () => {
    const h = await drainStarted();
    h.sessions[0].cbs.onmessage({ serverContent: { inputTranscription: { text: 'hello there' } } });
    expect(h.captions.length).toBe(0);
    h.sessions[0].cbs.onmessage({ goAway: { timeLeft: '5s' } });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(h.connectFn).toHaveBeenCalledTimes(2);
  });

  it('stop() ends the drain: the old session is closed and a late report emits nothing', async () => {
    const h = await drainStarted();
    h.router.stop();
    expect(h.sessions[0].closed).toBe(1);
    h.sessions[0].cbs.onmessage(toolCall(Q));
    expect(h.questions.length).toBe(0);
    expect(lines().some((l) => /drain end gen=1 reason=stop/.test(l))).toBe(true);
  });

  it('a goAway on the new session while the old one still drains ends the old one (superseded)', async () => {
    const h = await drainStarted('30s');
    await vi.advanceTimersByTimeAsync(300);
    h.sessions[1].cbs.onopen();
    h.sessions[1].cbs.onmessage({ goAway: { timeLeft: '30s' } });
    expect(h.sessions[0].closed).toBe(1);
    expect(lines().some((l) => /drain end gen=1 reason=superseded/.test(l))).toBe(true);
    await vi.advanceTimersByTimeAsync(300);
    expect(h.connectFn).toHaveBeenCalledTimes(3);
    h.sessions[0].cbs.onmessage(toolCall(Q));              // the ended drain is dead
    expect(h.questions.length).toBe(0);
  });

  it('a throwing tee ends the drain and the audio is still buffered for the new session', async () => {
    vi.useFakeTimers();
    setup();
    const sessions: Rec[] = [];
    const connectFn: LiveConnectFn = vi.fn(async (params: any) => {
      const rec: Rec = { cbs: params.callbacks, closed: 0, sent: 0, acks: [] };
      const first = sessions.length === 0;
      sessions.push(rec);
      return {
        sendRealtimeInput: () => { if (first && drainOn) throw new Error('socket gone'); rec.sent++; },
        sendToolResponse: () => {},
        close: () => { rec.closed++; rec.cbs.onclose({ reason: 'connection closed', code: 1000 }); },
      } as LiveSessionLike;
    }) as any;
    let drainOn = false;
    const router = new GeminiLiveRouter(() => 'k', connectFn);
    await router.start();
    sessions[0].cbs.onopen();
    sessions[0].cbs.onmessage({ goAway: { timeLeft: '30s' } });
    drainOn = true;
    router.write(Buffer.alloc(320), 16000);
    expect(lines().some((l) => /drain end gen=1 reason=send-failed/.test(l))).toBe(true);
    await vi.advanceTimersByTimeAsync(300);
    sessions[1].cbs.onopen();
    expect(sessions[1].sent).toBe(1);                      // the gap buffer still got the chunk
  });

  // S3: the four state tests
  it('a reconnect that fails during the drain leaves the drain listening', async () => {
    vi.useFakeTimers();
    setup();
    const h = drainHarness({ connect: (n) => { if (n === 2) throw new Error('boom'); } });
    await h.router.start();
    h.sessions[0].cbs.onopen();
    h.sessions[0].cbs.onmessage({ goAway: { timeLeft: '30s' } });
    await vi.advanceTimersByTimeAsync(300);                // connect #2 throws -> handleClose -> next attempt scheduled
    h.sessions[0].cbs.onmessage(toolCall(Q));
    expect(h.questions.length).toBe(1);
    expect(h.sessions[0].closed).toBe(0);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(h.sessions[0].closed).toBe(1);                  // the drain ended on its own timer
    expect((h.connectFn as any).mock.calls.length).toBeGreaterThanOrEqual(3);   // reconnect attempts went on as before
  });

  it('a quota close of the new session during the drain does not end the drain', async () => {
    const h = await drainStarted('30s');
    await vi.advanceTimersByTimeAsync(300);
    h.sessions[1].cbs.onopen();
    h.sessions[1].cbs.onclose({ reason: 'You exceeded your current quota', code: 1011 });
    h.sessions[0].cbs.onmessage(toolCall(Q));
    expect(h.questions.length).toBe(1);
    expect(h.sessions[0].closed).toBe(0);
  });

  it('a goAway that arrives before the new session is assigned starts no drain', async () => {
    vi.useFakeTimers();
    setup();
    const h = drainHarness({ connect: (n, params) => { if (n === 1) { params.callbacks.onopen(); params.callbacks.onmessage({ goAway: { timeLeft: '5s' } }); } } });
    await h.router.start();
    expect(lines().some((l) => /^\[LiveRouter\] goAway gen=1 timeLeft=5s drain=off/.test(l))).toBe(true);
    await vi.advanceTimersByTimeAsync(300);
    expect(h.connectFn).toHaveBeenCalledTimes(2);
    expect(lines().some((l) => l.startsWith('[LiveRouter] drain end'))).toBe(false);
  });

  it('a goAway before the new session is assigned still supersedes the existing drain', async () => {
    vi.useFakeTimers();
    setup();
    const h = drainHarness({ connect: (n, params) => { if (n === 2) { params.callbacks.onopen(); params.callbacks.onmessage({ goAway: { timeLeft: '5s' } }); } } });
    await h.router.start();
    h.sessions[0].cbs.onopen();
    h.sessions[0].cbs.onmessage({ goAway: { timeLeft: '30s' } });
    await vi.advanceTimersByTimeAsync(300);
    expect(h.sessions[0].closed).toBe(1);
    expect(lines().some((l) => /drain end gen=1 reason=superseded/.test(l))).toBe(true);
  });
});


describe('GeminiLiveRouter stuck-Live watchdog', () => {
  interface Rec { cbs: any; config: any; closed: number; }
  function wdHarness() {
    const sessions: Rec[] = [];
    const connectFn: LiveConnectFn = vi.fn(async (params: any) => {
      const rec: Rec = { cbs: params.callbacks, config: params.config, closed: 0 };
      sessions.push(rec);
      return {
        sendRealtimeInput: () => {},
        sendToolResponse: () => {},
        close: () => { rec.closed++; rec.cbs.onclose({ reason: 'connection closed', code: 1000 }); },
      } as LiveSessionLike;
    }) as any;
    const router = new GeminiLiveRouter(() => 'k', connectFn);
    const questions: any[] = [];
    router.on('question', (q) => questions.push(q));
    return { router, sessions, connectFn, questions };
  }
  const toolCall = (q: string) => ({
    toolCall: { functionCalls: [{ id: 'fc', name: 'handle_question', args: { question: q, category: 'verbal_technical' } }] },
  });
  const Q = 'How does a hash map handle collisions?';
  let logSpy: ReturnType<typeof vi.spyOn>;
  const lines = () => logSpy.mock.calls.map((c) => String(c[0]));
  const GRACE = 6_000;
  async function connected() {
    vi.useFakeTimers();
    logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const h = wdHarness();
    await h.router.start();
    h.sessions[0].cbs.onopen();
    return h;
  }
  afterEach(() => { vi.restoreAllMocks(); });

  it('two detector-only questions with no Live report reconnect fresh, once, without the stored handle', async () => {
    const h = await connected();
    h.sessions[0].cbs.onmessage({ sessionResumptionUpdate: { resumable: true, newHandle: 'handle-secret-1' } });
    h.router.noteDetectorOnlyQuestion();
    await vi.advanceTimersByTimeAsync(20_000);
    h.router.noteDetectorOnlyQuestion();
    await vi.advanceTimersByTimeAsync(GRACE - 1);
    expect(h.sessions[0].closed).toBe(0);                 // the second question is not counted until its grace ends
    await vi.advanceTimersByTimeAsync(1);
    expect(h.sessions[0].closed).toBe(1);
    await vi.advanceTimersByTimeAsync(300);
    expect(h.connectFn).toHaveBeenCalledTimes(2);
    expect(h.sessions[1].config.sessionResumption).toEqual({});
    expect(lines().some((l) => /^\[LiveRouter\] watchdog: reconnecting fresh \(2 detector-only questions/.test(l))).toBe(true);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(h.connectFn).toHaveBeenCalledTimes(2);          // once
  });

  it('a question whose Live report lands inside the grace window is not counted (Live reports 1.4-2.6 s after the dispatch)', async () => {
    const h = await connected();
    h.router.noteDetectorOnlyQuestion();
    h.router.noteDetectorOnlyQuestion();
    await vi.advanceTimersByTimeAsync(2_000);
    h.sessions[0].cbs.onmessage(toolCall(Q));
    await vi.advanceTimersByTimeAsync(30_000);
    expect(h.sessions[0].closed).toBe(0);
    expect(h.connectFn).toHaveBeenCalledTimes(1);
  });

  it('a Live tool call between two counted misses resets the count', async () => {
    const h = await connected();
    h.router.noteDetectorOnlyQuestion();
    await vi.advanceTimersByTimeAsync(GRACE);             // miss 1 counted
    h.sessions[0].cbs.onmessage(toolCall(Q));
    h.router.noteDetectorOnlyQuestion();
    await vi.advanceTimersByTimeAsync(GRACE);             // miss 1 again, not 2
    expect(h.sessions[0].closed).toBe(0);
  });

  it('a fragment tool call (filtered, not emitted) also resets', async () => {
    const h = await connected();
    h.router.noteDetectorOnlyQuestion();
    await vi.advanceTimersByTimeAsync(GRACE);
    h.sessions[0].cbs.onmessage(toolCall('What is?'));
    expect(h.questions.length).toBe(0);
    h.router.noteDetectorOnlyQuestion();
    await vi.advanceTimersByTimeAsync(GRACE);
    expect(h.sessions[0].closed).toBe(0);
  });

  it('rate limit: a second fire inside 120 s is suppressed and logged, one after it fires', async () => {
    const h = await connected();
    h.router.noteDetectorOnlyQuestion();
    h.router.noteDetectorOnlyQuestion();
    await vi.advanceTimersByTimeAsync(GRACE);             // fire at T
    await vi.advanceTimersByTimeAsync(300);
    h.sessions[1].cbs.onopen();
    h.router.noteDetectorOnlyQuestion();
    h.router.noteDetectorOnlyQuestion();
    await vi.advanceTimersByTimeAsync(GRACE);
    expect(h.connectFn).toHaveBeenCalledTimes(2);
    expect(lines().some((l) => /^\[LiveRouter\] watchdog: suppressed \(rate limit, last fire \d+ms ago\)$/.test(l))).toBe(true);
    await vi.advanceTimersByTimeAsync(120_000 - 2 * GRACE - 300);   // now T + 120 s - GRACE
    h.router.noteDetectorOnlyQuestion();
    await vi.advanceTimersByTimeAsync(GRACE);             // confirm at T + 120 s
    await vi.advanceTimersByTimeAsync(300);
    expect(h.connectFn).toHaveBeenCalledTimes(3);
  });

  it('is not counted before the first connect, nor in the goAway gap, nor when the gap opens inside the grace window', async () => {
    vi.useFakeTimers();
    logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const h = wdHarness();
    h.router.noteDetectorOnlyQuestion();                  // idle
    await h.router.start();
    h.router.noteDetectorOnlyQuestion();
    h.router.noteDetectorOnlyQuestion();                  // connecting, session just assigned but not open: state is connecting
    h.sessions[0].cbs.onopen();
    h.router.noteDetectorOnlyQuestion();
    h.router.noteDetectorOnlyQuestion();                  // connected: pending
    h.sessions[0].cbs.onmessage({ goAway: { timeLeft: '30s' } });   // the gap opens inside the grace window
    await vi.advanceTimersByTimeAsync(GRACE);
    h.router.noteDetectorOnlyQuestion();                  // in the gap: session null
    await vi.advanceTimersByTimeAsync(GRACE);
    expect((h.connectFn as any).mock.calls.length).toBe(2);        // only the goAway reconnect
    expect(lines().filter((l) => /watchdog: detector-only question .* counted=no reason=/.test(l)).length).toBeGreaterThanOrEqual(5);
    expect(lines().some((l) => /counted=yes/.test(l))).toBe(false);
  });

  it('a question the old session claims during a drain is not counted as a watchdog miss (N1)', async () => {
    const h = await connected();
    h.sessions[0].cbs.onmessage({ goAway: { timeLeft: '30s' } });
    await vi.advanceTimersByTimeAsync(300);
    h.sessions[1].cbs.onopen();
    h.router.noteDetectorOnlyQuestion();
    await vi.advanceTimersByTimeAsync(1_000);
    h.sessions[0].cbs.onmessage(toolCall(Q));             // the old session claims it
    expect(h.questions.length).toBe(1);
    await vi.advanceTimersByTimeAsync(GRACE);
    h.router.noteDetectorOnlyQuestion();                  // one real miss afterwards
    await vi.advanceTimersByTimeAsync(GRACE);
    expect(h.sessions[1].closed).toBe(0);                 // 1 miss, not 2
  });

  it('drain reports do not reset the count of misses already confirmed', async () => {
    const h = await connected();
    h.sessions[0].cbs.onmessage({ goAway: { timeLeft: '30s' } });
    await vi.advanceTimersByTimeAsync(300);
    h.sessions[1].cbs.onopen();
    h.router.noteDetectorOnlyQuestion();
    await vi.advanceTimersByTimeAsync(GRACE);             // confirmed: count 1
    h.sessions[0].cbs.onmessage(toolCall(Q));
    h.router.noteDetectorOnlyQuestion();
    await vi.advanceTimersByTimeAsync(GRACE);
    expect(h.sessions[1].closed).toBe(1);
  });

  it('a watchdog fire during a drain closes the new session, reconnects, and the drain keeps listening', async () => {
    const h = await connected();
    h.sessions[0].cbs.onmessage({ goAway: { timeLeft: '30s' } });
    await vi.advanceTimersByTimeAsync(300);
    h.sessions[1].cbs.onopen();
    h.router.noteDetectorOnlyQuestion();
    h.router.noteDetectorOnlyQuestion();
    await vi.advanceTimersByTimeAsync(GRACE);
    expect(h.sessions[1].closed).toBe(1);
    await vi.advanceTimersByTimeAsync(300);
    expect(h.connectFn).toHaveBeenCalledTimes(3);
    expect(h.sessions[0].closed).toBe(0);
    h.sessions[0].cbs.onmessage(toolCall(Q));
    expect(h.questions.length).toBe(1);
  });

  it('turnComplete and resumable transitions are logged on change, the handle never', async () => {
    const h = await connected();
    h.sessions[0].cbs.onmessage({ serverContent: { turnComplete: true } });
    h.sessions[0].cbs.onmessage({ sessionResumptionUpdate: { resumable: true, newHandle: 'handle-secret-1' } });
    h.sessions[0].cbs.onmessage({ sessionResumptionUpdate: { resumable: true, newHandle: 'handle-secret-2' } });
    h.sessions[0].cbs.onmessage({ sessionResumptionUpdate: { resumable: false } });
    expect(lines().filter((l) => /^\[LiveRouter\] turnComplete gen=1$/.test(l)).length).toBe(1);
    expect(lines().filter((l) => /^\[LiveRouter\] resumable=true gen=1$/.test(l)).length).toBe(1);
    expect(lines().filter((l) => /^\[LiveRouter\] resumable=false gen=1$/.test(l)).length).toBe(1);
    expect(lines().some((l) => /handle-secret/.test(l))).toBe(false);
  });

  it('the goAway line carries resumable and the time since the last turnComplete', async () => {
    const h = await connected();
    h.sessions[0].cbs.onmessage({ sessionResumptionUpdate: { resumable: false } });
    h.sessions[0].cbs.onmessage({ serverContent: { turnComplete: true } });
    await vi.advanceTimersByTimeAsync(2_000);
    h.sessions[0].cbs.onmessage({ goAway: { timeLeft: '50s' } });
    expect(lines().some((l) => /^\[LiveRouter\] goAway gen=1 timeLeft=50s drain=on resumable=false sinceTurnComplete=2000ms$/.test(l))).toBe(true);
  });

  it('stop() resets: pending questions and the count are gone', async () => {
    const h = await connected();
    h.router.noteDetectorOnlyQuestion();
    h.router.noteDetectorOnlyQuestion();
    h.router.stop();
    await vi.advanceTimersByTimeAsync(GRACE * 2);
    h.router.noteDetectorOnlyQuestion();
    await vi.advanceTimersByTimeAsync(GRACE * 2);
    expect(h.connectFn).toHaveBeenCalledTimes(1);
    expect(h.sessions[0].closed).toBe(1);                  // only stop()'s own close
  });

  it('stop() then start() counts from zero', async () => {
    const h = await connected();
    h.router.noteDetectorOnlyQuestion();
    await vi.advanceTimersByTimeAsync(GRACE);              // miss 1 counted
    h.router.stop();
    await h.router.start();
    h.sessions[1].cbs.onopen();
    h.router.noteDetectorOnlyQuestion();
    await vi.advanceTimersByTimeAsync(GRACE);              // miss 1 of the new run, not 2
    expect(h.sessions[1].closed).toBe(0);
  });
});
