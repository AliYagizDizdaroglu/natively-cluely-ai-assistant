import { EventEmitter } from 'events';
import { createHash } from 'crypto';
import { resampleTo16kMono, type LiveConnectFn, type LiveSessionLike } from './GeminiLiveRouter';
import { ROUTER_INSTRUCTION, ROUTER_BLOCK_B, ROUTER4_INSTRUCTION, ROUTER4_V2_INSTRUCTION, ROUTER4_V2_WIDE_INSTRUCTION } from './routerInstruction';
import { createEnergyVad, type EnergyVad } from './energyVad';
import { captureArchivePrompt } from '../llm/promptCapture';
import { drillOutFired } from '../services/drillOut';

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

// Version 2 (the `spot` option). Default: lab arm b's instruction and three tools, plus two optional notes on each that
// nothing acts on. NATIVELY_LIVE4_WIDE=1 = the wide instruction with the lab's lean tools: faster on medium questions, weaker answers there.
export const ROUTER4_V2_INSTRUCTION_SHA256 = '053cf6a6ba6c2390a725fe392c48df3a3a4078969ede1bd0be524be6c4ae18c6';
export const ROUTER4_V2_WIDE_INSTRUCTION_SHA256 = 'bf1a4e4cd43542498a74829f23bb0e64d3c27b7dab974306d3d0d48871c03aed';
export const ROUTER4_V2_SHA_OK = sha256(ROUTER4_V2_INSTRUCTION) === ROUTER4_V2_INSTRUCTION_SHA256
  && sha256(ROUTER4_V2_WIDE_INSTRUCTION) === ROUTER4_V2_WIDE_INSTRUCTION_SHA256;
const SPOT_TYPES = ['behavioral', 'verbal_technical', 'coding_heavy'] as const;
const STATUSES = ['finished', 'unfinished'] as const, RELATIONS = ['new', 'continues'] as const;
const QUESTION_PARAMS = { question: { type: 'STRING' }, category: { type: 'STRING', enum: [...SPOT_TYPES] } };
const NOTE_PARAMS = { status: { type: 'STRING', enum: [...STATUSES] }, relation: { type: 'STRING', enum: [...RELATIONS] } };
const ROUTER4_V2_TOOLS = [{ functionDeclarations: [
  { name: 'show_answer', description: 'Shows the text on the screen. The only way to reply.', parameters: { type: 'OBJECT', properties: { ...QUESTION_PARAMS, text: { type: 'STRING' }, ...NOTE_PARAMS }, required: ['question', 'category', 'text'] } },
  { name: 'hand_off', description: 'Gives the question to the expert. Use it for every question that is not easy.', parameters: { type: 'OBJECT', properties: { ...QUESTION_PARAMS, ...NOTE_PARAMS }, required: ['question', 'category'] } },
  { name: 'not_a_question', description: 'Use it when what you heard is not a question or a task for the candidate.', parameters: { type: 'OBJECT', properties: NOTE_PARAMS } },
] }];

// The same schema bytes as the lab (variants.mjs leanTools): no question, no notes, a category on hand_off only.
const ROUTER4_V2_WIDE_TOOLS = [{ functionDeclarations: [
  { name: 'show_answer', description: 'Shows the text on the screen. The only way to reply.', parameters: { type: 'OBJECT', properties: { text: { type: 'STRING' } }, required: ['text'] } },
  { name: 'hand_off', description: 'Gives the question to the expert. Use it for every question that is not easy.', parameters: { type: 'OBJECT', properties: { category: { type: 'STRING', enum: [...SPOT_TYPES] } }, required: ['category'] } },
  { name: 'not_a_question', description: 'Use it when what you heard is not a question or a task for the candidate.' },
] }];

/** One per tool call of a Version 2 session, and one (`spoken-<seq>`, a question) when it speaks instead. `gen` = the session that heard it (see RouterSessionEvent). */
export interface SpotEvent { gen: number; id: string; kind: 'question' | 'no'; type?: (typeof SPOT_TYPES)[number]; easy?: boolean; at: number }
/** The model withdrew a "no": it must not count. */
export interface SpotVoidEvent { gen: number; id: string; at: number }
/** Which session is listening. `closed` = it is gone and nothing has taken over. */
export interface RouterSessionEvent { gen: number; at: number; why: 'up' | 'swap' | 'promoted' | 'closed' }
/** The model's notes on a call, for the log only: they are on no event, so no code can act on them. */
export interface SpotAdvice { gen: number; id: string; status: (typeof STATUSES)[number] | '-'; relation: (typeof RELATIONS)[number] | '-'; at: number }
/** Present = Version 2 can run; `enabled` (absent = yes) is read for each new session, so a switch needs refresh('version'). */
export interface SpotOpts { logAdvice: (a: SpotAdvice) => void; enabled?: () => boolean }
const oneOf = <T extends string>(allowed: readonly T[], v: unknown): T | undefined => allowed.find((a) => a === v);

/** NATIVELY_LIVE_ROUTER_MODEL: unset = gemini-4-live (user ruling 2026-12-24); gemini-3.8-live is the way back. Any other value than the two models is refused at start-up. */
export function readRouterModel(raw: string | undefined): { model: string; source: 'default' | 'env' } {
  if (raw === undefined) return { model: ROUTER4_MODEL, source: 'default' };
  if (raw !== ROUTER_MODEL && raw !== ROUTER4_MODEL) throw new Error(`NATIVELY_LIVE_ROUTER_MODEL=${JSON.stringify(raw)} is not allowed: use ${ROUTER_MODEL} or ${ROUTER4_MODEL}, or unset it`);
  return { model: raw, source: 'env' };
}

export type RouterEndKind = 'generationComplete' | 'turnComplete' | 'interrupted' | 'closed';
export interface RouterTurnEvent { seq: number; text: string; firstTextAt: number; completed: boolean; endKind?: RouterEndKind; endedAt?: number; afterComplete?: boolean }
export interface RouterSessionOpts { getApiKey: () => string | undefined; getContext: () => string; connectFn?: LiveConnectFn; model?: string; log?: (line: string) => void; now?: () => number; shasOk?: boolean; spot?: SpotOpts }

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
const SWAP_QUIET_MS = 2000;        // the swap waits for this much quiet input: no sentence is cut, and the model's call (~1.1 s after the speech, 2026-12-22) still lands on the session that heard the question
const QUIET_PEAK = 200;            // of 32768: a chunk whose peak is below it is quiet (the suppressor's zero frames are; so is no frame)
const SWAP_POLL_MS = 100;
const SKIP_BACKOFF_MS = 60_000;    // after a skipped rotation: a constantly noisy line must not open a socket per question
const SWAP_GIVE_UP_MS = 20_000;    // a ready session waits no longer than this; the rotation is then skipped, never forced into speech
const SPOKEN_LIMIT_MS = 8_000;     // a spoken turn neither ended nor swapped away by then: the session is dropped, or calls stay ignored
const STANDBY_SETUP_MS = 10_000;   // no setupComplete by then: the new session failed (a hung one would block every later rotation)
// Version 2: a session swapped away takes its unsent calls with it. All 90 lab calls came 0.99-1.82 s after the voice stopped.
const UTTERANCE_WAIT_MS = 3000;    // the swap waits this long after a voice stop for that utterance's call
const CALL_AFTER_STOP_MS = 800;    // an earlier call belongs to what was said before
const SPLIT_QUIET_MS = 5000;       // both halves of a split question to one session: their gaps were 1.2-4.0 s (split-1224). After SWAP_GIVE_UP_MS without such a quiet, SWAP_QUIET_MS is enough
const REFRESH_RETRY_MS = 5000;     // a refresh asked by reason that failed: tried again after this, doubling with each failure up to 60 s, or when the back-off ends

type RotateReason = 'count' | 'spoke' | 'silent' | 'version' | 'spoken'; // 'spoke' = Version 1, 'spoken' = Version 2
/** The session being opened beside the live one. Ready = `session` and `setupMs` both set. */
interface Standby { gen: number; v2: boolean; session: LiveSessionLike | null; setupMs: number | null; readyAt: number | null; startedAt: number; reason: RotateReason; setupTimer: NodeJS.Timeout | null; pollTimer: NodeJS.Timeout | null; forceTimer: NodeJS.Timeout | null }

const PAD_CAP_MS = 1000;      // one pad at most: a long pause or a resumed session must not dump a burst
const PAD_FLOOR_MS = 20;      // a smaller deficit is timing jitter, not thinning; it stays owed and is paid when it grows
const PAD_TICK_MS = 100;      // the idle timer's cadence
const PAD_IDLE_MS = 150;      // no write for this long: capture sent nothing, the timer tops up
const SAMPLES_PER_MS = 16;    // 16 kHz mono int16

const defaultConnect: LiveConnectFn = async ({ apiKey, model, config, callbacks }) => {
  if (drillOutFired('router')) throw new Error('drill: router out');
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { GoogleGenAI } = require('@google/genai');
  return new GoogleGenAI({ apiKey, apiVersion: 'v1beta' }).live.connect({ model, config, callbacks });
};

const isAllZero = (b: Buffer): boolean => { for (let i = 0; i < b.length; i++) if (b[i] !== 0) return false; return true; };
const isLoud = (pcm: Buffer): boolean => { for (let i = 0; i + 1 < pcm.length; i += 2) if (Math.abs(pcm.readInt16LE(i)) >= QUIET_PEAK) return true; return false; };

export class LiveRouterSession extends EventEmitter {
  private capturedSystem: string | null = null;   // R1 L5: the instruction last written to the interview archive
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
  private untranscribed: 'no' | 'audio' | 'logged' = 'no'; // tool mode: audio seen in this model turn without a transcription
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
  private spokenTimer: NodeJS.Timeout | null = null;
  private lastLoudAt = -Infinity;
  private emittedCalls = new Set<string>();      // ids of this session's calls already emitted, for a cancellation
  private standbyQuotaFails = 0;
  private standbyNotBefore = 0;
  private turnsOnSession = 0;
  private rotateDue: RotateReason | null = null; // stays set until a swap succeeds, so a failed standby is retried
  // Version 2 only (opts.spot).
  private liveV2 = false;                        // the live session was opened with the Version 2 instruction
  private wide = false;                          // NATIVELY_LIVE4_WIDE, read by start()
  private upGen = 0;                             // the generation last reported up, for the `closed` event
  private vad: EnergyVad | null = null;          // our own detector, on the audio as it arrives
  private lastStopAt = -Infinity;
  private lastCallAt = -Infinity;
  private noCalls = new Set<string>();           // ids of this session's "no" calls, for a cancellation
  private unnamedCalls = 0;
  private lastQuestionAt = -Infinity;            // the last call spotted as a question
  private refreshTimer: NodeJS.Timeout | null = null; // the one retry of a refresh asked by reason
  private refreshFails = 0;                      // failed new sessions of such a refresh since a session last came up
  private hurried = false;                       // the live session speaks or is deaf: it hears nothing worth waiting for

  constructor(private readonly opts: RouterSessionOpts) {
    super();
    this.connectFn = opts.connectFn ?? defaultConnect;
    this.model = opts.model ?? ROUTER_MODEL;
    this.log = opts.log ?? ((l) => console.log(l));
    this.now = opts.now ?? Date.now;
    this.toolMode = this.model === ROUTER4_MODEL;
    this.shasOk = opts.shasOk ?? (this.toolMode ? ROUTER4_SHA_OK && (!opts.spot || ROUTER4_V2_SHA_OK) : ROUTER_SHAS_OK);
    this.resetHearing();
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
    if (this.opts.spot && !this.toolMode) { this.log('[Router] session refused reason=spot-needs-tool-mode'); return; }
    this.wide = process.env.NATIVELY_LIVE4_WIDE === '1';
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
    this.lastLoudAt = -Infinity; this.standbyQuotaFails = 0; this.standbyNotBefore = 0;
    this.resetHearing();
    this.stopPadTimer();
    if (this.reconnectTimer) { clearTimeout(this.reconnectTimer); this.reconnectTimer = null; }
    const s = this.session; this.session = null;
    try { s?.close(); } catch { /* already closed */ }
    this.endTurn('closed', false); this.cur = null;
    this.setUp(false);
    this.context = null; // cached once per meeting (spec 4.1a); the next meeting rebuilds it
  }

  /** Version 2: opens a new session beside the live one (`silent` = it stopped calling; `version` = the switch changed; `spoken` = it speaks, asked by this class). */
  refresh(reason: 'silent' | 'version' | 'spoken'): void {
    if (!this.opts.spot || this.stopping || !this.up) return; // not up: the session to come is new anyway
    if (reason === 'version' && this.standby && this.standby.v2 !== this.wantV2()) this.discardStandby();
    this.clearRefreshTimer();
    if (reason === 'silent') this.hurried = true;
    this.rotateDue = reason;
    if (reason === 'spoken' && this.standby) this.standby.reason = reason; // one is on its way: it is this refresh now
    this.rotate();
    if (!this.standby) this.retryRefresh();
    else if (reason === 'spoken') this.maybeSwap();
  }

  /** A refresh that was asked for, not the count: it is retried. */
  private byReason(): boolean { return this.rotateDue === 'silent' || this.rotateDue === 'version' || this.rotateDue === 'spoken'; }

  /** A session that stopped calling has nothing else that would try again. Only for the reasons refresh() sets. */
  private retryRefresh(): void {
    this.clearRefreshTimer();
    if (!this.byReason()) return;
    const backoff = this.standbyNotBefore - this.now();
    const delay = Math.min(QUOTA_BACKOFF_MAX_MS, REFRESH_RETRY_MS * 2 ** Math.max(0, this.refreshFails - 1));
    this.refreshTimer = setTimeout(() => { this.refreshTimer = null; this.rotate(); if (!this.standby) this.retryRefresh(); }, backoff > 0 ? backoff : delay);
    this.refreshTimer.unref?.();
  }

  private clearRefreshTimer(): void { if (this.refreshTimer) { clearTimeout(this.refreshTimer); this.refreshTimer = null; } }

  private wantV2(): boolean { return !!this.opts.spot && (this.opts.spot.enabled?.() ?? true); }

  private resetHearing(): void {
    this.vad = this.opts.spot ? createEnergyVad({ sampleRate: SAMPLES_PER_MS * 1000 }) : null;
    this.lastStopAt = -Infinity; this.lastCallAt = -Infinity; this.lastQuestionAt = -Infinity;
  }

  /** The detector runs whether or not a session is up, so its noise floor and last stop stay current. */
  private hear(chunk: Buffer, sampleRate: number, numChannels: number): void {
    try {
      const pcm = resampleTo16kMono(chunk, sampleRate, numChannels);
      const u = this.vad!.push(pcm, this.now());
      if (u.changed && !u.speaking) this.lastStopAt = u.at;
    } catch (err: any) { this.log(`[Router] detector failed: ${err?.message ?? err}`); }
  }

  write(chunk: Buffer, sampleRate: number, numChannels = 1): void {
    if (this.vad) this.hear(chunk, sampleRate, numChannels);
    if (!this.up || !this.session) return; // no gap buffer, no replay (spec 4.1)
    try {
      const pcm = resampleTo16kMono(chunk, sampleRate, numChannels);
      if (!pcm.length) return;
      const now = this.now(); this.lastWriteAt = now;
      const chunkMs = pcm.length / 2 / SAMPLES_PER_MS;
      const deficit = now - chunkMs - this.sentEndAt; // silence owed BEFORE this chunk, so it ends at `now`
      const zero = isAllZero(pcm); this.lastChunkZero = zero;
      if (this.toolMode && isLoud(pcm)) this.lastLoudAt = now;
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
    if (up) { this.refreshFails = 0; this.startPadTimer(); } else this.stopPadTimer();
    this.emit('state', { up, at: this.now() });
    this.emitSession(up ? 'up' : 'closed');
  }

  private emitSession(why: RouterSessionEvent['why']): void {
    if (!this.opts.spot) return;
    if (why !== 'closed') this.upGen = this.generation;
    this.emitGuarded('session', { gen: this.upGen, at: this.now(), why }); // a throw on `closed` would skip the reconnect
  }

  private async connect(): Promise<void> {
    if (this.stopping) return;
    const gen = this.generation = ++this.lastGen;
    const apiKey = this.opts.getApiKey();
    if (!apiKey) { this.handleClose({ reason: 'no Gemini API key' }, gen); return; }
    if (this.context === null) { try { this.context = this.toolMode ? '' : this.opts.getContext() ?? ''; } catch { this.context = ''; } }
    this.connectStartedAt = this.now();
    this.liveV2 = this.wantV2();
    try {
      const session = await this.openSession(apiKey, gen, this.liveV2);
      if (this.stopping || gen !== this.generation) { try { session.close(); } catch { /* noop */ } return; }
      this.session = session;
    } catch (err: any) {
      this.handleClose({ reason: err?.message ?? String(err) }, gen);
    }
  }

  /** One socket. Its callbacks belong to generation `gen`: the live session's, the standby's, or stale. */
  private openSession(apiKey: string, gen: number, v2: boolean): Promise<LiveSessionLike> {
    const ctx = this.context ?? '';
    const v2Sha = this.wide ? ROUTER4_V2_WIDE_INSTRUCTION_SHA256 : ROUTER4_V2_INSTRUCTION_SHA256;
    const shas = this.toolMode
      ? `block_sha12=- instruction_sha12=${(v2 ? v2Sha : ROUTER4_INSTRUCTION_SHA256).slice(0, 12)}`
      : `block_sha12=${BLOCK_B_SHA256.slice(0, 12)} instruction_sha12=${INSTRUCTION_SHA256.slice(0, 12)}`;
    this.log(`[Router] session connect model=${this.model} ${shas} context_sha12=${sha256(ctx).slice(0, 12)} context_chars=${ctx.length}`);
    const system = v2 ? (this.wide ? ROUTER4_V2_WIDE_INSTRUCTION : ROUTER4_V2_INSTRUCTION) : this.toolMode ? ROUTER4_INSTRUCTION : buildRouterSystem(ctx);
    if (system !== this.capturedSystem) {
      this.capturedSystem = system;
      captureArchivePrompt({ model: this.model, system, user: '', leg: 'router-system' });
    }
    return this.connectFn({
      apiKey, model: this.model,
      config: {
        responseModalities: ['AUDIO'],
        systemInstruction: { parts: [{ text: system }] },
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        contextWindowCompression: { slidingWindow: {} },
        ...(this.toolMode ? { tools: v2 ? (this.wide ? ROUTER4_V2_WIDE_TOOLS : ROUTER4_V2_TOOLS) : ROUTER4_TOOLS, realtimeInputConfig: { automaticActivityDetection: { silenceDurationMs: 800 } } } : {}),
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
      if (this.opts.spot && this.liveV2 !== this.wantV2()) this.refresh('version'); // switched while this one was connecting
    }
    if (msg?.goAway) { this.dropSession('goAway'); return; }
    for (const p of sc?.modelTurn?.parts ?? []) if (p?.inlineData) this.audioChunksOut++; // counted, discarded
    // The raw words of what 4 Live heard, for the Deepgram backup (tool mode: one whole text per utterance; 3.8 sends
    // fragments, unmeasured). Emitted before any turn of this message, so a listener can put the words in first.
    if (this.toolMode && sc?.inputTranscription?.text) this.emit('heard', { text: String(sc.inputTranscription.text) });
    if (this.toolMode) { this.handleToolMessage(msg); return; }
    const text = sc?.outputTranscription?.text;
    if (text) this.onText(String(text));
    if (sc?.generationComplete) this.endTurn('generationComplete', true);
    if (sc?.turnComplete) { this.endTurn('turnComplete', true); this.cur = null; }
    if (sc?.interrupted) { this.endTurn('interrupted', false); this.cur = null; }
  }

  /** Closes the live session on our side: a ready standby takes over, else the normal reconnect. */
  private dropSession(reason: string): void {
    this.log(`[Router] session close gen=${this.generation} code=- reason=${reason} stale=no quota=no`);
    const s = this.session; this.session = null; this.generation = ++this.lastGen; // its own onclose is now stale
    try { s?.close(); } catch { /* noop */ }
    if (this.promote()) return;
    this.discardStandby(); this.resetToolState();
    this.endTurn('closed', false); this.cur = null; this.setUp(false);
    this.scheduleReconnect(reason);
  }

  // ---------------------------------------------------------------- tool mode (gemini-4-live)

  private handleToolMessage(msg: any): void {
    const sc = msg?.serverContent;
    // Speech is never shown: its first piece is one "hard" turn, and the session is replaced.
    let spokeOn: number | null = null; // Version 2: the generation that started to speak in this message
    if (sc?.outputTranscription?.text && this.spoken === null) {
      const seq = this.spoken = this.seq + 1;
      this.log(`[Router] spoke in tool mode seq=${seq}`);
      this.spokenTimer = setTimeout(() => { this.spokenTimer = null; this.dropSession('spoken-stuck'); }, SPOKEN_LIMIT_MS);
      this.spokenTimer.unref?.();
      if (this.liveV2) { this.spotSpoken(seq); spokeOn = this.generation; }
      this.emitToolTurn('hard');
      this.hurried = true;
      if (!this.liveV2) { if (!this.byReason()) this.rotateDue = 'spoke'; this.rotate(); } // a reason asked for keeps its retry
    }
    // A cancelled call's turn is out already: a "hard" one after it wins if the dispatch has not happened.
    if (msg?.toolCallCancellation) {
      this.log('[Router] tool call cancelled');
      let withdrawn = false;
      for (const id of msg.toolCallCancellation.ids ?? []) {
        if (this.noCalls.delete(id)) this.emitGuarded('spotVoid', { gen: this.generation, id, at: this.now() } as SpotVoidEvent); // no answer event
        else withdrawn = this.emittedCalls.delete(id) || withdrawn;
      }
      if (withdrawn) this.emitToolTurn('hard');
    }
    const calls: any[] = msg?.toolCall?.functionCalls ?? [];
    if (calls.length && this.spoken === null) { // a call inside a spoken turn is ignored
      this.lastCallAt = this.now();
      const asking = this.liveV2 ? this.spotCalls(calls) : calls; // Version 2: a "no" asks for no answer
      // One message is one turn: more than one call, or anything but a good show_answer, is "hard".
      const t = asking.length === 1 && asking[0]?.name === 'show_answer' ? asking[0].args?.text : undefined;
      for (const c of asking) if (c?.id) this.emittedCalls.add(c.id);
      this.turnsOnSession++;
      if (asking.length) this.emitToolTurn(typeof t === 'string' && t.trim() ? t : 'hard');
      if (this.turnsOnSession >= ROTATE_TURNS) this.rotateDue ??= 'count';
      this.rotate();
    }
    // Speech is detected by its transcription; audio alone would go unseen, so it is at least logged (once per session).
    if (this.untranscribed === 'no' && (sc?.modelTurn?.parts ?? []).some((p: any) => p?.inlineData)) this.untranscribed = 'audio';
    if (sc?.turnComplete && this.untranscribed === 'audio') {
      this.untranscribed = this.spoken === null ? 'logged' : 'no';
      if (this.untranscribed === 'logged') this.log('[Router] audio without transcription in tool mode');
    }
    // generationComplete is not the end: transcription can still follow it.
    if ((sc?.turnComplete || sc?.interrupted) && this.spoken !== null) { this.spoken = null; this.stopSpokenTimer(); this.maybeSwap(); }
    // Last, so that nothing else in this message is read as the new session's.
    if (spokeOn === this.generation) this.refresh('spoken');
  }

  /** It spoke instead of calling: that is a question for the spotter, unless a call already said so since the last voice stop. */
  private spotSpoken(seq: number): void {
    if (this.lastQuestionAt > -Infinity && this.lastQuestionAt >= this.lastStopAt) return;
    const gen = this.generation, at = this.now(), id = `spoken-${seq}`;
    this.log(`[Router] spot spoken gen=${gen} id=${id} at=${at}`);
    this.emitGuarded('spot', { gen, id, kind: 'question', easy: false, at });
  }

  /** One `spot` event per call, its notes to the log writer; returns the calls that are questions. A malformed call is one. */
  private spotCalls(calls: any[]): any[] {
    const gen = this.generation, at = this.now();
    return calls.filter((c) => {
      const id: string = c?.id || `g${gen}-${++this.unnamedCalls}`;
      const kind = c?.name === 'not_a_question' ? 'no' : 'question';
      const type = kind === 'question' ? oneOf(SPOT_TYPES, c?.args?.category) : undefined;
      const easy = c?.name === 'show_answer' ? typeof c.args?.text === 'string' && !!c.args.text.trim() : c?.name === 'hand_off' ? false : undefined;
      if (kind === 'no') this.noCalls.add(id); else this.lastQuestionAt = at;
      this.emitGuarded('spot', { gen, id, kind, ...(type ? { type } : {}), ...(easy === undefined ? {} : { easy }), at } as SpotEvent);
      try { this.opts.spot!.logAdvice({ gen, id, status: oneOf(STATUSES, c?.args?.status) ?? '-', relation: oneOf(RELATIONS, c?.args?.relation) ?? '-', at }); }
      catch (err: any) { this.log(`[Router] advice log failed: ${err?.message ?? err}`); }
      return kind === 'question';
    });
  }

  /** A listener's throw must cost neither the answer event of the same message nor the reconnect after a close. */
  private emitGuarded(name: 'spot' | 'spotVoid' | 'session', e: SpotEvent | SpotVoidEvent | RouterSessionEvent): void {
    try { this.emit(name, e); }
    catch (err: any) { this.log(`[Router] ${name} listener failed: ${err?.message ?? err}`); }
  }

  /** A tool call arrives whole, so its turn is one completed event. */
  private emitToolTurn(text: string): void {
    const at = this.now();
    this.emit('turn', { seq: ++this.seq, text, firstTextAt: at, completed: true, endKind: 'generationComplete', endedAt: at } as RouterTurnEvent);
  }

  /** Make-before-break: the live session keeps feeding and listening until the new one takes over; `up` never changes. */
  private rotate(): void {
    if (!this.rotateDue || this.standby || this.stopping || !this.up || this.now() < this.standbyNotBefore) return;
    const apiKey = this.opts.getApiKey();
    if (!apiKey) { this.log('[Router] rotate failed reason=no Gemini API key quota=no'); return; }
    const sb: Standby = { gen: ++this.lastGen, v2: this.wantV2(), session: null, setupMs: null, readyAt: null, startedAt: this.now(), reason: this.rotateDue, setupTimer: null, pollTimer: null, forceTimer: null };
    this.standby = sb;
    sb.setupTimer = setTimeout(() => this.standbyFailed(sb, 'setup-timeout'), STANDBY_SETUP_MS);
    sb.setupTimer.unref?.();
    let opening: Promise<LiveSessionLike>;
    try { opening = this.openSession(apiKey, sb.gen, sb.v2); } catch (err) { opening = Promise.reject(err); }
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

  /** Swaps once the standby is ready, no turn is open and the input has been quiet; after SWAP_GIVE_UP_MS (Version 2: twice that) it is skipped, and rotateDue makes the next turn try again. */
  private maybeSwap(): void {
    const sb = this.standby;
    if (!sb?.session || sb.setupMs === null) return;
    sb.readyAt ??= this.now();
    // Version 2: a speaking session ignores its input, so nothing is cut by leaving it. The first standby asked for that
    // reason is taken at once even if the turn has ended; a retry comes later, when the old session hears again.
    const atOnce = this.liveV2 && (this.spoken !== null || (sb.reason === 'spoken' && this.refreshFails === 0));
    if (!atOnce && (this.spoken !== null || this.inputBusy(sb))) {
      if (!sb.pollTimer) {
        sb.pollTimer = setInterval(() => this.maybeSwap(), SWAP_POLL_MS); sb.pollTimer.unref?.();
        const giveUp = this.liveV2 || sb.v2 ? 2 * SWAP_GIVE_UP_MS : SWAP_GIVE_UP_MS; // Version 2: as long again with Version 1's quiet
        sb.forceTimer = setTimeout(() => { if (this.hurried && (this.liveV2 || sb.v2)) return; this.log('[Router] rotate skipped reason=busy'); this.standbyNotBefore = this.now() + SKIP_BACKOFF_MS; this.discardStandby(); this.retryRefresh(); }, giveUp); sb.forceTimer.unref?.();
      }
      return;
    }
    this.swapTo(sb, '');
  }

  /**
   * Version 1: loud input in the last SWAP_QUIET_MS. Version 2 (either side of the swap): our detector hears speech, or it
   * has been quiet for less than SPLIT_QUIET_MS (SWAP_QUIET_MS once the standby has waited SWAP_GIVE_UP_MS), or the last
   * utterance has had no call yet and stopped less than UTTERANCE_WAIT_MS ago.
   */
  private inputBusy(sb: Standby): boolean {
    if (!this.liveV2 && !sb.v2) return this.now() - this.lastLoudAt < SWAP_QUIET_MS;
    if (this.vad!.speaking()) return true;
    const now = this.now(), quiet = now - this.lastStopAt;
    if (this.hurried) return quiet < SWAP_QUIET_MS; // no call of it to wait for, no split question it could hear whole
    if (quiet < (now - sb.readyAt! >= SWAP_GIVE_UP_MS ? SWAP_QUIET_MS : SPLIT_QUIET_MS)) return true;
    return quiet < UTTERANCE_WAIT_MS && this.lastCallAt - this.lastStopAt < CALL_AFTER_STOP_MS;
  }

  /** The live session is gone: a ready standby takes over at once. `session up` is logged again for the preflight's close gate. */
  private promote(): boolean {
    const sb = this.standby;
    if (!sb?.session || sb.setupMs === null) return false;
    this.swapTo(sb, ' promoted=yes');
    this.log(`[Router] session up setup_ms=${sb.setupMs} promoted=yes`);
    return true;
  }

  private swapTo(sb: Standby, note: string): void {
    const old = this.session;
    this.clearStandbyTimers(sb);
    this.standby = null;
    this.session = sb.session; this.generation = sb.gen; // the old session's callbacks are stale from here
    this.liveV2 = sb.v2;
    this.standbyQuotaFails = 0; this.standbyNotBefore = 0; this.refreshFails = 0;
    this.resetToolState();
    try { old?.close(); } catch { /* noop */ }
    // The pad timer is bound to a generation: restart it, keeping the audio-time bookkeeping.
    const { sentEndAt, lastWriteAt, lastChunkZero } = this;
    this.startPadTimer();
    Object.assign(this, { sentEndAt, lastWriteAt, lastChunkZero });
    this.log(`[Router] rotate reason=${sb.reason} setup_ms=${sb.setupMs}${note}`);
    this.emitSession(note ? 'promoted' : 'swap');
  }

  /** The live session stays; rotateDue stays set, so the next emitted turn tries again. Never a reconnect. */
  private standbyFailed(sb: Standby, reason: string): void {
    if (this.standby !== sb) return;
    const quota = /quota|resource_exhausted/i.test(reason);
    this.log(`[Router] rotate failed reason=${reason} quota=${quota ? 'yes' : 'no'}`);
    // The reconnect path's quota backoff: without it every later turn opens another socket on the key the ear also uses.
    if (quota) this.standbyNotBefore = this.now() + Math.min(QUOTA_BACKOFF_MAX_MS, QUOTA_BACKOFF_BASE_MS * 2 ** this.standbyQuotaFails++);
    this.discardStandby();
    if (this.byReason()) this.refreshFails++;
    this.retryRefresh();
  }

  private discardStandby(): void {
    const sb = this.standby;
    if (!sb) return;
    this.standby = null;
    this.clearStandbyTimers(sb);
    try { sb.session?.close(); } catch { /* already closed */ }
  }

  private clearStandbyTimers(sb: Standby): void {
    if (sb.setupTimer) clearTimeout(sb.setupTimer);
    if (sb.pollTimer) clearInterval(sb.pollTimer);
    if (sb.forceTimer) clearTimeout(sb.forceTimer);
  }

  private stopSpokenTimer(): void { if (this.spokenTimer) { clearTimeout(this.spokenTimer); this.spokenTimer = null; } }

  private resetToolState(): void {
    this.stopSpokenTimer(); this.clearRefreshTimer(); this.spoken = null; this.turnsOnSession = 0; this.rotateDue = null; this.emittedCalls.clear(); this.noCalls.clear(); this.untranscribed = 'no'; this.hurried = false;
  }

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
    this.session = null;
    if (!this.stopping && this.promote()) return;
    this.discardStandby(); this.resetToolState();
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
