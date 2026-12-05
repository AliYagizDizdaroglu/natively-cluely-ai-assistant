// Test kit for the hedge and the Qwen fallback tests: the Gemini SDK stubbed per call in call order (a step may stall, honouring
// the request's abort signal), a stubbed global fetch that answers Ollama with NDJSON, and a log capture. Test-only.
import { vi } from 'vitest';

/** One SDK call. A string is shorthand: 'error' = a 503 before any token, 'stall' = silence until aborted, 'empty' = a stream with no text. */
export type SdkStep =
    | 'error' | 'stall' | 'empty'
    | string[]
    | {
        /** ms (fake clock) before the first chunk, or before the failure */
        delay?: number;
        chunks?: string[];
        /** the request rejects (before any token) with this message after `delay` */
        failWith?: string;
        /** streams its chunks, then drops the connection */
        thenFail?: string[];
        /** after its chunks the stream goes silent until aborted */
        thenStall?: boolean;
    };

export const plan: SdkStep[] = [];
/** The fake-clock time (Date.now()) of each SDK call, taken as the call is made, before any await. Cleared by resetSdk. */
export const sdkCallTimes: number[] = [];
export const generateContentStream = vi.fn(async (params: { model: string; config?: { abortSignal?: AbortSignal; thinkingConfig?: { thinkingLevel?: string } } }) => {
    sdkCallTimes.push(Date.now());
    const raw = plan[generateContentStream.mock.calls.length - 1] ?? ['unplanned call'];
    const step = raw === 'error' ? { failWith: 'got status: 503 Service Unavailable' } : raw === 'stall' ? { chunks: [], thenStall: true } : raw === 'empty' ? { chunks: [] } : Array.isArray(raw) ? { chunks: raw } : raw;
    const signal = params.config?.abortSignal;
    const sleep = (ms: number) => new Promise<void>((resolve, reject) => {
        const t = setTimeout(resolve, ms);
        signal?.addEventListener('abort', () => { clearTimeout(t); reject(new Error('The operation was aborted')); }, { once: true });
    });
    const untilAbort = () => new Promise<never>((_, reject) => {
        if (signal?.aborted) reject(new Error('The operation was aborted'));
        signal?.addEventListener('abort', () => reject(new Error('The operation was aborted')), { once: true });
    });
    if ('failWith' in step && step.failWith) {
        if (step.delay) await sleep(step.delay);
        throw new Error(step.failWith);
    }
    const s = step as Exclude<typeof step, { failWith: string }>;
    async function* stream() {
        if ('delay' in s && s.delay) await sleep(s.delay);
        const texts = ('thenFail' in s && s.thenFail) ? s.thenFail : ('chunks' in s && s.chunks) ? s.chunks : [];
        for (const text of texts) yield { text: () => text };
        if ('thenFail' in s && s.thenFail) throw new Error('socket hang up');
        if ('thenStall' in s && s.thenStall) await untilAbort();
    }
    return stream();
});

/** The SDK mock factory body for vi.mock('@google/genai', ...). */
export async function sdkModule() {
    const kit = await import('./hedgeTestKit');
    return { GoogleGenAI: vi.fn().mockImplementation(() => ({ models: { generateContentStream: kit.generateContentStream } })) };
}

export const sdkModels = () => generateContentStream.mock.calls.map((c) => c[0].model);
export const sdkLevels = () => generateContentStream.mock.calls.map((c) => `${c[0].model}:${c[0].config?.thinkingConfig?.thinkingLevel}`);

export function resetSdk(): void {
    generateContentStream.mockClear();
    plan.length = 0;
    sdkCallTimes.length = 0;
}

// ---- Ollama over a stubbed fetch ----

export type OllamaStep =
    | 'refused'                       // fetch rejects (ECONNREFUSED)
    | { status: number }              // non-200
    | {
        delay?: number; pieces: string[]; pieceGap?: number; done?: boolean; error?: string; neverEnds?: boolean;
        /** Lines emitted verbatim (each + '\n') after the pieces and before the done line, without closing: an error line or a malformed line followed by more. */
        rawLines?: string[];
    };

export const ollamaPlan: OllamaStep[] = [];
export type OllamaCall = { url: string; body: any; /** the request body string, unparsed */ raw: string | undefined; signal: AbortSignal | undefined; at: number };
export const ollamaCalls: OllamaCall[] = [];

export const ollamaFetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    const signal = (init?.signal ?? undefined) as AbortSignal | undefined;
    ollamaCalls.push({ url: u, body, raw: init?.body ? String(init.body) : undefined, signal, at: Date.now() });
    const idx = ollamaCalls.filter((c) => c.url.endsWith('/api/chat')).length - 1;
    if (!u.endsWith('/api/chat')) return new Response('{}', { status: 200 });
    const step = ollamaPlan[idx] ?? { pieces: ['unplanned qwen'] };
    if (step === 'refused') throw new Error('fetch failed: ECONNREFUSED');
    if ('status' in step) return new Response('nope', { status: step.status });
    const enc = new TextEncoder();
    const sleep = (ms: number) => new Promise<void>((resolve, reject) => {
        const t = setTimeout(resolve, ms);
        signal?.addEventListener('abort', () => { clearTimeout(t); reject(new Error('The operation was aborted')); }, { once: true });
    });
    const stream = new ReadableStream<Uint8Array>({
        async start(c) {
            try {
                if (step.delay) await sleep(step.delay);
                for (const p of step.pieces) {
                    c.enqueue(enc.encode(JSON.stringify({ message: { content: p } }) + '\n'));
                    if (step.pieceGap) await sleep(step.pieceGap);
                }
                for (const l of step.rawLines ?? []) {
                    c.enqueue(enc.encode(l + '\n'));
                    if (step.pieceGap) await sleep(step.pieceGap);
                }
                if (step.error) { c.enqueue(enc.encode(JSON.stringify({ error: step.error }) + '\n')); c.close(); return; }
                if (step.neverEnds) await new Promise<never>((_, rej) => signal?.addEventListener('abort', () => rej(new Error('The operation was aborted')), { once: true }));
                if (step.done !== false) c.enqueue(enc.encode(JSON.stringify({ message: { content: '' }, done: true, done_reason: 'stop', prompt_eval_count: 100, prompt_eval_duration: 5e8, eval_count: 20, eval_duration: 1e9 }) + '\n'));
                c.close();
            } catch (e) { try { c.error(e); } catch { /* already closed */ } }
        },
    });
    return new Response(stream, { status: 200 });
});

export function resetOllama(): void {
    ollamaFetch.mockClear();
    ollamaPlan.length = 0;
    ollamaCalls.length = 0;
}
export const chatCalls = () => ollamaCalls.filter((c) => c.url.endsWith('/api/chat'));

// ---- console capture ----

export function captureConsole() {
    const lines: string[] = [];
    const sp = (lvl: string) => vi.spyOn(console, lvl as 'log').mockImplementation((...a: unknown[]) => { lines.push(a.map(String).join(' ')); });
    const spies = [sp('log'), sp('warn'), sp('error')];
    return { lines, restore: () => spies.forEach((s) => s.mockRestore()) };
}

export async function drain(gen: AsyncGenerator<string>): Promise<string[]> {
    const chunks: string[] = [];
    for await (const chunk of gen) chunks.push(chunk);
    return chunks;
}
