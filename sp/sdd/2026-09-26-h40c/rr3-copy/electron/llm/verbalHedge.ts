/**
 * The verbal hedge (NATIVELY_VERBAL_HEDGE): gemini-3.5-flash-lite (HIGH) starts first; with no
 * first token by the trigger, or a failure before its first token, gemini-3.1-flash-lite (LOW)
 * is started beside it and the first token wins. Default OFF so a flight can compare the two —
 * see docs/superpowers/specs/2026-09-24-verbal-hedge-proposal.md and LLMHelper.streamGeminiWithHedge.
 *
 * Same shape as geminiThinkingLevelFromEnv/firstTokenTimeoutMs: unset/empty/'0' is off, '1' is
 * on, anything else throws — a typo must not fly silently OFF.
 */
export const VERBAL_HEDGE_ENV = 'NATIVELY_VERBAL_HEDGE';
export const VERBAL_HEDGE_TRIGGER_ENV = 'NATIVELY_VERBAL_HEDGE_TRIGGER_MS';
// The value probed 2026-09-25 (H1-H3), fixed before any counted window.
export const DEFAULT_HEDGE_TRIGGER_MS = 5000;

export function verbalHedgeEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
    const raw = env[VERBAL_HEDGE_ENV]?.trim();
    if (!raw || raw === '0') return false;
    if (raw === '1') return true;
    throw new Error(`${VERBAL_HEDGE_ENV}="${raw}" is not "1" or "0"/unset; a typo must not fly silently off`);
}

/**
 * How long the front gets before the back is started beside it. NATIVELY_VERBAL_HEDGE_TRIGGER_MS
 * overrides the default, in firstTokenTimeoutMs's shape: a positive whole number of
 * milliseconds, or refused.
 */
export function verbalHedgeTriggerMs(env: NodeJS.ProcessEnv = process.env): number {
    const raw = env[VERBAL_HEDGE_TRIGGER_ENV]?.trim();
    if (raw) {
        if (!/^\d+$/.test(raw) || Number(raw) < 1) {
            throw new Error(`${VERBAL_HEDGE_TRIGGER_ENV}="${raw}" is not a positive whole number of milliseconds; unset it for the default`);
        }
        return Number(raw);
    }
    return DEFAULT_HEDGE_TRIGGER_MS;
}
