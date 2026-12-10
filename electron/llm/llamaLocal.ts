import { QWEN_FIRST_TOKEN_MS, QWEN_TOTAL_MS } from './qwenFallback';
import { QwenDeadlineError, QwenTotalTimeoutError, type QwenDoneInfo } from './qwenLocal';
import { LLAMA_DEFAULT_PORT } from './llamaServer';

export { LLAMA_DEFAULT_PORT };   // defined in llamaServer.ts (a leaf module); the leg and the server must agree on it

/**
 * Qwen's official non-thinking sampling, as the q4-1206 clients.mjs arm B sent it (the same values ollamaChatStream gets through
 * qwenShadow's OPTIONS, plus min_p / repeat_penalty llama-server takes): thinking off, 1,024 tokens, the prompt prefix cached.
 */
export const LLAMA_SAMPLING = {
    temperature: 0.7, top_p: 0.8, top_k: 20, presence_penalty: 1.5, min_p: 0, repeat_penalty: 1.0,
    max_tokens: 1024, cache_prompt: true,
    chat_template_kwargs: { enable_thinking: false, reasoning_effort: 'off' },
} as const;

/** What ollamaChatStream's done info carries, plus the length of the reasoning text llama-server streamed and this leg never yields. */
export type LlamaDoneInfo = QwenDoneInfo & { reasoningChars: number };

export type LlamaChatArgs = {
    systemInstruction: string;
    userMessage: string;
    /** The leg's stop signal; the request is aborted when it fires. */
    signal?: AbortSignal;
    firstTokenMs?: number;
    port?: number;
    onDone?: (info: LlamaDoneInfo) => void;
    fetchImpl?: typeof fetch;
};

/**
 * One streamed llama-server chat (OpenAI-compatible SSE) on the hedge's two strings: the ollamaChatStream contract. Yields only non-empty
 * `delta.content`; `delta.reasoning_content` is counted, never yielded. The first-token deadline (QWEN_FIRST_TOKEN_MS, 8,333 ms) is
 * cleared at the first piece; the whole request is bounded by QWEN_TOTAL_MS; the request is ALWAYS aborted in `finally` (a consumer
 * .return(), a supersede, a normal end). Never AbortSignal.any: it leaks under Electron 33. Failures throw: refused, non-200, a server
 * error line, a malformed line, the deadlines.
 */
export async function* llamaChatStream(a: LlamaChatArgs): AsyncGenerator<string, void, unknown> {
    const firstTokenMs = a.firstTokenMs ?? QWEN_FIRST_TOKEN_MS;
    const fetchImpl = a.fetchImpl ?? ((...args: Parameters<typeof fetch>) => globalThis.fetch(...args));
    const ctl = new AbortController();
    let deadlineHit = false;
    let sawFirst = false;
    let timer: ReturnType<typeof setTimeout> | null = setTimeout(() => { deadlineHit = true; ctl.abort(); }, firstTokenMs);
    const clearDeadline = () => { if (timer) { clearTimeout(timer); timer = null; } };
    let totalHit = false;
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
            const { value, done } = await reader.read();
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
        if (deadlineHit && !sawFirst) throw new QwenDeadlineError(firstTokenMs);
        if (totalHit) throw new QwenTotalTimeoutError(QWEN_TOTAL_MS);
        throw e;
    } finally {
        clearTimeout(totalTimer);
        clearDeadline();
        a.signal?.removeEventListener('abort', onStop);
        ctl.abort();
    }
}
