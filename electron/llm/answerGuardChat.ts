import { answerGuardEnabled, guardAnswerHead, AnswerGuardTrip, type GuardCtl, type GuardDecision, type GuardKind } from './answerGuard';
import { NO_ANSWER_SENTINEL, diagLog } from './WhatToAnswerLLM';

/**
 * The answer guard on the typed and screenshot answers (q4-1212 T2): gemini-chat-stream, gemini-chat and analyze-image-file take paths
 * that bypass WhatToAnswerLLM's guarded stream, so a planning head ("The user is asking...") or an error object showed raw there. Same
 * switch (NATIVELY_ANSWER_GUARD, read per call, default on), same functions (guardAnswerHead), no second model to redirect to: mode 'strip'.
 * A final trip ends the answer with a short visible no-answer message in the spoken path's own words.
 */
export type ChatPath = 'typed' | 'screenshot';

/** The text the bubble shows when nothing is left of the answer; the same words as WhatToAnswerLLM's final guard trip. */
export const chatNoAnswer = (kind: GuardKind): string => `${NO_ANSWER_SENTINEL}answer guard: ${kind} — ask again]`;

const defaultLog = (line: string): void => { console.log(`[Answer] ${line}`); diagLog(line); };
/** The model-source sentinel gemini-chat-stream turns into an attribution event: not answer text, and it must not count as the first chunk. */
const isModelSource = (t: string): boolean => t.startsWith('__model_source:') && t.endsWith('__');

/**
 * Guard one answer stream. Model-source sentinels are taken out of the guard's input (the screenshot chain sends one BEFORE its first
 * word, and the guard would decide "clean" on it) and passed to the consumer ahead of the next text. Guard off: the source, untouched.
 */
export async function* guardChatStream(source: AsyncGenerator<string>, chatPath: ChatPath, log: (line: string) => void = defaultLog): AsyncGenerator<string> {
    if (!answerGuardEnabled()) { yield* source; return; }
    const sentinels: string[] = [];
    async function* textOnly(): AsyncGenerator<string> {
        for await (const t of source) { if (isModelSource(t)) sentinels.push(t); else yield t; }
    }
    const ctl: GuardCtl = {
        mode: () => 'strip',
        onDecision: (d: GuardDecision) => {
            log(d.action === 'pass'
                ? `guard: pass held=${d.heldChars}c ${d.heldMs}ms path=${chatPath}`
                : `guard: trip kind=${d.kind} head=${d.heldChars}c held=${d.heldMs}ms action=${d.action} path=${chatPath}`);
        },
    };
    try {
        for await (const t of guardAnswerHead(textOnly(), ctl)) {
            while (sentinels.length) yield sentinels.shift()!;
            yield t;
        }
        while (sentinels.length) yield sentinels.shift()!;
    } catch (e) {
        if (!(e instanceof AnswerGuardTrip)) throw e;
        while (sentinels.length) yield sentinels.shift()!;
        yield chatNoAnswer(e.kind);
    }
}

/** The same guard over a whole answer that arrived at once (gemini-chat, analyze-image-file): one chunk through guardChatStream. */
export async function guardChatText(text: string, chatPath: ChatPath, log?: (line: string) => void): Promise<string> {
    if (!answerGuardEnabled()) return text;
    async function* one(): AsyncGenerator<string> { yield text; }
    let out = '';
    for await (const t of guardChatStream(one(), chatPath, log)) out += t;
    return out;
}
