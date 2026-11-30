import * as fs from 'fs';
import * as path from 'path';
import { createHash } from 'crypto';

/**
 * The qwen shadow (NATIVELY_QWEN_SHADOW=1): a local Ollama model gets the SAME system and user strings as the
 * verbal hedge's Gemini legs, at the same moment, fully detached, for measurement only. Its text is never yielded,
 * sent over IPC or shown; it lands in qwen-shadow.jsonl. Off unless exactly '1'. Mirrors haikuShadow.ts.
 * Settings = the 2026-11-11 local spike's best live arm: thinking off, Qwen's official non-thinking sampling,
 * num_batch 2048 (prompt read 2.1x faster). One call at a time: a turn that arrives while the previous shadow is
 * still running is skipped (one record), so calls never queue up on the single GPU.
 */
export const QWEN_SHADOW_ENV = 'NATIVELY_QWEN_SHADOW';
export const QWEN_SHADOW_MODEL_ENV = 'NATIVELY_QWEN_SHADOW_MODEL';
export const QWEN_SHADOW_DEFAULT_MODEL = 'qwen3.8-27b:ud-q3_k_xl';
// Exported, unchanged, for the fallback leg (qwenLocal.ts): the leg sends the shadow's own sampling and endpoint.
export const OLLAMA_CHAT = 'http://127.0.0.1:11434/api/chat';
const TIMEOUT_MS = 60_000;
export const OPTIONS = { temperature: 0.7, top_p: 0.8, top_k: 20, presence_penalty: 1.5, num_ctx: 16384, num_batch: 2048, num_predict: 1024 };
// qwenFallback.ts owns this flag; it is named here, not imported, so the two modules do not import each other (qwenFallback
// reads the default model from this file). qwenFallback.test.ts pins that the two spellings agree.
const QWEN_FALLBACK_FLAG_ENV = 'NATIVELY_QWEN_FALLBACK';

/**
 * Off with the fallback on: the fallback leg and the shadow would share one GPU (SPEC-qwen-fallback section 6). The fallback is on
 * unless its flag is '0', so the shadow runs only then. A bad fallback value is not judged here (startup validation throws elsewhere).
 */
export function qwenShadowEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
    if (env[QWEN_FALLBACK_FLAG_ENV]?.trim() !== '0') return false;
    return env[QWEN_SHADOW_ENV]?.trim() === '1';
}
export function qwenShadowModel(env: NodeJS.ProcessEnv = process.env): string {
    return env[QWEN_SHADOW_MODEL_ENV]?.trim() || QWEN_SHADOW_DEFAULT_MODEL;
}

/** One JSON line per call, from the Electron main process only (same guard as haikuShadow's writer). Async. */
function writeRecord(rec: Record<string, unknown>): void {
    if (process.type !== 'browser') return;
    try { fs.promises.appendFile(path.join(process.cwd(), 'qwen-shadow.jsonl'), JSON.stringify(rec) + '\n').catch(() => {}); } catch { /* never break the app */ }
}

type Args = { t0: number; hedgeFront: string; systemInstruction: string; userMessage: string };
const baseRecord = (a: Args, model: string) => ({
    startedAt: new Date(a.t0).toISOString(),
    hedgeFront: a.hedgeFront,
    model,
    promptSha: createHash('sha256').update(a.systemInstruction + '\u0000' + a.userMessage).digest('hex').slice(0, 12),
});

let busy = false;
/** Test hook: the busy flag is module state. */
export function resetQwenShadowForTest(): void { busy = false; }

export function noteQwenShadowSkipped(a: Args, reason: 'images' | 'busy', env: NodeJS.ProcessEnv = process.env): void {
    writeRecord({ ...baseRecord(a, qwenShadowModel(env)), skipped: reason });
    console.log(`[LLMHelper] qwen shadow: skipped (${reason})`);
}

/**
 * Fire-and-forget: the caller must not await it. Every failure is caught and logged; nothing propagates. Only its own
 * 60 s timer aborts it (plain AbortController + setTimeout; never AbortSignal.any, it leaks under Electron 33).
 */
export async function runQwenShadow(a: Args, env: NodeJS.ProcessEnv = process.env, fetchImpl: typeof fetch = fetch): Promise<void> {
    const model = qwenShadowModel(env);
    if (busy) { noteQwenShadowSkipped(a, 'busy', env); return; }
    busy = true;
    const rec: Record<string, unknown> = baseRecord(a, model);
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), TIMEOUT_MS);
    let ttftMs: number | null = null, text = '', doneReason: string | null = null, promptTokens = 0, promptMs = 0, evalTokens = 0, evalMs = 0;
    try {
        const res = await fetchImpl(OLLAMA_CHAT, {
            method: 'POST', signal: stop.signal, headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ model, stream: true, think: false, keep_alive: '30m', options: OPTIONS,
                messages: [{ role: 'system', content: a.systemInstruction }, { role: 'user', content: a.userMessage }] }),
        });
        if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
        const reader = res.body.getReader(), dec = new TextDecoder();
        let buf = '';
        for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            buf += dec.decode(value, { stream: true });
            let i;
            while ((i = buf.indexOf('\n')) >= 0) {
                const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
                if (!line) continue;
                const j = JSON.parse(line);
                if (j.error) throw new Error(String(j.error));
                const piece: string = j.message?.content ?? '';
                if (piece) { if (ttftMs === null) ttftMs = Date.now() - a.t0; text += piece; }
                if (j.done) {
                    doneReason = j.done_reason ?? 'stop';
                    promptTokens = j.prompt_eval_count ?? 0; promptMs = Math.round((j.prompt_eval_duration ?? 0) / 1e6);
                    evalTokens = j.eval_count ?? 0; evalMs = Math.round((j.eval_duration ?? 0) / 1e6);
                }
            }
        }
        const totalMs = Date.now() - a.t0;
        writeRecord({ ...rec, ttftMs, totalMs, doneReason, promptTokens, promptMs, evalTokens, evalMs, text });
        console.log(`[LLMHelper] qwen shadow: ttft=${ttftMs} total=${totalMs} out=${evalTokens}`);
    } catch (e) {
        const msg = (e as Error)?.message ?? String(e);
        writeRecord({ ...rec, ttftMs, totalMs: Date.now() - a.t0, doneReason, text, error: msg });
        console.log(`[LLMHelper] qwen shadow: failed: ${msg}`);
    } finally {
        clearTimeout(timer);
        busy = false;
    }
}
