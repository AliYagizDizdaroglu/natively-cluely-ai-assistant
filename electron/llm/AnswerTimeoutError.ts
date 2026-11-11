/**
 * Thrown when an answer produced no visible token within the first-token cap (bundle-2 R16, NATIVELY_ANSWER_CAP_MS, 30 s).
 * It is NOT a model failure: WhatToAnswerLLM does not redirect on it (the redirect would only start a second wait),
 * and the engine turns it into the "no answer in time" failure text, so the turn ends `failed` and a re-ask is answered.
 */
export class AnswerTimeoutError extends Error {
    constructor(public readonly capMs: number) {
        super(`no answer in time (${Math.round(capMs / 1000)} s)`);
        this.name = 'AnswerTimeoutError';
    }
}

/**
 * The race arm for a generation's abort signal. `promise` resolves to 'abort' the moment the signal fires (never, without a signal);
 * `dispose` removes the listener. The caller aborts its own legs AFTER the race returns 'abort', so the legs' abort rejections can
 * never settle a competing promise first (the cap would otherwise lose to a leg error and trigger the redirect).
 */
export function abortRace(signal: AbortSignal | undefined): { promise: Promise<'abort'>; dispose: () => void } {
    if (!signal) return { promise: new Promise<'abort'>(() => {}), dispose: () => {} };
    let onAbort: (() => void) | null = null;
    const promise = new Promise<'abort'>((resolve) => {
        if (signal.aborted) { resolve('abort'); return; }
        onAbort = () => resolve('abort');
        signal.addEventListener('abort', onAbort, { once: true });
    });
    return { promise, dispose: () => { if (onAbort) signal.removeEventListener('abort', onAbort); } };
}

/** After an abort: throws the cap's error, or returns when the abort was a newer generation superseding this one (the consumer is gone). */
export function throwIfTimeout(signal: AbortSignal | undefined): void {
    if (signal?.reason instanceof AnswerTimeoutError) throw signal.reason;
}
