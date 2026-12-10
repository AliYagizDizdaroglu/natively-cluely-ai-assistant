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
