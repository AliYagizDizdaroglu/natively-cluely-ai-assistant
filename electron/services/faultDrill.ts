/**
 * Fault drill (bundle-1 SPEC 7): a harness-only way to break the Live router on a schedule, so the smoke can watch the
 * recovery paths work live. NATIVELY_FAULT_DRILL="router-drop@<sec>,ear-mute@<sec>", seconds after meeting start.
 *
 * Honoured only when ALL hold, checked in this order, and the first failure is the logged reason:
 *   packaged      the build is packaged
 *   not-harness   NATIVELY_AUTOSTART_MEETING is not '1' (the harness-only start). Dev builds load .env, so a drill
 *                 variable left there cannot fire in a meeting the user started by hand.
 *   router-off    the router is off (NATIVELY_LIVE_ROUTER=0)
 * A malformed spec or unknown token is refused with reason=parse and the token only; nothing is armed.
 */
import { QWEN_BREAKER_N } from '../llm/qwenFallback';

export type DrillKind = 'router-drop' | 'ear-mute';
export interface DrillFault { kind: DrillKind; atSec: number }
/** ok: `faults` is set. Refused: `reason` is set, and `token` too for 'parse'. (A flat shape: the electron tsconfig is not strict, so a discriminated union would not narrow.) */
export interface DrillParse {
    ok: boolean;
    faults?: DrillFault[];
    reason?: 'packaged' | 'not-harness' | 'router-off' | 'parse';
    token?: string;
}

const KINDS: readonly string[] = ['router-drop', 'ear-mute'];

export function parseDrill(spec: string, env: { packaged: boolean; harness: boolean; routerOn: boolean }): DrillParse {
    if (env.packaged) return { ok: false, reason: 'packaged' };
    if (!env.harness) return { ok: false, reason: 'not-harness' };
    if (!env.routerOn) return { ok: false, reason: 'router-off' };
    const faults: DrillFault[] = [];
    for (const token of spec.split(',')) {
        const m = /^([a-z-]+)@(\d+(?:\.\d+)?)$/.exec(token);
        if (!m || !KINDS.includes(m[1]) || faults.some((f) => f.kind === m[1])) return { ok: false, reason: 'parse', token };
        faults.push({ kind: m[1] as DrillKind, atSec: Number(m[2]) });
    }
    return { ok: true, faults };
}

// ---------------------------------------------------------------------------------------------------------------------------
// Gemini-fail drill (SPEC-qwen-fallback section 7): NATIVELY_DRILL_GEMINI_FAIL="both@4,stall@6,b31@32-34", ordinals counted over the
// meeting's ANSWERS (one per answerSignal, at round-1 hedge entry; probe questions count). A harness-only fault, like the drill above.
//   both@n    every Gemini leg of answer n, in both rounds, rejects at once ("drill: forced failure"): exercises E
//   stall@n   the legs of answer n never yield until their stop or the answer's abort fires: exercises S
//   b31@a-b   at round-1 hedge entry of each answer a..b exactly ONE counted 3.1-lite failure is recorded (before the back is chosen);
//             any 3.1 leg of those answers rejects with a synthetic 503 that is NOT counted. The range must be at least N long.
// A drilled leg never calls the SDK and the breaker never counts a drilled leg's error or stall.
// ---------------------------------------------------------------------------------------------------------------------------
export type GeminiFailKind = 'both' | 'stall' | 'b31';
export interface GeminiFailToken { kind: GeminiFailKind; a: number; b: number }   // a == b except for b31
export interface GeminiFailParse { ok: boolean; tokens?: GeminiFailToken[]; reason?: 'packaged' | 'not-harness' | 'qwen-off' | 'parse'; token?: string }
export interface GeminiFailEnv { packaged: boolean; harness: boolean; qwenOn: boolean; breakerN?: number }

/** Refusal order: packaged, not-harness, qwen-off, parse. A repeated kind is fine; the same ordinal twice (also inside a b31 range) is a parse refusal. */
export function parseGeminiFailDrill(spec: string, env: GeminiFailEnv): GeminiFailParse {
    if (env.packaged) return { ok: false, reason: 'packaged' };
    if (!env.harness) return { ok: false, reason: 'not-harness' };
    if (!env.qwenOn) return { ok: false, reason: 'qwen-off' };
    const minRange = env.breakerN ?? QWEN_BREAKER_N;
    const tokens: GeminiFailToken[] = [];
    const used = new Set<number>();
    for (const token of spec.split(',')) {
        const single = /^(both|stall)@(\d+)$/.exec(token);
        const range = /^b31@(\d+)-(\d+)$/.exec(token);
        let t: GeminiFailToken | null = null;
        if (single) t = { kind: single[1] as GeminiFailKind, a: Number(single[2]), b: Number(single[2]) };
        else if (range) t = { kind: 'b31', a: Number(range[1]), b: Number(range[2]) };
        if (!t || t.a < 1 || t.b < t.a || (t.kind === 'b31' && t.b - t.a + 1 < minRange)) return { ok: false, reason: 'parse', token };
        for (let n = t.a; n <= t.b; n++) {
            if (used.has(n)) return { ok: false, reason: 'parse', token };
            used.add(n);
        }
        tokens.push(t);
    }
    return { ok: true, tokens };
}

let geminiFail: GeminiFailToken[] = [];
let geminiFailOrdinal = 0;
const geminiFailAnswers = new WeakMap<AbortSignal, { n: number; kind: GeminiFailKind | null }>();

/** Arm at meeting start (every live mode). Logs `armed` or `refused`; the answer ordinal restarts at 0. */
export function armGeminiFailDrill(spec: string, env: GeminiFailEnv): boolean {
    const r = parseGeminiFailDrill(spec, env);
    if (!r.ok || !r.tokens) {
        console.log(`[Drill] refused reason=${r.reason}${r.reason === 'parse' ? ` ${r.token}` : ''}`);
        return false;
    }
    geminiFail = r.tokens;
    geminiFailOrdinal = 0;
    console.log(`[Drill] armed gemini-fail ${spec}`);
    return true;
}
export function clearGeminiFailDrill(): void { geminiFail = []; geminiFailOrdinal = 0; }

export interface GeminiFailRound { n: number; kind: GeminiFailKind; b31Record: boolean }

/**
 * A hedge round begins for an answer. Round 1 counts the answer (once per signal) and finds its token; the redirect round reuses the
 * answer's entry. Returns null for an answer the drill does not touch (or when nothing is armed: then nothing is counted).
 * `b31Record`: the caller records the one counted failure now, before it chooses the back.
 */
export function geminiFailDrillEnter(signal: AbortSignal, round: 'first' | 'redirect'): GeminiFailRound | null {
    if (!geminiFail.length) return null;
    let entry = geminiFailAnswers.get(signal);
    if (!entry) {
        if (round !== 'first') return null;
        const n = ++geminiFailOrdinal;
        entry = { n, kind: geminiFail.find((t) => n >= t.a && n <= t.b)?.kind ?? null };
        geminiFailAnswers.set(signal, entry);
    }
    if (!entry.kind) return null;
    console.log(`[Drill] gemini-fail answer=${entry.n} kind=${entry.kind} round=${round}`);
    return { n: entry.n, kind: entry.kind, b31Record: entry.kind === 'b31' && round === 'first' };
}

/** The leg a drilled answer gets instead of an SDK request, or null for a leg the drill leaves alone. `stop` is the leg's own stop signal. */
export function drilledLeg(kind: GeminiFailKind, is31: boolean, stop: AbortSignal): AsyncGenerator<string, void, unknown> | null {
    if (kind === 'both') return (async function* () { throw new Error('drill: forced failure'); })();
    if (kind === 'b31' && is31) return (async function* () { throw new Error('drill: synthetic 3.1-lite 503'); })();
    if (kind === 'stall') {
        return (async function* () {
            await new Promise<void>((resolve) => { if (stop.aborted) resolve(); else stop.addEventListener('abort', () => resolve(), { once: true }); });
        })();
    }
    return null;
}

/** ear-mute: the same-length chunk of zero PCM, so the ear's session stays fed like the real silent episodes (a starved session's own close would void the drill). */
export const muteChunk = (chunk: Buffer, muted: boolean): Buffer => (muted ? Buffer.alloc(chunk.length) : chunk);
