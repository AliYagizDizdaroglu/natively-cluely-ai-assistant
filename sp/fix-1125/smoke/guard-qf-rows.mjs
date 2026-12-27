// guard-qf-rows.mjs (final review finding 3): the checks the QF launcher's guard adds to a COPY of bundle-1\smoke\guard-b1.mjs (made by make-guard-qf.mjs).
// Pure functions over an environment object / a dist root / a .env text, so each can be broken once (guard-qf-cal.mjs). NAMES ONLY: no value of the .env is read or printed.
import { createRequire } from 'node:module';
import path from 'node:path';

/** The 8 names a `.env` line must never carry for a QF smoke (the launcher unsets them or sets them itself; a .env value would reach the app unseen). */
export const QF_ENV_NAMES = ['NATIVELY_QWEN_FALLBACK', 'NATIVELY_QWEN_FALLBACK_MODEL', 'NATIVELY_QWEN_STALL_MS', 'NATIVELY_QWEN_BREAKER_N', 'NATIVELY_QWEN_BREAKER_MIN',
    'NATIVELY_DRILL_GEMINI_FAIL', 'NATIVELY_QWEN_SHADOW', 'NATIVELY_QWEN_SHADOW_MODEL'];
export const QF_DRILL_SPEC = 'both@4,both@8,stall@6,stall@10,b31@32-34';
export const QF_STARTUP_LINE = '[Main] qwen fallback: on model=qwen3.8-27b:ud-q3_k_xl stall=10000 first-token=8333 breaker=3/3min';
export const QF_FLIGHT_STARTUP_LINE = '[Main] qwen fallback: on model=qwen3.8-27b:ud-q3_k_xl stall=10000 first-token=8333 breaker=3/10min';
export const QF_BUILT_FILES = ['llm/qwenFallback', 'llm/qwenLocal'];   // added to the dist-newer-than-source list (the two new app files)
const DOTENV_NAME = /^\s*(?:export\s+)?([\w.-]+)(?:\s*=\s*?|:\s+?)/;      // the same name pattern guard-b1 10a uses

/** isQf: the launcher is the QF smoke (NATIVELY_B1_QF=1). Returns the problem, or null. */
export function qfEnvProblem(env, isQf) {
    if (env.NATIVELY_B1_QF === '2') {   // QF FLIGHT (fix-1125 controller): the fallback ON at the shipped defaults (breaker 3/10 min), NO drill, the shadow empty
        if (env.NATIVELY_QWEN_FALLBACK !== '1') return `NATIVELY_QWEN_FALLBACK is ${env.NATIVELY_QWEN_FALLBACK === undefined ? 'unset' : JSON.stringify(env.NATIVELY_QWEN_FALLBACK)}, not exactly "1" (QF flight)`;
        for (const n of ['NATIVELY_QWEN_BREAKER_MIN', 'NATIVELY_QWEN_FALLBACK_MODEL', 'NATIVELY_QWEN_STALL_MS', 'NATIVELY_QWEN_BREAKER_N', 'NATIVELY_QWEN_SHADOW_MODEL', 'NATIVELY_DRILL_GEMINI_FAIL']) if (env[n] !== undefined && env[n] !== '') return `${n} is set - the QF flight flies the shipped defaults with no drill, the launcher must unset it`;
        if (env.NATIVELY_QWEN_SHADOW !== undefined && env.NATIVELY_QWEN_SHADOW !== '') return 'NATIVELY_QWEN_SHADOW is set - the shadow must be empty in the QF flight';
        return null;
    }
    if (!isQf) {   // every other b1 kind flies AS SHIPPED: the fallback unset (= ON by default since fix-1130) or exactly "0" (an explicit backup-off baseline); the drill absent
        const f = env.NATIVELY_QWEN_FALLBACK;
        if (f !== undefined && f.trim() !== '' && f !== '0') return `NATIVELY_QWEN_FALLBACK is ${JSON.stringify(f)} but this is not a QF run - leave it unset (shipped default: ON) or set exactly "0" (backup-off baseline)`;
        if (env.NATIVELY_DRILL_GEMINI_FAIL !== undefined) return 'NATIVELY_DRILL_GEMINI_FAIL is set but this is not the QF smoke - the run must fly with it unset';
        return null;
    }
    if (env.NATIVELY_QWEN_FALLBACK !== '1') return `NATIVELY_QWEN_FALLBACK is ${env.NATIVELY_QWEN_FALLBACK === undefined ? 'unset' : JSON.stringify(env.NATIVELY_QWEN_FALLBACK)}, not exactly "1"`;
    if (env.NATIVELY_QWEN_BREAKER_MIN !== '3') return `NATIVELY_QWEN_BREAKER_MIN is ${env.NATIVELY_QWEN_BREAKER_MIN === undefined ? 'unset' : JSON.stringify(env.NATIVELY_QWEN_BREAKER_MIN)}, not exactly "3"`;
    for (const n of ['NATIVELY_QWEN_FALLBACK_MODEL', 'NATIVELY_QWEN_STALL_MS', 'NATIVELY_QWEN_BREAKER_N', 'NATIVELY_QWEN_SHADOW_MODEL']) if (env[n] !== undefined && env[n] !== '') return `${n} is set - the QF smoke flies the shipped defaults, the launcher must unset it`;
    if (env.NATIVELY_QWEN_SHADOW !== undefined && env.NATIVELY_QWEN_SHADOW !== '') return 'NATIVELY_QWEN_SHADOW is set - the shadow must be empty in the QF smoke';
    if (env.NATIVELY_DRILL_GEMINI_FAIL !== QF_DRILL_SPEC) return `NATIVELY_DRILL_GEMINI_FAIL is ${env.NATIVELY_DRILL_GEMINI_FAIL === undefined ? 'unset' : JSON.stringify(env.NATIVELY_DRILL_GEMINI_FAIL)}, not exactly ${JSON.stringify(QF_DRILL_SPEC)}`;
    return null;
}

/** The names of a .env text (never the values) that clash with QF_ENV_NAMES. */
export function qfEnvFileClash(envText) {
    const names = envText.split(/\r?\n/).map((line) => line.match(DOTENV_NAME)?.[1]).filter(Boolean);
    return QF_ENV_NAMES.filter((n) => names.includes(n));
}

/** The BUILT code agrees with the env: the startup line and the drill parse come from dist-electron, not from the source. */
export function qfBuiltProblem(distRoot, env) {
    const req = createRequire(path.join(distRoot, 'x.js'));
    let QF, FD;
    try { QF = req(path.join(distRoot, 'electron', 'llm', 'qwenFallback.js')); } catch (e) { return `dist-electron/electron/llm/qwenFallback.js does not load: ${String(e.message).split('\n')[0]}`; }
    try { FD = req(path.join(distRoot, 'electron', 'services', 'faultDrill.js')); } catch (e) { return `dist-electron/electron/services/faultDrill.js does not load: ${String(e.message).split('\n')[0]}`; }
    if (typeof QF.describeQwenFallbackAtStartup !== 'function') return 'the built qwenFallback.js has no describeQwenFallbackAtStartup';
    if (typeof FD.parseGeminiFailDrill !== 'function') return 'the built faultDrill.js has no parseGeminiFailDrill (a build older than the drill)';
    let lines;
    try { lines = QF.describeQwenFallbackAtStartup({ ...env }); } catch (e) { return `the built describeQwenFallbackAtStartup throws: ${e.message}`; }
    if (env.NATIVELY_B1_QF === '2') {   // QF flight: the shipped breaker window, no drill to parse
        return lines[0] === QF_FLIGHT_STARTUP_LINE ? null : `the BUILT startup line reads ${JSON.stringify(lines[0])}, not ${JSON.stringify(QF_FLIGHT_STARTUP_LINE)} (QF flight)`;
    }
    if (lines[0] !== QF_STARTUP_LINE) return `the BUILT startup line reads ${JSON.stringify(lines[0])}, not ${JSON.stringify(QF_STARTUP_LINE)}`;
    const pr = FD.parseGeminiFailDrill(env.NATIVELY_DRILL_GEMINI_FAIL ?? '', { packaged: false, harness: true, qwenOn: true, breakerN: 3 });
    if (!pr.ok || (pr.tokens ?? []).length !== 5) return `the BUILT parseGeminiFailDrill reads the drill as ${pr.ok ? (pr.tokens ?? []).length + ' tokens' : 'refused reason=' + pr.reason}, not 5 tokens`;
    return null;
}
