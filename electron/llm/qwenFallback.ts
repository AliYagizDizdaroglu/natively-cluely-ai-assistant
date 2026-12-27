import { QWEN_SHADOW_DEFAULT_MODEL, OLLAMA_CHAT, OPTIONS } from './qwenShadow';
import { localLlamaEnabled, startLlama, stopLlama, killLlamaSync, llamaState, llamaWhy, meetingResourcesLine, setLlamaCrashHandler, setLlamaTooLongHandler, waitForLlamaMemory, qwenScreenshotEnabled, QWEN_SCREENSHOT_ENV } from './llamaServer';

/**
 * The local-Qwen fallback leg (NATIVELY_QWEN_FALLBACK): flag, constants, the once-per-answer allowance, and the startup description.
 * Spec: natively-lab/sp/fix-1125/SPEC-qwen-fallback.md. The hedge (LLMHelper.streamGeminiWithHedge) starts the leg; qwenLocal.ts talks
 * to Ollama. On by default (user ruling 2026-11-30): unset, empty or '1' is on, exactly '0' is off, and with it off nothing here runs:
 * no fetch, no log line, no breaker count.
 */
export const QWEN_FALLBACK_ENV = 'NATIVELY_QWEN_FALLBACK';
export const QWEN_FALLBACK_MODEL_ENV = 'NATIVELY_QWEN_FALLBACK_MODEL';
export const QWEN_STALL_ENV = 'NATIVELY_QWEN_STALL_MS';
export const QWEN_BREAKER_N_ENV = 'NATIVELY_QWEN_BREAKER_N';
export const QWEN_BREAKER_MIN_ENV = 'NATIVELY_QWEN_BREAKER_MIN';

/**
 * Deadline from the Qwen request to its first non-empty piece. Spike 2026-11-25 (spike-ollama/RESULTS.md, SP2): a request that follows
 * an ABORTED one waited up to 7333 ms for its first token (idle baseline 4234 ms, 3.3k-token prompt), so 7333 + 1000. Every Qwen
 * request is aborted when its leg ends (overlap is unsupported: SP2 measured 9680 ms with no abort). In-app first token p90 is 3558 ms.
 */
export const QWEN_FIRST_TOKEN_MS = 8333;
/** Bound on a whole Qwen request, first token to last. Provenance: the shadow's own TIMEOUT_MS (qwenShadow.ts). A Qwen winner skips the re-ask and the cap is off after its first token, so nothing else would end a hung stream. */
export const QWEN_TOTAL_MS = 60_000;
/**
 * When the Qwen leg starts, from the round's t0, if no leg has a token. User ruling 2026-12-02; lab fix-1130 stall-sim/qwen-wins over 1,497
 * logged answers: 6 s cuts the overload-day p95 first token 14.3 -> 10.6 s and Qwen wins 5 -> 8 of 958 healthy-day answers. Override NATIVELY_QWEN_START_MS.
 */
export const QWEN_START_ENV = 'NATIVELY_QWEN_START_MS';
export const QWEN_START_MS = 6_000;
/**
 * The breaker's stall mark ONLY (rule b): a 3.1-lite leg with no first token by now counts one failure. firstTokenTimeoutMs() at the shipped LOW.
 * Not the Qwen start: a 6 s mark would open the breaker in 6-11 of 24 healthy meetings (vs 0-1 at 10 s). Override NATIVELY_QWEN_STALL_MS.
 */
export const QWEN_STALL_MS = 10_000;
/** Warm-up request timeout. Spike SP1: the first cold load of a session, weights not in the OS cache, took 228 s. */
export const QWEN_WARMUP_TIMEOUT_MS = 240_000;
// Breaker: N = 3 in a row, M = 10 min (spec section 2, with its provenance). The breaker itself arrives with Task 3.
export const QWEN_BREAKER_N = 3;
export const QWEN_BREAKER_MIN = 10;

/** One Qwen leg per answer, of any kind (stall, both-failed, breaker-back); keyed by the answer's own signal. */
export const qwenTried: WeakSet<AbortSignal> = new WeakSet();

/**
 * The S timer's callback body. The "no leg has a token yet" check is made HERE, at fire time (a Gemini token that landed in the same
 * tick as the timer must not start Qwen: spec 1, F4e), never when the timer was armed.
 */
export function stallFire(hasToken: () => boolean, start: () => void): void {
    if (hasToken()) return;
    start();
}

/** Unset, empty or '1' is on; exactly '0' is off; anything else is refused (a typo must not fly silently, on or off). */
export function qwenFallbackEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
    const raw = env[QWEN_FALLBACK_ENV]?.trim();
    if (!raw || raw === '1') return true;
    if (raw === '0') return false;
    throw new Error(`${QWEN_FALLBACK_ENV}="${raw}" is not "1"/unset (on) or "0" (off); a typo must not fly silently on or off`);
}

export function qwenFallbackModel(env: NodeJS.ProcessEnv = process.env): string {
    return env[QWEN_FALLBACK_MODEL_ENV]?.trim() || QWEN_SHADOW_DEFAULT_MODEL;
}

/**
 * Ollama reloads a loaded model when a request's runner options (num_ctx, num_batch) differ, and an aborted request cancels the load
 * (proven live 2026-11-25). Every other request to the fallback model (the app's own callOllama, warm-up) sends the legs' values;
 * any other model gets nothing, so its request body is unchanged.
 */
export function qwenRunnerOptionsFor(model: string, env: NodeJS.ProcessEnv = process.env): { num_ctx?: number; num_batch?: number } {
    return model === qwenFallbackModel(env) ? { num_ctx: OPTIONS.num_ctx, num_batch: OPTIONS.num_batch } : {};
}

function positiveInt(env: NodeJS.ProcessEnv, name: string, dflt: number): number {
    const raw = env[name]?.trim();
    if (!raw) return dflt;
    if (!/^\d+$/.test(raw) || Number(raw) < 1) throw new Error(`${name}="${raw}" is not a positive whole number; unset it for the default`);
    return Number(raw);
}
export const qwenStartMs = (env: NodeJS.ProcessEnv = process.env): number => positiveInt(env, QWEN_START_ENV, QWEN_START_MS);
export const qwenStallMs = (env: NodeJS.ProcessEnv = process.env): number => positiveInt(env, QWEN_STALL_ENV, QWEN_STALL_MS);
export const qwenBreakerN = (env: NodeJS.ProcessEnv = process.env): number => positiveInt(env, QWEN_BREAKER_N_ENV, QWEN_BREAKER_N);
export const qwenBreakerMin = (env: NodeJS.ProcessEnv = process.env): number => positiveInt(env, QWEN_BREAKER_MIN_ENV, QWEN_BREAKER_MIN);

/**
 * The startup-time validate-and-describe step, like describeVerbalHedgeAtStartup: the lines to log, or a throw on a bad value so the
 * caller can refuse to start. Overrides are read only with the fallback on. With the fallback on the Qwen shadow is disabled (it would share
 * the GPU), and the line saying so is logged even when the shadow flag is empty.
 */
export function describeQwenFallbackAtStartup(env: NodeJS.ProcessEnv = process.env): string[] {
    if (!qwenFallbackEnabled(env)) return ['[Main] qwen fallback: off'];
    const how = env[QWEN_FALLBACK_ENV]?.trim() === '1' ? { on: 'on', flag: `${QWEN_FALLBACK_ENV}=1` } : { on: 'on (default)', flag: `${QWEN_FALLBACK_ENV} (default)` };
    if (qwenStartMs(env) > qwenStallMs(env)) throw new Error(`${QWEN_START_ENV}=${qwenStartMs(env)} is after ${QWEN_STALL_ENV}=${qwenStallMs(env)}; the backup must not start after the breaker's stall mark`);
    return [
        `[Main] qwen fallback: ${how.on} model=${qwenFallbackModel(env)} start=${qwenStartMs(env)} stall=${qwenStallMs(env)} first-token=${QWEN_FIRST_TOKEN_MS} breaker=${qwenBreakerN(env)}/${qwenBreakerMin(env)}min`,
        `[Main] qwen shadow: disabled (${how.flag})`,
    ];
}

// ---------------------------------------------------------------------------------------------------------------------------
// Circuit breaker (spec section 2). Module state, one meeting at a time. Transitions are made ONLY at round-1 hedge entry
// (qwenBreakerEntry), never on a timer and never when a failure is recorded: a failure counted mid-answer is acted on at the next entry.
// ---------------------------------------------------------------------------------------------------------------------------
type BreakerState = 'CLOSED' | 'OPEN' | 'HALF-OPEN';
// gen: bumped whenever the window tallies are zeroed; windowLogged: the open window's line has been printed (at meeting end).
const br = { state: 'CLOSED' as BreakerState, count: 0, openAt: 0, answers: 0, qwen: 0, gemini: 0, gen: 0, windowLogged: false };
const writers = new WeakMap<AbortSignal, { model: string; gen: number }>();   // the last writer tallied per answer, so `answers=` counts answers
const blog = (msg: string) => console.log(`[LLMHelper] qwen breaker: ${msg}`);
const iso = (t: number) => new Date(t).toISOString();
/** A counted failure: a 503-class error. 429, auth, 4xx and an aborted request are not (they say nothing about 3.1-lite being down). */
const OVERLOAD = /503|unavailable|overloaded|high demand/i;

/** Meeting start (flag on only): count 0, CLOSED. */
export function qwenBreakerReset(): void {
    qwenBreakerWindowAtEnd();   // a window still OPEN is reported before it is zeroed
    br.state = 'CLOSED'; br.count = 0; br.openAt = 0; br.gen++; br.answers = 0; br.qwen = 0; br.gemini = 0; br.windowLogged = false;
    blog('reset (meeting start)');
}
const windowLine = (now: number, tail: string) => `window ${iso(br.openAt)} -> ${iso(now)}${tail} answers=${br.answers} qwen-local=${br.qwen} gemini=${br.gemini}`;
/** The meeting ended (or the next one starts) while the breaker is still OPEN: print its window line, once. */
export function qwenBreakerWindowAtEnd(now: number = Date.now()): void {
    if (br.state !== 'OPEN' || br.windowLogged) return;
    br.windowLogged = true;
    blog(windowLine(now, ' (meeting end)'));
}
export function qwenBreakerSnapshot(): { state: BreakerState; count: number; openAt: number } {
    return { state: br.state, count: br.count, openAt: br.openAt };
}

/** A 3.1-lite failure was seen (rule a: an overload error; rule b: no first token when S fired). While OPEN nothing is counted. */
export function qwenBreakerFailure(kind: 'overload' | 'stall' | 'drill'): void {
    if (br.state === 'OPEN') { blog(`3.1-lite failure (${kind}) (not counted: OPEN)`); return; }
    br.count++;
    blog(`3.1-lite failure ${br.count}/${qwenBreakerN()} (${kind})`);
}

/**
 * A 3.1-lite first token: the count goes to 0 and HALF-OPEN closes. While OPEN it does NOTHING: the breaker is open because 3.1-lite
 * was failing, and a single token (the redirect round's 3.1 front can produce one while OPEN) is no reason to close it.
 */
export function qwenBreaker31Token(): void {
    if (br.state === 'OPEN') return;
    if (br.state === 'HALF-OPEN') { br.state = 'CLOSED'; blog('CLOSED'); }
    br.count = 0;
}

/** What a 3.1-lite leg's first result means to the breaker. aborted, 429 and the like change nothing. */
export function qwenBreakerNote31Result(r: { kind: 'token' } | { kind: 'empty' } | { kind: 'error'; err: unknown }): boolean {
    if (r.kind === 'token') qwenBreaker31Token();
    else if (r.kind === 'error' && OVERLOAD.test((r.err as Error)?.message ?? String(r.err))) { qwenBreakerFailure('overload'); return true; }
    return false;   // true = a failure was recorded for this leg
}

/** An answer was won (by `model`) while OPEN: the window line's tally. */
export function qwenBreakerNoteWin(model: string, answer?: AbortSignal): void {
    if (br.state !== 'OPEN') return;
    // An answer is tallied once, to its LAST writer: a Qwen win that died before any text and the redirect round's win are one answer.
    const prev = answer ? writers.get(answer) : undefined;
    if (prev && prev.gen === br.gen) { if (prev.model === 'qwen-local') br.qwen--; else br.gemini--; } else br.answers++;
    if (model === 'qwen-local') br.qwen++; else br.gemini++;
    if (answer) writers.set(answer, { model, gen: br.gen });
}

/**
 * Round-1 hedge entry, in this order: (1) OPEN and OPEN + M passed -> HALF-OPEN, with the window line; (2) the threshold: CLOSED with N counted
 * failures -> OPEN; HALF-OPEN with 1 -> re-OPEN; OPEN does nothing (no second OPEN, M not restarted); (3) the back: Qwen iff OPEN.
 * Entering OPEN sets the count to 0; HALF-OPEN keeps it at 0.
 */
export function qwenBreakerEntry(now: number = Date.now(), env: NodeJS.ProcessEnv = process.env): { backIsQwen: boolean } {
    const n = qwenBreakerN(env), m = qwenBreakerMin(env);
    if (br.state === 'OPEN' && now >= br.openAt + m * 60_000) {
        br.state = 'HALF-OPEN';
        blog('HALF-OPEN');
        blog(windowLine(now, ''));
        br.answers = br.qwen = br.gemini = 0; br.gen++;
    }
    const reopen = br.state === 'HALF-OPEN' && br.count >= 1;
    if ((br.state === 'CLOSED' && br.count >= n) || reopen) {
        br.state = 'OPEN'; br.count = 0; br.openAt = now; br.answers = br.qwen = br.gemini = 0; br.gen++; br.windowLogged = false;
        blog(`${reopen ? 're-OPEN' : 'OPEN'} ${m}min`);
    }
    return { backIsQwen: br.state === 'OPEN' };
}

// ---------------------------------------------------------------------------------------------------------------------------
// Meeting scope (spec section 5), flag on only: warm and hold the model, reset the breaker, release at the end. Fire-and-forget:
// the caller never awaits these and they never throw.
// ---------------------------------------------------------------------------------------------------------------------------
const OLLAMA_BASE = OLLAMA_CHAT.replace(/\/api\/chat$/, '');
const globalFetch: typeof fetch = (...a) => globalThis.fetch(...a);   // looked up at call time, so a stubbed global is honoured

async function ollamaPost(path: string, body: unknown, timeoutMs: number, fetchImpl: typeof fetch, parent?: AbortSignal): Promise<Response> {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), timeoutMs);
    const onParent = () => stop.abort();
    if (parent) { if (parent.aborted) stop.abort(); else parent.addEventListener('abort', onParent, { once: true }); }
    try {
        const res = await fetchImpl(`${OLLAMA_BASE}${path}`, { method: 'POST', signal: stop.signal, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res;
    } finally { clearTimeout(timer); parent?.removeEventListener('abort', onParent); }
}

// The warm-up in flight, if any. A cold load takes minutes (spike SP1: 228 s); the meeting may end first, and a release that races a
// still-loading model would leave it held forever. Aborting a cold load cancels it (spike SP1), so endMeeting aborts this first.
let warmCtl: AbortController | null = null;

/**
 * Ollama RELOADS a loaded model when a request's runner options (num_ctx, num_batch) differ from the runner's, and an aborted leg cancels
 * that reload: the 2026-11-25 drill smoke saw every leg hit its first-token deadline. So the warm-up carries the legs' OWN options (the
 * shadow's exported object). Any future change to what a leg sends in `options` must reach this request too.
 *
 * Load the model and keep it (keep_alive -1; no prompt), then read its VRAM from /api/ps. One line: `qwen warm: ok <ms> vram=<MB>` or `failed <msg>`. */
export type WarmResult = { ok: true; ms: number; vram: string } | { ok: false; msg: string };
/**
 * q4-default C11 / REVIEW N3: returns its outcome. `ok` is decided by /api/generate ALONE (that call loads the model); an /api/ps failure
 * only makes the vram `unknown`, so a model that IS loaded is never reported as failed (and never left unreleased).
 */
export async function warmQwen(env: NodeJS.ProcessEnv = process.env, fetchImpl: typeof fetch = globalFetch): Promise<WarmResult> {
    const model = qwenFallbackModel(env), t0 = Date.now();
    const mine = warmCtl = new AbortController();
    try {
        await (await ollamaPost('/api/generate', { model, keep_alive: -1, options: OPTIONS }, QWEN_WARMUP_TIMEOUT_MS, fetchImpl, mine.signal)).text();
        let vram = 'unknown';
        try {
            const ps = await fetchImpl(`${OLLAMA_BASE}/api/ps`, { signal: mine.signal });
            const info = ps.ok ? (await ps.json() as { models?: Array<{ name?: string; model?: string; size_vram?: number }> }).models?.find((x) => x.name === model || x.model === model) : undefined;
            if (info?.size_vram) vram = `${Math.round(info.size_vram / 1048576)}`;
        } catch { /* the model is loaded; only its VRAM figure is unknown */ }
        const ms = Date.now() - t0;
        console.log(`[LLMHelper] qwen warm: ok ${ms}ms vram=${vram}`);
        return { ok: true, ms, vram };
    } catch (e) {
        const msg = ((e as Error)?.message ?? String(e)).slice(0, 160);
        console.warn(`[LLMHelper] qwen warm: failed ${msg}`);
        return { ok: false, msg };
    } finally {
        if (warmCtl === mine) warmCtl = null;
    }
}

/**
 * q4-default: which backend serves the Qwen leg THIS meeting. 'llama' at every meeting start (before the first await), end and quit, and
 * with no meeting (REVIEW N2: a stale 'ollama' must never let a leg load Ollama beside a llama server that is still loading); only the
 * start coroutine sets 'ollama' or 'none' once llama has settled. With the flag '0' (or the fallback off) it is always 'ollama': today's path.
 */
export type Backup = 'llama' | 'ollama' | 'none';
let backend: Backup = 'llama';
/** The meeting the coroutine belongs to: bumped by every start, end and quit, so a stale coroutine sets nothing and warms nothing. */
let meetingGen = 0;
/** A warm-up was started this meeting, whatever its result: the end and the quit then release Ollama (releaseQwen is idempotent). */
let warmStarted = false;
/** The release the last end sent (fire-and-forget in main.ts): a quit right after the end holds for it too (R2). */
let releasing: Promise<void> | null = null;
export const backupBackend = (env: NodeJS.ProcessEnv = process.env): Backup => (localLlamaEnabled(env) ? backend : 'ollama');
/** Test hook: the backend ('ollama' and 'none' mean a warm-up was started), and the quit latch cleared (a held quit would otherwise leak into the next test). */
export function setBackupForTest(b: Backup): void { backend = b; warmStarted = b !== 'llama'; releasing = null; quitReleaseStarted = false; quitSeenDuringHold = false; }

/** Unload the model (keep_alive 0) at the end of the meeting. */
export async function releaseQwen(env: NodeJS.ProcessEnv = process.env, fetchImpl: typeof fetch = globalFetch): Promise<void> {
    try {
        await (await ollamaPost('/api/generate', { model: qwenFallbackModel(env), keep_alive: 0 }, 30_000, fetchImpl)).text();
        console.log('[LLMHelper] qwen warm: released');
    } catch (e) {
        console.warn(`[LLMHelper] qwen warm: release failed ${((e as Error)?.message ?? String(e)).slice(0, 160)}`);
    }
}

/** The `local backup:` line is written once the backend has settled; its resource figures follow when the probe returns (never awaited). */
function backupSettled(line: string): void {
    console.log(`[LLMHelper] local backup: ${line}`);
    void meetingResourcesLine(undefined, '[LLMHelper] local backup resources:').then((l) => console.log(l));
}

/** A later start of this meeting never tries the picture reader again (switch '0' already: the env stays as it is). */
const withoutReader = (env: NodeJS.ProcessEnv): NodeJS.ProcessEnv => (qwenScreenshotEnabled(env) ? { ...env, [QWEN_SCREENSHOT_ENV]: '0' } : env);
/**
 * The one restart, once the dead server's memory is back. The handler it registers again only logs: that, plus the handler being
 * one-shot, IS the limit of one. It always comes back without the picture reader, whatever the first load did (review 27 Dec): the
 * spoken backup must survive as it does without the feature.
 */
async function restartLlama(env: NodeJS.ProcessEnv, gen: number): Promise<void> {
    const why = llamaWhy();
    console.warn(`[LLMHelper] local backup: DOWN (llama ${why}); restarting once its memory is free${qwenScreenshotEnabled(env) ? ', without the picture reader' : ''}`);
    await waitForLlamaMemory(() => gen !== meetingGen);
    if (gen !== meetingGen) return;
    await startLlama(withoutReader(env));
    if (gen !== meetingGen) return;
    if (llamaState() === 'ready') setLlamaCrashHandler(() => { console.warn(`[LLMHelper] local backup: NONE (llama ${llamaWhy()}; the one restart is used)`); });
    backupSettled(llamaState() === 'ready' ? `llama (restarted after ${why})` : `NONE (llama restart failed: ${llamaWhy()})`);
}

/**
 * A spoken prompt did not fit the halved context: load again without the reader. Not the crash restart, which stays available. The
 * question that was refused is answered by the next writer.
 */
async function reloadWithoutReader(env: NodeJS.ProcessEnv, gen: number): Promise<void> {
    console.warn('[LLMHelper] local backup: a spoken prompt was too long for the context with the picture reader; reloading without it');
    await stopLlama();
    await waitForLlamaMemory(() => gen !== meetingGen);
    if (gen !== meetingGen) return;
    await startLlama(withoutReader(env));
    if (gen !== meetingGen) return;
    backupSettled(llamaState() === 'ready' ? 'llama (reloaded without the picture reader)' : `NONE (llama reload failed: ${llamaWhy()})`);
}

/**
 * The section 3 rule (q4-default PLAN), flag on: llama ready -> 'llama'; llama unavailable or down -> stop it, then warm Ollama: ok -> 'ollama',
 * failed -> 'none' (logged loudly). A READY server that exits mid-meeting, or is killed as frozen (checkLlamaFrozen), is started once more (restartLlama), never Ollama: one restart
 * per meeting; if it fails, or the server crashes again, there is no backup until the next meeting. Every await is followed by a
 * generation check: a meeting that ended, a quit, or a newer start makes this coroutine return without setting or warming anything.
 */
async function chooseBackup(env: NodeJS.ProcessEnv, fetchImpl: typeof fetch | undefined, gen: number): Promise<void> {
    await startLlama(env);
    if (gen !== meetingGen) return;
    const st = llamaState();
    if (st === 'ready') {
        backend = 'llama'; backupSettled('llama');
        setLlamaCrashHandler(() => { void restartLlama(env, gen); });
        setLlamaTooLongHandler(() => { void reloadWithoutReader(env, gen); });
        return;
    }
    if (st !== 'unavailable' && st !== 'down') return;   // loading/warming/off cannot follow a settled start; leave the backend as it is
    const why = llamaWhy() || st;
    await stopLlama();
    if (gen !== meetingGen) return;
    warmStarted = true;
    const warm = await warmQwen(env, fetchImpl);
    if (gen !== meetingGen) return;
    if (warm.ok) { backend = 'ollama'; backupSettled(`ollama (llama ${why})`); return; }
    backend = 'none';
    backupSettled(`NONE (llama ${why}; ollama warm failed ${(warm as { msg: string }).msg})`);   // the cast: this tsconfig is not strict, so `ok` does not narrow
}

/** startMeeting: with the fallback off ('0'), nothing at all (no fetch, no line). With the llama flag '0': Ollama as before. */
export function qwenMeetingStart(env: NodeJS.ProcessEnv = process.env, fetchImpl?: typeof fetch): Promise<void> | void {
    if (!qwenFallbackEnabled(env)) return;
    qwenBreakerReset();
    if (!localLlamaEnabled(env)) return warmQwen(env, fetchImpl).then((): void => undefined);   // flag '0': a failed warm writes no `local backup:` line (today's behaviour)
    warmCtl?.abort();   // R1: a start with no end between (calendar or IPC): an Ollama warm-up still loading must not finish beside llama; warmStarted stays set, so the end still releases
    const gen = ++meetingGen;
    backend = 'llama';   // N2: before the first await, so a leg during the load sees llama's own state, never a stale 'ollama'
    return chooseBackup(env, fetchImpl, gen);
}
/** endMeeting: with the fallback off ('0'), nothing at all. */
export function qwenMeetingEnd(env: NodeJS.ProcessEnv = process.env, fetchImpl?: typeof fetch): Promise<void> | void {
    if (!qwenFallbackEnabled(env)) return;
    warmCtl?.abort();   // before the release: a warm-up still loading must not outlive it
    qwenBreakerWindowAtEnd();
    if (!localLlamaEnabled(env)) return releaseQwen(env, fetchImpl);
    meetingGen++; backend = 'llama';
    const stop = stopLlama();   // always (idempotent): whichever backend was chosen, llama must not outlive the meeting
    if (!warmStarted) return stop;
    warmStarted = false;   // N3: a warm-up was started this meeting, whatever its result: release (idempotent, cheap)
    const mine = releasing = releaseQwen(env, fetchImpl);
    void mine.finally(() => { if (releasing === mine) releasing = null; });
    return Promise.all([stop, mine]).then((): void => undefined);
}

/** Cap on the quit-time release: Ollama down or slow must not hold the app open longer than this. */
export const QWEN_QUIT_RELEASE_CAP_MS = 3000;
let quitReleaseStarted = false;
let quitSeenDuringHold = false;   // a second before-quit went through while the first was held: the app is already exiting
/**
 * before-quit: the process exits before a fire-and-forget release lands, so hold the first quit while it does (capped), then quit
 * again. Returns true if it held the quit; false (nothing done) with the flag off or on the second before-quit, so it cannot loop.
 * A second quit that arrives DURING the hold goes through at once (this returns false) and the app exits, so the pending callback
 * skips its quit() (quitSeenDuringHold) rather than run the cleanup a second time.
 */
export function qwenQuitRelease(event: { preventDefault(): void }, quit: () => void, env: NodeJS.ProcessEnv = process.env, fetchImpl?: typeof fetch): boolean {
    if (quitReleaseStarted) { quitSeenDuringHold = true; return false; }
    let release: Promise<void> | void;
    if (qwenFallbackEnabled(env) && localLlamaEnabled(env)) {
        // llama-server: the kill is synchronous, so it never holds the quit. Only an Ollama warm-up started this meeting does (N3).
        qwenBreakerWindowAtEnd(); meetingGen++; backend = 'llama'; killLlamaSync();
        const warmed = warmStarted; warmStarted = false;
        if (!warmed && !releasing) return false;
        warmCtl?.abort();
        release = warmed ? releaseQwen(env, fetchImpl) : releasing!;   // R2: an end's release still in flight is waited for too
    } else release = qwenMeetingEnd(env, fetchImpl);
    if (!release) return false;
    quitReleaseStarted = true;
    event.preventDefault();
    let timer: ReturnType<typeof setTimeout>;
    void Promise.race([release, new Promise<void>((resolve) => { timer = setTimeout(resolve, QWEN_QUIT_RELEASE_CAP_MS); })])
        .finally(() => { clearTimeout(timer); if (!quitSeenDuringHold) quit(); });
    return true;
}
