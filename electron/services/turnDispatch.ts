import type { TurnDecision } from './interviewerTurn';
import { isFragment } from './questionShape';

/** The subset of main.ts's DetectionInput a turn keeps from the detections that marked it. */
export interface MarkedDetection { question: string; intent: 'verbal' | 'coding' | 'behavioral'; source: 'live' | 'whisper'; anchor?: string; verdict: 'match' | 'paraphrase' | 'replaced' | 'unverifiable' }

/** A verified transcript match beats an unverifiable Live claim; otherwise the first detection stands. */
export function pickTurnDetection<T extends MarkedDetection>(current: T | null, incoming: T): T {
    if (!current) return incoming;
    const verified = (v: MarkedDetection['verdict']) => v === 'match' || v === 'paraphrase';
    return !verified(current.verdict) && verified(incoming.verdict) ? incoming : current;
}

/** The DetectionInput the turn's dispatch/supersede sends through dispatchDetection. `turnId` is the machine turn's id, captured here at dispatch (spec 2026-10-03 §3.1): the answer call's ledger key and the only path that gets an EARLIER QUESTION block. */
export function turnDispatchInput<T extends MarkedDetection>(base: T, d: Extract<TurnDecision, { kind: 'dispatch' | 'supersede' }>, turnId: number | null): T & { anchor: string; liveTexts: string[]; turnDispatch: true; resolving: true; textFromLive: boolean; turnId?: number } {
    return { ...base, question: d.text, anchor: d.text, liveTexts: d.live, turnDispatch: true, resolving: true, textFromLive: d.fromLive, ...(turnId != null ? { turnId } : {}) };
}

/** R36 round 3: a Live claim under 4 words is never admitted. It does not apply to a turn dispatch whose text is the interviewer's own STT finals (textFromLive === false): that text is not a Live claim, whichever ear marked the turn first (EF06). Tightened: an unverifiable detection still drops. */
export function dropsAsLiveFragment(d: { source: 'live' | 'whisper'; followUp?: boolean; question: string; turnDispatch?: boolean; textFromLive?: boolean; verdict?: MarkedDetection['verdict'] }, secondVote = false): boolean {
    // A10: 'replaced' = the STT heard speech but not these words; a second Live model calling for that speech outvotes it (shortQuestionVote).
    return d.source === 'live' && !d.followUp && isFragment(d.question) && !isTurnFinalsExempt(d) && !isVerified(d.verdict) && !(secondVote && d.verdict === 'replaced');
}

/** A10: a call older than this is no vote. 26 Dec 2026, 6 recorded cases: the drop came 7.0-7.3 s after the voice stopped, and the call follows the stop. */
export const SHORT_Q_VOTE_MAX_AGE_MS = 10_000;

/** True iff gemini-4-live called its tool for the speech that just ended and no answer has taken that call. NATIVELY_SHORT_Q_VOTE=0 = never. */
export function shortQuestionVote(v: { env: string | undefined; speaking: boolean; voiceOffAt: number | null; now: number; spareCallAt: (since: number) => number | null }): boolean {
    if (v.env === '0' || v.speaking || v.voiceOffAt === null) return false;
    const at = v.spareCallAt(v.voiceOffAt);
    return at !== null && v.now - at <= SHORT_Q_VOTE_MAX_AGE_MS;
}

/** 2026-12-15: a Live claim checked against the transcript (match / paraphrase) is a real question however short ("What is overfitting?"); the drop's target is the unverified or replaced short claim. */
const isVerified = (v?: MarkedDetection['verdict']): boolean => v === 'match' || v === 'paraphrase';

/** The exemption alone: a turn dispatch whose text is STT finals AND whose detection was checked against the transcript (verdict not unverifiable). */
export function isTurnFinalsExempt(d: { turnDispatch?: boolean; textFromLive?: boolean; verdict?: MarkedDetection['verdict'] }): boolean {
    return d.turnDispatch === true && d.textFromLive === false && d.verdict !== 'unverifiable';
}

/** D2: how long after an absorbed final its own whisper chip may still arrive: detect latency over 4826 calls p50 561 ms, p99 1926, p99.9 3274, max 8016; a 1.5 s debounce + 3.3 s fits, a detection slower than ~3.5 s still marks (M4: tag the chip with its final's id to remove the window). */
export const LATE_FINAL_CHIP_MS = 5000;

const wordsOf = (s: string): string => (s.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? []).join(' ');

/** D2: true iff `question` (normalized to words) lies inside an absorbed final no older than LATE_FINAL_CHIP_MS: that chip is the absorbed words' own detection and must not mark the next turn. */
export function isLateFinalChip(question: string, absorbed: readonly { text: string; at: number }[], now: number): boolean {
    const q = wordsOf(question);
    if (!q) return false;
    return absorbed.some((a) => now - a.at <= LATE_FINAL_CHIP_MS && ` ${wordsOf(a.text)} `.includes(` ${q} `));
}
