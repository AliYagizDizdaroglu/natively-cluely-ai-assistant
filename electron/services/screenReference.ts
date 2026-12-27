/**
 * Does the interviewer point at something on screen? Hands-free, the app then
 * captures the screen before answering (main.ts answerDetection) instead of
 * answering "take a look at this problem on screen" from the transcript — after8
 * (2026-09-07) answered all three screenshot cues that way, one of them with the
 * previous question's answer.
 */
import { looksLikeCodingRequest } from './questionShape';
import { switchOn } from './turnFeed';

const SCREEN = /\b(on|at|to) (the |my |your |this )?screen\b|\bshared? (my |the |your )?screen\b|\bscreen ?shar(e|ing)\b/i;

/**
 * The interviewer announcing their own share ("I'm going to share my screen") asks nothing. A turn the detector declines
 * stays open, so such a line was joined to the next spoken question, which then took a screenshot (flights g1, g1p1, o1,
 * item E05). The announcement counts only when something points at what is shown, or asks for code. Ceiling: a later
 * joined question that says "this" or "here" still counts, and so does a share worded without "I" or "let me".
 */
const ANNOUNCED = /\b(i|i'm|i am|i'll|i will|i've|let me)\b[^.!?]*\b(shar(e|ed|ing) (my |the )?screen|screen ?shar(e|ing))\b/i;
const POINTS = /\b(this|these|here|(take|have) a look)\b/i;

export const describeScreenAnnounceAtStartup = (env: Record<string, string | undefined> = process.env): string =>
    `[Main] screen announce rule: ${switchOn('NATIVELY_SCREEN_ANNOUNCE', env) ? 'on' : 'off'}`;

export function mentionsScreen(question: string, env: Record<string, string | undefined> = process.env): boolean {
    if (!switchOn('NATIVELY_SCREEN_ANNOUNCE', env)) return SCREEN.test(question);
    const sentences = question.replace(/’/g, "'").split(/(?<=[.!?])\s+/);
    const mentions = sentences.filter((s) => SCREEN.test(s));
    if (mentions.length === 0) return false;
    return mentions.some((s) => !ANNOUNCED.test(s)) || POINTS.test(question) || sentences.some(looksLikeCodingRequest);
}
