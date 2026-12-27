import { QWEN_FIRST_TOKEN_MS, QWEN_TOTAL_MS } from './qwenFallback';
import { QwenDeadlineError, QwenTotalTimeoutError, type QwenDoneInfo } from './qwenLocal';
import { LLAMA_DEFAULT_PORT, LLAMA_SAMPLING, checkLlamaFrozen, noteLlamaPromptTooLong } from './llamaServer';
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

export type LlamaImage = { mimeType: string; data: string };   // base64

/**
 * The server does one request at a time (-np 1). A SPOKEN request (no images) has priority: before it is sent it aborts every picture
 * request that has shown no text, and while one is out no picture request should be started (llamaBusy). A picture answer with text
 * already on screen is left to finish for LLAMA_PICTURE_GRACE_MS, and only then cut.
 */
export const LLAMA_PICTURE_GRACE_MS = 8000;
let spokenOut = 0;
type Picture = { shown: boolean; done: Promise<void>; stop: () => void };
const pictures = new Set<Picture>();
export const llamaBusy = (): boolean => spokenOut > 0;
export class LlamaPreemptedError extends Error {
    constructor() { super('the local model was needed for a spoken answer'); this.name = 'LlamaPreemptedError'; }
}

/** A token count takes milliseconds; without a limit a frozen server would hold the screenshot chain for ever. */
export const LLAMA_TOKENIZE_MS = 3000;

/** The server's own token count of a text (POST /tokenize). Throws on anything but a token list, and after LLAMA_TOKENIZE_MS. */
export async function countLlamaTokens(content: string, a: { port?: number; signal?: AbortSignal; fetchImpl?: typeof fetch } = {}): Promise<number> {
    const fetchImpl = a.fetchImpl ?? ((...args: Parameters<typeof fetch>) => globalThis.fetch(...args));
    const ctl = new AbortController();
    let late = false;
    const timer = setTimeout(() => { late = true; ctl.abort(); }, LLAMA_TOKENIZE_MS);
    const onStop = () => ctl.abort();
    if (a.signal?.aborted) ctl.abort(); else a.signal?.addEventListener('abort', onStop, { once: true });
    try {
        const res = await fetchImpl(`http://127.0.0.1:${a.port ?? LLAMA_DEFAULT_PORT}/tokenize`, {
            method: 'POST', signal: ctl.signal, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ content }),
        });
        if (!res.ok) throw new Error(`tokenize HTTP ${res.status}`);
        const j = await res.json() as { tokens?: unknown };
        if (!Array.isArray(j?.tokens)) throw new Error('tokenize answer has no token list');
        return j.tokens.length;
    } catch (e) {
        if (!late) throw e;
        void checkLlamaFrozen('no token count');
        throw new Error(`no token count in ${LLAMA_TOKENIZE_MS}ms`);
    } finally {
        clearTimeout(timer);
        a.signal?.removeEventListener('abort', onStop);
    }
}

export type LlamaChatArgs = {
    systemInstruction: string;
    userMessage: string;
    /** Pictures, sent after the text in the user turn. Their presence makes this a picture request (see llamaBusy). */
    images?: LlamaImage[];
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
    let timer: ReturnType<typeof setTimeout> | null = null;   // armed when the request is sent, not while it waits for a picture answer
    const clearDeadline = () => { if (timer) { clearTimeout(timer); timer = null; } };
    let totalHit = false;
    let silenceHit = false;
    let totalTimer: ReturnType<typeof setTimeout> | undefined;
    const images = a.images?.length ? a.images : null;
    let preempted = false;
    let release: () => void;
    let picture: Picture | null = null;
    if (images) {
        let finish!: () => void;
        // A stopped picture is forgotten here and now: one that sits at a yield and is never pulled again reaches no `finally`.
        const me: Picture = { shown: false, done: new Promise<void>((r) => { finish = r; }), stop: () => { preempted = true; ctl.abort(); release(); } };
        picture = me;
        pictures.add(me);
        release = () => { pictures.delete(me); finish(); };
    } else {
        spokenOut++;
        let out = true;
        release = () => { if (out) { out = false; spokenOut--; } };
    }
    // Released by the signal too: the hedge aborts a losing leg that sits at a yield and never pulls it again.
    const onStop = () => { ctl.abort(); release(); };
    if (a.signal) { if (a.signal.aborted) onStop(); else a.signal.addEventListener('abort', onStop, { once: true }); }
    try {
        if (!images && pictures.size) {
            for (const p of pictures) if (!p.shown) p.stop();
            const writing = [...pictures].filter((p) => p.shown);
            if (writing.length && !ctl.signal.aborted) {
                let grace: ReturnType<typeof setTimeout> | undefined;
                await Promise.race([
                    Promise.all(writing.map((p) => p.done)),
                    new Promise<void>((r) => { grace = setTimeout(r, LLAMA_PICTURE_GRACE_MS); }),
                    new Promise<void>((r) => ctl.signal.addEventListener('abort', () => r(), { once: true })),
                ]);
                clearTimeout(grace);
                if (!ctl.signal.aborted) for (const p of writing) if (pictures.has(p)) p.stop();
            }
        }
        timer = setTimeout(() => { deadlineHit = true; ctl.abort(); }, firstTokenMs);
        totalTimer = setTimeout(() => { totalHit = true; ctl.abort(); }, QWEN_TOTAL_MS);
        const res = await fetchImpl(`http://127.0.0.1:${a.port ?? LLAMA_DEFAULT_PORT}/v1/chat/completions`, {
            method: 'POST', signal: ctl.signal, headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
                stream: true, ...LLAMA_SAMPLING,
                messages: [{ role: 'system', content: a.systemInstruction }, { role: 'user', content: images
                    ? [{ type: 'text', text: a.userMessage }, ...images.map((i) => ({ type: 'image_url', image_url: { url: `data:${i.mimeType};base64,${i.data}` } }))]
                    : a.userMessage }],
            }),
        });
        if (!res.ok || !res.body) {
            // Over the context the server refuses; nothing is ever cut to fit. A SPOKEN refusal under the halved context reloads the server.
            if (res.status === 400 && /exceed_context_size|context size/i.test(await res.text().catch(() => ''))) {
                if (!images) noteLlamaPromptTooLong();
                throw new Error('prompt too long for the server\'s context (HTTP 400)');
            }
            throw new Error(`HTTP ${res.status}`);
        }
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
                if (piece) { sawFirst = true; clearDeadline(); if (picture) picture.shown = true; yield piece; }
                if (ended) break outer;
            }
        }
        if (!ended && buf.trim()) { const piece = handle(buf); if (piece) { sawFirst = true; clearDeadline(); if (picture) picture.shown = true; yield piece; } }
        if (finish !== undefined || timings) {
            a.onDone?.({
                promptTok: timings?.prompt_n ?? 0, promptMs: Math.round(timings?.prompt_ms ?? 0),
                evalTok: timings?.predicted_n ?? 0, evalMs: Math.round(timings?.predicted_ms ?? 0),
                doneReason: finish ?? 'stop', reasoningChars,
            });
        }
    } catch (e) {
        if (preempted) throw new LlamaPreemptedError();
        if (deadlineHit && !sawFirst) { void checkLlamaFrozen('missed first word'); throw new QwenDeadlineError(firstTokenMs); }
        if (silenceHit) { void checkLlamaFrozen('silence mid-answer'); throw new Error(`llama-server silent for ${silenceMs}ms mid-answer`); }
        if (totalHit) throw new QwenTotalTimeoutError(QWEN_TOTAL_MS);
        throw e;
    } finally {
        release();
        clearTimeout(totalTimer);
        clearDeadline();
        a.signal?.removeEventListener('abort', onStop);
        ctl.abort();
    }
}
