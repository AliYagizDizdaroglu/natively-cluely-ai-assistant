var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// .claude/wt-n5/electron/audio/GeminiLiveRouter.ts
var GeminiLiveRouter_exports = {};
__export(GeminiLiveRouter_exports, {
  FOLLOWUP_CAP_MS: () => FOLLOWUP_CAP_MS,
  GeminiLiveRouter: () => GeminiLiveRouter,
  HANDLE_QUESTION_TOOL: () => HANDLE_QUESTION_TOOL,
  LIVE_LISTENER_PROMPT: () => LIVE_LISTENER_PROMPT,
  LIVE_ROUTER_MODEL: () => LIVE_ROUTER_MODEL,
  hasQuestionSubstance: () => hasQuestionSubstance,
  isFollowUpQuestion: () => isFollowUpQuestion,
  liveCategoryToIntent: () => liveCategoryToIntent,
  parseTimeLeftMs: () => parseTimeLeftMs,
  questionContentWords: () => questionContentWords,
  resampleTo16kMono: () => resampleTo16kMono
});
module.exports = __toCommonJS(GeminiLiveRouter_exports);
var import_events = require("events");
var LIVE_ROUTER_MODEL = process.env.NATIVELY_LIVE_MODEL || "gemini-3.1-flash-live-preview";
var LIVE_LISTENER_PROMPT = `You are a silent meeting listener embedded in an interview-assistant app. You NEVER speak or answer out loud.
Your ONLY job: when the interviewer asks the candidate a question (or gives a task), call handle_question with:
- question: the question as asked, cleaned up. When it depends on what the interviewer said just before it \u2014 a scenario, numbers, constraints, a system being described \u2014 include those sentences too, so the question stands on its own; otherwise one clear sentence. Do not call the tool while the interviewer is still setting up a scenario: wait for the actual question, then report the whole thing once
- category: "coding_heavy" if answering well requires writing code, implementing an algorithm/data structure, complexity analysis, or detailed system design; otherwise "behavioral" for experience/situational/personal questions; otherwise "verbal_technical" for conceptual technical questions answerable in speech.
Never produce audio. Never answer the question yourself. If speech is not a question for the candidate, do nothing.`;
var HANDLE_QUESTION_TOOL = {
  functionDeclarations: [
    {
      name: "handle_question",
      description: "Report a question the interviewer just asked, with routing category.",
      parameters: {
        type: "OBJECT",
        properties: {
          question: { type: "STRING" },
          category: {
            type: "STRING",
            enum: ["behavioral", "verbal_technical", "coding_heavy"]
          }
        },
        required: ["question", "category"]
      }
    }
  ]
};
var FUNCTION_WORDS = /* @__PURE__ */ new Set([
  "a",
  "about",
  "an",
  "and",
  "any",
  "are",
  "as",
  "at",
  "be",
  "been",
  "but",
  "by",
  "can",
  "could",
  "did",
  "do",
  "does",
  "for",
  "from",
  "had",
  "has",
  "have",
  "how",
  "i",
  "if",
  "in",
  "is",
  "it",
  "its",
  "just",
  "like",
  "may",
  "me",
  "might",
  "much",
  "my",
  "of",
  "on",
  "or",
  "our",
  "out",
  "should",
  "so",
  "some",
  "that",
  "the",
  "their",
  "them",
  "then",
  "there",
  "these",
  "they",
  "this",
  "to",
  "um",
  "up",
  "us",
  "was",
  "we",
  "were",
  "what",
  "when",
  "where",
  "which",
  "who",
  "why",
  "will",
  "with",
  "would",
  "you",
  "your",
  // Added 2026-12-15 with MIN_CONTENT_WORDS = 1: at one word the floor must also reject words that
  // carry no subject matter - back-channels ("Okay.", "Hmm?", "Right?", "Okay, cool.", "Sorry?"),
  // negation and placeholders ("What is not?", "Which one?") and "Go on?".
  "ah",
  "alright",
  "cool",
  "else",
  "exactly",
  "fine",
  "go",
  "good",
  "gotcha",
  "great",
  "hm",
  "hmm",
  "huh",
  "indeed",
  "interesting",
  "mhm",
  "mm",
  "nice",
  "no",
  "not",
  "oh",
  "ok",
  "okay",
  "one",
  "ones",
  "pardon",
  "really",
  "right",
  "sorry",
  "such",
  "sure",
  "thank",
  "thanks",
  "uh",
  "well",
  "yeah",
  "yep",
  "yes",
  "yup",
  "anything",
  "something",
  "uh-huh",
  "mm-hmm",
  "mm-hm"
]);
var MIN_CONTENT_WORDS = 1;
function questionContentWords(question) {
  const words = question.toLowerCase().match(/[a-z][a-z'-]*/g) ?? [];
  return [...new Set(words.filter((w) => w.length > 1 && !FUNCTION_WORDS.has(w)))];
}
function hasQuestionSubstance(question) {
  return questionContentWords(question).length >= MIN_CONTENT_WORDS;
}
var FOLLOWUP_CAP_MS = 18e4;
var FOLLOWUP_SHAPES = [
  /^(?:and |but |so )?why(?: not| so| that one| this one| that| is that)?$/,
  /^how (?:so|come)$/,
  /^(?:and )?which (?:one|ones|of those|of them)$/,
  /^(?:and )?what (?:else|next)$/,
  /^(?:and )?(?:then )?what happened(?: next)?$/,
  /^and then$/,
  /^then what$/,
  /^(?:such as|like what|for example|for instance|(?:is there |was there )?anything else|something else)$/,
  /^(?:and |but |so )?what would you do (?:differently|instead|next)$/
];
var LEADING_FILLER = /^(?:(?:okay|ok|alright|right|sure|so|well|yeah|yes|no|hmm|really|interesting|great|good|cool|i see|got it)\s+)+/;
function isFollowUpQuestion(question) {
  const q = question.trim();
  if (!/\?$/.test(q)) return false;
  const body = q.toLowerCase().replace(/[^a-z' ]/g, " ").replace(/\s+/g, " ").trim().replace(LEADING_FILLER, "");
  return FOLLOWUP_SHAPES.some((re) => re.test(body));
}
function liveCategoryToIntent(category) {
  if (category === "coding_heavy") return "coding";
  if (category === "behavioral") return "behavioral";
  return "verbal";
}
function resampleTo16kMono(raw, inputRate, numChannels = 1) {
  const TARGET_RATE = 16e3;
  const numSamples = Math.floor(raw.length / 2);
  const inputS16 = new Int16Array(numSamples);
  for (let i = 0; i < numSamples; i++) {
    inputS16[i] = raw.readInt16LE(i * 2);
  }
  if (inputRate === TARGET_RATE && numChannels === 1) {
    return Buffer.from(inputS16.buffer, inputS16.byteOffset, inputS16.byteLength);
  }
  let monoS16;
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
var QUICK_RECONNECT_ATTEMPTS = 3;
var RECONNECT_BASE_DELAY_MS = 300;
var SLOW_RETRY_INTERVAL_MS = 15e3;
var QUOTA_BACKOFF_BASE_MS = 5e3;
var QUOTA_BACKOFF_MAX_MS = 6e4;
var DUPLICATE_WINDOW_MS = 1e4;
var DRAIN_MAX_MS = 3e4;
var DRAIN_FALLBACK_MS = 15e3;
var DRAIN_TEE_MAX_MS = 1e4;
var WATCHDOG_GRACE_MS = 6e3;
var WATCHDOG_MISSES = 2;
var WATCHDOG_MIN_INTERVAL_MS = 12e4;
var GAP_BUFFER_MAX_BYTES = 16e3 * 2 * 20;
function parseTimeLeftMs(raw) {
  const m = typeof raw === "string" ? /^(\d+(?:\.\d+)?)s$/.exec(raw) : null;
  return m ? Math.round(parseFloat(m[1]) * 1e3) : null;
}
var defaultConnect = async ({ apiKey, model, config, callbacks }) => {
  const { GoogleGenAI } = require("@google/genai");
  const ai = new GoogleGenAI({ apiKey, apiVersion: "v1beta" });
  return ai.live.connect({ model, config, callbacks });
};
var GeminiLiveRouter = class extends import_events.EventEmitter {
  constructor(getApiKey, connectFn = defaultConnect, model = LIVE_ROUTER_MODEL) {
    super();
    this.getApiKey = getApiKey;
    this.connectFn = connectFn;
    this.model = model;
  }
  session = null;
  state = "idle";
  resumptionHandle = null;
  reconnectAttempts = 0;
  stopping = false;
  inSlowRetry = false;
  reconnectTimer = null;
  /** Consecutive quota closes; reset once a session carries real traffic. */
  quotaCloses = 0;
  recentQuestions = [];
  gapBuffer = [];
  gapBufferBytes = 0;
  /** Bumped on every connect, goAway and stop; a callback from an older generation is stale (DIAG Q1). */
  generation = 0;
  /** Stuck-Live watchdog state (see WATCHDOG_*). */
  detectorOnly = 0;
  pendingMisses = [];
  lastLiveReportAt = null;
  lastWatchdogAt = null;
  lastResumable = null;
  lastTurnCompleteAt = null;
  /** The session a goAway left listening (see DRAIN_*); only its tool calls are handled. At most one. */
  drain = null;
  getModel() {
    return this.model;
  }
  getState() {
    return this.state;
  }
  async start() {
    this.stopping = false;
    this.reconnectAttempts = 0;
    await this.connect();
  }
  stop() {
    this.stopping = true;
    this.generation++;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.gapBuffer = [];
    this.gapBufferBytes = 0;
    this.endDrain("stop");
    this.clearPendingMisses();
    this.detectorOnly = 0;
    this.lastWatchdogAt = null;
    const session = this.session;
    this.session = null;
    try {
      session?.close();
    } catch {
    }
    this.setState("stopped");
  }
  /**
   * Tee point for interviewer-channel PCM (called next to googleSTT.write).
   * Resamples to the Live API's required 16kHz mono PCM16 and streams it.
   * While disconnected (initial connect, goAway reconnect, network blip) the
   * audio is ring-buffered and replayed on reconnect so no question is lost.
   * Callers never need to guard — idle/stopped states drop silently.
   */
  write(chunk, sampleRate, numChannels = 1) {
    if (this.state === "idle" || this.state === "stopped" || this.stopping) return;
    try {
      const pcm = resampleTo16kMono(chunk, sampleRate, numChannels);
      if (pcm.length === 0) return;
      const audio = { data: pcm.toString("base64"), mimeType: "audio/pcm;rate=16000" };
      if (this.state === "connected" && this.session) {
        this.session.sendRealtimeInput({ audio });
      } else {
        this.bufferGapAudio(pcm);
      }
      this.teeToDrain(audio);
    } catch (err) {
      console.warn("[LiveRouter] write failed:", err?.message ?? err);
    }
  }
  /** Keep feeding the draining session so a question it is in the middle of hearing still ends and gets reported. */
  teeToDrain(audio) {
    const d = this.drain;
    if (!d || d.teeStopped) return;
    if (Date.now() - d.startedAt >= DRAIN_TEE_MAX_MS) {
      d.teeStopped = true;
      return;
    }
    try {
      d.session.sendRealtimeInput({ audio });
    } catch (err) {
      console.warn("[LiveRouter] drain send failed:", err?.message ?? err);
      this.endDrain("send-failed");
    }
  }
  /** Idempotent. Clears the drain state first so a synchronous onclose from close() finds no drain. */
  endDrain(reason) {
    const d = this.drain;
    if (!d) return;
    this.drain = null;
    clearTimeout(d.timer);
    if (reason !== "closed") {
      try {
        d.session.close();
      } catch {
      }
    }
    console.log(`[LiveRouter] drain end gen=${d.gen} reason=${reason} after=${Date.now() - d.startedAt}ms reports=${d.reports}`);
  }
  bufferGapAudio(pcm16k) {
    this.gapBuffer.push(pcm16k);
    this.gapBufferBytes += pcm16k.length;
    while (this.gapBufferBytes > GAP_BUFFER_MAX_BYTES && this.gapBuffer.length > 0) {
      const dropped = this.gapBuffer.shift();
      this.gapBufferBytes -= dropped.length;
    }
  }
  /** Replay audio captured while disconnected. Server accepts faster-than-realtime input. */
  maybeFlushGapBuffer() {
    if (this.state !== "connected" || !this.session || this.gapBuffer.length === 0) return;
    const chunks = this.gapBuffer;
    this.gapBuffer = [];
    this.gapBufferBytes = 0;
    console.log(`[LiveRouter] replaying ${chunks.length} buffered gap chunk(s)`);
    for (const pcm of chunks) {
      try {
        this.session.sendRealtimeInput({
          audio: { data: pcm.toString("base64"), mimeType: "audio/pcm;rate=16000" }
        });
      } catch (err) {
        console.warn("[LiveRouter] gap replay failed:", err?.message ?? err);
        return;
      }
    }
  }
  setState(state, reason) {
    this.state = state;
    const payload = reason ? { state, reason } : { state };
    this.emit("status", payload);
  }
  async connect() {
    const gen = ++this.generation;
    const apiKey = this.getApiKey();
    if (!apiKey) {
      if (!this.inSlowRetry) {
        this.setState("failed", "No Gemini API key configured");
        this.inSlowRetry = true;
      }
      this.scheduleSlowRetry();
      return;
    }
    if (!this.inSlowRetry) {
      this.setState(this.reconnectAttempts > 0 ? "reconnecting" : "connecting");
    }
    try {
      const session = await this.connectFn({
        apiKey,
        model: this.model,
        config: {
          // AUDIO is the only modality live models accept; the listener prompt
          // keeps the model silent, so no audio is actually generated.
          responseModalities: ["AUDIO"],
          systemInstruction: { parts: [{ text: LIVE_LISTENER_PROMPT }] },
          tools: [HANDLE_QUESTION_TOOL],
          inputAudioTranscription: {},
          sessionResumption: this.resumptionHandle ? { handle: this.resumptionHandle } : {},
          contextWindowCompression: { slidingWindow: {} }
        },
        callbacks: {
          onopen: () => {
            if (gen !== this.generation) return;
            this.reconnectAttempts = 0;
            this.inSlowRetry = false;
            this.setState("connected");
            this.maybeFlushGapBuffer();
          },
          onmessage: (msg) => {
            if (gen === this.generation) this.handleMessage(msg);
            else if (this.drain && gen === this.drain.gen) this.handleDrainMessage(msg);
          },
          onerror: (e) => {
            console.warn("[LiveRouter] ws error:", e?.message ?? e);
          },
          onclose: (e) => this.handleClose(e, gen)
        }
      });
      if (this.stopping || gen !== this.generation) {
        try {
          session.close();
        } catch {
        }
        return;
      }
      this.session = session;
      this.maybeFlushGapBuffer();
    } catch (err) {
      this.handleClose({ reason: err?.message ?? String(err) }, gen);
    }
  }
  handleMessage(msg) {
    if (this.quotaCloses && (msg?.serverContent || msg?.toolCall)) this.quotaCloses = 0;
    const update = msg?.sessionResumptionUpdate;
    if (update?.resumable && update?.newHandle) {
      this.resumptionHandle = update.newHandle;
    }
    if (typeof update?.resumable === "boolean" && update.resumable !== this.lastResumable) {
      this.lastResumable = update.resumable;
      console.log(`[LiveRouter] resumable=${update.resumable} gen=${this.generation}`);
    }
    if (msg?.serverContent?.turnComplete) {
      this.lastTurnCompleteAt = Date.now();
      console.log(`[LiveRouter] turnComplete gen=${this.generation}`);
    }
    if (msg?.goAway) {
      const session = this.session;
      const raw = msg.goAway.timeLeft;
      this.endDrain("superseded");
      if (session) {
        const timeLeftMs = parseTimeLeftMs(raw);
        const capped = timeLeftMs !== null && timeLeftMs > DRAIN_MAX_MS;
        const ms = timeLeftMs === null ? DRAIN_FALLBACK_MS : Math.min(timeLeftMs, DRAIN_MAX_MS);
        const gen = this.generation;
        const timer = setTimeout(() => this.endDrain(capped ? "cap" : "timeLeft"), ms);
        timer.unref?.();
        this.drain = { session, gen, startedAt: Date.now(), timer, reports: 0, teeStopped: false };
      }
      console.log(`[LiveRouter] goAway gen=${this.generation} timeLeft=${raw ?? "-"} drain=${this.drain ? "on" : "off"} resumable=${this.lastResumable ?? "-"} sinceTurnComplete=${this.lastTurnCompleteAt === null ? "-" : Date.now() - this.lastTurnCompleteAt + "ms"}`);
      this.session = null;
      this.generation++;
      this.scheduleReconnect("server goAway (connection time limit)");
      return;
    }
    this.handleToolCalls(msg?.toolCall?.functionCalls, this.session, false);
    const captionText = msg?.serverContent?.inputTranscription?.text;
    if (captionText) {
      this.emit("caption", { text: captionText });
    }
  }
  /** A draining session: only its tool calls count. Captions would double the [LiveCaption] lines, the new session resumed from the pre-goAway handle. */
  handleDrainMessage(msg) {
    if (this.drain) this.handleToolCalls(msg?.toolCall?.functionCalls, this.drain.session, true);
  }
  handleToolCalls(calls, ackSession, fromDrain) {
    if (Array.isArray(calls)) {
      for (const fc of calls) {
        if (fc?.name !== "handle_question") continue;
        if (!fromDrain) {
          this.detectorOnly = 0;
          this.lastLiveReportAt = Date.now();
          this.clearPendingMisses();
        }
        if (fromDrain && this.drain) {
          this.drain.reports++;
          this.drain.teeStopped = true;
          console.log(`[LiveRouter] drain report gen=${this.drain.gen} +${Date.now() - this.drain.startedAt}ms`);
        }
        try {
          ackSession?.sendToolResponse({
            functionResponses: [
              { id: fc.id, name: fc.name, response: { result: "ok" } }
            ]
          });
        } catch {
        }
        const question = String(fc?.args?.question ?? "").trim();
        const rawCategory = String(fc?.args?.category ?? "verbal_technical");
        const category = ["behavioral", "verbal_technical", "coding_heavy"].includes(rawCategory) ? rawCategory : "verbal_technical";
        if (!question) continue;
        let followUp = false;
        if (!hasQuestionSubstance(question)) {
          followUp = this.lastAnsweredAt !== null && !this.topicMoved && Date.now() - this.lastAnsweredAt <= FOLLOWUP_CAP_MS && isFollowUpQuestion(question);
          if (!followUp) {
            console.log(`[LiveRouter] ignored fragment (no subject matter): "${question}"`);
            continue;
          }
          console.log(`[LiveRouter] kept follow-up (${Date.now() - this.lastAnsweredAt}ms after the last answer): "${question}"`);
        }
        if (this.isDuplicate(question)) continue;
        const event = {
          question,
          category,
          intent: liveCategoryToIntent(category),
          ...followUp ? { followUp: true } : {},
          ...fromDrain ? { src: "drain" } : {}
        };
        this.emit("question", event);
      }
    }
  }
  clearPendingMisses() {
    for (const t of this.pendingMisses) clearTimeout(t);
    this.pendingMisses = [];
  }
  /**
   * main.ts calls this when the turn dispatches a question Live had not claimed. Counted only after
   * WATCHDOG_GRACE_MS with no Live report, and only while connected: a miss during a reconnect gap is no
   * evidence of a stuck session (the count is kept, not reset).
   */
  noteDetectorOnlyQuestion() {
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
  unwatchable() {
    if (this.stopping) return "stopped";
    if (this.state !== "connected") return this.state;
    return this.session ? null : "reconnecting";
  }
  confirmDetectorOnly() {
    const now = Date.now();
    const since = this.lastLiveReportAt === null ? "never" : `${now - this.lastLiveReportAt}ms`;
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
      `[LiveRouter] watchdog: reconnecting fresh (${this.detectorOnly} detector-only questions, no Live report for ${since}, resumable=${this.lastResumable ?? "-"}, sinceTurnComplete=${this.lastTurnCompleteAt === null ? "-" : now - this.lastTurnCompleteAt + "ms"})`
    );
    this.lastWatchdogAt = now;
    this.detectorOnly = 0;
    this.clearPendingMisses();
    this.resumptionHandle = null;
    const stuck = this.session;
    this.session = null;
    this.generation++;
    try {
      stuck?.close();
    } catch {
    }
    this.scheduleReconnect("watchdog: stuck session");
  }
  lastAnsweredAt = null;
  /** main.ts calls this when an answer is committed to the screen: it opens the follow-up window. */
  noteAnswered(at = Date.now()) {
    this.lastAnsweredAt = at;
    this.topicMoved = false;
  }
  topicMoved = false;
  /** main.ts calls this when the turn dispatches an interviewer question: the answered one is no longer the topic. A later noteAnswered reopens it for the new question. */
  noteInterviewerQuestion() {
    this.topicMoved = true;
  }
  isDuplicate(question) {
    const now = Date.now();
    const norm = question.toLowerCase().replace(/[^a-z0-9 ]/g, "").trim();
    this.recentQuestions = this.recentQuestions.filter(
      (q) => now - q.at < DUPLICATE_WINDOW_MS
    );
    if (this.recentQuestions.some((q) => q.text === norm)) return true;
    this.recentQuestions.push({ text: norm, at: now });
    return false;
  }
  handleClose(e, gen) {
    const stale = gen !== this.generation;
    const reason = e?.reason ? String(e.reason) : "connection closed";
    const draining = this.drain !== null && gen === this.drain.gen;
    console.log(`[LiveRouter] close gen=${gen} code=${e?.code ?? "-"} reason=${reason} stale=${draining ? "drain" : stale ? "yes" : "no"}`);
    if (draining) {
      this.endDrain("closed");
      return;
    }
    if (stale) return;
    this.session = null;
    if (this.stopping) return;
    if (/quota|resource_exhausted/i.test(reason)) {
      this.quotaCloses++;
      this.resumptionHandle = null;
      const delay = Math.min(QUOTA_BACKOFF_MAX_MS, QUOTA_BACKOFF_BASE_MS * 2 ** (this.quotaCloses - 1));
      console.warn(`[LiveRouter] quota close #${this.quotaCloses} \u2014 backing off ${delay}ms, reconnecting fresh`);
      if (!this.inSlowRetry) this.setState("reconnecting", "quota backoff");
      if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
      this.reconnectTimer = setTimeout(() => {
        this.reconnectTimer = null;
        if (!this.stopping) void this.connect();
      }, delay);
      this.reconnectTimer.unref?.();
      return;
    }
    if (this.resumptionHandle && /expired/i.test(reason)) {
      console.warn("[LiveRouter] resumption handle expired \u2014 reconnecting without it");
      this.resumptionHandle = null;
    }
    this.scheduleReconnect(reason);
  }
  scheduleReconnect(reason) {
    if (this.stopping) return;
    if (this.reconnectTimer) return;
    if (this.reconnectAttempts >= QUICK_RECONNECT_ATTEMPTS) {
      if (!this.inSlowRetry) {
        console.error(
          `[LiveRouter] ${QUICK_RECONNECT_ATTEMPTS} quick attempts failed (${reason}) \u2014 visible-failed, retrying every ${SLOW_RETRY_INTERVAL_MS / 1e3}s`
        );
        this.setState("failed", reason);
        this.inSlowRetry = true;
      } else {
        console.warn(`[LiveRouter] slow retry failed (${reason}) \u2014 next in ${SLOW_RETRY_INTERVAL_MS / 1e3}s`);
      }
      this.scheduleSlowRetry();
      return;
    }
    this.reconnectAttempts++;
    const delay = RECONNECT_BASE_DELAY_MS * this.reconnectAttempts;
    console.warn(
      `[LiveRouter] reconnecting (attempt ${this.reconnectAttempts}/${QUICK_RECONNECT_ATTEMPTS}) in ${delay}ms \u2014 ${reason}`
    );
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.stopping) void this.connect();
    }, delay);
    this.reconnectTimer.unref?.();
  }
  scheduleSlowRetry() {
    if (this.stopping || this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.stopping) void this.connect();
    }, SLOW_RETRY_INTERVAL_MS);
    this.reconnectTimer.unref?.();
  }
};
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  FOLLOWUP_CAP_MS,
  GeminiLiveRouter,
  HANDLE_QUESTION_TOOL,
  LIVE_LISTENER_PROMPT,
  LIVE_ROUTER_MODEL,
  hasQuestionSubstance,
  isFollowUpQuestion,
  liveCategoryToIntent,
  parseTimeLeftMs,
  questionContentWords,
  resampleTo16kMono
});
