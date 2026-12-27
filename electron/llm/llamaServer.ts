/**
 * The local backup on llama.cpp (q4-1210 DESIGN section a): llama-server + the GSQ Qwen4 Q2_K_XL gguf, one server per meeting, behind
 * NATIVELY_LOCAL_LLAMA (default ON since q4-default: unset/''/'1' on, '0' off, and off whenever NATIVELY_QWEN_FALLBACK=0). With it off no
 * meeting-scope process is started and no model file is read; at app start the cleanup still looks for a stale server (a pid file, and with
 * the flag on the port too). A LEAF module: it imports neither qwenFallback nor llamaLocal (both import it), and nothing from electron.
 */
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as cp from 'child_process';
import { VERBAL_WHAT_TO_ANSWER_PROMPT } from './prompts';

export const LOCAL_LLAMA_ENV = 'NATIVELY_LOCAL_LLAMA';
export const LLAMA_EXE_ENV = 'NATIVELY_LLAMA_EXE';
export const LLAMA_MODEL_ENV = 'NATIVELY_LLAMA_MODEL';
export const LLAMA_PORT_ENV = 'NATIVELY_LLAMA_PORT';
/** The server's picture reader and the screenshot chain's Qwen4 leg (27 Dec 2026): unset/''/'1' on, '0' off (the server and the chain as before). */
export const QWEN_SCREENSHOT_ENV = 'NATIVELY_QWEN_SCREENSHOT';
// qwenFallback.ts owns this flag; named here, not imported, so the two modules do not import each other (qwenShadow does the same).
// llamaServer.test.ts pins that the spelling agrees with qwenFallback's QWEN_FALLBACK_ENV.
const QWEN_FALLBACK_FLAG_ENV = 'NATIVELY_QWEN_FALLBACK';

/** The app's llama-server port; the lab owns 8091 (q4-1210 DESIGN). */
export const LLAMA_DEFAULT_PORT = 8092;

/**
 * Qwen's official non-thinking sampling, as the q4-1206 clients.mjs arm B sent it (the same values ollamaChatStream gets through
 * qwenShadow's OPTIONS, plus min_p / repeat_penalty llama-server takes): thinking off, 1,024 tokens, the prompt prefix cached.
 */
export const LLAMA_SAMPLING = {
    temperature: 0.7, top_p: 0.8, top_k: 20, presence_penalty: 1.5, min_p: 0, repeat_penalty: 1.0,
    max_tokens: 1024, cache_prompt: true,
    chat_template_kwargs: { enable_thinking: false, reasoning_effort: 'off' },
} as const;

/**
 * Cap on the wait for /health after the spawn. Provenance: Ollama's cold load of the previous backup took 228 s (spike SP1); the q4-1209
 * llama-server loads took 15-23 s, so the cap is the old, generous one.
 */
export const LLAMA_LOAD_TIMEOUT_MS = 240_000;

/**
 * `-lm none` (llama.cpp reads the weights into memory instead of mapping them). Measured 2026-12-11 (q4-1210), beside the app + Chrome
 * camera page + Broadcast: the default load mode dropped Available RAM to 510 MB; `-lm none` kept it at a min of 9,870 MB over 60/60
 * answers, at ~16.4 GB private commit and a GPU peak of 14,311 of 16,384 MiB. Its cost is commit: see the resource check in runStart.
 */
export const LLAMA_LOAD_MODE_NONE = true;

/** Private commit of llama-server with `-lm none`: measured 16,377 MB (q4-1210 U1), rounded up. */
export const LLAMA_COMMIT_MB = 16_400;
/** Refuse a start that would take system commit past this share of the commit limit: another app at 93.5% went to 99.3% on this load and Windows grew the pagefile by 10.8 GB; normal use peaked at 81%. */
export const LLAMA_COMMIT_CEILING = 0.90;
/** VRAM the load needs: measured peak 14,311 MiB from a 919 MiB baseline = 13,392, plus a 500 MiB margin. */
export const LLAMA_VRAM_MB = 13_900;
/**
 * With the picture reader (bench 2026-12-27, night-1227/qwen-vision/REPORT.md): the context is halved (longest recorded spoken prompt 5,726
 * tokens + 1,024 answer = 6,750) and the load needs 15,200 MiB (server peak 14,163 MiB + 1,024 that must stay free).
 */
export const LLAMA_VISION_CTX = 8192;
export const LLAMA_VRAM_READER_MB = 15_200;
/** Before the start without the reader: a killed server's graphics memory was back within 8.1 s and 9.5 s (tol.mjs, 2026-12-22). */
export const LLAMA_READER_RETRY_MS = 10_000;

/**
 * q4-default: unset, empty or '1' is on; exactly '0' is off; anything else is refused (a typo must not fly silently, on or off). Also off
 * whenever the Qwen fallback is off ('0'): the server is the fallback's backend, and with the fallback off the qwen shadow owns the GPU.
 * Read per call.
 */
export function localLlamaEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
    const raw = env[LOCAL_LLAMA_ENV]?.trim();
    if (raw === '0') return false;
    if (raw && raw !== '1') throw new Error(`${LOCAL_LLAMA_ENV}="${raw}" is not "1"/unset (on) or "0" (off); a typo must not fly silently on or off`);
    return env[QWEN_FALLBACK_FLAG_ENV]?.trim() !== '0';
}

/**
 * Unset, empty or '1' is on; exactly '0' is off. Anything else counts as on (the default), with one warning line: unlike the other
 * switches it is read on the screenshot path, and a typo must never stop screenshot answers (review 27 Dec). Read per call.
 */
export function qwenScreenshotEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
    const raw = env[QWEN_SCREENSHOT_ENV]?.trim();
    if (raw === '0') return false;
    if (raw && raw !== '1' && raw !== warnedSwitch) {
        warnedSwitch = raw;
        console.warn(`[LLMHelper] ${QWEN_SCREENSHOT_ENV}="${raw}" is not "1" or "0"; counted as on`);
    }
    return true;
}
let warnedSwitch = '';

/** The picture reader of the default model (llama.cpp --mmproj), beside the model's own files. sha256 93d26db1...3d69a. */
export const llamaReaderPath = (home: string = os.homedir()): string => path.join(home, 'natively-models', 'dl-1207gsq', 'mmproj-Qwen4-35B-A3B-BF16.gguf');

/**
 * The most that notes, the active mode's block and the CV may add to a spoken prompt, in characters, for the halved context to be safe.
 * From 7,104 prompt tokens (8,192 - 1,024 answer - 64 template) at 4 characters a token (measured 4.34), less the spoken system prompt
 * (13,756 characters) and 5,000 for the turn (question, transcript, earlier answers).
 */
export const LLAMA_READER_FIXED_CHARS = 9_600;
let fixedContext: () => number = () => 0;
/** LLMHelper says how large that fixed part is right now. */
export const setLlamaFixedContext = (size: () => number): void => { fixedContext = size; };
export const llamaFixedContextChars = (): number => fixedContext();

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
export function llamaArgs(cfg: LlamaConfig, loadModeNone: boolean = LLAMA_LOAD_MODE_NONE, reader: string | null = null): string[] {
    return [
        '-m', cfg.model, '-ngl', '99', '-c', String(reader ? LLAMA_VISION_CTX : 16384), '-fa', 'on', '-b', '2048', '-ub', reader ? '512' : '1024', '-np', '1', '--cache-ram', '24576', '--jinja',
        ...(reader ? ['--mmproj', reader] : []),
        ...(loadModeNone ? ['-lm', 'none'] : []),
        '--port', String(cfg.port),
    ];
}

/**
 * The startup line(s) for main.ts, or a throw so the caller can refuse to start (a bad flag value; an explicit '1' with the Qwen fallback
 * off: the llama server is the fallback's backend, with the fallback off nothing would ever call it). Off -> one line and nothing else is read.
 */
export function describeLocalLlamaAtStartup(
    env: NodeJS.ProcessEnv = process.env,
    exists: (p: string) => boolean = fs.existsSync,
    home: string = os.homedir(),
): string[] {
    // The RAW flag first: an explicit '1' with the fallback off is a contradiction to refuse; localLlamaEnabled() alone would say "off" there.
    const fallbackOff = env[QWEN_FALLBACK_FLAG_ENV]?.trim() === '0';
    if (env[LOCAL_LLAMA_ENV]?.trim() === '1' && fallbackOff) {
        throw new Error(`${LOCAL_LLAMA_ENV}=1 needs the Qwen fallback on, but ${QWEN_FALLBACK_FLAG_ENV}=0; the llama backend is a leg of the fallback`);
    }
    if (!localLlamaEnabled(env)) return [fallbackOff && env[LOCAL_LLAMA_ENV]?.trim() !== '0' ? '[Main] local llama: off (qwen fallback off)' : '[Main] local llama: off'];
    const cfg = llamaConfig(env, home);
    if (!exists(cfg.exe)) return ['[Main] local llama: UNAVAILABLE missing exe'];
    if (!exists(cfg.model)) return ['[Main] local llama: UNAVAILABLE missing model'];
    const mode = env[LOCAL_LLAMA_ENV]?.trim() ? 'on' : 'on (default)';
    // The arguments the switch and the file give; a meeting start with too little graphics memory drops the reader again (and says so).
    const reader = qwenScreenshotEnabled(env) && exists(llamaReaderPath(home)) ? llamaReaderPath(home) : null;
    return [`[Main] local llama: ${mode} model=${path.basename(cfg.model)} port=${cfg.port} args=${llamaArgs(cfg, LLAMA_LOAD_MODE_NONE, reader).join(' ')}`];
}

// ---------------------------------------------------------------------------------------------------------------------------
// Lifecycle (q4-1210 Task 7): one server per meeting. States: off -> loading -> warming -> ready; down (the child exited or froze, the load
// timed out); unavailable (a file missing, a foreign listener on the port, not win32). One log line per transition. Every effect goes
// through `LlamaDeps` so the tests spawn nothing; the defaults are the real ones. win32 kill path only (taskkill).
// ---------------------------------------------------------------------------------------------------------------------------
export type LlamaState = 'off' | 'loading' | 'warming' | 'ready' | 'down' | 'unavailable';

interface ChildLike { pid?: number; on(ev: string, cb: (...a: any[]) => void): unknown; unref?(): void }
export interface ResourceSnapshot { commitUsedMB: number; commitLimitMB: number; vramFreeMB: number }
type RunFn = (file: string, args: string[], timeoutMs: number) => Promise<string>;
const PROBE_TIMEOUT_MS = 15_000;   // a cold first PowerShell CIM call measured 6.0 s (warm 0.5 s) and the old 5 s limit refused Qwen4 at meeting start (smoke 2026-12-13 run A)
const COMMIT_PS = '(Get-CimInstance Win32_PerfRawData_PerfOS_Memory | Select-Object CommittedBytes,CommitLimit | ConvertTo-Json -Compress)';
const MIB = 1024 * 1024;

/** Strict: anything but a JSON object with CommittedBytes >= 0 and CommitLimit > 0 (bytes) throws, naming the field. */
export function parseCommit(out: string): { commitUsedMB: number; commitLimitMB: number } {
    if (!out.trim()) throw new Error('commit output empty');
    let j: any;
    try { j = JSON.parse(out); } catch { throw new Error(`commit output not JSON: ${out.trim().slice(0, 80)}`); }
    const used = j?.CommittedBytes, limit = j?.CommitLimit;
    if (typeof used !== 'number' || !Number.isFinite(used) || used < 0) throw new Error(`commit CommittedBytes not a non-negative number: ${JSON.stringify(used)}`);
    if (typeof limit !== 'number' || !Number.isFinite(limit) || limit <= 0) throw new Error(`commit CommitLimit not a positive number: ${JSON.stringify(limit)}`);
    return { commitUsedMB: Math.round(used / MIB), commitLimitMB: Math.round(limit / MIB) };
}

/** Strict: the first line of nvidia-smi's output must be a non-negative integer (MiB). */
export function parseVram(out: string): number {
    if (!out.trim()) throw new Error('nvidia-smi output empty');
    const first = out.split(/\r?\n/)[0].trim();
    if (!/^\d+$/.test(first)) throw new Error(`nvidia-smi first line not a number: ${first.slice(0, 40)}`);
    return Number(first);
}

const realRun: RunFn = (file, args, timeoutMs) => new Promise<string>((resolve, reject) => {
    cp.execFile(file, args, { timeout: timeoutMs, windowsHide: true, maxBuffer: 8 * 1024 * 1024 }, (err, stdout) => (err ? reject(err) : resolve(String(stdout))));
});

/** The real probe: async child processes only (a synchronous spawn froze a harness for 10 s). */
export async function probeResources(run: RunFn = realRun): Promise<ResourceSnapshot> {
    const [commit, vram] = await Promise.all([
        run('powershell', ['-NoProfile', '-Command', COMMIT_PS], PROBE_TIMEOUT_MS),
        run('nvidia-smi', ['--query-gpu=memory.free', '--format=csv,noheader,nounits'], PROBE_TIMEOUT_MS),
    ]);
    return { ...parseCommit(commit), vramFreeMB: parseVram(vram) };
}

/**
 * q4-default C8 / N5: one resources line for a meeting start, from the probe. Never throws: a failed probe is the line `probe failed <msg>`.
 * main.ts calls it with `void` at every meeting start; qwenFallback calls it with its own tag once the backup has settled.
 */
export async function meetingResourcesLine(probe: () => Promise<ResourceSnapshot> = () => probeResources(), tag = '[Main] meeting resources:'): Promise<string> {
    try {
        const r = await probe();
        return `${tag} commit ${r.commitUsedMB.toLocaleString('en-US')}/${r.commitLimitMB.toLocaleString('en-US')} MB (${Math.round(100 * r.commitUsedMB / r.commitLimitMB)}%) vram free ${r.vramFreeMB} MiB`;
    } catch (e) {
        return `${tag} probe failed ${errMsg(e)}`;
    }
}

export interface LlamaDeps {
    platform: NodeJS.Platform;
    home: string;
    electronPid: number;
    /** The Electron binary: the watchdog runs through it with ELECTRON_RUN_AS_NODE=1 (`node` may not be on a user's PATH). */
    execPath: string;
    now: () => number;
    /** Resolves after ms, rejects at once if `signal` is (or gets) aborted. */
    sleep: (ms: number, signal?: AbortSignal) => Promise<void>;
    log: (msg: string) => void;
    isAlive: (pid: number) => boolean;
    fs: Pick<typeof fs, 'existsSync' | 'readFileSync' | 'writeFileSync' | 'unlinkSync' | 'mkdirSync' | 'openSync' | 'closeSync' | 'renameSync'>;
    spawn: (file: string, args: string[], opts: Record<string, unknown>) => ChildLike;
    /** Async process runner: stdout, rejects on a non-zero exit, a spawn failure or the timeout. */
    run: (file: string, args: string[], timeoutMs: number) => Promise<string>;
    runSync: (file: string, args: string[]) => void;
    /** Commit and free VRAM right now; rejects on any failure (an unknown memory state is not a fit). */
    resources: () => Promise<ResourceSnapshot>;
    fetch: typeof fetch;
}

function defaultLlamaDeps(): LlamaDeps {
    return {
        platform: process.platform,
        home: os.homedir(),
        electronPid: process.pid,
        execPath: process.execPath,
        now: () => Date.now(),
        sleep: (ms, signal) => new Promise<void>((resolve, reject) => {
            if (signal?.aborted) { reject(new Error('aborted')); return; }
            const t = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve(); }, ms);
            const onAbort = () => { clearTimeout(t); reject(new Error('aborted')); };
            signal?.addEventListener('abort', onAbort, { once: true });
        }),
        log: (msg) => console.log(`[LLMHelper] local llama: ${msg}`),
        isAlive: (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM'; } },
        fs,
        spawn: (file, args, opts) => cp.spawn(file, args, opts as cp.SpawnOptions) as unknown as ChildLike,
        run: realRun,
        runSync: (file, args) => { cp.spawnSync(file, args, { windowsHide: true, timeout: 5000 }); },
        resources: () => probeResources(),
        fetch: (...a) => globalThis.fetch(...a),
    };
}

/** The fixed question of the warm-up: ~300 characters, a typical engineering question, so the prompt cache holds the leg's whole prefix. */
const WARM_QUESTION = 'INTERVIEWER JUST SAID:\nWe run a service that consumes events from a message queue and writes them to a relational database. '
    + 'Messages can be delivered more than once and arrive out of order. How would you make the consumer idempotent, and what would you do about ordering?';

/** Poll interval for /health. */
const HEALTH_POLL_MS = 1000;
/** Per-request cap of a /health poll (the q4-1209 lab used 2 s). */
const HEALTH_REQUEST_TIMEOUT_MS = 2000;
/** Timeout of a process lookup (netstat, the command-line read). */
const LOOKUP_TIMEOUT_MS = 10_000;

interface Session {
    pid: number | undefined; watchdogPid: number | undefined; exited: boolean; stopping: boolean; ctl: AbortController;
    cfg: LlamaConfig;
    /** Spawned with the picture reader. */
    reader?: boolean;
    /** The freeze check killed this server; `checking` is set while one runs. */
    frozen?: boolean; checking?: boolean;
}
let state: LlamaState = 'off';
let session: Session | null = null;
let starting: Promise<void> | null = null;
/** The app-start cleanup in flight (H1): a meeting start waits for it, so it can never kill or unlink what the start just made. */
let startupCleanup: Promise<void> | null = null;
/** The stop in flight (M2): a start waits for it. */
let stopping: Promise<void> | null = null;
/** Start generation (N1): every stop bumps it; a start that finds it changed after its waits returns without spawning. */
let gen = 0;
/** The run a stop cancelled, until it has unwound (N2): the next start waits for it, so it can never act on the new session. */
let prevRun: Promise<void> | null = null;
const setState = (s: LlamaState) => { state = s; };

/** The last log line of the latest start (`UNAVAILABLE missing model`, `exited code=1`, `warm failed ... -> down`): the reason for a backup line. */
let why = '';
export const llamaState = (): LlamaState => state;
export const llamaWhy = (): string => why;
/** The ready server takes pictures. */
export const llamaSeesImages = (): boolean => state === 'ready' && !!session?.reader;
/** Called once when a READY server exits by itself or is killed as frozen (not on a stop or quit, nor during the load or warm-up). qwenFallback sets it per meeting. */
let onCrash: (() => void) | null = null;
export const setLlamaCrashHandler = (cb: () => void): void => { onCrash = cb; };
/** Called once when a READY server with the picture reader refuses a spoken prompt for its length. qwenFallback reloads it without. */
let onTooLong: (() => void) | null = null;
export const setLlamaTooLongHandler = (cb: () => void): void => { onTooLong = cb; };
export function noteLlamaPromptTooLong(): void {
    if (state !== 'ready' || !session?.reader) return;
    const cb = onTooLong; onTooLong = null; cb?.();
}
/** Test hook: the module state. */
export function resetLlamaForTest(): void { why = ''; state = 'off'; session = null; starting = null; startupCleanup = null; stopping = null; prevRun = null; onCrash = null; onTooLong = null; }

const merge = (partial?: Partial<LlamaDeps>): LlamaDeps => ({ ...defaultLlamaDeps(), ...partial });
const errMsg = (e: unknown) => String((e as Error)?.message ?? e).slice(0, 160);

// ---- the watchdog: a detached helper that kills the server when the app disappears without running its exit hooks (a hard kill) ----
/**
 * Sources of the watchdog's two decisions, kept as strings so the SAME text runs in the watchdog and in the unit tests.
 * Image check: a tasklist CSV row names `image` with exactly this pid (a reused pid belongs to another image and must not be killed).
 * Decision (pure): the server is gone -> exit; the Electron pid still lives -> wait; it is gone and the image matches -> kill; else exit.
 */
const WATCHDOG_IMAGE_CHECK_SRC = '(function (out, pid, image) { return String(out).split(/\\r?\\n/).some(function (l) { var m = /^"([^"]*)","(\\d+)"/.exec(l.trim()); return !!m && m[1].toLowerCase() === String(image).toLowerCase() && m[2] === String(pid); }); })';
const WATCHDOG_DECIDE_SRC = '(function () { var check = ' + WATCHDOG_IMAGE_CHECK_SRC + '; return function (serverAlive, parentAlive, out, sp, image) { if (!serverAlive) return "exit"; if (parentAlive) return "wait"; return check(out, sp, image) ? "kill" : "exit"; }; })()';
const LLAMA_IMAGE = 'llama-server.exe';
const imageCheck: (out: string, pid: number, image: string) => boolean = (0, eval)(WATCHDOG_IMAGE_CHECK_SRC);
export const watchdogImageCheck = (out: string, pid: number, image: string = LLAMA_IMAGE): boolean => imageCheck(out, pid, image);
export const watchdogDecision: (serverAlive: boolean, parentAlive: boolean, out: string, sp: number, image: string) => 'exit' | 'wait' | 'kill' = (0, eval)(WATCHDOG_DECIDE_SRC);
/** `node -e` source; argv = [electronPid, serverPid, image?] (the image defaults to llama-server.exe; only tests pass one). Polls once a second; the decision above does the rest. */
export const WATCHDOG_SRC = [
    "var cp = require('child_process');",
    "var ep = Number(process.argv[1]), sp = Number(process.argv[2]), image = process.argv[3] || '" + LLAMA_IMAGE + "';",
    'var decide = ' + WATCHDOG_DECIDE_SRC + ';',
    "function alive(p) { try { process.kill(p, 0); return true; } catch (e) { return e.code === 'EPERM'; } }",
    'var timer = setInterval(function () {',
    '  var sa = alive(sp), pa = alive(ep);',
    '  if (sa && pa) return;',
    '  clearInterval(timer);',
    "  var out = ''; if (sa) { try { out = cp.execFileSync('tasklist', ['/FI', 'PID eq ' + sp, '/FO', 'CSV', '/NH'], { encoding: 'utf8', windowsHide: true }); } catch (e) {} }",
    "  if (decide(sa, pa, out, sp, image) === 'kill') cp.spawnSync('taskkill', ['/PID', String(sp), '/T', '/F'], { windowsHide: true });",
    '  process.exit(0);',
    '}, 1000);',
].join('\n');
// ---- stale and orphan cleanup ----
const isOurs = (cmdline: string, cfg: { exe: string; port: number }) =>
    cmdline.toLowerCase().includes(cfg.exe.toLowerCase()) && new RegExp(`--port\\s+${cfg.port}(\\s|"|$)`).test(cmdline);

/** The command line of a pid, or null when the lookup failed or timed out (the caller treats null as foreign). */
async function commandLineOf(pid: number, d: LlamaDeps): Promise<string | null> {
    try {
        return (await d.run('powershell', ['-NoProfile', '-Command', `(Get-CimInstance Win32_Process -Filter 'ProcessId=${pid}').CommandLine`], LOOKUP_TIMEOUT_MS)).trim() || null;
    } catch { return null; }
}
const killPid = (pid: number, d: LlamaDeps) => d.run('taskkill', ['/PID', String(pid), '/T', '/F'], LOOKUP_TIMEOUT_MS).then((): void => undefined, (): void => undefined);

/** The pid LISTENING on the port, from `netstat -ano`, or null (also when netstat itself fails: a busy port then makes the server exit). */
async function listenerOn(port: number, d: LlamaDeps): Promise<number | null> {
    let out: string;
    try { out = await d.run('netstat', ['-ano'], LOOKUP_TIMEOUT_MS); } catch { return null; }
    for (const line of out.split(/\r?\n/)) {
        const m = /^\s*TCP\s+\S+:(\d+)\s+\S+\s+LISTENING\s+(\d+)\s*$/i.exec(line);
        if (m && Number(m[1]) === port) return Number(m[2]);
    }
    return null;
}

/**
 * Before every spawn, and at app start: kill what an earlier run left. (1) the pid file's pid, if alive with our command line; (2) the
 * listener on the port, if it is ours. A listener that is not ours, or whose command line could not be read, is FOREIGN: never killed,
 * reported as 'foreign'. `checkPort` false (app start with the flag off): only the pid file is looked at.
 */
async function cleanStale(cfg: LlamaConfig, d: LlamaDeps, checkPort: boolean): Promise<'clear' | 'foreign'> {
    const killedPids = new Set<number>();
    const own = session?.pid;   // H1: this session's server is never stale
    let rec: { pid?: number; exe?: string; port?: number } | null = null;
    if (d.fs.existsSync(cfg.pidFile)) {
        try { rec = JSON.parse(String(d.fs.readFileSync(cfg.pidFile, 'utf8'))); } catch { rec = null; }
        if (rec && Number.isInteger(rec.pid) && rec.pid !== own && d.isAlive(rec.pid!)) {
            const cmd = await commandLineOf(rec.pid!, d);
            if (cmd && isOurs(cmd, { exe: rec.exe ?? cfg.exe, port: rec.port ?? cfg.port })) {
                await killPid(rec.pid!, d);
                killedPids.add(rec.pid!);
                d.log(`stale killed pid=${rec.pid}`);
            }
        }
        if (rec?.pid !== own || own === undefined) { try { d.fs.unlinkSync(cfg.pidFile); } catch { /* already gone */ } }
    }
    if (!checkPort) return 'clear';
    const pid = await listenerOn(cfg.port, d);
    if (pid === null || killedPids.has(pid) || pid === own) return 'clear';
    const cmd = await commandLineOf(pid, d);
    if (cmd && isOurs(cmd, cfg)) { await killPid(pid, d); d.log(`stale killed pid=${pid}`); return 'clear'; }
    return 'foreign';
}

/**
 * App start (main.ts, not awaited, never throws): with the llama flag ON, clean a stale server of ours; with it OFF, only when a pid
 * file exists (a previous run with the flag on left a server). With the flag OFF and no pid file NOTHING runs. q4-default: the flag is ON when
 * unset, so a default app start now runs netstat and a CIM command-line lookup (the "byte-identical with the flag off" promise is gone).
 */
export async function llamaStartupCleanup(env: NodeJS.ProcessEnv = process.env, partial?: Partial<LlamaDeps>): Promise<void> {
    try {
        const d = merge(partial);
        if (d.platform !== 'win32') return;
        const on = localLlamaEnabled(env);
        const cfg = llamaConfig(env, d.home);
        if (!on && !d.fs.existsSync(cfg.pidFile)) return;
        const p = cleanStale(cfg, d, on);
        const mine = startupCleanup = p.then((): void => undefined, (): void => undefined);   // a start waits for it (never rejects)
        try { await p; } finally { if (startupCleanup === mine) startupCleanup = null; }
    } catch (e) {
        (partial?.log ?? defaultLlamaDeps().log)(`startup cleanup failed ${errMsg(e)}`);
    }
}

// ---- start / stop ----
/** Meeting start: spawn, wait for /health, warm up. Never throws; resolves when the state has settled (ready, down or unavailable). A start while one is running is a no-op. */
export function startLlama(env: NodeJS.ProcessEnv = process.env, partial?: Partial<LlamaDeps>): Promise<void> {
    if (starting) return starting;
    if (state === 'ready') return Promise.resolve();
    const d = merge(partial);
    why = '';
    const baseLog = d.log;
    d.log = (m) => { why = m; baseLog(m); };   // the last line of a start is the reason it ended unavailable or down
    setState('loading');
    const myGen = gen, waitPrev = prevRun;   // waitPrev is read NOW: a later stop may set prevRun to this very run
    const mine = starting = (async () => {
        const attempt = async (e2: NodeJS.ProcessEnv) => { try { await runStart(e2, d, myGen); } catch (e) { setState('down'); d.log(`start failed ${errMsg(e)}`); } };
        try {
            await startupCleanup; await stopping; await waitPrev; if (gen !== myGen) return;
            await attempt(env);
            // The spoken backup is never lost to the picture reader: a server that did not load with it is started once more without it.
            const s = session;
            if (gen !== myGen || state !== 'down' || !s?.reader) return;
            d.log(`screenshot reader dropped: the load failed (${why}); starting once more without it`);
            forgetPids(s);   // the dead server's pids may be reused: a stop during the wait must not kill them
            setState('loading');
            await d.sleep(LLAMA_READER_RETRY_MS, s.ctl.signal);   // rejects on a stop
            if (gen !== myGen) return;
            await attempt({ ...env, [QWEN_SCREENSHOT_ENV]: '0' });
        } catch (e) { if (gen === myGen) { setState('down'); d.log(`start failed ${errMsg(e)}`); } }
    })();
    return mine.finally(() => { if (starting === mine) starting = null; });
}

async function runStart(env: NodeJS.ProcessEnv, d: LlamaDeps, myGen: number): Promise<void> {
    const cfg = llamaConfig(env, d.home);
    const unavailable = (why: string) => { setState('unavailable'); d.log(`UNAVAILABLE ${why}`); };
    if (d.platform !== 'win32') return unavailable('win32 only');
    if (!d.fs.existsSync(cfg.exe)) return unavailable('missing exe');
    if (!d.fs.existsSync(cfg.model)) return unavailable('missing model');
    let r: ResourceSnapshot | Error;
    try { r = await d.resources(); } catch (e) { r = e instanceof Error ? e : new Error(String(e)); }
    if (gen !== myGen) return;   // B1: a stop or a quit landed in the probe's await (up to 15 s): spawn nothing, log nothing
    if (r instanceof Error) return unavailable(`resource probe failed ${errMsg(r)}`);
    const n = (x: number) => x.toLocaleString('en-US');
    if (r.commitUsedMB + LLAMA_COMMIT_MB > LLAMA_COMMIT_CEILING * r.commitLimitMB) {
        return unavailable(`commit ${n(r.commitUsedMB)}+${n(LLAMA_COMMIT_MB)} > ${Math.round(LLAMA_COMMIT_CEILING * 100)}% of ${n(r.commitLimitMB)} MB`);
    }
    if (r.vramFreeMB < LLAMA_VRAM_MB) return unavailable(`vram free ${n(r.vramFreeMB)} < ${n(LLAMA_VRAM_MB)} MiB`);
    // The picture reader, only when its file is there and the memory allows: else the server starts exactly as before, text only.
    let reader: string | null = null;
    if (qwenScreenshotEnabled(env)) {
        const file = llamaReaderPath(d.home);
        if (!d.fs.existsSync(file)) d.log('screenshot reader skipped reason=missing reader file');
        else if (r.vramFreeMB < LLAMA_VRAM_READER_MB) d.log(`screenshot reader skipped reason=vram free ${n(r.vramFreeMB)} < ${n(LLAMA_VRAM_READER_MB)} MiB`);
        else {
            let chars = Infinity;   // a size that cannot be read is not "small"
            try { chars = fixedContext(); } catch (e) { d.log(`fixed context size failed ${errMsg(e)}`); }
            if (chars > LLAMA_READER_FIXED_CHARS) d.log(`screenshot reader skipped reason=fixed context ${n(chars)} chars > ${n(LLAMA_READER_FIXED_CHARS)} (a spoken prompt could pass ${n(LLAMA_VISION_CTX)} tokens)`);
            else reader = file;
        }
    }
    const s: Session = { pid: undefined, watchdogPid: undefined, exited: false, stopping: false, ctl: new AbortController(), cfg, reader: !!reader };
    session = s;
    const stale = await cleanStale(cfg, d, true);
    if (s.stopping) return;   // N2: stopped meanwhile: do not touch the module state a newer start may own
    if (stale === 'foreign') { session = null; return unavailable(`port ${cfg.port} in use`); }

    // The log file is truncated per meeting; the child inherits the handle.
    let fd: number | 'ignore' = 'ignore';
    try { d.fs.mkdirSync(path.dirname(cfg.logFile), { recursive: true }); fd = d.fs.openSync(cfg.logFile, 'w'); } catch { /* no log file: the server still runs */ }
    const t0 = d.now();
    const child = d.spawn(cfg.exe, llamaArgs(cfg, LLAMA_LOAD_MODE_NONE, reader), { windowsHide: true, stdio: ['ignore', fd, fd] });
    if (typeof fd === 'number') { try { d.fs.closeSync(fd); } catch { /* ignore */ } }
    s.pid = child.pid;
    child.on('error', (e: NodeJS.ErrnoException) => {
        if (s.stopping || s.exited) return;
        s.exited = true; setState('down'); d.log(`spawn error ${e?.code ?? errMsg(e)}`);
    });
    child.on('exit', (code: number | null) => {
        if (s.frozen) { forgetPids(s); return; }   // the freeze check's kill landed: it has logged and handed over already
        if (s.stopping || s.exited) return;
        const wasReady = state === 'ready';
        s.exited = true; setState('down'); d.log(`exited code=${code}`);
        forgetPids(s);
        if (wasReady) afterCrash(s, d);
    });
    if (s.pid !== undefined) {
        d.log(`spawned pid=${s.pid}`);
        try { d.fs.writeFileSync(cfg.pidFile, JSON.stringify({ pid: s.pid, exe: cfg.exe, port: cfg.port, electronPid: d.electronPid })); } catch { /* the watchdog still covers a hard kill */ }
        spawnWatchdog(s, d);
    }

    // /health until 200 (503 while the model loads), the cap, or the child's exit.
    for (;;) {
        await Promise.resolve();   // a spawn 'error' is emitted on the next tick
        if (s.exited || s.stopping) return;
        if (d.now() - t0 >= LLAMA_LOAD_TIMEOUT_MS) {
            s.exited = true; setState('down'); d.log(`load timeout ${LLAMA_LOAD_TIMEOUT_MS}ms`);
            if (s.pid !== undefined) await killPid(s.pid, d);
            return;
        }
        const probe = new AbortController();   // L2: a hung request must not postpone the cap check (two listeners, never AbortSignal.any)
        const probeTimer = setTimeout(() => probe.abort(), HEALTH_REQUEST_TIMEOUT_MS);
        const onSession = () => probe.abort();
        s.ctl.signal.addEventListener('abort', onSession, { once: true });
        try {
            const res = await d.fetch(`http://127.0.0.1:${cfg.port}/health`, { signal: probe.signal });
            if (res.status === 200) break;
        } catch { /* not listening yet */ } finally { clearTimeout(probeTimer); s.ctl.signal.removeEventListener('abort', onSession); }
        try { await d.sleep(HEALTH_POLL_MS, s.ctl.signal); } catch { return; }
    }
    if (s.exited || s.stopping) return;
    setState('warming');
    d.log(`ready ${d.now() - t0}ms`);
    await warmUp(s, cfg, d);   // a failure marks the session exited and the state down (M4)
    if (!s.exited && !s.stopping) {
        setState('ready');
        if (s.reader) d.log('screenshot reader on');
    }
}

/** The process is gone (the watchdog exits by itself within ~1 s): Windows may reuse the pids, so no later stop may kill them. */
function forgetPids(s: Session): void { s.pid = undefined; s.watchdogPid = undefined; }

/** A READY server is lost (it exited, or was killed as frozen): keep its log, then hand over. */
function afterCrash(s: Session, d: LlamaDeps): void {
    try { d.fs.renameSync(s.cfg.logFile, `${s.cfg.logFile}.crash`); } catch { /* evidence only */ }   // the next start truncates the log
    const cb = onCrash; onCrash = null; cb?.();   // one-shot: one restart per meeting
}

// ---- the memory of a killed server ----
/** How long a restart waits for it at most. Killed servers gave their memory back within 8.1 s and 9.5 s (tol.mjs, 2026-12-22). */
export const LLAMA_MEMORY_WAIT_MS = 12_000;
const LLAMA_MEMORY_POLL_MS = 1000;

/**
 * Resolves once both pre-load checks of a plain start pass, after LLAMA_MEMORY_WAIT_MS at the latest, or at once when `cancelled`. It
 * decides nothing: the start that follows makes its own check. A failed probe counts as "not back yet".
 */
export async function waitForLlamaMemory(cancelled: () => boolean, partial?: Partial<LlamaDeps>): Promise<void> {
    const d = merge(partial);
    const t0 = d.now();
    while (!cancelled() && d.now() - t0 < LLAMA_MEMORY_WAIT_MS) {
        await d.sleep(LLAMA_MEMORY_POLL_MS);
        try {
            const r = await d.resources();
            if (r.commitUsedMB + LLAMA_COMMIT_MB <= LLAMA_COMMIT_CEILING * r.commitLimitMB && r.vramFreeMB >= LLAMA_VRAM_MB) return;
        } catch { /* ask again */ }
    }
}

// ---- the freeze check ----
// Provenance (24 Dec 2026, busy.mjs, the app's arguments, 18 real prompts): /health answered in at most 10 ms during the cold first
// request, during generation and under a 10-process CPU load (528 polls, 0 failures). A suspended server: /health never answers.
export const FREEZE_HEALTH_TIMEOUT_MS = 1500;
export const FREEZE_HEALTH_TRIES = 2;
export const FREEZE_HEALTH_GAP_MS = 500;

/**
 * A server that is alive but never answers would stay `ready` for the whole meeting. The leg calls this when it gets no first word or
 * goes silent mid-answer. ANY HTTP answer from /health (200 or 503) means alive: nothing changes. No answer on every try: the crash path
 * (state down, our pid killed, the one-shot handler; once that is used up there is no restart, and later answers skip the backup at once).
 * KNOWN LIMIT, on purpose: a server whose HTTP thread answers /health while generation is stuck is reported alive and not killed, because
 * a slow server must never be killed as frozen. A stop, a quit or a new session during the check wins. Never throws.
 */
export async function checkLlamaFrozen(reason: string, partial?: Partial<LlamaDeps>): Promise<void> {
    const s = session;
    if (state !== 'ready' || !s || s.exited || s.checking) return;
    const d = merge(partial);
    const current = () => session === s && state === 'ready' && !s.exited && !s.stopping;
    s.checking = true;
    try {
        for (let i = 0; i < FREEZE_HEALTH_TRIES; i++) {
            if (i > 0) await d.sleep(FREEZE_HEALTH_GAP_MS, s.ctl.signal);   // rejects on a stop
            if (!current()) return;
            const probe = new AbortController();
            const timer = setTimeout(() => probe.abort(), FREEZE_HEALTH_TIMEOUT_MS);
            const onStop = () => probe.abort();
            s.ctl.signal.addEventListener('abort', onStop, { once: true });
            try {
                await d.fetch(`http://127.0.0.1:${s.cfg.port}/health`, { signal: probe.signal });
                if (current()) d.log(`health ok after ${reason}`);
                return;
            } catch { /* no answer */ } finally { clearTimeout(timer); s.ctl.signal.removeEventListener('abort', onStop); }
        }
        if (!current()) return;
        s.exited = true; s.frozen = true; setState('down');
        why = `frozen (no health answer after ${reason})`; d.log(why);   // the last line: llamaWhy() carries it to the restart
        if (s.pid !== undefined) await killPid(s.pid, d);   // the pids stay until the exit event: after a failed kill, the meeting end tries again
        if (session !== s || s.stopping) return;
        afterCrash(s, d);
    } catch (e) {
        if (!s.stopping) d.log(`freeze check failed ${errMsg(e)}`);
    } finally {
        s.checking = false;
    }
}

function spawnWatchdog(s: Session, d: LlamaDeps): void {
    try {
        const wd = d.spawn(d.execPath, ['-e', WATCHDOG_SRC, String(d.electronPid), String(s.pid)], {
            env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, detached: true, windowsHide: true, stdio: 'ignore',
        });
        wd.on('error', (e: NodeJS.ErrnoException) => d.log(`watchdog spawn error ${e?.code ?? errMsg(e)}`));
        wd.unref?.();
        s.watchdogPid = wd.pid;
    } catch (e) {
        d.log(`watchdog spawn error ${errMsg(e)}`);
    }
}

/**
 * The first request after a load took 17-20 s (q4-1209), past the leg's 8,333 ms deadline, so a full-length question is sent first:
 * the leg's own system prompt (so the prompt cache holds the shared prefix) and sampling, 16 tokens, not streamed.
 */
async function warmUp(s: Session, cfg: LlamaConfig, d: LlamaDeps): Promise<void> {
    const t0 = d.now();
    const wc = new AbortController();
    let timedOut = false;
    const onStop = () => wc.abort();
    s.ctl.signal.addEventListener('abort', onStop, { once: true });
    try {
        const send = (async () => {
            const res = await d.fetch(`http://127.0.0.1:${cfg.port}/v1/chat/completions`, {
                method: 'POST', signal: wc.signal, headers: { 'content-type': 'application/json' },
                body: JSON.stringify({
                    ...LLAMA_SAMPLING, max_tokens: 16, stream: false,
                    messages: [{ role: 'system', content: VERBAL_WHAT_TO_ANSWER_PROMPT }, { role: 'user', content: WARM_QUESTION }],
                }),
            });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return await res.json() as { timings?: { prompt_n?: number }; usage?: { prompt_tokens?: number } };
        })();
        // A real timer, not the injected sleep: the sleep is the health poll's clock, and a fake one resolves at once.
        const timer = setTimeout(() => { timedOut = true; wc.abort(); }, LLAMA_LOAD_TIMEOUT_MS);
        let j: Awaited<typeof send>;
        try { j = await send; } catch (e) { throw timedOut ? new Error(`warm-up timeout ${LLAMA_LOAD_TIMEOUT_MS}ms`) : e; } finally { clearTimeout(timer); }
        d.log(`warm ok ${d.now() - t0}ms promptTok=${j.timings?.prompt_n ?? j.usage?.prompt_tokens ?? 0}`);
    } catch (e) {
        if (!s.stopping) {
            // M4: a server that cannot answer a 16-token request (wedged, spilled to shared memory) is not a backup: down, and killed.
            s.exited = true; setState('down'); d.log(`warm failed ${errMsg(e)} -> down`);
            if (s.pid !== undefined) await killPid(s.pid, d);
        }
    } finally {
        s.ctl.signal.removeEventListener('abort', onStop);
        wc.abort();   // a request still in flight
    }
}

/** Deletes the pid file only when it names `pid` (M2: a newer session's file is not ours to delete). */
function unlinkPidFileOf(pid: number | undefined, d: LlamaDeps): void {
    const file = llamaConfig(process.env, d.home).pidFile;
    try {
        if (pid !== undefined && JSON.parse(String(d.fs.readFileSync(file, 'utf8'))).pid !== pid) return;
        d.fs.unlinkSync(file);
    } catch { /* none, or unreadable */ }
}

/**
 * Meeting end: abort a running load or warm-up, kill the server tree and the watchdog, delete the pid file. A no-op with nothing running.
 * M2: the state leaves ready/loading/warming SYNCHRONOUSLY (before any await) and `stopping` makes a start that follows wait for the kills,
 * so a quick new meeting gets a fresh server instead of finding `ready` and then losing it.
 */
export function stopLlama(partial?: Partial<LlamaDeps>): Promise<void> {
    const s = session;
    gen++;   // N1: a start still in its waits sees this and gives up
    const run = starting;
    starting = null;
    if (run) { prevRun = run; void run.finally(() => { if (prevRun === run) prevRun = null; }); }   // N2
    if (!s) { if (run) setState('off'); return stopping ?? Promise.resolve(); }
    const d = merge(partial);
    session = null; s.stopping = true; s.ctl.abort();
    setState('off');
    const mine = stopping = (async () => {
        if (s.pid !== undefined) await killPid(s.pid, d);
        if (s.watchdogPid !== undefined) await d.run('taskkill', ['/PID', String(s.watchdogPid), '/F'], LOOKUP_TIMEOUT_MS).then((): void => undefined, (): void => undefined);
        unlinkPidFileOf(s.pid, d);
        d.log('stopped');
    })();
    return mine.finally(() => { if (stopping === mine) stopping = null; });
}
/** before-quit and process.on('exit'): the same kill, synchronously (the process exits before an async one lands). Idempotent. */
export function killLlamaSync(partial?: Partial<LlamaDeps>): void {
    gen++;   // a start still in its waits must not spawn after a quit
    const s = session;
    if (!s) return;
    const d = merge(partial);
    session = null; s.stopping = true; s.ctl.abort();
    try { if (s.pid !== undefined) d.runSync('taskkill', ['/PID', String(s.pid), '/T', '/F']); } catch { /* best effort */ }
    try { if (s.watchdogPid !== undefined) d.runSync('taskkill', ['/PID', String(s.watchdogPid), '/F']); } catch { /* best effort */ }
    unlinkPidFileOf(s.pid, d);
    setState('off');
}
