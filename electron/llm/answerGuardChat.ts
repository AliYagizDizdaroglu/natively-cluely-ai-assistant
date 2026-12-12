import { answerGuardEnabled, guardAnswerHead, guardHead, classifyHead, GUARD_HEAD_CHARS, AnswerGuardTrip, type GuardCtl, type GuardDecision } from './answerGuard';
import { diagLog } from './WhatToAnswerLLM';

/**
 * The answer guard on the typed and screenshot answers (q4-1212 T2): gemini-chat-stream, gemini-chat, analyze-image-file and the code hint,
 * brainstorm and follow-up refine streams take paths that bypass WhatToAnswerLLM's guarded stream. Same switch (NATIVELY_ANSWER_GUARD, read
 * per call, default on), same functions (guardAnswerHead), no second model to redirect to.
 *
 * Policy (controller ruling, fix round 1): the patterns were calibrated on spoken answers, and a typed answer may legitimately open "The
 * interviewer asked...". So here: meta_subject is only observed (logged, never held, never changed); a meta_thinking head is stripped; an
 * error object at the head of an unfenced answer is a trip, and a fenced one is content; a final trip (nothing left) passes the ORIGINAL text.
 * There is no no-answer message on these paths: the guard never replaces an answer.
 */
export type ChatPath = 'typed' | 'screenshot';

const defaultLog = (line: string): void => { console.log(`[Answer] ${line}`); diagLog(line); };
/** The model-source sentinel gemini-chat-stream turns into an attribution event: not answer text, and it must not count as the first chunk. */
const isModelSource = (t: string): boolean => t.startsWith('__model_source:') && t.endsWith('__');

/**
 * Guard one answer stream. Model-source sentinels are taken out of the guard's input (the screenshot chain sends one BEFORE its first
 * word, and the guard would decide "clean" on it) and passed to the consumer ahead of the next text. Guard off: the source, untouched.
 */
export async function* guardChatStream(source: AsyncGenerator<string>, chatPath: ChatPath, log: (line: string) => void = defaultLog): AsyncGenerator<string> {
    if (!answerGuardEnabled()) { yield* source; return; }
    const it = source[Symbol.asyncIterator]();   // driven by hand: the guard's own for-await must not close the source on a trip, a passthrough continues it
    const sentinels: string[] = [];
    let seen = '';            // everything the guard has consumed, kept until it decides (a final trip passes it back whole)
    let decided = false;
    let observeBuf = '', observed = false;
    const observeCheck = (final: boolean): void => {
        if (observed || (!final && guardHead(observeBuf).length < GUARD_HEAD_CHARS)) return;
        observed = true;
        if (classifyHead(observeBuf) === 'meta_subject') log(`guard: trip kind=meta_subject action=observe path=${chatPath}`);
    };
    let finalKind: string | null = null;
    async function* textOnly(): AsyncGenerator<string> {
        for (;;) {
            const r = await it.next();
            if (r.done) { observeCheck(true); return; }
            if (isModelSource(r.value)) { sentinels.push(r.value); continue; }
            if (!decided) seen += r.value;
            if (!observed) { observeBuf += r.value; observeCheck(false); }
            yield r.value;
        }
    }
    const ctl: GuardCtl = {
        mode: () => 'strip',
        ignoreKinds: ['meta_subject'],
        fenceIsContent: true,
        onDecision: (d: GuardDecision) => {
            decided = true;
            if (d.action === 'final') finalKind = d.kind;
            log(d.action === 'pass'
                ? `guard: pass held=${d.heldChars}c ${d.heldMs}ms path=${chatPath}`
                : `guard: trip kind=${d.kind} head=${d.heldChars}c held=${d.heldMs}ms action=${d.action === 'final' ? 'final-passthrough' : d.action} path=${chatPath}`);
        },
    };
    let done = false;
    try {
        try {
            for await (const t of guardAnswerHead(textOnly(), ctl)) {
                while (sentinels.length) yield sentinels.shift()!;
                yield t;
            }
        } catch (e) {
            if (!(e instanceof AnswerGuardTrip) || finalKind === null) throw e;
            // Final trip: nothing is left to show, so show what the model wrote: what the guard consumed, then the rest of the stream.
            while (sentinels.length) yield sentinels.shift()!;
            if (seen) yield seen;
            for (;;) {
                const r = await it.next();
                if (r.done) break;
                yield r.value;
            }
        }
        while (sentinels.length) yield sentinels.shift()!;
        done = true;
    } finally {
        if (!done) await it.return?.(undefined);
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
