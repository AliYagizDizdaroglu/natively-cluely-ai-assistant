import { createHash } from 'node:crypto';
import { OLLAMA_CHAT } from './qwenShadow';
import { QWEN_EARLY_READ_TIMEOUT_MS, qwenMeetingEpoch } from './qwenFallback';
import { qwenChatBody, type QwenChatReq } from './qwenLocal';

/**
 * The Qwen early read (NATIVELY_QWEN_EARLY_READ; spec natively-lab/sp/er-1205/SPEC.md). One /api/chat request with the real leg's exact bytes
 * except num_predict 1, so Ollama reads the prompt into its KV cache and the real leg, if it ever starts, hits that cache (first word
 * 0.2-0.4 s instead of ~3 s). Fire-and-forget, one at a time (module-wide), and NEVER aborted except by its own 60 s timer: aborting a
 * read made the next request 1.7 s slower (warm-1204, cancel FAILS), because Ollama keeps reading an abandoned prompt. It is also never
 * read partially: every path drains the body to its end. Nothing here throws or rejects, and no prompt text is ever logged.
 */

const globalFetch: typeof fetch = (...a) => globalThis.fetch(...a);   // looked up at call time, so a stubbed global is honoured
const elog = (msg: string) => console.log(`[LLMHelper] qwen early-read: ${msg}`);

let busy = false;
let last: { sig: string; state: 'pending' | 'hit' | 'none'; epoch: number } | null = null;
let activeTimer: ReturnType<typeof setTimeout> | null = null;

/** The first 12 hex of sha256 of the read's exact body. Equal for a read and the leg that follows it iff their model and both strings are equal. */
export const qwenEarlyReadSig = (r: QwenChatReq): string => createHash('sha256').update(qwenChatBody(r, 1)).digest('hex').slice(0, 12);

export function noteQwenEarlyReadSkipped(reason: string): void {
    elog(`skipped reason=${reason}`);
}

/** hit: the last read has this sig and finished ok; pending: it has this sig and is in flight; none: anything else. */
export function qwenEarlyReadStatus(sig: string): 'hit' | 'pending' | 'none' {
    return last && last.sig === sig && last.epoch === qwenMeetingEpoch() ? last.state : 'none';
}

export function resetQwenEarlyReadForTest(): void {
    if (activeTimer) clearTimeout(activeTimer);
    activeTimer = null; busy = false; last = null;
}

export async function sendQwenEarlyRead(r: QwenChatReq, round: string, sinceMs: number, fetchImpl: typeof fetch = globalFetch): Promise<void> {
    if (busy) { noteQwenEarlyReadSkipped('busy'); return; }
    busy = true;
    const sig = qwenEarlyReadSig(r);
    const epoch = qwenMeetingEpoch();
    last = { sig, state: 'pending', epoch };
    elog(`sent sig=${sig} round=${round} at ${sinceMs}ms`);
    const t0 = Date.now();
    const ctl = new AbortController();   // private: linked to nothing; only the timer below aborts it
    const timer = activeTimer = setTimeout(() => ctl.abort(), QWEN_EARLY_READ_TIMEOUT_MS);
    let ok = true;
    let err = '';
    let figures = '';
    try {
        const res = await fetchImpl(OLLAMA_CHAT, { method: 'POST', signal: ctl.signal, headers: { 'content-type': 'application/json' }, body: qwenChatBody(r, 1) });
        if (!res.ok || !res.body) {
            ok = false; err = `HTTP ${res.status}`;
            await res.text();   // read it to its end
        } else {
            const reader = res.body.getReader(), dec = new TextDecoder();
            let buf = '';
            const line = (raw: string) => {
                const text = raw.trim();
                if (!text) return;
                let j: { error?: unknown; done?: boolean; prompt_eval_count?: number; prompt_eval_duration?: number };
                try { j = JSON.parse(text); } catch { if (ok) { ok = false; err = 'malformed line'; } return; }
                if (j.error) { if (ok) { ok = false; err = String(j.error); } return; }
                if (j.done) figures = ` promptTok=${j.prompt_eval_count ?? 0} promptMs=${Math.round((j.prompt_eval_duration ?? 0) / 1e6)}`;
            };
            for (;;) {
                const { value, done } = await reader.read();
                if (done) break;
                buf += dec.decode(value, { stream: true });
                let i: number;
                while ((i = buf.indexOf('\n')) >= 0) { line(buf.slice(0, i)); buf = buf.slice(i + 1); }
            }
            line(buf);
            if (ok && !figures) { ok = false; err = 'no done line'; }   // a clean end always carries the done line; none = a truncated stream
        }
    } catch (e) {
        ok = false; err = (e as Error)?.message ?? String(e);
    } finally {
        clearTimeout(timer);
        if (activeTimer === timer) activeTimer = null;
        busy = false;
        last = { sig, state: ok ? 'hit' : 'none', epoch };
    }
    const line = `done ms=${Date.now() - t0} ok=${ok}${ok ? figures : ''}${err ? ` err=${err.slice(0, 160)}` : ''}`;
    if (ok) elog(line); else console.warn(`[LLMHelper] qwen early-read: ${line}`);
}
