import { QWEN_SHADOW_DEFAULT_MODEL } from './qwenShadow';

/**
 * The local-Qwen fallback leg (NATIVELY_QWEN_FALLBACK): flag, constants, the once-per-answer allowance, and the startup description.
 * Spec: natively-lab/sp/fix-1125/SPEC-qwen-fallback.md. The hedge (LLMHelper.streamGeminiWithHedge) starts the leg; qwenLocal.ts talks
 * to Ollama. Off unless exactly '1', and with it off nothing here runs: no fetch, no log line, no breaker count.
 */
export const QWEN_FALLBACK_ENV = 'NATIVELY_QWEN_FALLBACK';
export const QWEN_FALLBACK_MODEL_ENV = 'NATIVELY_QWEN_FALLBACK_MODEL';
export const QWEN_STALL_ENV = 'NATIVELY_QWEN_STALL_MS';
export const QWEN_BREAKER_N_ENV = 'NATIVELY_QWEN_BREAKER_N';
export const QWEN_BREAKER_MIN_ENV = 'NATIVELY_QWEN_BREAKER_MIN';

/**
 * Deadline from the Qwen request to its first non-empty piece. Spike 2026-11-25 (spike-ollama/RESULTS.md, SP2): a request that follows
 * an ABORTED one waited up to 7333 ms for its first token (idle baseline 4234 ms, 3.3k-token prompt), so 7333 + 1000. Every Qwen
 * request is aborted when its leg ends (overlap is unsupported: SP2 measured 9680 ms with no abort). In-app first token p90 is 3558 ms.
 */
export const QWEN_FIRST_TOKEN_MS = 8333;
/** The stall trigger: firstTokenTimeoutMs() at the shipped LOW. Override NATIVELY_QWEN_STALL_MS. */
export const QWEN_STALL_MS = 10_000;
/** Warm-up request timeout. Spike SP1: the first cold load of a session, weights not in the OS cache, took 228 s. */
export const QWEN_WARMUP_TIMEOUT_MS = 240_000;
// Breaker: N = 3 in a row, M = 10 min (spec section 2, with its provenance). The breaker itself arrives with Task 3.
export const QWEN_BREAKER_N = 3;
export const QWEN_BREAKER_MIN = 10;

/** One Qwen leg per answer, of any kind (stall, both-failed, breaker-back); keyed by the answer's own signal. */
export const qwenTried: WeakSet<AbortSignal> = new WeakSet();

/**
 * The S timer's callback body. The "no leg has a token yet" check is made HERE, at fire time (a Gemini token that landed in the same
 * tick as the timer must not start Qwen: spec 1, F4e), never when the timer was armed.
 */
export function stallFire(hasToken: () => boolean, start: () => void): void {
    if (hasToken()) return;
    start();
}

/** Exactly '1' is on; unset or empty is off; anything else is refused (a typo must not fly silently, on or off). */
export function qwenFallbackEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
    const raw = env[QWEN_FALLBACK_ENV]?.trim();
    if (!raw) return false;
    if (raw === '1') return true;
    throw new Error(`${QWEN_FALLBACK_ENV}="${raw}" is not "1" (on) or unset/empty (off); a typo must not fly silently on or off`);
}

export function qwenFallbackModel(env: NodeJS.ProcessEnv = process.env): string {
    return env[QWEN_FALLBACK_MODEL_ENV]?.trim() || QWEN_SHADOW_DEFAULT_MODEL;
}

function positiveInt(env: NodeJS.ProcessEnv, name: string, dflt: number): number {
    const raw = env[name]?.trim();
    if (!raw) return dflt;
    if (!/^\d+$/.test(raw) || Number(raw) < 1) throw new Error(`${name}="${raw}" is not a positive whole number; unset it for the default`);
    return Number(raw);
}
export const qwenStallMs = (env: NodeJS.ProcessEnv = process.env): number => positiveInt(env, QWEN_STALL_ENV, QWEN_STALL_MS);
export const qwenBreakerN = (env: NodeJS.ProcessEnv = process.env): number => positiveInt(env, QWEN_BREAKER_N_ENV, QWEN_BREAKER_N);
export const qwenBreakerMin = (env: NodeJS.ProcessEnv = process.env): number => positiveInt(env, QWEN_BREAKER_MIN_ENV, QWEN_BREAKER_MIN);

/**
 * The startup-time validate-and-describe step, like describeVerbalHedgeAtStartup: the lines to log, or a throw on a bad value so the
 * caller can refuse to start. Overrides are read only with the flag on. With the flag on the Qwen shadow is disabled (it would share
 * the GPU), and the line saying so is logged even when the shadow flag is empty.
 */
export function describeQwenFallbackAtStartup(env: NodeJS.ProcessEnv = process.env): string[] {
    if (!qwenFallbackEnabled(env)) return ['[Main] qwen fallback: off'];
    return [
        `[Main] qwen fallback: on model=${qwenFallbackModel(env)} stall=${qwenStallMs(env)} first-token=${QWEN_FIRST_TOKEN_MS} breaker=${qwenBreakerN(env)}/${qwenBreakerMin(env)}min`,
        `[Main] qwen shadow: disabled (${QWEN_FALLBACK_ENV}=1)`,
    ];
}
