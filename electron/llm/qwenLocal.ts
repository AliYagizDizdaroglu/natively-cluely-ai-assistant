import { OLLAMA_CHAT, OPTIONS } from './qwenShadow';
import { QWEN_FIRST_TOKEN_MS, QWEN_TOTAL_MS } from './qwenFallback';

/** The leg got no non-empty piece within its first-token deadline; its request was aborted. */
export class QwenDeadlineError extends Error {
    constructor(public readonly ms: number) {
        super(`no first token in ${ms}ms`);
        this.name = 'QwenDeadlineError';
    }
}

/** The whole request outlived QWEN_TOTAL_MS (the stream hung after, or without, its first pieces); its request was aborted. */
export class QwenTotalTimeoutError extends Error {
    constructor(public readonly ms: number) {
        super(`no end of stream in ${ms}ms`);
        this.name = 'QwenTotalTimeoutError';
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

export type QwenChatReq = { model: string; systemInstruction: string; userMessage: string };

/** The exact body of every Qwen /api/chat request the hedge sends (the leg and the early read). numPredict is the ONLY thing a caller may change. */
export function qwenChatBody(r: QwenChatReq, numPredict: number = OPTIONS.num_predict): string {
    return JSON.stringify({
        model: r.model, stream: true, think: false, keep_alive: -1, options: { ...OPTIONS, num_predict: numPredict },
        messages: [{ role: 'system', content: r.systemInstruction }, { role: 'user', content: r.userMessage }],
    });
}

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
    // The overall bound (the shadow's 60 s): a stream that hangs after its first piece is cut here, cleared in finally.
    let totalHit = false;
    const totalTimer = setTimeout(() => { totalHit = true; ctl.abort(); }, QWEN_TOTAL_MS);
    const onStop = () => ctl.abort();
    if (a.signal) { if (a.signal.aborted) ctl.abort(); else a.signal.addEventListener('abort', onStop, { once: true }); }
    try {
        const res = await fetchImpl(OLLAMA_CHAT, {
            method: 'POST', signal: ctl.signal, headers: { 'content-type': 'application/json' },
            body: qwenChatBody(a),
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
        if (totalHit) throw new QwenTotalTimeoutError(QWEN_TOTAL_MS);
        throw e;
    } finally {
        clearTimeout(totalTimer);
        clearDeadline();
        a.signal?.removeEventListener('abort', onStop);
        ctl.abort();
    }
}
