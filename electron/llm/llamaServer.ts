/**
 * The local backup on llama.cpp (q4-1210 DESIGN section a): llama-server + the GSQ Qwen4 Q2_K_XL gguf, one server per meeting, behind
 * NATIVELY_LOCAL_LLAMA (default OFF). With it off nothing here runs: no file is read, no process started, no line logged but the one
 * startup line. A LEAF module: it imports neither qwenFallback nor llamaLocal (both import it), and nothing from electron.
 */
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

export const LOCAL_LLAMA_ENV = 'NATIVELY_LOCAL_LLAMA';
export const LLAMA_EXE_ENV = 'NATIVELY_LLAMA_EXE';
export const LLAMA_MODEL_ENV = 'NATIVELY_LLAMA_MODEL';
export const LLAMA_PORT_ENV = 'NATIVELY_LLAMA_PORT';
// qwenFallback.ts owns this flag; named here, not imported, so the two modules do not import each other (qwenShadow does the same).
// llamaServer.test.ts pins that the spelling agrees with qwenFallback's QWEN_FALLBACK_ENV.
const QWEN_FALLBACK_FLAG_ENV = 'NATIVELY_QWEN_FALLBACK';

/** The app's llama-server port; the lab owns 8091 (q4-1210 DESIGN). */
export const LLAMA_DEFAULT_PORT = 8092;

/**
 * Cap on the wait for /health after the spawn. Provenance: Ollama's cold load of the previous backup took 228 s (spike SP1); the q4-1209
 * llama-server loads took 15-23 s, so the cap is the old, generous one.
 */
export const LLAMA_LOAD_TIMEOUT_MS = 240_000;

/**
 * `-lm none` (llama.cpp's load mode that reads the weights into memory instead of mapping them). q4-1209 REPORT: with the default load
 * mode Available RAM fell to 208-472 MB beside Chrome + Broadcast, so it must not ship; with `-lm none` Available stayed at 11.1-11.7 GB at
 * the same speed but with ~16 GB private commit (86%), pressure untested. PREREG step 1 (q4-1210) decides: PASS -> true, otherwise false
 * ("RAM concern open"). Until that result exists it stays false; PLAN Task 10 flips it, test first.
 */
export const LLAMA_LOAD_MODE_NONE = false;

/** Unset, empty or '0' is off; exactly '1' is on; anything else is refused (a typo must not fly silently, on or off). Read per call. */
export function localLlamaEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
    const raw = env[LOCAL_LLAMA_ENV]?.trim();
    if (!raw || raw === '0') return false;
    if (raw === '1') return true;
    throw new Error(`${LOCAL_LLAMA_ENV}="${raw}" is not "1" (on) or unset/"0" (off); a typo must not fly silently on or off`);
}

export interface LlamaConfig { exe: string; model: string; port: number; pidFile: string; logFile: string }

/**
 * Paths and port. Read only with the flag ON (the caller's job). The pid file and the log sit at a FIXED place under the home directory,
 * not in userData: an app launched from a Claude session reads a shadow AppData (memory project_claude_sandbox_appdata), and the next
 * app start must find the pid of the server the previous one left.
 */
export function llamaConfig(env: NodeJS.ProcessEnv = process.env, home: string = os.homedir()): LlamaConfig {
    const rawPort = env[LLAMA_PORT_ENV]?.trim();
    let port = LLAMA_DEFAULT_PORT;
    if (rawPort) {
        if (!/^\d+$/.test(rawPort) || Number(rawPort) < 1 || Number(rawPort) > 65535) {
            throw new Error(`${LLAMA_PORT_ENV}="${rawPort}" is not a port number (1-65535); unset it for the default ${LLAMA_DEFAULT_PORT}`);
        }
        port = Number(rawPort);
    }
    return {
        exe: env[LLAMA_EXE_ENV]?.trim() || path.join(home, 'natively-models', 'llama.cpp', 'b13016', 'llama-server.exe'),
        model: env[LLAMA_MODEL_ENV]?.trim() || path.join(home, 'natively-models', 'dl-1207gsq', 'Qwen4-35B-A3B-GSQ-RCO-Q2_K_XL-00001-of-00002.gguf'),
        port,
        pidFile: path.join(home, '.natively', 'llama-server.pid'),
        logFile: path.join(home, '.natively', 'llama-server.log'),
    };
}

/** The q4-1209 command line (config.mjs R0_FLAGS + flags.mjs buildArgs) with the port changed to the app's. `-lm none` per LLAMA_LOAD_MODE_NONE. */
export function llamaArgs(cfg: LlamaConfig, loadModeNone: boolean = LLAMA_LOAD_MODE_NONE): string[] {
    return [
        '-m', cfg.model, '-ngl', '99', '-c', '16384', '-fa', 'on', '-b', '2048', '-ub', '1024', '-np', '1', '--cache-ram', '24576', '--jinja',
        ...(loadModeNone ? ['-lm', 'none'] : []),
        '--port', String(cfg.port),
    ];
}

/**
 * The startup line(s) for main.ts, or a throw so the caller can refuse to start (a bad flag value; the flag on with the Qwen fallback off:
 * the llama server is the fallback's backend, with the fallback off nothing would ever call it). Off -> one line and nothing else is read.
 */
export function describeLocalLlamaAtStartup(
    env: NodeJS.ProcessEnv = process.env,
    exists: (p: string) => boolean = fs.existsSync,
    home: string = os.homedir(),
): string[] {
    if (!localLlamaEnabled(env)) return ['[Main] local llama: off'];
    if (env[QWEN_FALLBACK_FLAG_ENV]?.trim() === '0') {
        throw new Error(`${LOCAL_LLAMA_ENV}=1 needs the Qwen fallback on, but ${QWEN_FALLBACK_FLAG_ENV}=0; the llama backend is a leg of the fallback`);
    }
    const cfg = llamaConfig(env, home);
    if (!exists(cfg.exe)) return ['[Main] local llama: UNAVAILABLE missing exe'];
    if (!exists(cfg.model)) return ['[Main] local llama: UNAVAILABLE missing model'];
    return [`[Main] local llama: on model=${path.basename(cfg.model)} port=${cfg.port} args=${llamaArgs(cfg).join(' ')}`];
}
