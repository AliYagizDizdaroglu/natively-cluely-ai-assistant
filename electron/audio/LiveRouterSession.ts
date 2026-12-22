import { EventEmitter } from 'events';
import { createHash } from 'crypto';
import { resampleTo16kMono, type LiveConnectFn, type LiveSessionLike } from './GeminiLiveRouter';
import { ROUTER_INSTRUCTION, ROUTER_BLOCK_B, ROUTER4_INSTRUCTION } from './routerInstruction';

export const ROUTER_MODEL = 'gemini-3.8-live';
export const INSTRUCTION_SHA256 = 'e29bf3810128854c115214a50205ac7aa992e84bfcf35dd13147340a8cd41f3f';
export const BLOCK_B_SHA256 = 'e11c240063eae0f258a1424fe49224aff5e6ffda0aafd2d6be6b553379379ad8';
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
/** Checked once at module load (spec 4.1); a mismatch makes start() refuse, so the flag has no effect. */
export const ROUTER_SHAS_OK = sha256(ROUTER_INSTRUCTION) === INSTRUCTION_SHA256 && sha256(ROUTER_BLOCK_B) === BLOCK_B_SHA256;
export const buildRouterSystem = (context: string): string => `${ROUTER_INSTRUCTION}\n\n${context}\n\n${ROUTER_BLOCK_B}`;

/** gemini-4-live runs in "tool mode" (design 2026-12-22): a silent router that answers only by tool call. */
export const ROUTER4_MODEL = 'gemini-4-live';
export const ROUTER4_INSTRUCTION_SHA256 = '65ae7915e70b2f27125eb3ac36e4f1888482c7a79469db3f656cf64e51ec34b0';
export const ROUTER4_SHA_OK = sha256(ROUTER4_INSTRUCTION) === ROUTER4_INSTRUCTION_SHA256;
// Exactly print-t10.mjs: both BLOCKING (no `behavior`), and no tool response is ever sent.
const ROUTER4_TOOLS = [{ functionDeclarations: [
  { name: 'show_answer', description: 'Shows the text on the screen. The only way to reply.', parameters: { type: 'OBJECT', properties: { text: { type: 'STRING' } }, required: ['text'] } },
  { name: 'hand_off', description: 'Gives the question to the expert. Use it for every question that is not easy.' },
] }];

/** NATIVELY_LIVE_ROUTER_MODEL: unset = gemini-3.8-live. Any other value than the two models is refused at start-up. */
export function readRouterModel(raw: string | undefined): { model: string; source: 'default' | 'env' } {
  if (raw === undefined) return { model: ROUTER_MODEL, source: 'default' };
  if (raw !== ROUTER_MODEL && raw !== ROUTER4_MODEL) throw new Error(`NATIVELY_LIVE_ROUTER_MODEL=${JSON.stringify(raw)} is not allowed: use ${ROUTER_MODEL} or ${ROUTER4_MODEL}, or unset it`);
  return { model: raw, source: 'env' };
}

export type RouterEndKind = 'generationComplete' | 'turnComplete' | 'interrupted' | 'closed';
export interface RouterTurnEvent { seq: number; text: string; firstTextAt: number; completed: boolean; endKind?: RouterEndKind; endedAt?: number; afterComplete?: boolean }
export interface RouterSessionOpts { getApiKey: () => string | undefined; getContext: () => string; connectFn?: LiveConnectFn; model?: string; log?: (line: string) => void; now?: () => number; shasOk?: boolean }

// The ear's constants (GeminiLiveRouter.ts 197-210), spec 4.1.
const QUICK_RECONNECT_ATTEMPTS = 3, RECONNECT_BASE_DELAY_MS = 300, SLOW_RETRY_INTERVAL_MS = 15_000;
const QUOTA_BACKOFF_BASE_MS = 5_000, QUOTA_BACKOFF_MAX_MS = 60_000;

// Real-time input (smoke fix, checkpoint 3). The native capture thins its stream in silence (one zero-filled 20 ms keepalive frame per 100 ms),
// and Gemini Live's end-of-turn detection counts silence in AUDIO time, so it reached its threshold seconds late in wall
// time. The session therefore pads zeros so that audio sent == wall-clock time elapsed, but ONLY in silence (the
// suppressor's keepalives are all-zero): a main-thread stall during speech delays real frames and must not insert silence. Provenance: the standalone probe
// sent real-time silence and the router's first word came 0.6-1.3 s after the question; the thinned stream gave 3.0-3.8 s.
// Tool mode: a gemini-4-live session starts speaking after ~10-14 questions and then sticks; a fresh one every 5 questions gave 0 speech
// in 97 fresh questions against 11% without (measured 2026-12-22).
const ROTATE_TURNS = 5;
const SWAP_WAIT_MS = 5_000;        // the longest a ready new session waits for a turn still open on the old one
const STANDBY_SETUP_MS = 10_000;   // no setupComplete by then: the new session failed (a hung one would block every later rotation)

type RotateReason = 'count' | 'spoke';
/** The session being opened beside the live one. `trigger` is the spoken turn that asked for it: it does not hold the swap. */
interface Standby { gen: number; session: LiveSessionLike | null; setupMs: number | null; startedAt: number; reason: RotateReason; trigger: number | null; setupTimer: NodeJS.Timeout | null; holdTimer: NodeJS.Timeout | null }

const PAD_CAP_MS = 1000;      // one pad at most: a long pause or a resumed session must not dump a burst
const PAD_FLOOR_MS = 20;      // a smaller deficit is timing jitter, not thinning; it stays owed and is paid when it grows
const PAD_TICK_MS = 100;      // the idle timer's cadence
const PAD_IDLE_MS = 150;      // no write for this long: capture sent nothing, the timer tops up
const SAMPLES_PER_MS = 16;    // 16 kHz mono int16

const defaultConnect: LiveConnectFn = async ({ apiKey, model, config, callbacks }) => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { GoogleGenAI } = require('@google/genai');
  return new GoogleGenAI({ apiKey, apiVersion: 'v1beta' }).live.connect({ model, config, callbacks });
};

const isAllZero = (b: Buffer): boolean => { for (let i = 0; i < b.length; i++) if (b[i] !== 0) return false; return true; };

export class LiveRouterSession extends EventEmitter {
  private generation = 0;   // the live session's; callbacks of any other are stale (or the standby's)
  private lastGen = 0;
  private session: LiveSessionLike | null = null;
  private up = false;
  private stopping = true;
  private reconnectAttempts = 0;
  private inSlowRetry = false;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private quotaCloses = 0;
  private context: string | null = null;
  private connectStartedAt = 0;
  private seq = 0;
  private cur: { seq: number; text: string; firstTextAt: number; ended: boolean; completed: boolean; endKind?: RouterEndKind; endedAt?: number } | null = null;
  private audioChunksOut = 0;
  private sentEndAt = 0;    // wall-clock instant the audio sent so far reaches
  private lastChunkZero = true; // the last received chunk was all-zero (a suppressor keepalive); true at up
  private lastWriteAt = 0;  // wall-clock time of the last write() (not of a timer pad)
  private padTimer: NodeJS.Timeout | null = null;
  private readonly connectFn: LiveConnectFn;
  private readonly model: string;
  private readonly log: (line: string) => void;
  private readonly now: () => number;
  private readonly shasOk: boolean;
  private readonly toolMode: boolean;
  // Tool mode only.
  private standby: Standby | null = null;
  private spoken: number | null = null;          // seq of the spoken turn still open
  private turnsOnSession = 0;
  private rotateDue: RotateReason | null = null; // stays set until a swap succeeds, so a failed standby is retried

  constructor(private readonly opts: RouterSessionOpts) {
    super();
    this.connectFn = opts.connectFn ?? defaultConnect;
    this.model = opts.model ?? ROUTER_MODEL;
    this.log = opts.log ?? ((l) => console.log(l));
    this.now = opts.now ?? Date.now;
    this.toolMode = this.model === ROUTER4_MODEL;
    this.shasOk = opts.shasOk ?? (this.toolMode ? ROUTER4_SHA_OK : ROUTER_SHAS_OK);
  }

  isUp(): boolean { return this.up; }

  /**
   * Fault drill `router-drop` (bundle-1 SPEC 7.2; main.ts only calls it when the drill gate passed). Closes the live
   * session so the REAL onclose -> handleClose -> scheduleReconnect path runs, exactly as a dropped socket would.
   */
  drillDrop(): void {
    const s = this.session;
    if (!s) { this.log('[Drill] router-drop skipped: router already down'); return; }
    this.log('[Drill] router-drop');
    try { s.close(); } catch { /* already closed */ }
  }
  contextInfo(): { sha12: string; chars: number } | null { return this.context === null ? null : { sha12: sha256(this.context).slice(0, 12), chars: this.context.length }; }

  async start(): Promise<void> {
    if (this.model !== ROUTER_MODEL && !this.toolMode) { this.log('[Router] session refused reason=model-mismatch'); return; }
    if (!this.shasOk) { this.log('[Router] session refused reason=sha-mismatch'); return; }
    this.stopping = false; this.reconnectAttempts = 0; this.inSlowRetry = false; this.quotaCloses = 0;
    // I7: the summary is read ONCE per meeting, before the first connect. The knowledge cache may not be filled yet at
    // meeting start, so an empty read is retried up to 3 times, 1 s apart, BEFORE connecting. The sha then stays fixed
    // for the meeting (spec 4.1a). Still empty after that: connect with '' (the spec's empty case), logged.
    // Tool mode sends no candidate context (its prompt hands every personal question off).
    if (this.toolMode) this.context = '';
    for (let attempt = 1; !this.toolMode && attempt <= 3; attempt++) {
      let c = ''; try { c = this.opts.getContext() ?? ''; } catch { c = ''; }
      if (c || attempt === 3) { this.context = c; if (!c) this.log(`[Router] context empty at start attempt=${attempt}`); break; }
      this.log(`[Router] context empty at start attempt=${attempt}`);
      await new Promise((r) => setTimeout(r, 1000));
      if (this.stopping) return;
    }
    await this.connect();
  }

  stop(): void {
    this.stopping = true; this.generation = ++this.lastGen;
    this.discardStandby(); this.resetToolState();
    this.stopPadTimer();
    if (this.reconnectTimer) { clearTimeout(this.reconnectTimer); this.reconnectTimer = null; }
    const s = this.session; this.session = null;
    try { s?.close(); } catch { /* already closed */ }
    this.endTurn('closed', false); this.cur = null;
    this.setUp(false);
    this.context = null; // cached once per meeting (spec 4.1a); the next meeting rebuilds it
  }

  write(chunk: Buffer, sampleRate: number, numChannels = 1): void {
    if (!this.up || !this.session) return; // no gap buffer, no replay (spec 4.1)
    try {
      const pcm = resampleTo16kMono(chunk, sampleRate, numChannels);
      if (!pcm.length) return;
      const now = this.now(); this.lastWriteAt = now;
      const chunkMs = pcm.length / 2 / SAMPLES_PER_MS;
      const deficit = now - chunkMs - this.sentEndAt; // silence owed BEFORE this chunk, so it ends at `now`
      const zero = isAllZero(pcm); this.lastChunkZero = zero;
      let out = pcm;
      if (!zero) this.sentEndAt = now - chunkMs; // real audio fills its own time; a stall's debt is not paid in zeros
      else if (deficit >= PAD_FLOOR_MS) {
        out = Buffer.concat([Buffer.alloc(Math.floor(Math.min(deficit, PAD_CAP_MS) * SAMPLES_PER_MS) * 2), pcm]);
        this.sentEndAt = now - chunkMs; // a capped remainder is forgiven, not carried
      }
      this.sentEndAt = Math.min(this.sentEndAt + chunkMs, now); // audio cannot be ahead of the clock
      this.sendPcm(out);
    } catch (err: any) { this.log(`[Router] write failed: ${err?.message ?? err}`); }
  }

  private sendPcm(pcm: Buffer): void {
    this.session?.sendRealtimeInput({ audio: { data: pcm.toString('base64'), mimeType: 'audio/pcm;rate=16000' } });
  }

  /** While up, tops silence up when capture has sent nothing for PAD_IDLE_MS. Bound to one generation. */
  private startPadTimer(): void {
    this.stopPadTimer();
    const gen = this.generation;
    const now = this.now(); this.sentEndAt = now; this.lastWriteAt = now; this.lastChunkZero = true;
    this.padTimer = setInterval(() => {
      if (gen !== this.generation || !this.up || !this.session) { this.stopPadTimer(); return; }
      const t = this.now();
      if (!this.lastChunkZero || t - this.lastWriteAt <= PAD_IDLE_MS) return;
      const deficit = t - this.sentEndAt;
      if (deficit < PAD_FLOOR_MS) return;
      this.sentEndAt = t; // a capped remainder is forgiven
      try { this.sendPcm(Buffer.alloc(Math.floor(Math.min(deficit, PAD_CAP_MS) * SAMPLES_PER_MS) * 2)); }
      catch (err: any) { this.log(`[Router] write failed: ${err?.message ?? err}`); }
    }, PAD_TICK_MS);
    this.padTimer.unref?.();
  }

  private stopPadTimer(): void { if (this.padTimer) { clearInterval(this.padTimer); this.padTimer = null; } }

  private setUp(up: boolean): void {
    if (this.up === up) return;
    this.up = up;
    if (up) this.startPadTimer(); else this.stopPadTimer();
    this.emit('state', { up, at: this.now() });
  }

  private async connect(): Promise<void> {
    if (this.stopping) return;
    const gen = this.generation = ++this.lastGen;
    const apiKey = this.opts.getApiKey();
    if (!apiKey) { this.handleClose({ reason: 'no Gemini API key' }, gen); return; }
    if (this.context === null) { try { this.context = this.toolMode ? '' : this.opts.getContext() ?? ''; } catch { this.context = ''; } }
    this.connectStartedAt = this.now();
    try {
      const session = await this.openSession(apiKey, gen);
      if (this.stopping || gen !== this.generation) { try { session.close(); } catch { /* noop */ } return; }
      this.session = session;
    } catch (err: any) {
      this.handleClose({ reason: err?.message ?? String(err) }, gen);
    }
  }

  /** One socket. Its callbacks belong to generation `gen`: the live session's, the standby's, or stale. */
  private openSession(apiKey: string, gen: number): Promise<LiveSessionLike> {
    const ctx = this.context ?? '';
    const shas = this.toolMode
      ? `block_sha12=- instruction_sha12=${ROUTER4_INSTRUCTION_SHA256.slice(0, 12)}`
      : `block_sha12=${BLOCK_B_SHA256.slice(0, 12)} instruction_sha12=${INSTRUCTION_SHA256.slice(0, 12)}`;
    this.log(`[Router] session connect model=${this.model} ${shas} context_sha12=${sha256(ctx).slice(0, 12)} context_chars=${ctx.length}`);
    return this.connectFn({
      apiKey, model: this.model,
      config: {
        responseModalities: ['AUDIO'],
        systemInstruction: { parts: [{ text: this.toolMode ? ROUTER4_INSTRUCTION : buildRouterSystem(ctx) }] },
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        contextWindowCompression: { slidingWindow: {} },
        ...(this.toolMode ? { tools: ROUTER4_TOOLS, realtimeInputConfig: { automaticActivityDetection: { silenceDurationMs: 800 } } } : {}),
      },
      callbacks: {
        onopen: () => { /* up comes at setupComplete only */ },
        onmessage: (msg) => {
          if (gen === this.generation) this.handleMessage(msg);
          else if (this.standby?.gen === gen) this.standbyMessage(this.standby, msg);
        },
        onerror: (e: any) => { this.log(`[Router] ws error: ${e?.message ?? e}`); },
        onclose: (e: any) => {
          if (this.standby?.gen === gen) this.standbyFailed(this.standby, e?.reason ? String(e.reason) : 'connection closed');
          else this.handleClose(e, gen);
        },
      },
    });
  }

  private handleMessage(msg: any): void {
    const sc = msg?.serverContent;
    // Same as the ear (GeminiLiveRouter): only content proves the quota is back; setupComplete does not.
    if (this.quotaCloses && sc) this.quotaCloses = 0;
    if (msg?.setupComplete) {
      this.reconnectAttempts = 0; this.inSlowRetry = false;
      this.log(`[Router] session up setup_ms=${this.now() - this.connectStartedAt}`);
      this.setUp(true);
    }
    if (msg?.goAway) {
      this.log(`[Router] session close gen=${this.generation} code=- reason=goAway stale=no quota=no`);
      const s = this.session; this.session = null; this.generation = ++this.lastGen; // its own onclose is now stale
      this.discardStandby(); this.resetToolState();
      try { s?.close(); } catch { /* noop */ }
      this.endTurn('closed', false); this.cur = null; this.setUp(false);
      this.scheduleReconnect('goAway');
      return;
    }
    for (const p of sc?.modelTurn?.parts ?? []) if (p?.inlineData) this.audioChunksOut++; // counted, discarded
    if (this.toolMode) { this.handleToolMessage(msg); return; }
    const text = sc?.outputTranscription?.text;
    if (text) this.onText(String(text));
    if (sc?.generationComplete) this.endTurn('generationComplete', true);
    if (sc?.turnComplete) { this.endTurn('turnComplete', true); this.cur = null; }
    if (sc?.interrupted) { this.endTurn('interrupted', false); this.cur = null; }
  }

  // ---------------------------------------------------------------- tool mode (gemini-4-live)

  private handleToolMessage(msg: any): void {
    const sc = msg?.serverContent;
    // Speech is never shown: its first piece is one "hard" turn, and the session is replaced.
    if (sc?.outputTranscription?.text && this.spoken === null) {
      const seq = this.spoken = this.seq + 1;
      this.log(`[Router] spoke in tool mode seq=${seq}`);
      this.emitToolTurn('hard');
      this.rotateDue = 'spoke';
      this.rotate(seq);
    }
    if (msg?.toolCallCancellation) this.log('[Router] tool call cancelled'); // its turn is out already
    for (const c of msg?.toolCall?.functionCalls ?? []) {
      if (this.spoken !== null) break; // a call inside a spoken turn is ignored
      const t = c?.args?.text;
      this.emitToolTurn(c?.name === 'show_answer' && typeof t === 'string' && t.trim() ? t : 'hard');
      if (this.turnsOnSession >= ROTATE_TURNS) this.rotateDue ??= 'count';
      this.rotate(null);
    }
    // generationComplete is not the end: transcription can still follow it.
    if ((sc?.turnComplete || sc?.interrupted) && this.spoken !== null) { this.spoken = null; this.maybeSwap(); }
  }

  /** A tool call arrives whole, so its turn is one completed event. */
  private emitToolTurn(text: string): void {
    const at = this.now();
    this.turnsOnSession++;
    this.emit('turn', { seq: ++this.seq, text, firstTextAt: at, completed: true, endKind: 'generationComplete', endedAt: at } as RouterTurnEvent);
  }

  /** Make-before-break: the live session keeps feeding and listening until the new one's setupComplete; `up` never changes. */
  private rotate(trigger: number | null): void {
    if (!this.rotateDue || this.standby || this.stopping || !this.up) return;
    const apiKey = this.opts.getApiKey();
    if (!apiKey) { this.log('[Router] rotate failed reason=no Gemini API key quota=no'); return; }
    const sb: Standby = { gen: ++this.lastGen, session: null, setupMs: null, startedAt: this.now(), reason: this.rotateDue, trigger, setupTimer: null, holdTimer: null };
    this.standby = sb;
    sb.setupTimer = setTimeout(() => this.standbyFailed(sb, 'setup-timeout'), STANDBY_SETUP_MS);
    sb.setupTimer.unref?.();
    let opening: Promise<LiveSessionLike>;
    try { opening = this.openSession(apiKey, sb.gen); } catch (err) { opening = Promise.reject(err); }
    opening.then(
      (s) => {
        if (this.standby !== sb) { try { s.close(); } catch { /* noop */ } return; } // dropped while opening
        sb.session = s; this.maybeSwap();
      },
      (err: any) => this.standbyFailed(sb, err?.message ?? String(err)),
    );
  }

  private standbyMessage(sb: Standby, msg: any): void {
    if (msg?.goAway) { this.standbyFailed(sb, 'goAway'); return; }
    if (!msg?.setupComplete || sb.setupMs !== null) return;
    sb.setupMs = this.now() - sb.startedAt;
    if (sb.setupTimer) { clearTimeout(sb.setupTimer); sb.setupTimer = null; }
    this.maybeSwap();
  }

  /** Swaps once the standby is ready, holding while a turn that started after the request is open (SWAP_WAIT_MS at most). */
  private maybeSwap(holdOver = false): void {
    const sb = this.standby;
    if (!sb?.session || sb.setupMs === null) return;
    if (!holdOver && this.spoken !== null && this.spoken !== sb.trigger) {
      if (!sb.holdTimer) { sb.holdTimer = setTimeout(() => this.maybeSwap(true), SWAP_WAIT_MS); sb.holdTimer.unref?.(); }
      return;
    }
    if (sb.holdTimer) clearTimeout(sb.holdTimer);
    this.standby = null;
    const old = this.session;
    this.session = sb.session; this.generation = sb.gen; // the old session's callbacks are stale from here
    this.resetToolState();
    try { old?.close(); } catch { /* noop */ }
    // The pad timer is bound to a generation: restart it, keeping the audio-time bookkeeping.
    const { sentEndAt, lastWriteAt, lastChunkZero } = this;
    this.startPadTimer();
    Object.assign(this, { sentEndAt, lastWriteAt, lastChunkZero });
    this.log(`[Router] rotate reason=${sb.reason} setup_ms=${sb.setupMs}`);
  }

  /** The live session stays; rotateDue stays set, so the next emitted turn tries again. Never a reconnect. */
  private standbyFailed(sb: Standby, reason: string): void {
    if (this.standby !== sb) return;
    this.log(`[Router] rotate failed reason=${reason} quota=${/quota|resource_exhausted/i.test(reason) ? 'yes' : 'no'}`);
    this.discardStandby();
  }

  private discardStandby(): void {
    const sb = this.standby;
    if (!sb) return;
    this.standby = null;
    if (sb.setupTimer) clearTimeout(sb.setupTimer);
    if (sb.holdTimer) clearTimeout(sb.holdTimer);
    try { sb.session?.close(); } catch { /* already closed */ }
  }

  private resetToolState(): void { this.spoken = null; this.turnsOnSession = 0; this.rotateDue = null; }

  private onText(t: string): void {
    if (!this.cur) this.cur = { seq: ++this.seq, text: '', firstTextAt: this.now(), ended: false, completed: false };
    const c = this.cur; c.text += t;
    if (c.ended) this.emit('turn', { seq: c.seq, text: c.text, firstTextAt: c.firstTextAt, completed: c.completed, endKind: c.endKind, endedAt: c.endedAt, afterComplete: true } as RouterTurnEvent);
    else this.emit('turn', { seq: c.seq, text: c.text, firstTextAt: c.firstTextAt, completed: false } as RouterTurnEvent);
  }

  private endTurn(kind: RouterEndKind, completed: boolean): void {
    const c = this.cur; if (!c || c.ended) return;
    c.ended = true; c.completed = completed; c.endKind = kind; c.endedAt = this.now();
    this.emit('turn', { seq: c.seq, text: c.text, firstTextAt: c.firstTextAt, completed, endKind: kind, endedAt: c.endedAt } as RouterTurnEvent);
  }

  private handleClose(e: any, gen: number): void {
    const stale = gen !== this.generation;
    const reason = e?.reason ? String(e.reason) : 'connection closed';
    const quota = /quota|resource_exhausted/i.test(reason);
    this.log(`[Router] session close gen=${gen} code=${e?.code ?? '-'} reason=${reason} stale=${stale ? 'yes' : 'no'} quota=${quota ? 'yes' : 'no'}`);
    if (stale) return;
    this.session = null; this.discardStandby(); this.resetToolState();
    this.endTurn('closed', false); this.cur = null; this.setUp(false);
    if (this.stopping) return;
    if (quota) {
      this.quotaCloses++;
      const delay = Math.min(QUOTA_BACKOFF_MAX_MS, QUOTA_BACKOFF_BASE_MS * 2 ** (this.quotaCloses - 1));
      this.log(`[Router] session reconnect attempt=${this.quotaCloses} reason=quota backoff ${delay}ms`);
      if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
      this.reconnectTimer = setTimeout(() => { this.reconnectTimer = null; void this.connect(); }, delay);
      this.reconnectTimer.unref?.();
      return;
    }
    this.scheduleReconnect(reason);
  }

  private scheduleReconnect(reason: string): void {
    if (this.stopping || this.reconnectTimer) return;
    if (this.reconnectAttempts >= QUICK_RECONNECT_ATTEMPTS) {
      if (!this.inSlowRetry) { this.inSlowRetry = true; this.emit('failed', { reason }); } // once, on the transition
      this.reconnectAttempts++;
      this.log(`[Router] session reconnect attempt=${this.reconnectAttempts} reason=${reason}`);
      this.reconnectTimer = setTimeout(() => { this.reconnectTimer = null; void this.connect(); }, SLOW_RETRY_INTERVAL_MS);
      this.reconnectTimer.unref?.();
      return;
    }
    this.reconnectAttempts++;
    this.log(`[Router] session reconnect attempt=${this.reconnectAttempts} reason=${reason}`);
    this.reconnectTimer = setTimeout(() => { this.reconnectTimer = null; void this.connect(); }, RECONNECT_BASE_DELAY_MS * this.reconnectAttempts);
    this.reconnectTimer.unref?.();
  }
}
