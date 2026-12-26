/**
 * The interviewer's turn: WHEN to answer, when to wait, when to replace.
 * Pure — no timers, no I/O, never reads the clock. main.ts feeds the events and
 * calls tick(now) at the moments nextTimerAt() names.
 * Spec: docs/superpowers/specs/2026-09-09-whole-turn-structured-answers-design.md §3.1.
 * Replayed against the s50a and after9 runs (interviewerTurn.replay.test.ts):
 * 116/116 questions answered once, 0 before the voice stopped, 0 supersedes.
 */

export interface TurnConstants {
    /** Silence after the voice stops before the turn may dispatch (sentence pauses max 1.02 s synthetic, human p90 1.24 s). */
    gateMs: number;
    /** A transcript final younger than this may still be followed by its continuation segment. */
    settleMs: number;
    /** Extra wait when the text does not read finished (the old fragment-hold timer). */
    unfinishedHoldMs: number;
    /** Speech resuming within this after a dispatch continues the same turn — human pauses over 3 s: 2 of 544. */
    continuationMs: number;
    /** Fail-safe: waits no longer than this past the LATEST of the turn's detection, last final, and last VAD off-transition (R14) — 8 s: the longest pause-free, final-free span across the 116 golden questions (s50a 40 + after9 76) is 7.1 s (s50a S1Q03), plus a margin of about 1 s (R16). */
    maxHoldMs: number;
    /** After an answer, a voice stop that no transcript words follow within this carried no words — a chime, a notification, another participant's noise on the meeting audio — and must not count as the interviewer resuming. Golden runs 2026-09-08/09: the last final follows the last voice stop by p50 708 ms, p99 1029 ms, max 1041 ms on 116/116 questions; 3 s is ~3× the max. */
    wordlessGraceMs: number;
}

import { overlap, sameAnchor } from './questionReconcile';
import { FRAME_WORDS } from './ChipDeduper';
import { switchOn } from './turnFeed';
import { followerPlan, type Follows } from './follower';

export const DEFAULT_TURN_CONSTANTS: TurnConstants = { gateMs: 1200, settleMs: 400, unfinishedHoldMs: 2500, continuationMs: 8000, maxHoldMs: 8000, wordlessGraceMs: 3000 };

export function turnConstantsFromEnv(env: Record<string, string | undefined> = process.env): TurnConstants {
    const num = (name: string, fallback: number): number => {
        const v = Number(env[name]);
        return Number.isFinite(v) && v > 0 ? v : fallback;
    };
    return {
        gateMs: num('NATIVELY_TURN_GATE_MS', DEFAULT_TURN_CONSTANTS.gateMs),
        settleMs: num('NATIVELY_TURN_SETTLE_MS', DEFAULT_TURN_CONSTANTS.settleMs),
        unfinishedHoldMs: num('NATIVELY_TURN_UNFINISHED_HOLD_MS', DEFAULT_TURN_CONSTANTS.unfinishedHoldMs),
        continuationMs: num('NATIVELY_TURN_CONTINUATION_MS', DEFAULT_TURN_CONSTANTS.continuationMs),
        maxHoldMs: num('NATIVELY_TURN_MAX_HOLD_MS', DEFAULT_TURN_CONSTANTS.maxHoldMs),
        wordlessGraceMs: num('NATIVELY_TURN_WORDLESS_GRACE_MS', DEFAULT_TURN_CONSTANTS.wordlessGraceMs),
    };
}

/**
 * NATIVELY_TURN_REVIVE: unset/empty/'1' ON (default since 2026-11-12), '0' off (the rollback), anything else
 * throws — a typo must not fly silently, on or off (bundle-2's switchOn, the verbal-hedge flag's shape).
 * Off is the pre-revive machine exactly.
 */
export const TURN_REVIVE_ENV = 'NATIVELY_TURN_REVIVE';
export function turnReviveEnabled(env: Record<string, string | undefined> = process.env): boolean {
    return switchOn(TURN_REVIVE_ENV, env);
}

/** The startup line; throws (does not log) on a bad value so the caller can refuse to start. */
export function describeTurnReviveAtStartup(env: Record<string, string | undefined> = process.env): string {
    return `[Main] turn revive: ${turnReviveEnabled(env) ? 'on' : 'off'}`;
}

export interface TurnOptions {
    /** Decline instead of close on a "not a question" verdict, and let a fitting later positive revive the turn (spec r3-min). */
    revive?: boolean;
    /**
     * Bundle-2 R6/R7: a dispatch or supersede whose text is a complete question SEALS its turn; new evidence on a sealed turn
     * starts a fresh turn instead of merging into it. Absent/false = today's machine (the factory default stays off; main's env reader defaults on).
     */
    seal?: boolean;
    /** Bundle-2 R10: rescue() may revive a declined turn from a dropped stale-mark whisper positive. Absent/false: rescue() does nothing. */
    rescue?: boolean;
    /**
     * Version 2, read at every final (the machine outlives a version switch): a final on a dispatched, unsealed turn closes it and opens
     * a follower of it (follower.ts) instead of superseding it. Absent/false: today.
     */
    split?: () => boolean;
}

/** What detected() did to a turn, for main's log lines; absent for everything else. */
export type DetectedOutcome =
    | { outcome: 'declined'; finals: number; turn: number }
    /** `shared`: set only by rescue() (the topic words the stale positive shared with the declined turn). */
    /** `ageMs`: set only by the early path in detected() (verdict at - the stored stale positive's at). */
    | { outcome: 'revived'; score: number; finals: number; turn: number; shared?: number; ageMs?: number }
    /** the positive did not fit: the parked turn `turn` was closed (not-a-question) and a fresh one opened. A parked turn that went stale and was replaced inside reopenIfStale stays silent, as a stale dispatched turn does today. */
    | { outcome: 'stepped-aside'; turn: number }
    /** rescue() only: a stale-mark positive was remembered on the open turn for its next verdict (nothing else changed); for main's log line. */
    | { outcome: 'stored'; turn: number; finals: number };

/** A positive revives a declined turn when it quotes at least half the finals' content words (questionReconcile's MATCH) and shares at least 2. */
const REVIVE_FIT = 0.5;
const REVIVE_MIN_SHARED = 2;
const contentWords = (s: string): Set<string> => { const tokens: string[] = s.toLowerCase().match(/[a-z0-9]+/g) ?? []; return new Set(tokens.filter((w) => w.length > 3)); };

/**
 * Bundle-2 R10 (rescue). 20 s: the longest verdict-to-stale-positive gap in the six revive-era runs was 6.5 s (RH19, Q1:
 * +8.41 -> +9.91 and +3.56 -> +8.41); 20 s keeps margin without reaching the next question.
 * Two shared topic words (content words minus the ChipDeduper's question-frame words): the five RH19 drops shared 4 each, the F3 statements 0 and 1.
 */
const RESCUE_WINDOW_MS = 20_000;
const RESCUE_MIN_SHARED = 2;
const RESCUE_TERMINATED = /[.!]["'”’)\]]*$/;
/**
 * R2 (2026-11-24 review): the turn's OWN words must read as a question, since the stale positive's text is the PREVIOUS answered question and
 * topic overlap with it says nothing about this turn. A "?" or an interrogative/request cue as a whole word/phrase, plus a "X or Y" alternation
 * (RH19's own text, "serverless or batch transform ... SLA,", has no other cue; the review named alternation as an accepted question shape).
 * Provenance: the cue list is the 2026-11-24 brief's (no existing interrogative list in the repo fits: ChipDeduper FRAME_WORDS is a stop-list, not a cue list).
 */
const OWN_QUESTION_CUE = /\?|\b(?:what|how|why|when|where|which|who|whose|can you|could you|would you|will you|do you|did you|does|is it|are you|have you|tell me|walk me|describe|explain|compare|give me|should|shall|is there|are there|can we|could we|talk me through|take me through|share|an example|any|or)\b/i;
export function ownQuestionCue(finals: { text: string }[]): boolean {
    return OWN_QUESTION_CUE.test(finals.map((f) => f.text).join(' '));
}
const topicWords = (s: string): Set<string> => new Set([...contentWords(s)].filter((w) => !FRAME_WORDS.has(w)));

const TRAILING_CONNECTIVE = /\b(and|or|so|but|because|with|for|to|of|the|a|an|then|also|plus|versus|vs|including|like|such as|as)\s*$/i;
const TERMINATOR = /[.?!]["'”’)\]]*$/;
const words = (s: string): string[] => s.toLowerCase().match(/[a-z0-9']+/g) ?? [];

export function readsFinished(text: string): boolean {
    const t = text.trim();
    const w = words(t);
    if (w.length < 4) return false;
    if (!TERMINATOR.test(t)) return false;
    const body = t.replace(TERMINATOR, '');
    // A connective before a "?" ("... at the edge or?") is a finished question: 0 of 43 such finals in 74 run logs were followed by more speech (defect #3, 2026-12-13).
    if (/,$/.test(body) || (TRAILING_CONNECTIVE.test(body) && !/\?["'”’)\]]*$/.test(t))) return false;
    const sentences = t.split(/(?<=[.?!])\s+/).filter(Boolean);
    if (sentences.length === 1 && /\.$/.test(t) && w.length <= 6) return false; // a lead-in: "Let's do some code."
    return true;
}

/**
 * Bundle-2 R5: a complete question — reads finished AND ends in a question mark (closing quotes/brackets allowed).
 * A lead-in, a context sentence, a clause cut by a pause, or a statement is not one: its turn keeps merging.
 */
export function completeQuestion(text: string): boolean {
    // A connective before the "?" dispatches without the hold (readsFinished) but does not seal: a continuation still supersedes it.
    return readsFinished(text) && /\?["'”’)\]]*$/.test(text.trim()) && !TRAILING_CONNECTIVE.test(text.trim().replace(TERMINATOR, ''));
}

export type TurnDecision =
    | { kind: 'idle' }
    | { kind: 'hold'; reason: 'speaking' | 'gate' | 'settle' | 'unfinished' | 'undetected' }
    | { kind: 'classify'; text: string; finals: number; live: number; turn: number }
    /** `sealed`: present (true) only when the seal option is on and this text is a complete question: the turn is sealed at this decision. */
    /** `follows`: present only on a follower (split option). Its `text` is what would be sent; `follows.why` says whether it is. */
    | { kind: 'dispatch'; text: string; live: string[]; finished: boolean; gateMs: number; finals: number; fromLive: boolean; sealed?: true; follows?: Follows }
    | { kind: 'supersede'; text: string; live: string[]; replaces: string; finals: number; fromLive: boolean; sealed?: true }
    | { kind: 'close'; reason: 'candidate' | 'continuation-expired' | 'not-a-question' | 'nothing-heard' };

/** markSpotted()'s answer: only `marked` changes anything. */
export type SpottedMark = 'marked' | 'already' | 'dispatched' | 'gone';

export interface FinalProvenance { onsetAt?: number; textSinceAt?: number }

export interface InterviewerTurn {
    speech(active: boolean, at: number): void;
    /** `continues`: these words finish a question already dispatched (the Deepgram backup): their follower sends both. */
    final(text: string, at: number, prov?: FinalProvenance, continues?: boolean): 'absorbed' | 'joined';
    answered(turnId: number, at: number): void;
    /** D1: main committed this turn's answer (started or queued). Only such a turn is "answered" to lateReport(). */
    answerDue(turnId: number, at: number): void;
    /** D1: that answer did not happen (failed, or dropped from the queue): the turn closed unanswered, or will. */
    answerFailed(turnId: number, at: number): void;
    /** Version 2 (R2''): the first of turn `turnId`'s answer text reached the screen. */
    answerShown(turnId: number): void;
    /** Version 2: turn `turnId`'s answer ended other than completed: it is never "shown", text already or still to come. */
    answerNeverShown(turnId: number): void;
    /** Version 2: the screen was emptied (Ctrl+R). */
    forgetShown(): void;
    voiceHeard(at: number): void;
    liveClaim(text: string, at: number): void;
    /**
     * `forTurn`, when given, is the id a `classify` decision carried (R20): a verdict
     * for any turn other than the one currently open — including no turn open at all,
     * e.g. it closed while the classification was in flight — is ignored outright: it
     * neither marks nor (re)opens a turn. Omit it for a live/whisper detector's own
     * fresh detection, which always applies to whatever turn is open.
     */
    detected(source: 'live' | 'whisper', at: number, verdict?: 'question' | 'not-a-question', forTurn?: number, forFinals?: number, forLive?: number, text?: string): DetectedOutcome | void;
    candidateSpoke(at: number): void;
    /**
     * Version 2: the spotter calls turn `turnId` a question. By id, never by words: detected() would step aside from a parked
     * short question. It opens no turn, adds no live text and never ages a turn out.
     */
    markSpotted(turnId: number, at: number): SpottedMark;
    /**
     * Bundle-2 R10: a whisper detector positive that main dropped as a `stale-mark` (it is worded like the question just answered)
     * may still belong to the most recent DECLINED turn. Revives it iff the verdict is at most 20 s old, the text shares >= 2 topic words with
     * the turn's finals, and the turn's last final is unterminated (no `.`/`!`). Does nothing when the `rescue` option is off.
     */
    rescue(at: number, text: string): DetectedOutcome | void;
    /**
     * D2: the stricter rescue for an ear (source=live) report that main dropped as `stale-mark`. The ear reports only questions, so no
     * unterminated-final or question-cue test: revives the declined turn (verdict <= 20 s old) iff `anchor` (what the ear quotes) has >= 3
     * topic words, >= 60 % of them in that turn's finals and under half of them in the answered question, and iff `said` (the ear's own
     * words) passes the same: the anchor is only the closest transcript line. A newer open turn the ear alone heard is kept. Needs `rescue`.
     */
    rescueLive(at: number, anchor: string, said: string): DetectedOutcome | void;
    /** D1: a non-empty interviewer interim arrived (words the finals do not hold yet). */
    interim(): void;
    /**
     * D1: non-null iff an ear (source=live) report arriving now is a late report of an answered question: (1) no turn is open, or the
     * open one has no worded final and was not opened by voice; (2) the last closed turn has an answer due (answerDue, not failed since);
     * (3) since the last dispatch with a transcript no interviewer words and under LATE_REPORT_VOICE_MS of voice; (4) no worded turn
     * closed unanswered in the last 30 s. null when the VAD was never seen.
     */
    lateReport(at: number): { voiceMs: number; sinceAnswerMs: number } | null;
    tick(now: number): TurnDecision;
    nextTimerAt(now: number): number | null;
    reset(): void;
    /** When the open turn's voice last stopped; src 'vad' iff VAD was seen on the turn, else the last final stood in. null: no turn open, or no stop yet. */
    speechEnd(): { at: number; src: 'vad' | 'final' } | null;
    /** When the open turn's latest final arrived; null: no turn open, or no final. */
    finalAt(): number | null;
    /** `follows`: present (true) only while the open turn is a follower. */
    snapshot(): { open: boolean; finals: number; live: number; detected: boolean; dispatched: boolean; speaking: boolean; id: number | null; follows?: true };
    /** The open turn's joined finals — the text a dispatch would send now; '' when it has none. */
    currentText(): string;
}

interface OpenTurn {
    id: number;
    startedAt: number;
    finals: { text: string; at: number }[];
    live: string[];
    speaking: boolean;
    vadSeen: boolean;
    lastSpeechAt: number;
    lastFinalAt: number;
    detected: boolean;
    detectedAt: number | null;
    classifyAsked: boolean;
    notAQuestion: boolean;
    /** Revive flag only: a "not a question" verdict parks the turn here instead of closing it; null: not declined. */
    declined: { at: number } | null;
    candidateAt: number | null;
    /** `fromLive`: the sent text is the ear's words alone. `part`: a joined follower's own words, the last part of `text`. */
    dispatched: { at: number; text: string; fromLive?: boolean; part?: string } | null;
    pendingAfterDispatch: boolean;
    /** D2: when main committed an answer for this turn (dispatchDetection's answer branch); null: dropped, held, or not dispatched. */
    answeredAt: number | null;
    /** D2: every voice-on (VAD speech(true) or Deepgram speech-started) seen on this turn after its dispatch. */
    voiceOnsAfterDispatch: number[];
    /** Bundle-2 R6: when the turn dispatched or superseded a complete question (seal option); null: not sealed. */
    sealedAt: number | null;
    /** Bundle-2 R10: when the "not a question" verdict arrived (a parked turn's `declined.at` too); null: none. */
    verdictAt: number | null;
    /**
     * Bundle-2 R10, early shape: the latest stale-mark whisper positive that arrived while this turn was open, undetected, NOT parked (declined) and had finals;
     * null: none. That includes a turn whose "no" verdict was already applied and which then rejoined (a continued, declined turn is an ordinary undetected turn again),
     * so a positive is cleared by the next applied "no" verdict (revive or decline): one verdict uses it. Lives on the turn, never leaks to another.
     */
    stalePositive: { at: number; text: string } | null;
    /** D1: speech() opened this turn (or a voice that was on carried over into it). */
    openedByVoice: boolean;
    /** D1: answerDue(); null: no answer committed, or it failed. */
    answerDueAt: number | null;
    /** Version 2: this turn follows `turn`, which sent `text`; `joined`: that text holds its own leader's. */
    follows?: { turn: number; text: string; joined: boolean; fromLive: boolean; part?: string; continues?: boolean };
    /** Version 2, a dispatched follower only: what a follower of THIS turn follows (itself, or its own leader when it sent nothing). */
    lead?: { turn: number; joined: boolean };
}

/** What the machine remembers of the turn it closed last (D2): only what the late-final absorb rule reads. */
interface ClosedTurn {
    id: number;
    closedAt: number;
    answeredAt: number | null;
    /** Bundle-2 QI2: closed by a seal. The absorb keys on this, not on answeredAt: a sealed head waiting in the answer queue is not answered yet. */
    sealed: boolean;
    /** A voice-on in (dispatch, closedAt], snapshotted AT the close: a voice-on after the close never counts (N1). */
    voiceAfterDispatch: boolean;
    /** D2: the text it dispatched ('' when none). */
    text: string;
    /** D1: the turn's answerDueAt; null: not answered. */
    answerDueAt: number | null;
}

/**
 * D1: the voice the energy VAD may hear after an answer's dispatch with the report still counting as late. Measured 24 Dec 2026
 * (gapvoice.mjs, stress60, fixed detector): the gaps after 95 of 96 items hold 0 ms (one holds 1826 ms, while it was still
 * learning the noise); the shortest question holds 900 ms.
 */
const LATE_REPORT_VOICE_MS = 500;
/** D1: the ear lags its question by 8-25 s (24 Dec runs): this long after a worded turn closed unanswered, its report may be that question. */
const LATE_REPORT_UNANSWERED_MS = 30_000;

/**
 * D2 (item B02: a short question answered, a 2.5 s pause, 13 more words): the second turn is declined and the ear's report of it is
 * worded like the first half. The shares keep the ear's ordinary re-announcement of the answered question dropped.
 */
const LIVE_RESCUE_MIN_WORDS = 3;
const LIVE_RESCUE_MIN_OWN = 0.6;
const LIVE_RESCUE_MAX_ANSWERED = 0.5;

/** D2's content gates: how many topic words of the quoted text the declined turn's finals hold, or null when a gate fails. */
export function liveRescueShared(finals: { text: string }[], anchor: string, answered: string[]): number | null {
    const quoted = [...topicWords(anchor)];
    if (quoted.length < LIVE_RESCUE_MIN_WORDS) return null;
    const countIn = (text: string): number => { const set = topicWords(text); return quoted.filter((w) => set.has(w)).length; };
    const own = countIn(finals.map((f) => f.text).join(' '));
    if (own / quoted.length < LIVE_RESCUE_MIN_OWN) return null;
    if (answered.some((a) => countIn(a) / quoted.length >= LIVE_RESCUE_MAX_ANSWERED)) return null;
    return own;
}

/** The R10 content gates, shared by rescue() and the early path in detected(): the topic words `text` shares with the finals, or null when a gate fails. */
function rescueShared(finals: { text: string }[], text: string): number | null {
    if (RESCUE_TERMINATED.test(finals[finals.length - 1].text.trim())) return null;   // a statement ends in "." / "!": not a question lost to a missing "?"
    if (!ownQuestionCue(finals)) return null;   // R2: the turn itself must ask something (a same-topic lead-in or acknowledgement does not)
    const mine = topicWords(finals.map((f) => f.text).join(' '));
    let shared = 0;
    for (const w of topicWords(text)) if (mine.has(w)) shared++;
    return shared < RESCUE_MIN_SHARED ? null : shared;
}

export function createInterviewerTurn(c: TurnConstants = DEFAULT_TURN_CONSTANTS, finished: (text: string) => boolean = readsFinished, opts: TurnOptions = {}): InterviewerTurn {
    const revive = opts.revive === true;
    const sealOn = opts.seal === true;
    const rescueOn = opts.rescue === true;
    let turn: OpenTurn | null = null;
    // R10: the turn that last closed on a "not a question" verdict (or whose parked window ran out), whole, so rescue() can reopen it.
    let lastDeclined: OpenTurn | null = null;
    // R7: the VAD state a seal-closed turn hands to the fresh turn that replaces it, so a voice that is on stays on (consumed at once).
    let inherit: { speaking: boolean; lastSpeechAt: number } | null = null;
    // R20: every turn gets its own id, scoped to this machine instance, so a classify
    // verdict that resolves after its turn closed (a candidate interjection, a stale
    // classification racing a fresh turn) can be told apart from the turn that replaced it.
    let nextTurnId = 1;
    // D2: the last closed turn, replaced at every close, cleared by reset(). Without it a Deepgram
    // final that was already showing as an interim before an answered turn closed joins the NEXT turn.
    let lastClosed: ClosedTurn | null = null;
    // D1: the meeting's voice time from the VAD on/off feed, and what has been heard since the last dispatch/supersede. "Since the
    // dispatch", not since the last stop: a new question only the ear hears lands on the still open answered turn and would move it.
    let vadEverSeen = false;
    let voicedMs = 0;
    let voiceOnAt: number | null = null;
    let voicedAtDispatch = 0;
    let wordsSinceDispatch = false;
    // D1: when a turn with words last closed (or its answer failed) with no answer.
    let unansweredAt: number | null = null;
    const noteClosed = (t: OpenTurn, at: number): void => { if (t.answerDueAt === null && t.finals.some((f) => f.text)) unansweredAt = at; };
    const voicedUpTo = (at: number): number => voicedMs + (voiceOnAt === null ? 0 : Math.max(0, at - voiceOnAt));
    // D2: the answered question(s) a revived turn must not merely repeat: the last dispatched text and the last committed one (a queued
    // answer is dispatched before it is committed).
    let dispatchedText = '';
    let answeredText = '';
    // Version 2: turns whose answer has text on screen and has not failed. By id, not on the turn: a leader can be two turns back.
    const shown = new Set<number>();
    const neverShown = new Set<number>();   // turns whose answer failed or was cut: its text reaching the screen is not an answer
    const committed = new Set<number>();    // turns main started or queued an answer for
    const markDispatch = (at: number): void => { voicedAtDispatch = voicedUpTo(at); wordsSinceDispatch = false; };

    /** Closes the open turn `t` at `closedAt` and remembers it (D2). Every close goes through here, tick's and reopenIfStale's. */
    const close = (t: OpenTurn, closedAt: number): void => {
        noteClosed(t, closedAt);
        lastClosed = {
            id: t.id,
            closedAt,
            answeredAt: t.dispatched ? t.answeredAt : null,
            sealed: false,
            voiceAfterDispatch: t.voiceOnsAfterDispatch.some((v) => v <= closedAt),
            answerDueAt: t.answerDueAt,
            text: t.dispatched?.text ?? '',
        };
        turn = null;
    };

    /** A close that is a "not a question" outcome (the tick's close, or a parked turn going stale): keeps the whole turn for rescue(). */
    const closeDeclined = (t: OpenTurn, closedAt: number): void => {
        lastDeclined = t;
        close(t, closedAt);
    };

    /**
     * R7: new evidence reached a SEALED turn. The turn closes as of its dispatch (closedAt = sealedAt), so the late-final absorb sees an
     * interim that began before the dispatch; the voice-on snapshot runs to NOW (G8: a voice that came on after the dispatch means the
     * final is new speech). The VAD state of any speech after the dispatch is handed to the fresh turn (applyInherit).
     * `follow` (Version 2): a follower takes the VAD state whole, an older stop too, so it goes out when the replacement would have.
     */
    const sealClose = (t: OpenTurn, now: number, follow = false): void => {
        const dispatchedAt = t.dispatched!.at;
        noteClosed(t, now);
        lastClosed = {
            id: t.id,
            closedAt: t.sealedAt ?? dispatchedAt,
            answeredAt: t.answeredAt,
            sealed: !follow,
            voiceAfterDispatch: t.voiceOnsAfterDispatch.some((v) => v <= now),
            answerDueAt: t.answerDueAt,
            text: t.dispatched!.text,
        };
        inherit = t.vadSeen && (follow || t.speaking || t.lastSpeechAt > dispatchedAt) ? { speaking: t.speaking, lastSpeechAt: follow || t.lastSpeechAt > dispatchedAt ? t.lastSpeechAt : -Infinity } : null;
        turn = null;
    };

    /** Hands a seal-closed turn's VAD state to the turn that replaced it: the VAD sends no new transition while the voice stays on. */
    const applyInherit = (t: OpenTurn): void => {
        if (inherit) { t.vadSeen = true; t.openedByVoice ||= inherit.speaking; t.speaking = inherit.speaking; t.lastSpeechAt = inherit.lastSpeechAt; }
        inherit = null;
    };

    const sealed = (t: OpenTurn | null): t is OpenTurn => sealOn && t !== null && t.sealedAt !== null;

    /** Ensures a turn is open, opening a fresh one (no VAD seen yet) if none is. */
    const open = (at: number): OpenTurn => {
        if (!turn) {
            turn = {
                id: nextTurnId++,
                startedAt: at,
                finals: [],
                live: [],
                speaking: false,
                vadSeen: false,
                lastSpeechAt: -Infinity,
                lastFinalAt: -Infinity,
                detected: false,
                detectedAt: null,
                classifyAsked: false,
                notAQuestion: false,
                declined: null,
                candidateAt: null,
                dispatched: null,
                pendingAfterDispatch: false,
                answeredAt: null,
                voiceOnsAfterDispatch: [],
                sealedAt: null,
                verdictAt: null,
                stalePositive: null,
                openedByVoice: false,
                answerDueAt: null,
            };
        }
        return turn;
    };

    /**
     * R10/D2: the declined turn a late positive may revive (the parked one, or the last closed not-a-question), when its verdict is at
     * most 20 s old and `gate` accepts its finals; null otherwise. A newer open turn with finals blocks a closed one (Rm2).
     */
    const reviveDeclined = (at: number, gate: (finals: { text: string }[]) => number | null, claim: string): DetectedOutcome | void => {
        const parked = turn !== null && turn.declined !== null;
        const src = parked ? turn : lastDeclined;
        if (!src || src.finals.length === 0) return;
        const verdictAt = parked ? src.declined!.at : src.verdictAt;
        if (verdictAt === null || at - verdictAt > RESCUE_WINDOW_MS) return;
        const shared = gate(src.finals);
        if (shared === null) return;
        const joined = src.finals.map((f) => f.text).join(' ');
        if (!parked) {
            // Rm2: a newer open turn WITH finals blocks the rescue; one without is discarded silently.
            if (turn && turn.finals.length > 0) return;
            const speaking = turn?.speaking ?? false;
            turn = { ...src, declined: null, notAQuestion: false, candidateAt: null, classifyAsked: true, speaking };
            lastDeclined = null;
        }
        const t = turn!;
        t.declined = null;
        t.detected = true;   // M4: the revive branch's own `detected` is set by detected() after it returns
        t.detectedAt = at;
        return { outcome: 'revived', score: overlap(claim, joined), finals: t.finals.length, turn: t.id, shared };
    };

    /**
     * The last voice stop as the continuation clocks see it after an answer: itself while its
     * words could still be on the way, nothing at all once the grace has passed with none —
     * that stop was not speech. Only consulted on a dispatched turn with nothing pending, and
     * a worded final after the dispatch flips pendingAfterDispatch, so every stop seen here
     * is, so far, a stop nobody's words followed. 2026-09-13 smoke: loopback energy between
     * questions kept restarting the 8 s clock from each blip's stop; the next question then
     * joined the answered turn and went out as a supersede of it.
     */
    const effectiveStopAt = (t: OpenTurn, now: number): number => now - t.lastSpeechAt < c.wordlessGraceMs ? t.lastSpeechAt : -Infinity;

    /** A declined turn's window runs from the LATEST of the verdict, the last final, and the last voice stop that words could still follow — the dispatched turn's clock. */
    const declinedStaleSince = (t: OpenTurn, now: number): number => Math.max(t.declined!.at, t.lastFinalAt, effectiveStopAt(t, now));

    /** R15: text on a dispatched turn is stale — and starts a new turn silently — only once it arrives CONTINUATION_MS past the LATEST of the dispatch, the last final, and the last VAD off-transition that words followed (the same staleness rule the continuation close uses). */
    const reopenIfStale = (at: number): void => {
        if (turn && turn.dispatched) {
            const staleSince = Math.max(turn.dispatched.at, turn.lastFinalAt, effectiveStopAt(turn, at));
            // D2: the turn closed when it BECAME stale, not when this call noticed.
            if (at - staleSince >= c.continuationMs) close(turn, staleSince + c.continuationMs);
        } else if (turn && turn.declined) {
            const staleSince = declinedStaleSince(turn, at);
            if (at - staleSince >= c.continuationMs) closeDeclined(turn, staleSince + c.continuationMs);
        }
    };

    /** finals joined verbatim; falls back to the Live texts when the transcript never finalized anything. */
    const textOf = (t: OpenTurn): { text: string; fromLive: boolean } => {
        if (t.finals.length > 0) return { text: t.finals.map((f) => f.text).join(' '), fromLive: false };
        if (t.live.length > 0) return { text: t.live.join(' '), fromLive: true };
        return { text: '', fromLive: false };
    };

    const silenceMs = (t: OpenTurn, now: number): number => now - t.lastSpeechAt;

    /** No final yet, or the last one is old enough that it won't be followed by a continuation segment. */
    const settled = (t: OpenTurn, now: number): boolean => t.finals.length === 0 || now - t.lastFinalAt >= c.settleMs;

    const quiet = (t: OpenTurn, now: number): boolean => !t.speaking && silenceMs(t, now) >= c.gateMs && settled(t, now);

    /** R14: the fail-safe clock runs from the LATEST of the turn's last detection, its last transcript final, and its last VAD off-transition — a VAD that produced an off-transition within maxHoldMs is working, and a working VAD reporting speech means the interviewer is still talking, however slowly the transcript finalizes; only a VAD with no transition for maxHoldMs is stuck. */
    const failSafeAt = (t: OpenTurn): number | null => t.detectedAt === null ? null : Math.max(t.detectedAt, t.lastFinalAt, t.lastSpeechAt) + c.maxHoldMs;

    /** Why quiet() is false right now, in the same order quiet() checks — the catch-all is reached only when quiet() would otherwise be true. */
    const holdReason = (t: OpenTurn, now: number): 'speaking' | 'gate' | 'settle' | 'unfinished' => {
        if (t.speaking) return 'speaking';
        if (silenceMs(t, now) < c.gateMs) return 'gate';
        if (!settled(t, now)) return 'settle';
        return 'unfinished';
    };

    return {
        speech(active: boolean, at: number): void {
            vadEverSeen = true;
            if (active) voiceOnAt ??= at;
            else if (voiceOnAt !== null) { voicedMs += Math.max(0, at - voiceOnAt); voiceOnAt = null; }
            if (!turn && !active) return; // a stray speech(false) with nothing open yet starts no turn
            const opens = turn === null;
            const t = open(at);
            if (opens) t.openedByVoice = true;
            t.vadSeen = true;
            t.speaking = active;
            if (!active) t.lastSpeechAt = at; // lastSpeechAt is the moment the voice last STOPPED
            else if (t.dispatched && at > t.dispatched.at) t.voiceOnsAfterDispatch.push(at);
        },

        final(text: string, at: number, prov?: FinalProvenance, continues?: boolean): 'absorbed' | 'joined' {
            reopenIfStale(at);
            if (text.trim()) wordsSinceDispatch = true;   // D1: an absorbed late final counts too
            // Version 2: never a replacement, and in either version the backup's tail follows its head. One already pending (the version changed under it) goes out as it would have.
            const leader: OpenTurn | null = (continues || opts.split?.()) && turn?.dispatched && !turn.pendingAfterDispatch && (continues || !sealed(turn)) ? turn : null;
            const follows = leader ? { turn: leader.lead?.turn ?? leader.id, text: leader.dispatched!.text, joined: leader.lead?.joined ?? false, fromLive: leader.dispatched!.fromLive === true, part: leader.dispatched!.part, ...(continues ? { continues: true } : {}) } : undefined;
            if (leader) sealClose(leader, at, true);
            else if (sealed(turn)) sealClose(turn, at);   // R7: a complete question never absorbs a later utterance
            // D2: a final whose words were already showing as an interim before an ANSWERED turn closed,
            // with no new voice since that turn's dispatch and no new words merged in after the close,
            // is the tail of that turn's speech, not the start of the next. Absorbed: nothing is pushed,
            // nothing is opened. No provenance (no interim, GoogleSTT) never absorbs.
            // Bundle-2 QI2: a turn closed by its seal counts as answered here (its answer may still be queued).
            // Version 2: a follower never loses a word to this: neither its first final nor a later one.
            const lc = follows || turn?.follows ? null : lastClosed;
            if (lc && prov && prov.onsetAt !== undefined && prov.textSinceAt !== undefined
                && prov.onsetAt < lc.closedAt && (lc.answeredAt !== null || lc.sealed) && !lc.voiceAfterDispatch && prov.textSinceAt < lc.closedAt) {
                inherit = null;
                return 'absorbed';
            }
            const t = open(at);
            applyInherit(t);
            if (follows) { t.follows = follows; t.detected = true; t.detectedAt = at; }   // it needs no mark
            t.finals.push({ text: text.trim(), at });
            t.lastFinalAt = at;
            if (!t.vadSeen) t.lastSpeechAt = at; // no VAD on this turn yet: the transcript is the best evidence of when speech ended
            if (t.dispatched) t.pendingAfterDispatch = true;
            if (t.declined) { t.declined = null; t.classifyAsked = false; } // rejoin: an ordinary undetected turn again, re-classified on the grown text
            return 'joined';
        },

        answered(turnId: number, at: number): void {
            committed.add(turnId);
            if (turn && turn.id === turnId) { turn.answeredAt = at; turn.answerDueAt = at; answeredText = turn.dispatched?.text ?? answeredText; }
            else if (lastClosed && lastClosed.id === turnId) { lastClosed.answeredAt = at; lastClosed.answerDueAt = at; answeredText = lastClosed.text; } // a held answer can land after the close
        },

        answerDue(turnId: number, at: number): void {
            committed.add(turnId);
            if (turn && turn.id === turnId) turn.answerDueAt = at;   // main commits in the same tick as the dispatch: the turn is open
        },

        answerFailed(turnId: number, at: number): void {
            if (turn && turn.id === turnId) turn.answerDueAt = null;
            else if (lastClosed && lastClosed.id === turnId) lastClosed.answerDueAt = null;
            shown.delete(turnId);
            neverShown.add(turnId);
            unansweredAt = at;
        },

        answerNeverShown(turnId: number): void {
            shown.delete(turnId);
            neverShown.add(turnId);
        },

        forgetShown(): void {
            shown.clear();
        },

        answerShown(turnId: number): void {
            if (!neverShown.has(turnId)) shown.add(turnId);
        },

        voiceHeard(at: number): void {
            if (turn && turn.dispatched && at > turn.dispatched.at) turn.voiceOnsAfterDispatch.push(at);
        },

        liveClaim(text: string, at: number): void {
            reopenIfStale(at);
            if (sealed(turn)) {
                if (sameAnchor(text, turn.dispatched!.text)) return;   // R7: the Live ear re-announcing the sealed question opens nothing
                sealClose(turn, at);
            }
            const t = open(at);
            applyInherit(t);
            t.live.push(text.trim());
            if (!t.vadSeen) t.lastSpeechAt = at;
        },

        detected(source: 'live' | 'whisper', at: number, verdict?: 'question' | 'not-a-question', forTurn?: number, forFinals?: number, forLive?: number, text?: string): DetectedOutcome | void {
            // R20: a verdict scoped to a specific turn (forTurn given) that isn't the
            // currently open one is stale — ignore it before reopenIfStale/open, so it
            // can neither mark the turn that replaced it nor silently open a new one.
            if (forTurn !== undefined && (!turn || turn.id !== forTurn)) return;
            // A "no" judged `forFinals` finals; if the turn has grown since (the question's own
            // final joined while the verdict was in flight) it no longer describes the turn:
            // drop it and let the grown text be re-classified. A "question" still applies.
            // The same holds if a Live mark already called the turn a question (live text or detected grew).
            if (verdict === 'not-a-question' && forTurn !== undefined && turn
                && ((forFinals !== undefined && turn.finals.length > forFinals) || (forLive !== undefined && turn.live.length > forLive) || turn.detected)) {
                turn.classifyAsked = false;
                return;
            }
            reopenIfStale(at);
            if (forTurn === undefined && sealed(turn)) {
                // R7: a fresh positive on a sealed turn. Its own text quoted back opens nothing; anything else is the next question.
                if (text !== undefined && sameAnchor(text, turn.dispatched!.text)) return;
                sealClose(turn, at);
            }
            let t = open(at);
            applyInherit(t);
            if (verdict === 'not-a-question') t.verdictAt = at;
            if (revive && verdict === 'not-a-question') {
                // R10 early shape: a stale-mark positive that arrived before this verdict rescues the turn if the same gates pass now.
                const sp = rescueOn ? t.stalePositive : null;
                t.stalePositive = null;   // one applied verdict uses the positive, whether it revives or declines: a later verdict (after a rejoin) never reuses a rejected one
                if (sp && at - sp.at <= RESCUE_WINDOW_MS) {
                    const shared = rescueShared(t.finals, sp.text);
                    if (shared !== null) {
                        t.detected = true;
                        t.detectedAt = at;
                        return { outcome: 'revived', score: overlap(sp.text, t.finals.map((f) => f.text).join(' ')), finals: t.finals.length, turn: t.id, shared, ageMs: at - sp.at };
                    }
                }
                t.declined = { at };
                return { outcome: 'declined', finals: t.finals.length, turn: t.id };
            }
            let revived: DetectedOutcome | undefined;
            let steppedAside: DetectedOutcome | undefined;
            if (t.declined) {
                // A fresh positive on a parked turn: revive it if it quotes the turn's finals, else step aside.
                const joined = t.finals.map((f) => f.text).join(' ');
                const claim = text ?? (source === 'live' ? t.live[t.live.length - 1] : undefined);
                const score = claim === undefined || t.finals.length === 0 ? 0 : overlap(claim, joined);
                const shared = claim === undefined ? 0 : Math.round(score * contentWords(claim).size);
                if (score >= REVIVE_FIT && shared >= REVIVE_MIN_SHARED) {
                    t.declined = null;
                    revived = { outcome: 'revived', score, finals: t.finals.length, turn: t.id };
                } else {
                    // The claim a Live ear just made (liveClaim ran first) belongs to the fresh turn, not the one stepped aside from.
                    const carried = source === 'live' && claim !== undefined && t.live[t.live.length - 1] === claim.trim() ? t.live.pop() : undefined;
                    const wasSpeaking = t.speaking;
                    const steppedFrom = t.id;
                    close(t, at);
                    t = open(at);
                    // A voice that is on stays on: the VAD sends no new transition until it stops, so a fresh turn
                    // that did not know would see quiet and dispatch mid-question (what the flag off does: the turn
                    // closed at the verdict and the later speech(true) opened this one already speaking).
                    if (wasSpeaking) { t.speaking = true; t.vadSeen = true; }
                    if (carried !== undefined) { t.live.push(carried); if (!t.vadSeen) t.lastSpeechAt = at; }
                    steppedAside = { outcome: 'stepped-aside', turn: steppedFrom };
                }
            }
            t.detected = true;
            t.detectedAt = at;
            if (verdict === 'not-a-question') t.notAQuestion = true;
            return revived ?? steppedAside;
        },

        candidateSpoke(at: number): void {
            if (!turn) return; // nothing open to close
            turn.candidateAt = at;
        },

        markSpotted(turnId: number, at: number): SpottedMark {
            const t = turn;
            if (!t || t.id !== turnId || t.candidateAt !== null || t.notAQuestion) return 'gone';
            // A parked turn tick(at) would close is gone already, whichever timer runs first.
            if (t.declined && !t.speaking && at - declinedStaleSince(t, at) >= c.continuationMs) return 'gone';
            if (t.dispatched) return 'dispatched';
            if (t.detected) return 'already';
            t.declined = null;
            t.detected = true;
            t.detectedAt = at;
            return 'marked';
        },

        rescue(at: number, text: string): DetectedOutcome | void {
            if (!rescueOn) return;
            reopenIfStale(at);   // a parked turn whose window ran out becomes lastDeclined here
            // R10 early shape: an open, undetected, not-parked turn with finals (a rejoined turn that was declined before qualifies too) remembers the positive for its next applied "no" verdict (latest wins).
            // The backward path below never fired for such a turn (a newer open turn WITH finals blocks it, Rm2), so returning here changes nothing else.
            if (turn && !turn.declined && !turn.detected && turn.finals.length > 0) { turn.stalePositive = { at, text }; return { outcome: 'stored', turn: turn.id, finals: turn.finals.length }; }
            return reviveDeclined(at, (finals) => rescueShared(finals, text), text);
        },

        rescueLive(at: number, anchor: string, said: string): DetectedOutcome | void {
            if (!rescueOn) return;
            reopenIfStale(at);
            if (turn && !turn.declined && turn.live.length > 0) return;
            const answered = [dispatchedText, answeredText];
            return reviveDeclined(at, (finals) => liveRescueShared(finals, said, answered) === null ? null : liveRescueShared(finals, anchor, answered), anchor);
        },

        interim(): void {
            wordsSinceDispatch = true;
        },

        lateReport(at: number): { voiceMs: number; sinceAnswerMs: number } | null {
            reopenIfStale(at);
            if (!vadEverSeen || wordsSinceDispatch) return null;
            if (unansweredAt !== null && at - unansweredAt <= LATE_REPORT_UNANSWERED_MS) return null;
            if (turn && (turn.openedByVoice || turn.finals.some((f) => f.text))) return null;
            const answeredAt = lastClosed?.answerDueAt ?? null;
            if (answeredAt === null) return null;
            const voiceMs = voicedUpTo(at) - voicedAtDispatch;
            return voiceMs < LATE_REPORT_VOICE_MS ? { voiceMs, sinceAnswerMs: at - answeredAt } : null;
        },

        tick(now: number): TurnDecision {
            if (!turn) return { kind: 'idle' };
            const t = turn;

            if (t.candidateAt !== null) {
                close(t, now);
                return { kind: 'close', reason: 'candidate' };
            }
            if (t.notAQuestion) {
                closeDeclined(t, now);
                return { kind: 'close', reason: 'not-a-question' };
            }

            if (t.declined) {
                if (!t.speaking && now - declinedStaleSince(t, now) >= c.continuationMs) {
                    closeDeclined(t, now);
                    return { kind: 'close', reason: 'not-a-question' };
                }
                return { kind: 'hold', reason: t.speaking ? 'speaking' : 'undetected' };
            }

            if (t.dispatched) {
                if (t.pendingAfterDispatch) {
                    // R14: a pending supersede never waits on a stuck VAD either — it goes out once
                    // maxHoldMs has passed since the LATER of the last final and the last VAD
                    // off-transition, same as the plain fail-safe above.
                    if (quiet(t, now) || now >= Math.max(t.lastFinalAt, t.lastSpeechAt) + c.maxHoldMs) {
                        const { text: heardText, fromLive } = textOf(t);
                        // Back to Version 1 on a joined follower: its replacement keeps the leader's text.
                        const text = t.follows && t.lead?.turn === t.id && t.lead.joined ? `${t.follows.text} ${heardText}` : heardText;   // not a silent one: the deduper would drop the next question
                        const replaces = t.dispatched.text;
                        t.dispatched = { at: now, text }; // the dispatch time moves to now
                        if (!fromLive) markDispatch(now);
                        dispatchedText = text;
                        t.pendingAfterDispatch = false;
                        const seals = sealOn && completeQuestion(text);   // R6: the joined text is a complete question: sealed from here
                        if (seals) t.sealedAt = now;
                        return { kind: 'supersede', text, live: [...t.live], replaces, finals: t.finals.length, fromLive, ...(seals ? { sealed: true as const } : {}) };
                    }
                    return { kind: 'hold', reason: holdReason(t, now) };
                }
                if (!t.speaking && now - Math.max(effectiveStopAt(t, now), t.dispatched.at) >= c.continuationMs) {
                    close(t, now);
                    return { kind: 'close', reason: 'continuation-expired' };
                }
                return { kind: 'idle' };
            }

            const hasText = t.finals.length > 0 || t.live.length > 0;
            if (!hasText) {
                const fs = failSafeAt(t);
                if (fs !== null && now >= fs) {
                    close(t, now);
                    return { kind: 'close', reason: 'nothing-heard' };
                }
                return { kind: 'hold', reason: t.speaking ? 'speaking' : 'undetected' };
            }

            if (!t.detected) {
                if (quiet(t, now) && !t.classifyAsked) {
                    t.classifyAsked = true;
                    const { text } = textOf(t);
                    return { kind: 'classify', text, finals: t.finals.length, live: t.live.length, turn: t.id };
                }
                return { kind: 'hold', reason: 'undetected' };
            }

            const { text: ownText, fromLive } = textOf(t);
            const plan = t.follows ? followerPlan(ownText, t.follows.text, shown.has(t.follows.turn), t.follows.fromLive, t.follows.part,
                neverShown.has(t.follows.turn) || !committed.has(t.follows.turn), t.follows.continues) : null;
            const text = plan ? plan.text : ownText;
            const isFinished = finished(t.follows ? `${t.follows.text} ${ownText}` : ownText);   // a short tail is not a lead-in
            // A Live-only text (no finals) never dispatches at the plain gate — only on the unfinished-hold or fail-safe branches below.
            const atGate = t.finals.length > 0 && quiet(t, now) && isFinished;
            const unfinishedHoldElapsed = !t.speaking && silenceMs(t, now) >= c.gateMs + c.unfinishedHoldMs && settled(t, now);
            const fs = failSafeAt(t);
            const failSafe = fs !== null && now >= fs;
            if (atGate || unfinishedHoldElapsed || failSafe) {
                // A follower that sends nothing leaves its leader's text and id to whatever follows it.
                const silent = plan !== null && plan.why !== 'sent';
                const follows: Follows | undefined = plan ? { turn: t.follows!.turn, why: plan.why, joined: plan.joined, leaderJoined: t.follows!.joined, own: ownText } : undefined;
                if (plan) t.lead = silent ? { turn: t.follows!.turn, joined: t.follows!.joined } : { turn: t.id, joined: plan.joined };
                t.dispatched = silent ? { at: now, text: t.follows!.text, fromLive: t.follows!.fromLive, part: t.follows!.part } : { at: now, text, fromLive, part: plan?.joined ? ownText : undefined };
                // A dispatch from the ear alone comes late, maybe after the next question was spoken: its voice must stay counted.
                if (!fromLive) markDispatch(now);
                dispatchedText = t.dispatched.text;
                const seals = sealOn && !silent && completeQuestion(text);   // R6: a complete question seals its turn at its dispatch
                if (seals) t.sealedAt = now;
                return { kind: 'dispatch', text, live: [...t.live], finished: isFinished, gateMs: c.gateMs, finals: t.finals.length, fromLive, ...(seals ? { sealed: true as const } : {}), ...(follows ? { follows } : {}) };
            }
            return { kind: 'hold', reason: holdReason(t, now) };
        },

        nextTimerAt(now: number): number | null {
            if (!turn) return null;
            const t = turn;
            if (t.candidateAt !== null || t.notAQuestion) return now; // a close is pending

            const candidates: number[] = [];
            if (!t.speaking && (!t.dispatched || t.pendingAfterDispatch)) {
                candidates.push(t.lastSpeechAt + c.gateMs);
                candidates.push(t.lastSpeechAt + c.gateMs + c.unfinishedHoldMs);
            }
            if (t.finals.length > 0) candidates.push(t.lastFinalAt + c.settleMs);
            if (!t.dispatched) { const fs = failSafeAt(t); if (fs !== null) candidates.push(fs); }
            if (t.declined) {
                // Same shape as the dispatched turn's close: tick() decides which clock holds.
                candidates.push(t.declined.at + c.continuationMs);
                if (t.finals.length > 0) candidates.push(t.lastFinalAt + c.continuationMs);
                if (t.lastSpeechAt > -Infinity) { candidates.push(t.lastSpeechAt + c.continuationMs); candidates.push(t.lastSpeechAt + c.wordlessGraceMs); }
            }
            if (t.dispatched && t.pendingAfterDispatch) candidates.push(Math.max(t.lastFinalAt, t.lastSpeechAt) + c.maxHoldMs);
            if (t.dispatched && !t.pendingAfterDispatch) {
                // The close comes 8 s after the dispatch, or when the last stop's grace runs out
                // with no words having followed it, whichever is later; tick() decides which.
                candidates.push(t.dispatched.at + c.continuationMs);
                if (t.lastSpeechAt > t.dispatched.at) candidates.push(t.lastSpeechAt + c.wordlessGraceMs);
            }

            const future = candidates.filter((at) => at > now);
            return future.length > 0 ? Math.min(...future) : null;
        },

        reset(): void {
            turn = null;
            lastClosed = null;
            lastDeclined = null;
            inherit = null;
            vadEverSeen = false;
            voicedMs = 0;
            voiceOnAt = null;
            unansweredAt = null;
            markDispatch(0);
            dispatchedText = '';
            answeredText = '';
            shown.clear();
            neverShown.clear();
            committed.clear();
        },

        speechEnd() {
            if (!turn || turn.lastSpeechAt === -Infinity) return null;
            return { at: turn.lastSpeechAt, src: turn.vadSeen ? 'vad' : 'final' };
        },

        finalAt() {
            return turn && turn.finals.length > 0 ? turn.lastFinalAt : null;
        },

        currentText() {
            return turn ? turn.finals.map((f) => f.text).join(' ') : '';
        },
        snapshot() {
            if (!turn) return { open: false, finals: 0, live: 0, detected: false, dispatched: false, speaking: false, id: null };
            return {
                open: true,
                finals: turn.finals.length,
                live: turn.live.length,
                detected: turn.detected,
                dispatched: turn.dispatched !== null,
                speaking: turn.speaking,
                id: turn.id,
                ...(turn.follows ? { follows: true as const } : {}),
            };
        },
    };
}
