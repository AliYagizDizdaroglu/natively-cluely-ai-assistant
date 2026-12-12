/**
 * The answer guard (q4-1210 DESIGN section b): spoken answers that open with planning text ("The user is asking...", "Thinking...")
 * or that are an error object (`{"error": ...}`) are retried once or stripped, for EVERY model on the verbal path.
 * PURE: no electron, no diagLog, nothing that imports them. Logging goes through the caller's `onDecision`.
 */
export const ANSWER_GUARD_ENV = 'NATIVELY_ANSWER_GUARD';

/**
 * Unset, empty or '1' is on (default ON, controller ruling H2); exactly '0' is off; anything else is refused. Read per call, never at
 * import, so a test (or a launcher) that flips process.env sees the new value.
 */
export function answerGuardEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
    const raw = env[ANSWER_GUARD_ENV]?.trim();
    if (!raw || raw === '1') return true;
    if (raw === '0') return false;
    throw new Error(`${ANSWER_GUARD_ENV}="${raw}" is not "1"/unset (on) or "0" (off); a typo must not fly silently on or off`);
}

/** The startup line(s) for main.ts; throws on a bad value so the caller can refuse to start. */
export function describeAnswerGuardAtStartup(env: NodeJS.ProcessEnv = process.env): string[] {
    if (!answerGuardEnabled(env)) return ['[Main] answer guard: off'];
    return [env[ANSWER_GUARD_ENV]?.trim() === '1' ? '[Main] answer guard: on' : '[Main] answer guard: on (default)'];
}

export type GuardKind = 'meta_subject' | 'meta_thinking' | 'error_object';

// Calibrated 2026-12-10 (q4-1210/cal-guard.cjs): 11 of 11 known bad answers caught, 0 of 6,218 Gemini answers falsely tripped.
// Copied verbatim from DESIGN; change them only with a new calibration run.
const LEAD = /^[\s*#>_`"'-]+/;   // whitespace / markdown / quote marks before the first word
const PATTERNS: Array<[GuardKind, RegExp]> = [
    ['meta_subject', /^(?:the )?(?:user|interviewer)(?:'s)?(?:\s+[\w,]+){0,3}?\s+(?:is (?:asking|looking for|requesting|testing|probing|wondering)|asks|asked|wants|wanted|needs|would like)\b/i],
    ['meta_thinking', /^(?:the current )?thinking\b\s*(?:\.\.\.|…|:|reveals|process)/i],
    ['error_object', /^(?:json\s*)?[{[]\s*"(?:error|code|status)"\s*:/i],
];
/** How much of the stream's start is looked at. */
export const GUARD_HEAD_CHARS = 160;

/** The stream text with its leading markdown/quote marks removed, first 160 characters. */
export const guardHead = (text: string): string => text.replace(LEAD, '').slice(0, GUARD_HEAD_CHARS);

/** Which pattern the start of this text trips, or null. */
export function classifyHead(text: string): GuardKind | null {
    const head = guardHead(text);
    for (const [kind, re] of PATTERNS) if (re.test(head)) return kind;
    return null;
}

// ---------------------------------------------------------------------------------------------------------------------------
// The stream stage. Hold rule (DESIGN): only a head that COULD still become a trigger is held; anything else is released at once.
// ---------------------------------------------------------------------------------------------------------------------------
/** What a trip does. A thrown trip with `retry` true is redirected to the other Flash Lite by withVerbalFallback; `retry` false ends the answer. */
export class AnswerGuardTrip extends Error {
    constructor(public readonly kind: GuardKind, public readonly retry: boolean) {
        super(`answer guard: ${kind}${retry ? ' (retry)' : ''}`);
        this.name = 'AnswerGuardTrip';
    }
}

export type GuardMode = 'retry' | 'strip';
/** `pass` = released as written; `retry` = threw a retry trip; `strip` = meta paragraph(s) dropped, the rest streamed; `final` = nothing left, threw a final trip. */
export type GuardDecision = { action: 'pass' | 'retry' | 'strip' | 'final'; kind: GuardKind | null; heldChars: number; heldMs: number };
export type GuardCtl = {
    /** Read at the moment of a trip, not at the start (the per-call state may have changed). */
    mode: () => GuardMode;
    /** Exactly once per guarded stream, BEFORE the first text is yielded or the trip thrown. heldChars: characters buffered at the decision, 0 when decided on chunk 1. */
    onDecision?: (d: GuardDecision) => void;
    now?: () => number;
    /**
     * Kinds this caller does not act on: never held for, never a trip. Default none (the spoken path). The typed and screenshot paths ignore
     * meta_subject: their answers may legitimately open "The interviewer asked..." and the patterns were calibrated on spoken answers only.
     */
    ignoreKinds?: readonly GuardKind[];
    /** A head that opens a code fence is content, not an error object or a trigger (typed answers show JSON in fences). Default false. */
    fenceIsContent?: boolean;
};

// Triggers are the starts the patterns can match (lower case). Word triggers need a non-letter after them ("Users" is not "user").
const SUBJECT_TRIGGERS = ['the user', 'the interviewer', 'user', 'interviewer'];   // the starts of meta_subject
const WORD_TRIGGERS = [...SUBJECT_TRIGGERS, 'thinking', 'the current thinking', 'json'];
const FENCE_START = /^\s*(?:```|~~~)/;
const SYMBOL_TRIGGERS = ['{', '['];
const SENTENCE_END = /[.?!:\n]/;
const BLANK_LINE = /\r?\n[ \t]*\r?\n/;
/** Meta paragraphs dropped before giving up (DESIGN: max 3). */
const MAX_DROPS = 3;

/**
 * none: cannot become a trigger; prefix: still could; trigger: it is one, and `len` characters of the head belong to it. For `json` and the
 * two brackets that includes the whitespace after them (the patterns allow `\s*` there: a pretty-printed `{\n  "error":` must not look
 * like a sentence end), and a head that ends right after such a trigger is still a prefix.
 */
function triggerState(head: string, ignoreSubject = false): { state: 'none' | 'prefix' } | { state: 'trigger'; len: number } {
    const h = head.toLowerCase();
    if (h === '') return { state: 'prefix' };
    const withSpace = (len: number) => len + /^\s*/.exec(h.slice(len))![0].length;
    for (const t of SYMBOL_TRIGGERS) {
        if (h.startsWith(t)) { const len = withSpace(t.length); return len === h.length ? { state: 'prefix' } : { state: 'trigger', len }; }
    }
    for (const t of WORD_TRIGGERS) {
        if (ignoreSubject && SUBJECT_TRIGGERS.includes(t)) continue;
        if (h.startsWith(t)) {
            if (h.length === t.length) return { state: 'prefix' };   // "user" at the end of the buffer: "users" may follow
            if (!/[a-z]/.test(h[t.length])) {
                const len = t === 'json' ? withSpace(t.length) : t.length;
                return len === h.length ? { state: 'prefix' } : { state: 'trigger', len };
            }
        } else if (t.startsWith(h)) return { state: 'prefix' };
    }
    return { state: 'none' };
}
/** "Thinking." / "Thinking.." : the ellipsis pattern may still complete, so that first dot is no sentence end yet. */
const ELLIPSIS_PENDING = /^(?:the current )?thinking\s*\.{1,2}$/i;

/**
 * Watch the start of an answer stream. Clean heads pass at once; a head that could be a trigger is held until it is ruled out, matched
 * (trip), reaches a sentence end, 160 characters, or the stream's end. Trip: `mode() === 'retry'` -> throw AnswerGuardTrip{retry: true}
 * with nothing yielded; 'strip' -> an error object throws {retry: false}, meta paragraphs are dropped (through the blank line, up to 3)
 * and the rest streams; nothing left throws {retry: false}. Never logs: `ctl.onDecision` reports. A paragraph with no blank line is
 * buffered whole while dropping (spoken answers are short; ceiling = the stream's length).
 */
export async function* guardAnswerHead(source: AsyncGenerator<string>, ctl: GuardCtl): AsyncGenerator<string> {
    const now = ctl.now ?? Date.now;
    const ignoreSubject = ctl.ignoreKinds?.includes('meta_subject') ?? false;
    let buf = '', chunks = 0, firstAt = 0;
    let decided = false, dropping = false, drops = 0;
    let firstKind: GuardKind | null = null;
    const decide = (action: GuardDecision['action'], kind: GuardKind | null) => {
        decided = true;
        ctl.onDecision?.({ action, kind, heldChars: chunks <= 1 ? 0 : buf.length, heldMs: chunks === 0 ? 0 : now() - firstAt });
    };
    /** The verdict on what is buffered: text to release, a throw, or undefined = keep holding. */
    const evaluate = (atEnd: boolean): string | undefined => {
        for (;;) {
            if (dropping) {
                const m = BLANK_LINE.exec(buf);
                if (!m) {
                    if (!atEnd) return undefined;
                    decide('final', firstKind); throw new AnswerGuardTrip(firstKind!, false);
                }
                buf = buf.slice(m.index + m[0].length); dropping = false; drops++;
            }
            if (ctl.fenceIsContent && FENCE_START.test(buf)) { decide(drops > 0 ? 'strip' : 'pass', drops > 0 ? firstKind : null); const text = buf; buf = ''; return text; }
            const found = classifyHead(buf);
            const kind = found && !ctl.ignoreKinds?.includes(found) ? found : null;
            if (kind) {
                firstKind ??= kind;
                if (ctl.mode() === 'retry') { decide('retry', kind); throw new AnswerGuardTrip(kind, true); }
                if (kind === 'error_object' || drops >= MAX_DROPS) { decide('final', kind); throw new AnswerGuardTrip(kind, false); }
                dropping = true;
                continue;
            }
            const head = guardHead(buf);
            if (atEnd && drops > 0 && head === '') { decide('final', firstKind); throw new AnswerGuardTrip(firstKind!, false); }
            const t = triggerState(head, ignoreSubject);
            const release = atEnd || t.state === 'none'
                || (t.state === 'trigger' && (head.length >= GUARD_HEAD_CHARS || (SENTENCE_END.test(head.slice(t.len)) && !ELLIPSIS_PENDING.test(head))));
            if (!release) return undefined;
            decide(drops > 0 ? 'strip' : 'pass', drops > 0 ? firstKind : null);
            const text = buf; buf = '';
            return text;
        }
    };
    for await (const chunk of source) {
        if (decided) { yield chunk; continue; }
        if (++chunks === 1) firstAt = now();
        buf += chunk;
        const out = evaluate(false);
        if (out !== undefined) { if (out) yield out; }
    }
    if (!decided) {
        const out = evaluate(true);
        if (out) yield out;
    }
}
