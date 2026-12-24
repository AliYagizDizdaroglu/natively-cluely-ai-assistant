import { QWEN_FIRST_TOKEN_MS, QWEN_TOTAL_MS } from './qwenFallback';
import { QwenDeadlineError, QwenTotalTimeoutError, type QwenDoneInfo } from './qwenLocal';
import { LLAMA_DEFAULT_PORT, LLAMA_SAMPLING, checkLlamaFrozen } from './llamaServer';
import { CUE_RULE } from './prompts';

export { LLAMA_DEFAULT_PORT, LLAMA_SAMPLING };   // defined in llamaServer.ts (a leaf module): the leg, the warm-up and the server must agree on them

/**
 * The cue rule moves from the system message to the head of the user message. The local model is a hybrid that can only reuse its prompt
 * cache from a checkpoint at the END of the system message; the rule is in the system message for only some questions (cueRuleApplies), so
 * the system message used to differ between consecutive questions and the whole ~5,000-token prompt was re-read (lab q4-1214 A6: 2,135 ->
 * 883 ms median, cue-format output unchanged in A7). Exactly one occurrence is moved; none or several (not guessed at) leave both strings as given.
 */
export function cueRuleToUser(system: string, user: string): { system: string; user: string } {
    const parts = system.split(CUE_RULE);
    if (parts.length !== 2) return { system, user };
    return { system: parts.join(''), user: `${CUE_RULE.trim()}\n\n${user}` };
}

/**
 * No bytes for this long after the first piece = the answer has stalled. Provenance (24 Dec 2026, busy.mjs, the app's arguments, 18 real
 * prompts): the longest gap between streamed chunks was 96 ms (72 ms under a CPU load). A llama winner has no mid-answer re-ask today
 * (LLMHelper's deliverQwen keeps the partial answer); should it get one, this value must leave it
 * room: the answer stall of 10 s less a 2 s reserve.
 */
export const LLAMA_SILENCE_MS = 4000;

/**
 * The end of the silence limit is a second, short timer: after an app stall longer than the limit, Node runs the overdue first timer before
 * it reads the socket, and the second timer leaves room for that read, so bytes already waiting are not taken for silence (B-review M1:
 * without it, 4 of 4 healthy answers were cut after a 4.5 s block).
 */
const SILENCE_LAST_STEP_MS = 250;

/** What ollamaChatStream's done info carries, plus the length of the reasoning text llama-server streamed and this leg never yields. */
export type LlamaDoneInfo = QwenDoneInfo & { reasoningChars: number };

export type LlamaChatArgs = {
    systemInstruction: string;
    userMessage: string;
    /** The leg's stop signal; the request is aborted when it fires. */
    signal?: AbortSignal;
    firstTokenMs?: number;
    /** Overrides LLAMA_SILENCE_MS (tests with real timers). */
    silenceMs?: number;
    port?: number;
    onDone?: (info: LlamaDoneInfo) => void;
    fetchImpl?: typeof fetch;
};

/**
 * One streamed llama-server chat (OpenAI-compatible SSE) on the hedge's two strings: the ollamaChatStream contract. Yields only non-empty
 * `delta.content`; `delta.reasoning_content` is counted, never yielded. The first-token deadline (QWEN_FIRST_TOKEN_MS, 8,333 ms) is
 * cleared at the first piece; after it, a single read that brings no bytes for LLAMA_SILENCE_MS ends the answer (the time the consumer
 * holds a piece is not counted). Either of the two asks checkLlamaFrozen whether the server still answers. The whole request is bounded by QWEN_TOTAL_MS; the request is ALWAYS aborted in `finally` (a consumer
 * .return(), a supersede, a normal end). Never AbortSignal.any: it leaks under Electron 33. Failures throw: refused, non-200, a server
 * error line, a malformed line, the deadlines.
 */
export async function* llamaChatStream(a: LlamaChatArgs): AsyncGenerator<string, void, unknown> {
    const firstTokenMs = a.firstTokenMs ?? QWEN_FIRST_TOKEN_MS;
    const silenceMs = a.silenceMs ?? LLAMA_SILENCE_MS;
    const fetchImpl = a.fetchImpl ?? ((...args: Parameters<typeof fetch>) => globalThis.fetch(...args));
    const ctl = new AbortController();
    let deadlineHit = false;
    let sawFirst = false;
    let timer: ReturnType<typeof setTimeout> | null = setTimeout(() => { deadlineHit = true; ctl.abort(); }, firstTokenMs);
    const clearDeadline = () => { if (timer) { clearTimeout(timer); timer = null; } };
    let totalHit = false;
    let silenceHit = false;
    const totalTimer = setTimeout(() => { totalHit = true; ctl.abort(); }, QWEN_TOTAL_MS);
    const onStop = () => ctl.abort();
    if (a.signal) { if (a.signal.aborted) ctl.abort(); else a.signal.addEventListener('abort', onStop, { once: true }); }
    try {
        const res = await fetchImpl(`http://127.0.0.1:${a.port ?? LLAMA_DEFAULT_PORT}/v1/chat/completions`, {
            method: 'POST', signal: ctl.signal, headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
                stream: true, ...LLAMA_SAMPLING,
                messages: [{ role: 'system', content: a.systemInstruction }, { role: 'user', content: a.userMessage }],
            }),
        });
        if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
        const reader = res.body.getReader(), dec = new TextDecoder();
        let buf = '';
        let reasoningChars = 0, finish: string | undefined, timings: { prompt_n?: number; prompt_ms?: number; predicted_n?: number; predicted_ms?: number } | undefined;
        let ended = false;
        const handle = (raw: string): string | null => {   // one complete line -> the piece to yield, if any
            const line = raw.trim();
            if (!line || line.startsWith(':') || /^(event|id|retry):/.test(line)) return null;
            let payload = line;
            if (line.startsWith('data:')) {
                payload = line.slice(5).trim();
                if (payload === '[DONE]') { ended = true; return null; }
            }
            let j: any;
            try { j = JSON.parse(payload); } catch { throw new Error(`malformed llama-server line: ${line.slice(0, 80)}`); }
            if (j?.error) throw new Error(typeof j.error === 'string' ? j.error : String(j.error.message ?? JSON.stringify(j.error)));
            const ch = j?.choices?.[0];
            const reasoning = ch?.delta?.reasoning_content;
            if (typeof reasoning === 'string') reasoningChars += reasoning.length;
            if (ch?.finish_reason) finish = ch.finish_reason;
            if (j?.timings) timings = j.timings;
            const piece = ch?.delta?.content;
            return typeof piece === 'string' && piece ? piece : null;
        };
        outer: for (;;) {
            // Armed around the read only: a slow consumer parks the generator at `yield`, which is not the server's silence.
            // In two steps (SILENCE_LAST_STEP_MS); `silence` always names the timer in force.
            let silence = sawFirst ? setTimeout(() => {
                silence = setTimeout(() => { silenceHit = true; ctl.abort(); }, SILENCE_LAST_STEP_MS);
            }, silenceMs - SILENCE_LAST_STEP_MS) : undefined;
            let chunk: Awaited<ReturnType<typeof reader.read>>;
            try { chunk = await reader.read(); } finally { clearTimeout(silence); }
            const { value, done } = chunk;
            if (done) break;
            buf += dec.decode(value, { stream: true });
            let i: number;
            while ((i = buf.indexOf('\n')) >= 0) {
                const piece = handle(buf.slice(0, i)); buf = buf.slice(i + 1);
                if (piece) { sawFirst = true; clearDeadline(); yield piece; }
                if (ended) break outer;
            }
        }
        if (!ended && buf.trim()) { const piece = handle(buf); if (piece) { sawFirst = true; clearDeadline(); yield piece; } }
        if (finish !== undefined || timings) {
            a.onDone?.({
                promptTok: timings?.prompt_n ?? 0, promptMs: Math.round(timings?.prompt_ms ?? 0),
                evalTok: timings?.predicted_n ?? 0, evalMs: Math.round(timings?.predicted_ms ?? 0),
                doneReason: finish ?? 'stop', reasoningChars,
            });
        }
    } catch (e) {
        if (deadlineHit && !sawFirst) { void checkLlamaFrozen('missed first word'); throw new QwenDeadlineError(firstTokenMs); }
        if (silenceHit) { void checkLlamaFrozen('silence mid-answer'); throw new Error(`llama-server silent for ${silenceMs}ms mid-answer`); }
        if (totalHit) throw new QwenTotalTimeoutError(QWEN_TOTAL_MS);
        throw e;
    } finally {
        clearTimeout(totalTimer);
        clearDeadline();
        a.signal?.removeEventListener('abort', onStop);
        ctl.abort();
    }
}
