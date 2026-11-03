import * as fs from 'fs';
import * as path from 'path';
import { createHash } from 'crypto';
import Anthropic from '@anthropic-ai/sdk';

/**
 * The haiku shadow (NATIVELY_HAIKU_SHADOW=1): claude-haiku-5-5 gets the SAME system and user strings
 * as the verbal hedge's Gemini legs, at the same moment, fully detached, for measurement only. Its text
 * is never yielded, sent over IPC or shown; it lands in haiku-shadow.jsonl. Off unless exactly '1'.
 */
export const HAIKU_SHADOW_ENV = 'NATIVELY_HAIKU_SHADOW';
export const HAIKU_SHADOW_MODEL = 'claude-haiku-5-5';
const MAX_TOKENS = 8000;
const TIMEOUT_MS = 60_000;

export function haikuShadowEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
    return env[HAIKU_SHADOW_ENV]?.trim() === '1';
}

/** The shadow's key: the stored one, else CLAUDE_API_KEY (Ollama mode builds the helper without env keys). Empty/whitespace counts as none. */
export function shadowKey(stored: string | null, env: NodeJS.ProcessEnv = process.env): string | null {
    return stored || env.CLAUDE_API_KEY?.trim() || null;
}

/** One JSON line per call, from the Electron main process only (same guard as routerDiag's verbal-diag.log, ce4e730).
 *  Async: up to ~30 KB into a OneDrive-synced folder must not block the main thread's event loop. */
function writeRecord(rec: Record<string, unknown>): void {
    if (process.type !== 'browser') return;
    try { fs.promises.appendFile(path.join(process.cwd(), 'haiku-shadow.jsonl'), JSON.stringify(rec) + '\n').catch(() => {}); } catch { /* never break the app */ }
}

const baseRecord = (a: { t0: number; hedgeFront: string; systemInstruction: string; userMessage: string }) => ({
    startedAt: new Date(a.t0).toISOString(),
    hedgeFront: a.hedgeFront,
    promptSha: createHash('sha256').update(a.systemInstruction + '\u0000' + a.userMessage).digest('hex').slice(0, 12),
});

/**
 * Screenshot turns are not shadowed: the shadow's image prep (readFile + sharp) would compete with the
 * front leg's own for the same cores and break "the hedge's timing is unchanged". One skip record instead.
 */
export function noteHaikuShadowSkipped(a: { t0: number; hedgeFront: string; systemInstruction: string; userMessage: string }): void {
    writeRecord({ ...baseRecord(a), skipped: 'images' });
    console.log('[LLMHelper] haiku shadow: skipped (images)');
}

/**
 * Fire-and-forget: the caller must not await it. Every failure is caught here and logged; nothing
 * propagates. The consumer stopping the hedge never aborts it â€” only its own 60 s timer does (a plain
 * AbortController + setTimeout; never AbortSignal.any, it leaks under Electron 33).
 */
export async function runHaikuShadow(a: {
    apiKey: string | null;
    systemInstruction: string;
    userMessage: string;
    t0: number;
    hedgeFront: string;
}): Promise<void> {
    if (!a.apiKey) { console.log('[LLMHelper] haiku shadow: no key; skipped'); return; }
    const rec: Record<string, unknown> = baseRecord(a);
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), TIMEOUT_MS);
    let ttftMs: number | null = null, thinkingChars = 0, text = '';
    let stopReason: string | null = null, inputTokens = 0, outputTokens = 0, cacheReadTokens = 0, cacheWriteTokens = 0;
    try {
        // maxRetries 0: an SDK retry would read as a slow ttft with no error, which the Gemini legs never get.
        // authToken null: ANTHROPIC_AUTH_TOKEN in the environment must not ride along.
        const client = new Anthropic({ apiKey: a.apiKey, baseURL: 'https://api.anthropic.com', maxRetries: 0, authToken: null });
        const stream = client.messages.stream({
            model: HAIKU_SHADOW_MODEL,
            max_tokens: MAX_TOKENS,
            thinking: { type: 'adaptive' },
            output_config: { effort: 'medium' },   // replay of 43 prompts: 37 acceptable vs 35 at low, 30 with thinking off
            system: [{ type: 'text', text: a.systemInstruction, cache_control: { type: 'ephemeral' } }],
            messages: [{ role: 'user', content: [{ type: 'text', text: a.userMessage }] }],
        }, { signal: stop.signal });
        for await (const ev of stream) {
            if (ev.type === 'message_start') {
                const u = ev.message.usage as unknown as Record<string, number | null>;
                inputTokens = u.input_tokens ?? 0; cacheReadTokens = u.cache_read_input_tokens ?? 0; cacheWriteTokens = u.cache_creation_input_tokens ?? 0;
            } else if (ev.type === 'content_block_delta') {
                if (ev.delta.type === 'text_delta') { if (ttftMs === null) ttftMs = Date.now() - a.t0; text += ev.delta.text; }
                else if (ev.delta.type === 'thinking_delta') thinkingChars += ev.delta.thinking.length;
            } else if (ev.type === 'message_delta') {
                stopReason = ev.delta.stop_reason ?? null; outputTokens = ev.usage.output_tokens ?? 0;
            }
        }
        const totalMs = Date.now() - a.t0;
        writeRecord({ ...rec, ttftMs, totalMs, stopReason, inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens, thinkingChars, text });
        console.log(`[LLMHelper] haiku shadow: ttft=${ttftMs} total=${totalMs} cacheRead=${cacheReadTokens} out=${outputTokens}`);
    } catch (e) {
        const msg = (e as Error)?.message ?? String(e);
        writeRecord({ ...rec, ttftMs, totalMs: Date.now() - a.t0, stopReason, inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens, thinkingChars, text, error: msg });
        console.log(`[LLMHelper] haiku shadow: failed: ${msg}`);
    } finally {
        clearTimeout(timer);
    }
}
