import { OLLAMA_CHAT, OPTIONS } from './qwenShadow';
import { QWEN_FIRST_TOKEN_MS } from './qwenFallback';

/** The leg got no non-empty piece within its first-token deadline; its request was aborted. */
export class QwenDeadlineError extends Error {
    constructor(public readonly ms: number) {
        super(`no first token in ${ms}ms`);
        this.name = 'QwenDeadlineError';
    }
}

export type QwenDoneInfo = { promptTok: number; promptMs: number; evalTok: number; evalMs: number; doneReason: string };

export type OllamaChatArgs = {
    model: string;
    systemInstruction: string;
    userMessage: string;
    /** The leg's stop signal; the request is aborted when it fires. */
    signal?: AbortSignal;
    firstTokenMs?: number;
    onDone?: (info: QwenDoneInfo) => void;
    fetchImpl?: typeof fetch;
};

/**
 * One streamed Ollama chat on the hedge's two strings: the shadow's endpoint and sampling, thinking off, the model held for the meeting
 * (keep_alive -1). Yields only non-empty pieces (the done line carries empty content). The first-token deadline is cleared at the
 * first piece, so a streaming answer is never cut by it. The request is ALWAYS aborted in `finally` (a consumer .return(), a
 * supersede, a normal end): overlapping Qwen requests are unsupported, an aborted one frees the GPU (spike SP2). Never AbortSignal.any:
 * it leaks under Electron 33. Failures throw: refused, non-200, an error line, a malformed line, the deadline.
 */
export async function* ollamaChatStream(a: OllamaChatArgs): AsyncGenerator<string, void, unknown> {
    const firstTokenMs = a.firstTokenMs ?? QWEN_FIRST_TOKEN_MS;
    const fetchImpl = a.fetchImpl ?? ((...args: Parameters<typeof fetch>) => globalThis.fetch(...args));
    const ctl = new AbortController();
    let deadlineHit = false;
    let sawFirst = false;
    let timer: ReturnType<typeof setTimeout> | null = setTimeout(() => { deadlineHit = true; ctl.abort(); }, firstTokenMs);
    const clearDeadline = () => { if (timer) { clearTimeout(timer); timer = null; } };
    const onStop = () => ctl.abort();
    if (a.signal) { if (a.signal.aborted) ctl.abort(); else a.signal.addEventListener('abort', onStop, { once: true }); }
    try {
        const res = await fetchImpl(OLLAMA_CHAT, {
            method: 'POST', signal: ctl.signal, headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
                model: a.model, stream: true, think: false, keep_alive: -1, options: OPTIONS,
                messages: [{ role: 'system', content: a.systemInstruction }, { role: 'user', content: a.userMessage }],
            }),
        });
        if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
        const reader = res.body.getReader(), dec = new TextDecoder();
        let buf = '';
        for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            buf += dec.decode(value, { stream: true });
            let i: number;
            while ((i = buf.indexOf('\n')) >= 0) {
                const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
                if (!line) continue;
                const j = JSON.parse(line);
                if (j.error) throw new Error(String(j.error));
                const piece: string = j.message?.content ?? '';
                if (piece) { sawFirst = true; clearDeadline(); yield piece; }
                if (j.done) {
                    a.onDone?.({
                        promptTok: j.prompt_eval_count ?? 0, promptMs: Math.round((j.prompt_eval_duration ?? 0) / 1e6),
                        evalTok: j.eval_count ?? 0, evalMs: Math.round((j.eval_duration ?? 0) / 1e6), doneReason: j.done_reason ?? 'stop',
                    });
                }
            }
        }
    } catch (e) {
        if (deadlineHit && !sawFirst) throw new QwenDeadlineError(firstTokenMs);
        throw e;
    } finally {
        clearDeadline();
        a.signal?.removeEventListener('abort', onStop);
        ctl.abort();
    }
}
