import { EventEmitter } from 'events';
import { drillOutFired } from '../services/drillOut';

/**
 * GeminiLiveRouter — optional "Live Mode" pipeline (ear + router, never the mouth).
 *
 * Holds a Gemini Live API WebSocket session (gemini-3.1-flash-live-preview) that
 * continuously hears the interviewer channel (same system-audio PCM the STT
 * pipeline receives). The live model NEVER answers: a silent-listener system
 * prompt restricts it to firing the handle_question(question, category) tool
 * when it hears the interviewer ask something. The category maps 1:1 onto the
 * existing chip intents, and main feeds the question straight into
 * IntelligenceManager.runWhatShouldISay — so answers come from the same models
 * as always (Gemma 4 31B for coding, Flash for verbal/behavioral), with all the
 * prompt/warmth/retry work intact.
 *
 * Why not let the live model answer? Empirically (2026-07-24 smoke test): every
 * live-capable model on the Developer API is AUDIO-output-only — TEXT modality
 * is rejected. Text for the overlay would have to ride the output transcription
 * at speech pace, ~7s/turn, with thought-summary noise. Routing to the existing
 * warmed REST streaming models is both faster and consistent.
 *
 * Failure policy: HARD-FAIL VISIBLE (user's explicit choice) + meeting-length
 * self-healing. After QUICK_RECONNECT_ATTEMPTS consecutive failures the router
 * emits {state:'failed', reason} (red chip) — never a silent fallback — but
 * keeps retrying every SLOW_RETRY_INTERVAL_MS for as long as the meeting runs,
 * resurrecting to 'connected' when the API/network recovers. The whisper →
 * detector → chip chain keeps running underneath regardless, so the app still
 * works; the UI just shows Live as down while it is.
 *
 * Session limits: the Live API caps audio-only sessions at 15 min (lifted by
 * contextWindowCompression) and single connections at ~10 min. The server
 * sends `goAway` before dropping; we reconnect with the session-resumption
 * handle so context carries over. Audio that arrives while disconnected is
 * ring-buffered (20s) and replayed on reconnect, so questions spoken during a
 * reconnect gap are still heard. Context loss on a failed resume is harmless
 * here: each question routes independently, so the listener needs no history.
 */

export type LiveRouterState =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'failed'
  | 'stopped';

export type LiveCategory = 'behavioral' | 'verbal_technical' | 'coding_heavy';
export type ChipIntent = 'verbal' | 'coding' | 'behavioral';

export interface LiveQuestionEvent {
  question: string;
  category: LiveCategory;
  intent: ChipIntent;
  /** Set when a contentless short follow-up ("Why that one?") was kept because an answer was recent. */
  followUp?: true;
  /** Set when the question came from a session that is draining after a goAway, so doubles can be attributed. */
  src?: 'drain';
}

export interface LiveStatusEvent {
  state: LiveRouterState;
  reason?: string;
}

export const LIVE_ROUTER_MODEL =
  process.env.NATIVELY_LIVE_MODEL || 'gemini-3.1-flash-live-preview';

/**
 * Validated live (2026-07-24): 4/4 turns routed correctly, toolCall in
 * 139-498ms, non-questions correctly ignored. Wording changes here should be
 * re-verified against the real model (scratchpad live-route-test.mjs).
 */
export const LIVE_LISTENER_PROMPT = `You are a silent meeting listener embedded in an interview-assistant app. You NEVER speak or answer out loud.
Your ONLY job: when the interviewer asks the candidate a question (or gives a task), call handle_question with:
- question: the question as asked, cleaned up. When it depends on what the interviewer said just before it — a scenario, numbers, constraints, a system being described — include those sentences too, so the question stands on its own; otherwise one clear sentence. Do not call the tool while the interviewer is still setting up a scenario: wait for the actual question, then report the whole thing once
- category: "coding_heavy" if answering well requires writing code, implementing an algorithm/data structure, complexity analysis, or detailed system design; otherwise "behavioral" for experience/situational/personal questions; otherwise "verbal_technical" for conceptual technical questions answerable in speech.
Never produce audio. Never answer the question yourself. If speech is not a question for the candidate, do nothing.`;

export const HANDLE_QUESTION_TOOL = {
  functionDeclarations: [
    {
      name: 'handle_question',
      description:
        'Report a question the interviewer just asked, with routing category.',
      parameters: {
        type: 'OBJECT',
        properties: {
          question: { type: 'STRING' },
          category: {
            type: 'STRING',
            enum: ['behavioral', 'verbal_technical', 'coding_heavy'],
          },
        },
        required: ['question', 'category'],
      },
    },
  ],
};

/**
 * Function words — carry no subject matter on their own. Used to tell a real
 * question from a fragment the model emitted mid-turn.
 */
const FUNCTION_WORDS = new Set([
  'a', 'about', 'an', 'and', 'any', 'are', 'as', 'at', 'be', 'been', 'but',
  'by', 'can', 'could', 'did', 'do', 'does', 'for', 'from', 'had', 'has',
  'have', 'how', 'i', 'if', 'in', 'is', 'it', 'its', 'just', 'like', 'may',
  'me', 'might', 'much', 'my', 'of', 'on', 'or', 'our', 'out', 'should', 'so',
  'some', 'that', 'the', 'their', 'them', 'then', 'there', 'these', 'they',
  'this', 'to', 'um', 'up', 'us', 'was', 'we', 'were', 'what', 'when', 'where',
  'which', 'who', 'why', 'will', 'with', 'would', 'you', 'your',
  // Added 2026-12-15 with MIN_CONTENT_WORDS = 1: at one word the floor must also reject words that
  // carry no subject matter - back-channels ("Okay.", "Hmm?", "Right?", "Okay, cool.", "Sorry?"),
  // negation and placeholders ("What is not?", "Which one?") and "Go on?".
  'ah', 'alright', 'cool', 'else', 'exactly', 'fine', 'go', 'good', 'gotcha', 'great', 'hm', 'hmm',
  'huh', 'indeed', 'interesting', 'mhm', 'mm', 'nice', 'no', 'not', 'oh', 'ok', 'okay', 'one', 'ones',
  'pardon', 'really', 'right', 'sorry', 'such', 'sure', 'thank', 'thanks', 'uh', 'well', 'yeah', 'yep',
  'yes', 'yup', 'anything', 'something', 'uh-huh', 'mm-hmm', 'mm-hm',
]);

/**
 * Minimum topic words for a report to be treated as a real question.
 *
 * Measured 2026-07-28: on a mid-question pause the listener sometimes emits the
 * partial turn as a question — "What is?" — which then gets answered, producing
 * a junk card (realistic-paths V5). Every genuine reported question in a 35-fire
 * corpus carried >= 2 content words; the fragments carried 0. Terse-but-real
 * prompts ("Reverse a linked list.") pass because the floor counts content
 * words, not words.
 *
 * Lowered 2 -> 1 on 2026-12-15: two flights lost real one-topic questions
 * ("What is overfitting?", "Example?") to "ignored fragment (no subject matter)".
 * The 07-28 evidence still holds at 1: the junk fragments carried 0 content
 * words, and FUNCTION_WORDS now also lists back-channels so "Okay." / "Hmm?" /
 * "Right?" stay at 0. Contentless follow-ups ("Why?") are kept separately by
 * FOLLOWUP_SHAPES after an answer.
 */
const MIN_CONTENT_WORDS = 1;

/** Topic-bearing words in a question, deduped. */
export function questionContentWords(question: string): string[] {
  const words = question.toLowerCase().match(/[a-z][a-z'-]*/g) ?? [];
  return [...new Set(words.filter((w) => w.length > 1 && !FUNCTION_WORDS.has(w)))];
}

/**
 * Does this look like a question at all, as opposed to a fragment the model
 * emitted before the interviewer finished speaking?
 */
export function hasQuestionSubstance(question: string): boolean {
  return questionContentWords(question).length >= MIN_CONTENT_WORDS;
}

/**
 * A contentless short follow-up is kept while the conversation is still on the answered question: no
 * interviewer question has been dispatched since (noteInterviewerQuestion), so a real candidate's 30-120 s
 * spoken answer does not close it. This cap is only a safety bound for when no such event ever arrives (the
 * interviewer went quiet, or the topic moved through a dropped statement): 180 s = the 120 s upper end of a
 * spoken answer plus 60 s. st25-smoke 2026-10-12 observed gaps were 22.7-24.6 s (roster spacing).
 */
export const FOLLOWUP_CAP_MS = 180_000;

/**
 * Short follow-up shapes that carry no subject matter of their own ("Why?", "Why that one?", "How so?").
 * A pinned list on purpose: the 2026-07-28 junk fragment "What is?" is also wh-led and must stay dropped, and
 * back-channels ("Okay.", "Hmm?", "Right?" - a tag asking for agreement, not for content) are never questions.
 */
const FOLLOWUP_SHAPES: RegExp[] = [
  /^(?:and |but |so )?why(?: not| so| that one| this one| that| is that)?$/,
  /^how (?:so|come)$/,
  /^(?:and )?which (?:one|ones|of those|of them)$/,
  /^(?:and )?what (?:else|next)$/,
  /^(?:and )?(?:then )?what happened(?: next)?$/,
  /^and then$/,
  /^then what$/,
  /^(?:such as|like what|for example|for instance|(?:is there |was there )?anything else|something else)$/,
  /^(?:and |but |so )?what would you do (?:differently|instead|next)$/,
];

/** Discourse words that may open a follow-up ("Okay, what else?"); stripped before matching so the pinned shapes stay anchored. A lone filler ("Okay?") strips to nothing and matches no shape. */
const LEADING_FILLER = /^(?:(?:okay|ok|alright|right|sure|so|well|yeah|yes|no|hmm|really|interesting|great|good|cool|i see|got it)\s+)+/;

export function isFollowUpQuestion(question: string): boolean {
  const q = question.trim();
  if (!/\?$/.test(q)) return false;
  const body = q.toLowerCase().replace(/[^a-z' ]/g, ' ').replace(/\s+/g, ' ').trim().replace(LEADING_FILLER, '');
  return FOLLOWUP_SHAPES.some((re) => re.test(body));
}

/** Map the live model's routing category onto the existing chip intent union. */
export function liveCategoryToIntent(category: string): ChipIntent {
  if (category === 'coding_heavy') return 'coding';
  if (category === 'behavioral') return 'behavioral';
  return 'verbal';
}

/**
 * Resample Int16LE PCM from inputRate/numChannels → 16kHz mono.
 * Integer decimation — same approach as RestSTT/Rust DSP/OpenAIStreamingSTT.
 */
export function resampleTo16kMono(
  raw: Buffer,
  inputRate: number,
  numChannels = 1
): Buffer {
  const TARGET_RATE = 16_000;
  const numSamples = Math.floor(raw.length / 2);
  const inputS16 = new Int16Array(numSamples);
  for (let i = 0; i < numSamples; i++) {
    inputS16[i] = raw.readInt16LE(i * 2);
  }

  if (inputRate === TARGET_RATE && numChannels === 1) {
    return Buffer.from(inputS16.buffer, inputS16.byteOffset, inputS16.byteLength);
  }

  let monoS16: Int16Array;
  if (numChannels > 1) {
    const monoLen = Math.floor(inputS16.length / numChannels);
    monoS16 = new Int16Array(monoLen);
    for (let i = 0; i < monoLen; i++) {
      let sum = 0;
      for (let c = 0; c < numChannels; c++) {
        sum += inputS16[i * numChannels + c];
      }
      monoS16[i] = Math.round(sum / numChannels);
    }
  } else {
    monoS16 = inputS16;
  }

  if (inputRate === TARGET_RATE) {
    return Buffer.from(monoS16.buffer, monoS16.byteOffset, monoS16.byteLength);
  }

  const factor = inputRate / TARGET_RATE;
  const outLen = Math.floor(monoS16.length / factor);
  const outS16 = new Int16Array(outLen);
  for (let i = 0; i < outLen; i++) {
    outS16[i] = monoS16[Math.floor(i * factor)];
  }
  return Buffer.from(outS16.buffer, outS16.byteOffset, outS16.byteLength);
}

/**
 * Meeting-length persistence: quick retries handle transient blips; after they
 * are exhausted the router goes 'failed' (VISIBLE — red chip) but keeps trying
 * on a slow cadence for the rest of the meeting, resurrecting to 'connected'
 * if the API/network recovers. Only stop() (toggle off / meeting end) ends it.
 */
const QUICK_RECONNECT_ATTEMPTS = 3;
const RECONNECT_BASE_DELAY_MS = 300;
const SLOW_RETRY_INTERVAL_MS = 15_000;
/**
 * Quota closes (code 1011 "You exceeded your current quota") back off instead of
 * quick-retrying. 2026-09-03 13:45–13:54 UTC on gemini-2.5-flash-native-audio-latest:
 * a goAway reconnect was quota-closed, the 300 ms retry resumed the ~10K-token
 * session and was closed again, and — each attempt briefly reaching connected —
 * the loop never escalated: 311 closes in nine minutes (65–78/min at the peak),
 * four questions lost. 5 s doubling to 60 s, and the reconnect starts a fresh
 * session so the old context is not re-billed on every attempt.
 */
const QUOTA_BACKOFF_BASE_MS = 5_000;
const QUOTA_BACKOFF_MAX_MS = 60_000;
/** Suppress re-detections of the same question (model may re-fire after a tool response). */
const DUPLICATE_WINDOW_MS = 10_000;
/**
 * goAway drain: the old session keeps listening after a goAway so a question it
 * already heard is still reported (EF06/RH09 lost this way, 2026-12). It ends at
 * the server's timeLeft, capped at DRAIN_MAX_MS so a long timeLeft (the real one
 * is 50 s, 14 of 14 goAways in the 2026-10..12 flight logs) does not double the
 * Live audio cost for that long. Without a parseable timeLeft: 15 s, which covers
 * EF06 (goAway 1.9-3.1 s into a short question) and RH09 (about 7 s of a 30 s
 * question left) with about 2x margin.
 */
const DRAIN_MAX_MS = 30_000;
const DRAIN_FALLBACK_MS = 15_000;
/**
 * The old session keeps HEARING audio only this long (or until its first report).
 * Past that both sessions would hear each new question and could report it in
 * different words, which the exact-text duplicate check does not catch.
 * RH09 had about 7 s of question left at goAway.
 */
const DRAIN_TEE_MAX_MS = 10_000;
/**
 * Stuck-Live watchdog (2026-11-30: captions kept arriving, Live made 0 tool calls for the rest of the hour).
 * Main reports each dispatched question Live had not claimed. Live normally reports 1.4-2.6 s AFTER the
 * dispatch (p50 1.7, p90 2.6 s over 2400 flight dispatches), so a question counts as missed only after
 * WATCHDOG_GRACE_MS with no Live report; replayed over 68 flight logs, 6 s fires 0 times in the 16 healthy
 * hours and twice in the 11-30 stuck tail (3 s still fired in 2 healthy hours; natively-lab n5-1216/calib).
 * 2 missed questions in a row (the user-approved threshold) reconnect fresh, at most every 2 min
 * (more than 2x the span of 2 roster questions; a false fire costs one connect and the old context).
 */
const WATCHDOG_GRACE_MS = 6_000;
const WATCHDOG_MISSES = 2;
const WATCHDOG_MIN_INTERVAL_MS = 120_000;
/**
 * Ring buffer for audio that arrives while disconnected (initial connect,
 * goAway reconnects every ~10 min, network blips). Flushed on reconnect so a
 * question spoken during the gap is still heard. 20s of 16kHz mono PCM16.
 */
const GAP_BUFFER_MAX_BYTES = 16_000 * 2 * 20;

/** goAway.timeLeft is a protobuf Duration string ("50s", "0.5s"); anything else is null. */
export function parseTimeLeftMs(raw: unknown): number | null {
  const m = typeof raw === 'string' ? /^(\d+(?:\.\d+)?)s$/.exec(raw) : null;
  return m ? Math.round(parseFloat(m[1]) * 1000) : null;
}

/** Minimal surface of the @google/genai live session we use — injectable for tests. */
export interface LiveSessionLike {
  sendRealtimeInput(input: { audio: { data: string; mimeType: string } }): void;
  sendToolResponse(payload: {
    functionResponses: Array<{ id?: string; name: string; response: Record<string, unknown> }>;
  }): void;
  close(): void;
}

export type LiveConnectFn = (params: {
  apiKey: string;
  model: string;
  config: Record<string, unknown>;
  callbacks: {
    onopen: () => void;
    onmessage: (msg: any) => void;
    onerror: (e: any) => void;
    onclose: (e: any) => void;
  };
}) => Promise<LiveSessionLike>;

/** Default connect via @google/genai — required lazily so tests never load the SDK. */
const defaultConnect: LiveConnectFn = async ({ apiKey, model, config, callbacks }) => {
  if (drillOutFired('ear')) throw new Error('drill: ear out');
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { GoogleGenAI } = require('@google/genai');
  const ai = new GoogleGenAI({ apiKey, apiVersion: 'v1beta' });
  return ai.live.connect({ model, config, callbacks });
};

export class GeminiLiveRouter extends EventEmitter {
  private session: LiveSessionLike | null = null;
  private state: LiveRouterState = 'idle';
  private resumptionHandle: string | null = null;
  private reconnectAttempts = 0;
  private stopping = false;
  private inSlowRetry = false;
  private reconnectTimer: NodeJS.Timeout | null = null;
  /** Consecutive quota closes; reset once a session carries real traffic. */
  private quotaCloses = 0;
  private recentQuestions: Array<{ text: string; at: number }> = [];
  private gapBuffer: Buffer[] = [];
  private gapBufferBytes = 0;
  /** Bumped on every connect, goAway and stop; a callback from an older generation is stale (DIAG Q1). */
  private generation = 0;
  /** Stuck-Live watchdog state (see WATCHDOG_*). */
  private detectorOnly = 0;
  private pendingMisses: NodeJS.Timeout[] = [];
  private lastLiveReportAt: number | null = null;
  private lastWatchdogAt: number | null = null;
  private lastResumable: boolean | null = null;
  private lastTurnCompleteAt: number | null = null;
  /** The session a goAway left listening (see DRAIN_*); only its tool calls are handled. At most one. */
  private drain: {
    session: LiveSessionLike;
    gen: number;
    startedAt: number;
    timer: NodeJS.Timeout;
    reports: number;
    teeStopped: boolean;
  } | null = null;

  constructor(
    private readonly getApiKey: () => string | undefined,
    private readonly connectFn: LiveConnectFn = defaultConnect,
    private readonly model: string = LIVE_ROUTER_MODEL
  ) {
    super();
  }

  public getModel(): string {
    return this.model;
  }

  public getState(): LiveRouterState {
    return this.state;
  }

  public async start(): Promise<void> {
    this.stopping = false;
    this.reconnectAttempts = 0;
    await this.connect();
  }

  public stop(): void {
    this.stopping = true;
    this.generation++;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.gapBuffer = [];
    this.gapBufferBytes = 0;
    this.endDrain('stop');
    this.clearPendingMisses();
    this.detectorOnly = 0;
    this.lastWatchdogAt = null;
    const session = this.session;
    this.session = null;
    try {
      session?.close();
    } catch {
      /* already closed */
    }
    this.setState('stopped');
  }

  /**
   * Tee point for interviewer-channel PCM (called next to googleSTT.write).
   * Resamples to the Live API's required 16kHz mono PCM16 and streams it.
   * While disconnected (initial connect, goAway reconnect, network blip) the
   * audio is ring-buffered and replayed on reconnect so no question is lost.
   * Callers never need to guard — idle/stopped states drop silently.
   */
  public write(chunk: Buffer, sampleRate: number, numChannels = 1): void {
    if (this.state === 'idle' || this.state === 'stopped' || this.stopping) return;
    try {
      const pcm = resampleTo16kMono(chunk, sampleRate, numChannels);
      if (pcm.length === 0) return;
      const audio = { data: pcm.toString('base64'), mimeType: 'audio/pcm;rate=16000' };
      if (this.state === 'connected' && this.session) {
        this.session.sendRealtimeInput({ audio });
      } else {
        this.bufferGapAudio(pcm);
      }
      this.teeToDrain(audio);
    } catch (err: any) {
      console.warn('[LiveRouter] write failed:', err?.message ?? err);
    }
  }

  /** Keep feeding the draining session so a question it is in the middle of hearing still ends and gets reported. */
  private teeToDrain(audio: { data: string; mimeType: string }): void {
    const d = this.drain;
    if (!d || d.teeStopped) return;
    if (Date.now() - d.startedAt >= DRAIN_TEE_MAX_MS) {
      d.teeStopped = true;
      return;
    }
    try {
      d.session.sendRealtimeInput({ audio });
    } catch (err: any) {
      console.warn('[LiveRouter] drain send failed:', err?.message ?? err);
      this.endDrain('send-failed');
    }
  }

  /** Idempotent. Clears the drain state first so a synchronous onclose from close() finds no drain. */
  private endDrain(reason: 'closed' | 'timeLeft' | 'cap' | 'stop' | 'superseded' | 'send-failed'): void {
    const d = this.drain;
    if (!d) return;
    this.drain = null;
    clearTimeout(d.timer);
    if (reason !== 'closed') {
      try {
        d.session.close();
      } catch {
        /* already closed */
      }
    }
    console.log(`[LiveRouter] drain end gen=${d.gen} reason=${reason} after=${Date.now() - d.startedAt}ms reports=${d.reports}`);
  }

  private bufferGapAudio(pcm16k: Buffer): void {
    this.gapBuffer.push(pcm16k);
    this.gapBufferBytes += pcm16k.length;
    while (this.gapBufferBytes > GAP_BUFFER_MAX_BYTES && this.gapBuffer.length > 0) {
      const dropped = this.gapBuffer.shift()!;
      this.gapBufferBytes -= dropped.length;
    }
  }

  /** Replay audio captured while disconnected. Server accepts faster-than-realtime input. */
  private maybeFlushGapBuffer(): void {
    if (this.state !== 'connected' || !this.session || this.gapBuffer.length === 0) return;
    const chunks = this.gapBuffer;
    this.gapBuffer = [];
    this.gapBufferBytes = 0;
    console.log(`[LiveRouter] replaying ${chunks.length} buffered gap chunk(s)`);
    for (const pcm of chunks) {
      try {
        this.session.sendRealtimeInput({
          audio: { data: pcm.toString('base64'), mimeType: 'audio/pcm;rate=16000' },
        });
      } catch (err: any) {
        console.warn('[LiveRouter] gap replay failed:', err?.message ?? err);
        return;
      }
    }
  }

  private setState(state: LiveRouterState, reason?: string): void {
    this.state = state;
    const payload: LiveStatusEvent = reason ? { state, reason } : { state };
    this.emit('status', payload);
  }

  private async connect(): Promise<void> {
    const gen = ++this.generation;
    const apiKey = this.getApiKey();
    if (!apiKey) {
      // Visible failure, but keep the slow retry alive — the user may paste a
      // key into Settings mid-meeting and Live Mode should self-heal.
      if (!this.inSlowRetry) {
        this.setState('failed', 'No Gemini API key configured');
        this.inSlowRetry = true;
      }
      this.scheduleSlowRetry();
      return;
    }
    // During slow retry the chip stays 'failed' (visible) — no amber flapping
    // every 15s; the next successful open flips it straight back to green.
    if (!this.inSlowRetry) {
      this.setState(this.reconnectAttempts > 0 ? 'reconnecting' : 'connecting');
    }
    try {
      const session = await this.connectFn({
        apiKey,
        model: this.model,
        config: {
          // AUDIO is the only modality live models accept; the listener prompt
          // keeps the model silent, so no audio is actually generated.
          responseModalities: ['AUDIO'],
          systemInstruction: { parts: [{ text: LIVE_LISTENER_PROMPT }] },
          tools: [HANDLE_QUESTION_TOOL],
          inputAudioTranscription: {},
          sessionResumption: this.resumptionHandle
            ? { handle: this.resumptionHandle }
            : {},
          contextWindowCompression: { slidingWindow: {} },
        },
        callbacks: {
          onopen: () => {
            if (gen !== this.generation) return;
            this.reconnectAttempts = 0;
            this.inSlowRetry = false;
            this.setState('connected');
            // Replay anything spoken while we were disconnected.
            this.maybeFlushGapBuffer();
          },
          onmessage: (msg) => {
            if (gen === this.generation) this.handleMessage(msg);
            else if (this.drain && gen === this.drain.gen) this.handleDrainMessage(msg);
          },
          onerror: (e: any) => {
            console.warn('[LiveRouter] ws error:', e?.message ?? e);
          },
          onclose: (e: any) => this.handleClose(e, gen),
        },
      });
      if (this.stopping || gen !== this.generation) {
        // stop() or a newer connect raced the async connect — close the late session immediately.
        try {
          session.close();
        } catch {
          /* noop */
        }
        return;
      }
      this.session = session;
      // onopen may have fired before the session handle was assigned — flush
      // now that both conditions (connected + session) can hold.
      this.maybeFlushGapBuffer();
    } catch (err: any) {
      this.handleClose({ reason: err?.message ?? String(err) }, gen);
    }
  }

  private handleMessage(msg: any): void {
    // Real traffic proves the quota is back: the next quota close starts the backoff over.
    if (this.quotaCloses && (msg?.serverContent || msg?.toolCall)) this.quotaCloses = 0;
    // Session resumption handles — store the newest so reconnects keep context.
    const update = msg?.sessionResumptionUpdate;
    if (update?.resumable && update?.newHandle) {
      this.resumptionHandle = update.newHandle;
    }
    if (typeof update?.resumable === 'boolean' && update.resumable !== this.lastResumable) {
      this.lastResumable = update.resumable;
      console.log(`[LiveRouter] resumable=${update.resumable} gen=${this.generation}`); // never the handle
    }
    if (msg?.serverContent?.turnComplete) {
      this.lastTurnCompleteAt = Date.now();
      console.log(`[LiveRouter] turnComplete gen=${this.generation}`);
    }

    // Server is about to drop the connection (10-min cap) — reconnect proactively.
    if (msg?.goAway) {
      const session = this.session;
      const raw = msg.goAway.timeLeft;
      this.endDrain('superseded'); // one drain at a time
      if (session) {
        const timeLeftMs = parseTimeLeftMs(raw);
        const capped = timeLeftMs !== null && timeLeftMs > DRAIN_MAX_MS;
        const ms = timeLeftMs === null ? DRAIN_FALLBACK_MS : Math.min(timeLeftMs, DRAIN_MAX_MS);
        const gen = this.generation;
        const timer = setTimeout(() => this.endDrain(capped ? 'cap' : 'timeLeft'), ms);
        timer.unref?.();
        this.drain = { session, gen, startedAt: Date.now(), timer, reports: 0, teeStopped: false };
      }
      console.log(`[LiveRouter] goAway gen=${this.generation} timeLeft=${raw ?? '-'} drain=${this.drain ? 'on' : 'off'} resumable=${this.lastResumable ?? '-'} sinceTurnComplete=${this.lastTurnCompleteAt === null ? '-' : Date.now() - this.lastTurnCompleteAt + 'ms'}`);
      this.session = null;
      this.generation++; // the draining session's onclose is now stale for the reconnect: one reconnect, not two
      this.scheduleReconnect('server goAway (connection time limit)');
      return;
    }

    this.handleToolCalls(msg?.toolCall?.functionCalls, this.session, false);

    // Streaming transcription of what the model hears (interviewer channel).
    const captionText = msg?.serverContent?.inputTranscription?.text;
    if (captionText) {
      this.emit('caption', { text: captionText });
    }
  }

  /** A draining session: only its tool calls count. Captions would double the [LiveCaption] lines, the new session resumed from the pre-goAway handle. */
  private handleDrainMessage(msg: any): void {
    if (this.drain) this.handleToolCalls(msg?.toolCall?.functionCalls, this.drain.session, true);
  }

  private handleToolCalls(calls: any, ackSession: LiveSessionLike | null, fromDrain: boolean): void {
    if (Array.isArray(calls)) {
      for (const fc of calls) {
        if (fc?.name !== 'handle_question') continue;
        if (!fromDrain) {
          // Any report, even one the filters drop below, proves the session still calls tools.
          this.detectorOnly = 0;
          this.lastLiveReportAt = Date.now();
          this.clearPendingMisses();
        }
        if (fromDrain && this.drain) {
          this.drain.reports++;
          this.clearPendingMisses();   // a question the old session claims is no watchdog miss; detectorOnly is kept
          console.log(`[LiveRouter] drain report gen=${this.drain.gen} +${Date.now() - this.drain.startedAt}ms`);
        }
        // Always ack the tool call so the model's turn can complete.
        try {
          ackSession?.sendToolResponse({
            functionResponses: [
              { id: fc.id, name: fc.name, response: { result: 'ok' } },
            ],
          });
        } catch {
          /* session mid-close */
        }
        const question = String(fc?.args?.question ?? '').trim();
        const rawCategory = String(fc?.args?.category ?? 'verbal_technical');
        const category: LiveCategory = (
          ['behavioral', 'verbal_technical', 'coding_heavy'] as const
        ).includes(rawCategory as LiveCategory)
          ? (rawCategory as LiveCategory)
          : 'verbal_technical';
        if (!question) continue;
        let followUp = false;
        if (!hasQuestionSubstance(question)) {
          followUp = this.lastAnsweredAt !== null
            && !this.topicMoved
            && Date.now() - this.lastAnsweredAt <= FOLLOWUP_CAP_MS
            && isFollowUpQuestion(question);
          if (!followUp) {
            console.log(`[LiveRouter] ignored fragment (no subject matter): "${question}"`);
            continue;
          }
          console.log(`[LiveRouter] kept follow-up (${Date.now() - this.lastAnsweredAt!}ms after the last answer): "${question}"`);
        }
        if (this.isDuplicate(question)) continue;
        const event: LiveQuestionEvent = {
          question,
          category,
          intent: liveCategoryToIntent(category),
          ...(followUp ? { followUp: true as const } : {}),
          ...(fromDrain ? { src: 'drain' as const } : {}),
        };
        if (fromDrain && this.drain) this.drain.teeStopped = true;   // only an emitted question proves the old session heard it
        this.emit('question', event);
      }
    }
  }

  private clearPendingMisses(): void {
    for (const t of this.pendingMisses) clearTimeout(t);
    this.pendingMisses = [];
  }

  /**
   * main.ts calls this when the turn dispatches a question Live had not claimed. Counted only after
   * WATCHDOG_GRACE_MS with no Live report, and only while connected: a miss during a reconnect gap is no
   * evidence of a stuck session (the count is kept, not reset).
   */
  public noteDetectorOnlyQuestion(): void {
    const why = this.unwatchable();
    if (why) {
      console.log(`[LiveRouter] watchdog: detector-only question ${this.detectorOnly}/${WATCHDOG_MISSES} counted=no reason=${why}`);
      return;
    }
    const timer = setTimeout(() => {
      this.pendingMisses = this.pendingMisses.filter((t) => t !== timer);
      this.confirmDetectorOnly();
    }, WATCHDOG_GRACE_MS);
    timer.unref?.();
    this.pendingMisses.push(timer);
  }

  /** Why a miss cannot count right now, or null while a session is up. */
  private unwatchable(): string | null {
    if (this.stopping) return 'stopped';
    if (this.state !== 'connected') return this.state;
    return this.session ? null : 'reconnecting';
  }

  private confirmDetectorOnly(): void {
    const now = Date.now();
    const since = this.lastLiveReportAt === null ? 'never' : `${now - this.lastLiveReportAt}ms`;
    const why = this.unwatchable();
    if (why) {
      console.log(`[LiveRouter] watchdog: detector-only question ${this.detectorOnly}/${WATCHDOG_MISSES} counted=no reason=${why}`);
      return;
    }
    this.detectorOnly++;
    console.log(`[LiveRouter] watchdog: detector-only question ${this.detectorOnly}/${WATCHDOG_MISSES} counted=yes sinceLiveReport=${since}`);
    if (this.detectorOnly < WATCHDOG_MISSES) return;
    if (this.lastWatchdogAt !== null && now - this.lastWatchdogAt < WATCHDOG_MIN_INTERVAL_MS) {
      console.log(`[LiveRouter] watchdog: suppressed (rate limit, last fire ${now - this.lastWatchdogAt}ms ago)`);
      return;
    }
    console.log(
      `[LiveRouter] watchdog: reconnecting fresh (${this.detectorOnly} detector-only questions, no Live report for ${since}, resumable=${this.lastResumable ?? '-'}, sinceTurnComplete=${this.lastTurnCompleteAt === null ? '-' : now - this.lastTurnCompleteAt + 'ms'})`
    );
    this.lastWatchdogAt = now;
    this.detectorOnly = 0;
    this.clearPendingMisses();
    this.resumptionHandle = null; // fresh: a resumed session may be the stuck one
    const stuck = this.session;
    this.session = null;
    this.generation++; // the stuck session's onclose is stale: one reconnect, not two
    try {
      stuck?.close(); // close, do not drain: it is stuck
    } catch {
      /* already closed */
    }
    this.scheduleReconnect('watchdog: stuck session');
  }

  private lastAnsweredAt: number | null = null;

  /** main.ts calls this when an answer is committed to the screen: it opens the follow-up window. */
  noteAnswered(at: number = Date.now()): void {
    this.lastAnsweredAt = at;
    this.topicMoved = false;
  }

  private topicMoved = false;

  /** main.ts calls this when the turn dispatches an interviewer question: the answered one is no longer the topic. A later noteAnswered reopens it for the new question. */
  noteInterviewerQuestion(): void {
    this.topicMoved = true;
  }

  private isDuplicate(question: string): boolean {
    const now = Date.now();
    const norm = question.toLowerCase().replace(/[^a-z0-9 ]/g, '').trim();
    this.recentQuestions = this.recentQuestions.filter(
      (q) => now - q.at < DUPLICATE_WINDOW_MS
    );
    if (this.recentQuestions.some((q) => q.text === norm)) return true;
    this.recentQuestions.push({ text: norm, at: now });
    return false;
  }

  private handleClose(e: any, gen: number): void {
    const stale = gen !== this.generation;
    const reason = e?.reason ? String(e.reason) : 'connection closed';
    const draining = this.drain !== null && gen === this.drain.gen;
    console.log(`[LiveRouter] close gen=${gen} code=${e?.code ?? '-'} reason=${reason} stale=${draining ? 'drain' : stale ? 'yes' : 'no'}`);
    if (draining) {
      this.endDrain('closed'); // the server closed the old session: nothing to close, nothing to reconnect
      return;
    }
    if (stale) return;
    this.session = null;
    if (this.stopping) return; // stop() already set the terminal state
    if (/quota|resource_exhausted/i.test(reason)) {
      this.quotaCloses++;
      this.resumptionHandle = null;
      const delay = Math.min(QUOTA_BACKOFF_MAX_MS, QUOTA_BACKOFF_BASE_MS * 2 ** (this.quotaCloses - 1));
      console.warn(`[LiveRouter] quota close #${this.quotaCloses} — backing off ${delay}ms, reconnecting fresh`);
      if (!this.inSlowRetry) this.setState('reconnecting', 'quota backoff');
      if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
      this.reconnectTimer = setTimeout(() => {
        this.reconnectTimer = null;
        if (!this.stopping) void this.connect();
      }, delay);
      this.reconnectTimer.unref?.();
      return;
    }
    // A resumption handle that has ITSELF expired can never succeed: every
    // reconnect resumes the dead session, is closed again with the same
    // "session expired", and — because each attempt does briefly reach
    // 'connected' — resets reconnectAttempts, so the loop never escalates to
    // slow-retry. Observed in the wild as ~1 reconnect/second, indefinitely,
    // with no questions detected. Drop the handle and connect fresh; this
    // class already treats context loss on a failed resume as harmless.
    if (this.resumptionHandle && /expired/i.test(reason)) {
      console.warn('[LiveRouter] resumption handle expired — reconnecting without it');
      this.resumptionHandle = null;
    }
    this.scheduleReconnect(reason);
  }

  private scheduleReconnect(reason: string): void {
    if (this.stopping) return;
    if (this.reconnectTimer) return; // a reconnect is already pending
    if (this.reconnectAttempts >= QUICK_RECONNECT_ATTEMPTS) {
      // Hard-fail VISIBLE (red chip + reason) — but stay alive for the whole
      // meeting: keep retrying on a slow cadence and resurrect on success.
      // Emit 'failed' only on the transition so the UI doesn't flap.
      if (!this.inSlowRetry) {
        console.error(
          `[LiveRouter] ${QUICK_RECONNECT_ATTEMPTS} quick attempts failed (${reason}) — visible-failed, retrying every ${SLOW_RETRY_INTERVAL_MS / 1000}s`
        );
        this.setState('failed', reason);
        this.inSlowRetry = true;
      } else {
        console.warn(`[LiveRouter] slow retry failed (${reason}) — next in ${SLOW_RETRY_INTERVAL_MS / 1000}s`);
      }
      this.scheduleSlowRetry();
      return;
    }
    this.reconnectAttempts++;
    const delay = RECONNECT_BASE_DELAY_MS * this.reconnectAttempts;
    console.warn(
      `[LiveRouter] reconnecting (attempt ${this.reconnectAttempts}/${QUICK_RECONNECT_ATTEMPTS}) in ${delay}ms — ${reason}`
    );
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.stopping) void this.connect();
    }, delay);
    this.reconnectTimer.unref?.();
  }

  private scheduleSlowRetry(): void {
    if (this.stopping || this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.stopping) void this.connect();
    }, SLOW_RETRY_INTERVAL_MS);
    this.reconnectTimer.unref?.();
  }
}
