// IntelligenceEngine.ts
// LLM mode routing and orchestration.
// Extracted from IntelligenceManager to decouple LLM logic from state management.

import { answerContext } from './llm/promptCapture';
import { activeCallTimings } from './services/callTimings';
import { EventEmitter } from 'events';
import { LLMHelper } from './LLMHelper';
import { SessionTracker, TranscriptSegment, SuggestionTrigger, ContextItem } from './SessionTracker';
import {
    AnswerLLM, AssistLLM, BrainstormLLM, ClarifyLLM, CodeHintLLM, FollowUpLLM, RecapLLM,
    FollowUpQuestionsLLM, WhatToAnswerLLM,
    prepareTranscriptForWhatToAnswer, buildTemporalContext,
    AssistantResponse as LLMAssistantResponse, classifyIntent
} from './llm';
import { getAnswerShapeGuidance, IntentResult } from './llm/IntentClassifier';
import { NO_ANSWER_SENTINEL } from './llm/WhatToAnswerLLM';
import { guardChatStream } from './llm/answerGuardChat';
import { ANSWER_RESTART } from './llm/streamTaps';
import { pinSettledQuestion } from './llm/lastInterviewerTurn';
import { withParentExchange } from './llm/followUpParent';
import { earlierQuestionEnabled, buildEarlierQuestion, interviewerLinesBefore } from './llm/earlierQuestion';
import { CUE_MAX_LINES, CUE_MAX_WORDS } from './llm/prompts';
import { trimCues } from './llm/verbalStreamFilter';
import { AnswerTimeoutError } from './llm/AnswerTimeoutError';
import { answerCapMs } from './services/turnFeed';

// Mode types
export type IntelligenceMode = 'idle' | 'assist' | 'what_to_say' | 'follow_up' | 'recap' | 'clarify' | 'manual' | 'follow_up_questions' | 'code_hint' | 'brainstorm';

// Refinement intent detection (refined to avoid false positives)
function detectRefinementIntent(userText: string): { isRefinement: boolean; intent: string } {
    const lowercased = userText.toLowerCase().trim();
    const refinementPatterns = [
        { pattern: /make it longer|expand on this|elaborate more/i, intent: 'expand' },
        { pattern: /rephrase that|say it differently|put it another way/i, intent: 'rephrase' },
        { pattern: /give me an example|provide an instance/i, intent: 'add_example' },
        { pattern: /make it more confident|be more assertive|sound stronger/i, intent: 'more_confident' },
        { pattern: /make it casual|be less formal|sound relaxed/i, intent: 'more_casual' },
        { pattern: /make it formal|be more professional|sound professional/i, intent: 'more_formal' },
        { pattern: /simplify this|make it simpler|explain specifically/i, intent: 'simplify' },
    ];

    for (const { pattern, intent } of refinementPatterns) {
        if (pattern.test(lowercased)) {
            return { isRefinement: true, intent };
        }
    }

    return { isRefinement: false, intent: '' };
}

// Events emitted by IntelligenceEngine
export interface IntelligenceModeEvents {
    'assist_update': (insight: string) => void;
    'suggested_answer': (answer: string, question: string, confidence: number, replace?: boolean, turnId?: number) => void;
    'suggested_answer_token': (token: string, question: string, confidence: number, replace?: boolean, cues?: string[], turnId?: number, restart?: boolean) => void;
    'suggested_answer_source': (label: string, turnId?: number) => void;
    /**
     * Fired from a finally on every exit of runWhatShouldISay that carries a turnId (plan rev 2 I2). `generationId` is the
     * stream's own generation (rev 2 I1): a superseded stream's end can arrive after the replacing stream started, and
     * carries a different id from the replacing stream's end. null when the call left before a stream's generation existed.
     */
    'suggested_answer_end': (turnId: number | null, kind: 'completed' | 'aborted' | 'failed', generationId?: number | null) => void;
    'refined_answer': (answer: string, intent: string) => void;
    'refined_answer_token': (token: string, intent: string) => void;
    'recap': (summary: string) => void;
    'recap_token': (token: string) => void;
    'clarify': (clarification: string) => void;
    'clarify_token': (token: string) => void;
    'follow_up_questions_update': (questions: string) => void;
    'follow_up_questions_token': (token: string) => void;
    'manual_answer_started': () => void;
    'manual_answer_result': (answer: string, question: string) => void;
    'mode_changed': (mode: IntelligenceMode) => void;
    'error': (error: Error, mode: IntelligenceMode) => void;
    'transcript-segment-final': (segment: TranscriptSegment) => void;
    'speaker-change': (prevSpeaker: string, newSpeaker: string) => void;
}

export class IntelligenceEngine extends EventEmitter {
    // Mode state
    private activeMode: IntelligenceMode = 'idle';

    // Mode-specific LLMs
    private answerLLM: AnswerLLM | null = null;
    private assistLLM: AssistLLM | null = null;
    private clarifyLLM: ClarifyLLM | null = null;
    private followUpLLM: FollowUpLLM | null = null;
    private recapLLM: RecapLLM | null = null;
    private followUpQuestionsLLM: FollowUpQuestionsLLM | null = null;
    private whatToAnswerLLM: WhatToAnswerLLM | null = null;
    private codeHintLLM: CodeHintLLM | null = null;
    private brainstormLLM: BrainstormLLM | null = null;

    // Concurrency tracking
    private assistCancellationToken: AbortController | null = null;
    private currentGenerationId: number = 0;
    /**
     * Bundle-2 R16b: the current generation's own abort controller. Starting any new generation aborts the previous one's at once, which
     * stops its requests and hedge legs (the token check below only noticed at the old stream's NEXT token). A silent first-token wait
     * would otherwise run on. Its signal is also what the first-token cap fires (R16).
     */
    private generationAbort: AbortController | null = null;

    private startGeneration(): number {
        this.generationAbort?.abort();
        this.generationAbort = null;
        return ++this.currentGenerationId;
    }
    /** I1: the answer queue gave up on a generation that never emitted a token (any path): abort its requests; it ends `aborted`. */
    abortCurrentAnswer(): void {
        this.startGeneration();
    }
    /** Where a turn's finished answer goes instead of the session (the router arbiter, main.ts). null = today's path. */
    private turnHistorySink: ((turnId: number, text: string, question?: string) => void) | null = null;

    // Keep reference to LLMHelper for client access
    private llmHelper: LLMHelper;

    // Reference to SessionTracker for context
    private session: SessionTracker;

    // Timestamps for tracking
    private lastTranscriptTime: number = 0;
    private lastTriggerTime: number = 0;
    private readonly triggerCooldown: number = 3000; // 3 seconds

    // Speaker tracking for detector events
    private lastSpeaker: string | null = null;

    constructor(llmHelper: LLMHelper, session: SessionTracker) {
        super();
        this.llmHelper = llmHelper;
        this.session = session;
        this.initializeLLMs();
    }

    setTurnHistorySink(sink: ((turnId: number, text: string, question?: string) => void) | null): void {
        this.turnHistorySink = sink;
    }

    getLLMHelper(): LLMHelper {
        return this.llmHelper;
    }

    getRecapLLM(): RecapLLM | null {
        return this.recapLLM;
    }

    // ============================================
    // LLM Initialization
    // ============================================

    /**
     * Initialize or Re-Initialize mode-specific LLMs with shared Gemini client and Groq client
     * Must be called after API keys are updated.
     */
    initializeLLMs(): void {
        console.log(`[IntelligenceEngine] Initializing LLMs with LLMHelper`);
        this.answerLLM = new AnswerLLM(this.llmHelper);
        this.assistLLM = new AssistLLM(this.llmHelper);
        this.clarifyLLM = new ClarifyLLM(this.llmHelper);
        this.followUpLLM = new FollowUpLLM(this.llmHelper);
        this.recapLLM = new RecapLLM(this.llmHelper);
        this.followUpQuestionsLLM = new FollowUpQuestionsLLM(this.llmHelper);
        this.whatToAnswerLLM = new WhatToAnswerLLM(this.llmHelper);
        this.codeHintLLM = new CodeHintLLM(this.llmHelper);
        this.brainstormLLM = new BrainstormLLM(this.llmHelper);

        // Sync RecapLLM reference to SessionTracker for epoch compaction
        this.session.setRecapLLM(this.recapLLM);
    }

    reinitializeLLMs(): void {
        this.initializeLLMs();
    }

    // ============================================
    // Transcript Handling (delegates to SessionTracker)
    // ============================================

    /**
     * Process transcript from native audio, and trigger follow-up if appropriate
     */
    handleTranscript(segment: TranscriptSegment, skipRefinementCheck: boolean = false): void {
        const result = this.session.handleTranscript(segment);
        this.lastTranscriptTime = Date.now();

        // Check for follow-up intent if user is speaking
        if (result && !skipRefinementCheck && result.role === 'user' && this.session.getLastAssistantMessage()) {
            const { isRefinement, intent } = detectRefinementIntent(segment.text.trim());
            if (isRefinement) {
                this.runFollowUp(intent, segment.text.trim());
            }
        }

        // Emit detector events
        if (segment.final) {
            // Phase 1 latency instrumentation: every final segment resets the
            // QuestionDetector silence-debounce timer. Counting these per
            // utterance pins debounce-stacking as a latency contributor.
            console.log(`[Engine-timing] segment-final speaker=${segment.speaker} textLen=${segment.text.length}`);
            this.emit('transcript-segment-final', segment);
        }
        if (this.lastSpeaker !== null && this.lastSpeaker !== segment.speaker) {
            this.emit('speaker-change', this.lastSpeaker, segment.speaker);
        }
        this.lastSpeaker = segment.speaker;
    }

    /**
     * Handle suggestion trigger from native audio service
     * This is the primary auto-trigger path
     */
    async handleSuggestionTrigger(trigger: SuggestionTrigger): Promise<void> {
        if (trigger.confidence < 0.5) {
            return;
        }
        await this.runWhatShouldISay(trigger.lastQuestion, trigger.confidence);
    }

    // ============================================
    // Mode Executors
    // ============================================

    /**
     * MODE 1: Assist (Passive)
     * Low-priority observational insights
     */
    async runAssistMode(): Promise<string | null> {
        if (this.activeMode !== 'idle' && this.activeMode !== 'assist') {
            return null;
        }

        if (this.assistCancellationToken) {
            this.assistCancellationToken.abort();
        }

        this.assistCancellationToken = new AbortController();
        this.setMode('assist');

        try {
            if (!this.assistLLM) {
                this.setMode('idle');
                return null;
            }

            const context = this.session.getFormattedContext(60);
            if (!context) {
                this.setMode('idle');
                return null;
            }

            const insight = await this.assistLLM.generate(context);

            if (this.assistCancellationToken?.signal.aborted) {
                return null;
            }

            if (insight) {
                this.emit('assist_update', insight);
            }
            this.setMode('idle');
            return insight;

        } catch (error) {
            if ((error as Error).name === 'AbortError') {
                return null;
            }
            this.emit('error', error as Error, 'assist');
            this.setMode('idle');
            return null;
        }
    }

    /**
     * MODE 2: What Should I Say (Primary)
     * Manual trigger - uses clean transcript pipeline for question inference
     * NEVER returns null - always provides a usable response
     */
    async runWhatShouldISay(
        question?: string,
        confidence: number = 0.8,
        imagePaths?: string[],
        options: {
            intentOverride?: 'verbal' | 'coding' | 'behavioral';
            contextOverride?: string;
            bypassCooldown?: boolean;
            /** "Answer now with Flash Lite" — skip the deep model, answer fast. */
            forceFastModel?: boolean;
            /** The Live ear's texts of the dispatched turn (main.ts turn dispatch). */
            liveTexts?: string[];
            /** This answer replaces the one shown for the same turn — main.ts supersede. */
            replaceAnswer?: boolean;
            /** The machine turn's id on the auto turn path (main.ts turn dispatch/supersede); absent or null elsewhere. Spec 2026-10-03 §3.1. */
            turnId?: number | null;
        } = {}
    ): Promise<string | null> {
        // The turn travels with the async chain, so a prompt captured deep in LLMHelper can name it.
        return answerContext.run({ turn: options.turnId ?? null }, () => this.answerWhatShouldISay(question, confidence, imagePaths, options));
    }

    private async answerWhatShouldISay(
        question: string | undefined,
        confidence: number,
        imagePaths: string[] | undefined,
        options: NonNullable<Parameters<IntelligenceEngine['runWhatShouldISay']>[3]>,
    ): Promise<string | null> {
        // Plan rev 2 I2: with a turnId, EVERY exit below ends in exactly one suggested_answer_end, from the outer finally.
        // Default 'failed' covers a throw anywhere (including before the stream); the other kinds are set at their exits.
        // (The body is wrapped, not re-indented, to keep the diff to the lines that changed.)
        let endKind: 'completed' | 'aborted' | 'failed' = 'failed';
        let endGeneration: number | null = null;
        let capTimer: ReturnType<typeof setTimeout> | null = null;   // R16: this call's first-token cap, cleared in the finally below
        let unrecorded = '';   // R1 L3: emitted text that no history or usage row holds yet; logged on any exit that drops it
        try {
        const now = Date.now();

        // Bypass cooldown for explicit user actions: attached images (capture-and-
        // process intent), detected-question chip clicks (contextOverride), and
        // Live Mode auto-answers (bypassCooldown — the live model already judged
        // this a real interviewer question, like a chip). The cooldown exists to
        // debounce noisy auto-triggers — swallowing a deliberate answer makes the
        // feature appear dead.
        const isExplicitAction =
            (imagePaths && imagePaths.length > 0) || !!options.contextOverride || !!options.bypassCooldown;
        if (!isExplicitAction && now - this.lastTriggerTime < this.triggerCooldown) {
            endKind = 'aborted';
            return null;
        }

        if (this.assistCancellationToken) {
            this.assistCancellationToken.abort();
            this.assistCancellationToken = null;
        }

        this.setMode('what_to_say');
        this.lastTriggerTime = now;

        try {
            if (!this.whatToAnswerLLM) {
                if (!this.answerLLM) {
                    endKind = 'aborted';
                    this.setMode('idle');
                    return "Please configure your API Keys in Settings to use this feature.";
                }
                const context = options.contextOverride ?? this.session.getFormattedContext(180);
                const answer = await this.answerLLM.generate(question || '', context);
                if (answer) {
                    this.session.addAssistantMessage(answer);
                    this.emit('suggested_answer', answer, question || 'inferred', confidence, options.replaceAnswer === true, options.turnId ?? undefined);
                    endKind = 'completed';
                }
                this.setMode('idle');
                return answer || "Could you repeat that? I want to make sure I address your question properly.";
            }

            const contextItems = this.session.getContext(180);

            // The question this call was dispatched with — a Live sentence, a
            // detector chip, a clicked chip, a typed question. Pinned as the last
            // interviewer line of the prompt: on 2026-09-04 the prompt ended with
            // the raw STT tail instead ("Serving.", "What do you do?") and four
            // correctly dispatched questions were answered wrong (spec §1–2).
            const settled = question?.trim() ? question.trim() : null;

            // Inject latest interim transcript if available — never when a settled
            // question is pinned: the pin owns the last line, and an interim would
            // put a fragment back after it.
            const lastInterim = settled ? null : this.session.getLastInterimInterviewer();
            if (lastInterim && lastInterim.text.trim().length > 0) {
                const lastItem = contextItems[contextItems.length - 1];
                const isDuplicate = lastItem &&
                    lastItem.role === 'interviewer' &&
                    (lastItem.text === lastInterim.text || Math.abs(lastItem.timestamp - lastInterim.timestamp) < 1000);

                if (!isDuplicate) {
                    console.log(`[IntelligenceEngine] Injecting interim transcript: "${lastInterim.text.substring(0, 50)}..."`);
                    contextItems.push({
                        role: 'interviewer',
                        text: lastInterim.text,
                        timestamp: lastInterim.timestamp
                    });
                }
            }

            let preparedTranscript: string;
            let lastInterviewerTurn: string | null;
            if (options.contextOverride) {
                preparedTranscript = settled ? pinSettledQuestion(options.contextOverride, settled) : options.contextOverride;
                lastInterviewerTurn = question ?? null;
                console.log('[IntelligenceEngine] runWhatShouldISay: using contextOverride snapshot');
            } else {
                const transcriptTurns = withParentExchange(contextItems.map(item => ({
                    role: item.role,
                    text: item.text,
                    timestamp: item.timestamp
                })), this.session.getAssistantResponseHistory());
                if (transcriptTurns.length > contextItems.length) console.log('[IntelligenceEngine] runWhatShouldISay: previous exchange restored to the window (NATIVELY_FOLLOWUP_PARENT)');

                preparedTranscript = prepareTranscriptForWhatToAnswer(transcriptTurns, 12);
                if (settled) preparedTranscript = pinSettledQuestion(preparedTranscript, settled);

                lastInterviewerTurn = settled ?? (() => {
                    for (let i = contextItems.length - 1; i >= 0; i--) {
                        if (contextItems[i].role === 'interviewer') {
                            return contextItems[i].text;
                        }
                    }
                    return null;
                })();
            }
            // Full text, one line — the flight harness pairs it with the dispatch
            // line to prove chip and answer carry one text (spec §2.3, §6.2).
            if (settled) console.log(`[IntelligenceEngine] runWhatShouldISay: pinned question ${JSON.stringify(settled)}`);

            // Turn-based follow-up context (spec 2026-10-03 §3.5). The block is built from the ledger
            // BEFORE this call's own write, then the write, then ONE diag line — all synchronous, with
            // no await between them, so overlapping calls keep call order and a write can never change
            // the bytes of the call that makes it. Flag off: this step returns before anything is read,
            // built, logged or written (today's path). Any failure in here is today's prompt: the
            // answer, the history and the UI are untouched (§3.6). The diag line carries counts only:
            // `chars` is the block BUILT here; WhatToAnswerLLM drops it on the coding framing, which is
            // decided by classifyIntent after this line on the non-override path, so a coding call can
            // read `gate=block chars=N` with nothing inserted (plan review m3; STATES.md says so).
            let earlierQuestionBlock = '';
            try {
                if (earlierQuestionEnabled()) {
                    const t0 = Date.now();
                    const turnId = options.turnId ?? null;
                    const earlier = buildEarlierQuestion({
                        question: settled, turnId, supersede: options.replaceAnswer === true,
                        ledger: this.session.getAskedQuestions(), promptLines: interviewerLinesBefore(preparedTranscript),
                    });
                    if (settled) this.session.recordAskedQuestion(settled, turnId);
                    earlierQuestionBlock = earlier.block;
                    console.log(`[IntelligenceEngine] earlier question: gate=${earlier.why || 'block'} cue=${earlier.cue} chars=${earlier.block.length} turn=${turnId ?? 'none'} ms=${Date.now() - t0}`);
                }
            } catch (e) {
                earlierQuestionBlock = '';
                console.log(`[IntelligenceEngine] earlier question: gate=error cue=none chars=0 turn=${options.turnId ?? 'none'} ms=0 error=${JSON.stringify((e as Error)?.message ?? String(e))}`);
            }

            // temporalContext uses live state — this is a deliberate, accepted tradeoff
            // even when contextOverride is set (chip-click flow). Rationale:
            //   - Historical assistant responses (avoid-repetition signal) SHOULD reflect
            //     what we've already said in this meeting, including responses generated
            //     after the chip was detected. Repeating yourself is bad regardless of
            //     when the question was originally asked.
            //   - Tone signals from interviewer turns AFTER the snapshot will leak into
            //     this answer's tone analysis. Minor drift; acceptable because the
            //     answer-shaping signal (intentResult) already comes from the chip's
            //     pre-classified intent, which is the dominant influence on output.
            // If this drift causes problems later, add a third option `temporalContextOverride`
            // and snapshot it at detection time too. Not needed for v1.
            const temporalContext = buildTemporalContext(
                contextItems,
                this.session.getAssistantResponseHistory(),
                180
            );
            let intentResult: IntentResult;
            if (options.intentOverride) {
                const hasImages = !!(imagePaths && imagePaths.length > 0);
                // A detector's "coding" is a guess about the answer's shape. Spoken,
                // with nothing on screen, the candidate answers aloud — the verbal
                // prompt and filters apply. 4 of 52 spoken questions were routed
                // past every filter on 2026-09-02.
                const advisoryCoding = options.intentOverride === 'coding' && !hasImages;
                const mapped = options.intentOverride === 'verbal' ? 'general'
                            : options.intentOverride === 'behavioral' ? 'behavioral'
                            : advisoryCoding ? 'general'
                            : 'coding';
                intentResult = {
                    intent: mapped,
                    confidence: 1.0,
                    answerShape: getAnswerShapeGuidance(mapped),
                };
                if (advisoryCoding) console.log('[IntelligenceEngine] runWhatShouldISay: intent override coding → general (spoken question, no screenshot)');
                else console.log(`[IntelligenceEngine] runWhatShouldISay: intent override → ${mapped}`);
            } else {
                intentResult = await classifyIntent(
                    lastInterviewerTurn,
                    preparedTranscript,
                    this.session.getAssistantResponseHistory().length
                );
            }

            console.log(`[IntelligenceEngine] Temporal RAG: ${temporalContext.previousResponses.length} responses, tone: ${temporalContext.toneSignals[0]?.type || 'neutral'}, intent: ${intentResult.intent}${imagePaths?.length ? `, with ${imagePaths.length} image(s)` : ''}`);

            const generationId = this.startGeneration();
            endGeneration = generationId;
            // R16: the first-token cap. Armed here, disarmed by the first emitted suggested_answer_token (a streaming answer is never cut),
            // cleared in the outer finally. Firing aborts the generation's controller with an AnswerTimeoutError, which the verbal paths
            // turn into the "no answer in time" failure text. NATIVELY_ANSWER_CAP_MS=0 arms nothing.
            const answerAbort = new AbortController();
            this.generationAbort = answerAbort;
            const capMs = answerCapMs();
            if (capMs > 0) capTimer = setTimeout(() => { capTimer = null; answerAbort.abort(new AnswerTimeoutError(capMs)); }, capMs);
            const disarmCap = () => { if (capTimer) { clearTimeout(capTimer); capTimer = null; } };
            let fullAnswer = "";
            // RC-03 fix: hold a reference to the generator so we can call .return()
            // to properly terminate the network request when a new generation starts.
            // Cue mode (spec 2026-09-20): the filter reports the cue lines once, at block close —
            // before the first prose token — so they ride that token into the renderer. One
            // log line per answer is what the flight's cue row reads; fullAnswer stays prose.
            // Spec 2026-09-30: what is logged and shown is the block as DISPLAYED — notation
            // cleaned, at most CUE_MAX_LINES lines of CUE_MAX_WORDS words (trimCues). The cap
            // is enforced here, at the display boundary, so the parser stays raw for the
            // harness; every display edit is logged first, on its own line: the raw line count
            // and the raw text of each dropped, cut or cleaned line. A block the display did
            // not change logs no such line.
            let pendingCues: string[] | null = null;
            const onCues = (raw: string[]) => {
                const t = trimCues(raw, CUE_MAX_LINES, CUE_MAX_WORDS);
                if (t.dropped.length || t.cut.length || t.cleaned.length) console.log(`[Answer] cues trimmed: ${JSON.stringify({ rawLines: t.rawLines, dropped: t.dropped, cut: t.cut, cleaned: t.cleaned })}`);
                console.log(`[Answer] cues: ${JSON.stringify(t.cues)}`);
                if (t.cues.length) pendingCues = t.cues;
            };
            const stream = this.whatToAnswerLLM.generateStream(preparedTranscript, temporalContext, intentResult, imagePaths, options.forceFastModel, undefined, options.liveTexts, onCues, earlierQuestionBlock, answerAbort.signal);
            let streamAborted = false;
            // R30 (final review I2): every token used to carry `replaceAnswer` as-is, which
            // left the renderer unable to tell "this streaming message IS the head being
            // replaced" from "this streaming message is the replacement I already started" —
            // only the FIRST token of a replacing stream may say so.
            let firstReplaceToken = options.replaceAnswer === true;
            // fix-1119 A: set by ANSWER_RESTART; the next visible token restarts the answer in place (a 7th argument, true — every other
            // token keeps today's six).
            let restartNext = false;
            // The model that wrote the answer (SPEC-qwen-fallback 4.2): the model of the last source sentinel with a (hedge) or (fallback)
            // suffix, taken when the first VISIBLE token after it is emitted. The head label has no suffix and is never used; a redirect's
            // (fallback) label is announced BEFORE its round runs, so it counts only if that model's own words follow. undefined = no writer seen.
            let answeredBy: string | null | undefined;
            let pendingWriter: string | null = null;
            const emitToken = (text: string, replace: boolean, cues: string[] | undefined) => {
                if (!restartNext) { this.emit('suggested_answer_token', text, question || 'inferred', confidence, replace, cues, options.turnId ?? undefined); return; }
                restartNext = false;
                this.emit('suggested_answer_token', text, question || 'inferred', confidence, replace, cues, options.turnId ?? undefined, true);
            };

            for await (const token of stream) {
                if (this.currentGenerationId !== generationId) {
                    console.log('[IntelligenceEngine] _what_to_say stream aborted by new generation');
                    // RC-03 fix: .return() signals the generator to clean up and stops
                    // the underlying network request (SDK generators honour this).
                    await stream.return(undefined);
                    streamAborted = true;
                    break;
                }
                // fix-1119 A: the answer model died mid-answer and LLMHelper re-asked the other Flash Lite: what was shown is void. History,
                // the final event and `[Answer] full:` hold the re-ask's answer only; its cues arrive after this sentinel. Nothing visible
                // yet (review I3): the next token is an ordinary first token, so no restart flag.
                if (token === ANSWER_RESTART) {
                    console.log(`[IntelligenceEngine] answer restarted turn=${options.turnId ?? 'none'}: ${fullAnswer.length} chars of the dead stream dropped`);
                    restartNext = fullAnswer !== '';
                    this.logPartial(options.turnId, 'restarted', fullAnswer);
                    fullAnswer = ''; unrecorded = '';
                    answeredBy = null; pendingWriter = null;   // the dead stream's words are void; the re-ask's own label follows
                    pendingCues = null;
                    continue;
                }
                // Intercept model source sentinel — may be merged with content by filter chain
                // so use regex replace rather than exact startsWith/endsWith check.
                if (token.includes('__model_source:')) {
                    const match = token.match(/__model_source:([^_]+)__/);
                    if (match) this.emit('suggested_answer_source', match[1], options.turnId ?? undefined);
                    const writer = match ? /^(.+) \((?:hedge|fallback)\)$/.exec(match[1]) : null;
                    if (writer) pendingWriter = writer[1];
                    const stripped = token.replace(/__model_source:[^_]*__/, '').trimStart();
                    if (!stripped) continue;
                    if (pendingWriter) { answeredBy = pendingWriter; pendingWriter = null; }
                    const replace = firstReplaceToken;
                    firstReplaceToken = false;
                    const cues = pendingCues ?? undefined;
                    pendingCues = null;
                    disarmCap();   // a visible token is out: the cap never cuts a streaming answer
                    emitToken(stripped, replace, cues);
                    fullAnswer += stripped; unrecorded = fullAnswer;
                    continue;
                }
                if (pendingWriter) { answeredBy = pendingWriter; pendingWriter = null; }
                const replace = firstReplaceToken;
                firstReplaceToken = false;
                const cues = pendingCues ?? undefined;
                pendingCues = null;
                disarmCap();   // a visible token is out: the cap never cuts a streaming answer
                emitToken(token, replace, cues);
                fullAnswer += token; unrecorded = fullAnswer;
            }
            // R16b: a newer generation ended the stream with no further token (its signal stopped the request); nothing is left to say.
            if (!streamAborted && this.currentGenerationId !== generationId) streamAborted = true;

            if (streamAborted) {
                // Aborted mid-stream — don't update session or emit final event
                endKind = 'aborted';
                this.setMode('idle');
                return null;
            }

            // S2: the two placeholder failures (empty answer, all legs failed) still show their text but end the turn
            // as failed, so main.ts hands the question back to the deduper and a re-ask is answered.
            let placeholderFailure = false;
            if (!fullAnswer || fullAnswer.trim().length < 5) {
                fullAnswer = "Could you repeat that? I want to make sure I address your question properly.";
                placeholderFailure = true;
            } else if (fullAnswer.trimStart().startsWith(NO_ANSWER_SENTINEL)) {
                placeholderFailure = true;
            }
            if (placeholderFailure) answeredBy = null;   // no model wrote an answer

            // A turn's answer goes to the router's history sink, which adds it only once the turn's route is
            // decided (the hidden shadow never enters the history: plan rev 2 I3). No turnId, no sink: today's path.
            if (this.turnHistorySink && options.turnId != null) this.turnHistorySink(options.turnId, fullAnswer, settled ?? undefined);
            else this.session.addAssistantMessage(fullAnswer, settled ?? undefined);

            // CQ-05 fix: only emit the "complete" event after a non-aborted stream.
            // The renderer already has all tokens — this is for metadata only (e.g. copying, history).
            this.emit('suggested_answer', fullAnswer, question || 'What to Answer', confidence, options.replaceAnswer === true, options.turnId ?? undefined);

            // After the final: a replacing answer with no token tells the arbiter only there, and its row must get that mark.
            this.session.pushUsage({
                type: 'assist',
                timestamp: Date.now(),
                question: question || 'What to Answer',
                answer: fullAnswer,
                answeredBy,
                ...(options.turnId != null ? { turn: options.turnId } : {}),
                shown: true,   // the router says otherwise through SessionTracker.markTurnShown
            });
            activeCallTimings()?.writtenBy(options.turnId, answeredBy);
            if (placeholderFailure) activeCallTimings()?.failed(options.turnId);
            unrecorded = '';

            endKind = placeholderFailure ? 'failed' : 'completed';
            this.setMode('idle');
            return fullAnswer;

        } catch (error) {
            // R16b: a stream whose request was aborted by a newer generation rejects; that is an abort, not an error.
            if (endGeneration !== null && this.currentGenerationId !== endGeneration) {
                endKind = 'aborted';
                this.setMode('idle');
                return null;
            }
            this.emit('error', error as Error, 'what_to_say');
            this.setMode('idle');
            return "Could you repeat that? I want to make sure I address your question properly.";
        }
        } finally {
            this.logPartial(options.turnId, endKind === 'aborted' ? 'aborted' : 'failed', unrecorded);
            if (capTimer) { clearTimeout(capTimer); capTimer = null; }
            if (options.turnId != null) {
                console.log(`[IntelligenceEngine] answer end turn=${options.turnId} kind=${endKind}`);
                this.emit('suggested_answer_end', options.turnId, endKind, endGeneration);
            }
        }
    }

    /** R1 L3: what was on screen when an answer was replaced, stopped or cut. A new log line; nothing is added when there was no text. */
    private logPartial(turn: number | null | undefined, kind: 'aborted' | 'failed' | 'restarted', text: string): void {
        if (text.trim()) console.log(`[Answer] partial: ${JSON.stringify({ turn: turn ?? null, kind, text })}`);
    }

    /**
     * MODE 3: Follow-Up (Refinement)
     * Modify the last assistant message
     */
    async runFollowUp(intent: string, userRequest?: string): Promise<string | null> {
        console.log(`[IntelligenceEngine] runFollowUp called with intent: ${intent}`);
        const lastMsg = this.session.getLastAssistantMessage();
        if (!lastMsg) {
            console.warn('[IntelligenceEngine] No lastAssistantMessage found for follow-up');
            return null;
        }

        this.setMode('follow_up');

        let unrecorded = '';
        try {
            if (!this.followUpLLM) {
                console.error('[IntelligenceEngine] FollowUpLLM not initialized');
                this.setMode('idle');
                return null;
            }

            const context = this.session.getFormattedContext(60);
            const refinementRequest = userRequest || intent;

            const generationId = this.startGeneration();
            let fullRefined = "";
            // q4-1212: the refined answer meets the answer guard too (same wrapper as the typed chat)
            const stream = guardChatStream(this.followUpLLM.generateStream(
                lastMsg,
                refinementRequest,
                context
            ), 'typed');
            let streamAborted = false;

            for await (const token of stream) {
                if (this.currentGenerationId !== generationId) {
                    console.log('[IntelligenceEngine] _follow_up stream aborted by new generation');
                    await stream.return(undefined);
                    streamAborted = true;
                    break;
                }
                this.emit('refined_answer_token', token, intent);
                fullRefined += token; unrecorded = fullRefined;
            }

            if (streamAborted) this.logPartial(null, 'aborted', unrecorded);
            if (!streamAborted && fullRefined) {
                this.session.addAssistantMessage(fullRefined);
                this.emit('refined_answer', fullRefined, intent);

                const intentMap: Record<string, string> = {
                    'expand': 'Expand Answer',
                    'rephrase': 'Rephrase Answer',
                    'add_example': 'Add Example',
                    'more_confident': 'Make More Confident',
                    'more_casual': 'Make More Casual',
                    'more_formal': 'Make More Formal',
                    'simplify': 'Simplify Answer'
                };

                const displayQuestion = userRequest || intentMap[intent] || `Refining: ${intent}`;

                this.session.pushUsage({
                    type: 'followup',
                    timestamp: Date.now(),
                    question: displayQuestion,
                    answer: fullRefined
                });
            }

            this.setMode('idle');
            return fullRefined;

        } catch (error) {
            this.logPartial(null, 'failed', unrecorded);
            this.emit('error', error as Error, 'follow_up');
            this.setMode('idle');
            return null;
        }
    }

    /**
     * MODE 4: Recap (Summary)
     * Neutral conversation summary
     */
    async runRecap(): Promise<string | null> {
        console.log('[IntelligenceEngine] runRecap called');
        this.setMode('recap');

        let unrecorded = '';
        try {
            if (!this.recapLLM) {
                console.error('[IntelligenceEngine] RecapLLM not initialized');
                this.setMode('idle');
                return null;
            }

            const context = this.session.getFormattedContext(120);
            if (!context) {
                console.warn('[IntelligenceEngine] No context available for recap');
                this.setMode('idle');
                return null;
            }

            const generationId = this.startGeneration();
            let fullSummary = "";
            const stream = this.recapLLM.generateStream(context);
            let streamAborted = false;

            for await (const token of stream) {
                if (this.currentGenerationId !== generationId) {
                    console.log('[IntelligenceEngine] _recap stream aborted by new generation');
                    await stream.return(undefined);
                    streamAborted = true;
                    break;
                }
                this.emit('recap_token', token);
                fullSummary += token; unrecorded = fullSummary;
            }
            if (streamAborted) this.logPartial(null, 'aborted', unrecorded);

            // Only emit final if not aborted
            if (!streamAborted && fullSummary && this.currentGenerationId === generationId) {
                this.emit('recap', fullSummary);

                this.session.pushUsage({
                    type: 'chat',
                    timestamp: Date.now(),
                    question: 'Recap Meeting',
                    answer: fullSummary
                });
            }
            if (this.currentGenerationId === generationId) {
                this.setMode('idle');
            }
            return fullSummary;

        } catch (error) {
            this.logPartial(null, 'failed', unrecorded);
            this.emit('error', error as Error, 'recap');
            this.setMode('idle');
            return null;
        }
    }

    /**
     * MODE: Clarify
     * Ask a clarifying question to the interviewer
     */
    async runClarify(): Promise<string | null> {
        console.log('[IntelligenceEngine] runClarify called');
        this.setMode('clarify');

        let unrecorded = '';
        try {
            if (!this.clarifyLLM) {
                console.error('[IntelligenceEngine] ClarifyLLM not initialized');
                this.setMode('idle');
                return null;
            }

            const rawContext = this.session.getFormattedContext(180);
            // If no transcript yet, use a generic prompt — the LLM will ask a scoping question
            const context = rawContext || '[No transcript available yet. The candidate just joined the interview. Generate an opening clarifying question to understand the scope and constraints of the upcoming problem.]';

            const generationId = this.startGeneration();
            let fullClarification = "";
            const stream = this.clarifyLLM.generateStream(context);
            let streamAborted = false;

            for await (const token of stream) {
                if (this.currentGenerationId !== generationId) {
                    console.log('[IntelligenceEngine] _clarify stream aborted by new generation');
                    await stream.return(undefined);
                    streamAborted = true;
                    break;
                }
                this.emit('clarify_token', token);
                fullClarification += token; unrecorded = fullClarification;
            }

            if (streamAborted) {
                this.logPartial(null, 'aborted', unrecorded);
                this.setMode('idle');
                return null;
            }

            // Only update history and emit final if not aborted
            if (fullClarification && this.currentGenerationId === generationId) {
                this.emit('clarify', fullClarification);
                this.session.addAssistantMessage(fullClarification);

                this.session.pushUsage({
                    type: 'chat',
                    timestamp: Date.now(),
                    question: 'Clarify Question',
                    answer: fullClarification
                });
            }
            if (this.currentGenerationId === generationId) {
                this.setMode('idle');
            }
            return fullClarification;

        } catch (error) {
            this.logPartial(null, 'failed', unrecorded);
            this.emit('error', error as Error, 'clarify');
            this.setMode('idle');
            return null;
        }
    }

    /**
     * MODE 6: Follow-Up Questions
     * Suggest strategic questions for the user to ask
     */
    async runFollowUpQuestions(): Promise<string | null> {
        console.log('[IntelligenceEngine] runFollowUpQuestions called');
        this.setMode('follow_up_questions');

        let unrecorded = '';
        try {
            if (!this.followUpQuestionsLLM) {
                console.error('[IntelligenceEngine] FollowUpQuestionsLLM not initialized');
                this.setMode('idle');
                return null;
            }

            const context = this.session.getFormattedContext(120);
            if (!context) {
                console.warn('[IntelligenceEngine] No context available for follow-up questions');
                this.setMode('idle');
                return null;
            }

            const generationId = this.startGeneration();
            let fullQuestions = "";
            const stream = this.followUpQuestionsLLM.generateStream(context);

            for await (const token of stream) {
                if (this.currentGenerationId !== generationId) {
                    console.log('[IntelligenceEngine] _follow_up_questions stream aborted by new generation');
                    this.logPartial(null, 'aborted', unrecorded);
                    break;
                }
                this.emit('follow_up_questions_token', token);
                fullQuestions += token; unrecorded = fullQuestions;
            }

            if (fullQuestions && this.currentGenerationId === generationId) {
                this.emit('follow_up_questions_update', fullQuestions);
                this.session.pushUsage({
                    type: 'followup_questions',
                    timestamp: Date.now(),
                    question: 'Generate Follow-up Questions',
                    answer: fullQuestions
                });
            }
            if (this.currentGenerationId === generationId) {
                this.setMode('idle');
            }
            return fullQuestions;

        } catch (error) {
            this.logPartial(null, 'failed', unrecorded);
            this.emit('error', error as Error, 'follow_up_questions');
            this.setMode('idle');
            return null;
        }
    }

    /**
     * MODE 5: Manual Answer (Fallback)
     * Explicit bypass when auto-detection fails
     */
    async runManualAnswer(question: string): Promise<string | null> {
        this.emit('manual_answer_started');
        this.setMode('manual');

        try {
            if (!this.answerLLM) {
                this.setMode('idle');
                return null;
            }

            const context = this.session.getFormattedContext(120);
            const answer = await this.answerLLM.generate(question, context);

            if (answer) {
                this.session.addAssistantMessage(answer);
                this.emit('manual_answer_result', answer, question);

                this.session.pushUsage({
                    type: 'chat',
                    timestamp: Date.now(),
                    question: question,
                    answer: answer
                });
            }

            this.setMode('idle');
            return answer;

        } catch (error) {
            this.emit('error', error as Error, 'manual');
            this.setMode('idle');
            return null;
        }
    }

    /**
     * MODE 7: Code Hint (Live Code Reviewer)
     * Analyzes a screenshot of partially written code against the detected/provided question
     * and returns a short targeted hint. Question comes from (priority order):
     *   1. problemStatement passed in from ipcHandler (screenshot extraction — highest confidence)
     *   2. session.detectedCodingQuestion (detected from interviewer transcript)
     *   3. transcriptContext (last N seconds of conversation — fallback for inference)
     */
    async runCodeHint(imagePaths?: string[], problemStatement?: string): Promise<string | null> {
        if (this.assistCancellationToken) {
            this.assistCancellationToken.abort();
            this.assistCancellationToken = null;
        }

        this.setMode('code_hint');

        let unrecorded = '';
        try {
            if (!this.codeHintLLM) {
                this.setMode('idle');
                return "Please configure your API Keys in Settings to use this feature.";
            }

            // Resolve question context from available sources (priority order)
            const sessionQuestion = this.session.getDetectedCodingQuestion();
            const questionContext = problemStatement ?? sessionQuestion.question ?? null;
            const questionSource = problemStatement
                ? 'screenshot'
                : sessionQuestion.source;

            // Pull transcript as fallback context when no question is pinned
            const transcriptContext = questionContext === null
                ? this.session.getFormattedContext(180)
                : null;

            console.log(`[IntelligenceEngine] Code hint — question source: ${questionContext ? (questionSource ?? 'passed') : 'none'}, transcript lines: ${transcriptContext ? transcriptContext.split('\n').length : 0}, images: ${imagePaths?.length ?? 0}`);

            const generationId = this.startGeneration();
            let fullHint = "";
            // q4-1212: a code hint is a screenshot answer; it meets the answer guard too
            const stream = guardChatStream(
                this.codeHintLLM.generateStream(
                    imagePaths,
                    questionContext ?? undefined,
                    questionSource,
                    transcriptContext ?? undefined
                ),
                'screenshot'
            );

            for await (const token of stream) {
                if (this.currentGenerationId !== generationId) {
                    console.log('[IntelligenceEngine] code_hint stream aborted by new generation');
                    this.logPartial(null, 'aborted', unrecorded);   // this path goes on to record what was streamed
                    break;
                }
                this.emit('suggested_answer_token', token, 'Code Hint', 1.0);
                fullHint += token; unrecorded = fullHint;
            }

            if (!fullHint || fullHint.trim().length < 5) {
                fullHint = "I couldn't detect any code in the screenshot. Try screenshotting your code editor directly.";
            }

            this.session.addAssistantMessage(fullHint);
            this.session.pushUsage({
                type: 'assist',
                timestamp: Date.now(),
                question: 'Code Hint',
                answer: fullHint
            });

            this.emit('suggested_answer', fullHint, 'Code Hint', 1.0);
            this.setMode('idle');
            return fullHint;

        } catch (error) {
            this.logPartial(null, 'failed', unrecorded);
            this.emit('error', error as Error, 'code_hint');
            this.setMode('idle');
            return null;
        }
    }

    /**
     * MODE 8: Brainstorm (Strategic Approach Generator)
     * Generates a spoken script outlining 2-3 problem-solving approaches with trade-offs.
     */
    async runBrainstorm(imagePaths?: string[], problemStatement?: string): Promise<string | null> {
        if (this.assistCancellationToken) {
            this.assistCancellationToken.abort();
            this.assistCancellationToken = null;
        }

        this.setMode('brainstorm');

        let unrecorded = '';
        try {
            if (!this.brainstormLLM) {
                this.setMode('idle');
                return "Please configure your API Keys in Settings to use this feature.";
            }

            let context = this.session.getFormattedContext(180);
            // Prepend the problem statement so the LLM knows exactly what to brainstorm
            const resolvedProblem = problemStatement?.trim() ||
                this.session.getDetectedCodingQuestion().question?.trim();

            if (!context.trim() && !resolvedProblem && (!imagePaths || imagePaths.length === 0)) {
                this.setMode('idle');
                const msg = "There's nothing to brainstorm right now. Make sure your question is visible or spoken aloud, then try again.";
                this.session.addAssistantMessage(msg);
                this.emit('suggested_answer', msg, 'Brainstorming Approaches', 1.0);
                return msg;
            }

            if (resolvedProblem) {
                context = `<problem_statement>\n${resolvedProblem}\n</problem_statement>\n\n${context}`;
            }
            const generationId = this.startGeneration();
            let fullResult = "";
            const stream = guardChatStream(this.brainstormLLM.generateStream(context, imagePaths), 'screenshot');   // q4-1212: the answer guard, as the typed chat
            let streamAborted = false;

            for await (const token of stream) {
                if (this.currentGenerationId !== generationId) {
                    console.log('[IntelligenceEngine] brainstorm stream aborted by new generation');
                    await stream.return(undefined);
                    streamAborted = true;
                    break;
                }
                this.emit('suggested_answer_token', token, 'Brainstorming Approaches', 1.0);
                fullResult += token; unrecorded = fullResult;
            }

            if (streamAborted) {
                this.logPartial(null, 'aborted', unrecorded);
                this.setMode('idle');
                return null;
            }

            if (!fullResult || fullResult.trim().length < 5) {
                fullResult = "I couldn't generate brainstorm approaches. Make sure your question is visible and try again.";
            }

            this.session.addAssistantMessage(fullResult);
            this.session.pushUsage({
                type: 'assist',
                timestamp: Date.now(),
                question: 'Brainstorm',
                answer: fullResult
            });

            this.emit('suggested_answer', fullResult, 'Brainstorming Approaches', 1.0);
            this.setMode('idle');
            return fullResult;

        } catch (error) {
            this.logPartial(null, 'failed', unrecorded);
            this.emit('error', error as Error, 'brainstorm');
            this.setMode('idle');
            return null;
        }
    }

    // ============================================
    // State Management
    // ============================================

    private setMode(mode: IntelligenceMode): void {
        if (this.activeMode !== mode) {
            this.activeMode = mode;
            this.emit('mode_changed', mode);
        }
    }

    getActiveMode(): IntelligenceMode {
        return this.activeMode;
    }

    /**
     * Reset engine state (cancels any in-flight operations)
     */
    reset(): void {
        this.activeMode = 'idle';
        this.startGeneration(); // Increment to break all active LLM streams (and abort their requests)
        if (this.assistCancellationToken) {
            this.assistCancellationToken.abort();
            this.assistCancellationToken = null;
        }
        this.lastSpeaker = null;
    }
}
