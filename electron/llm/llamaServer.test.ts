// q4-1210 Task 6 ("config") and Task 7 ("lifecycle"): llama-server as the local backup behind NATIVELY_LOCAL_LLAMA (default ON since q4-default).
// No process is spawned and no port is touched here: every effect is injected.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as path from 'path';
import { QWEN_FALLBACK_ENV } from './qwenFallback';
import { EventEmitter } from 'events';
import * as cp from 'child_process';
import { VERBAL_WHAT_TO_ANSWER_PROMPT } from './prompts';
import {
    localLlamaEnabled, llamaConfig, llamaArgs, describeLocalLlamaAtStartup, LLAMA_LOAD_MODE_NONE, LLAMA_LOAD_TIMEOUT_MS, LLAMA_SAMPLING,
    qwenScreenshotEnabled, llamaSeesImages, LLAMA_VISION_CTX, LLAMA_VRAM_READER_MB, LLAMA_READER_RETRY_MS,
    LLAMA_READER_FIXED_CHARS, setLlamaFixedContext, setLlamaTooLongHandler, noteLlamaPromptTooLong, waitForLlamaMemory, LLAMA_MEMORY_WAIT_MS,
    startLlama, stopLlama, killLlamaSync, llamaStartupCleanup, llamaState, llamaWhy, resetLlamaForTest, setLlamaCrashHandler, LLAMA_COMMIT_MB, LLAMA_COMMIT_CEILING, LLAMA_VRAM_MB, parseCommit, parseVram, probeResources, meetingResourcesLine, checkLlamaFrozen, FREEZE_HEALTH_TIMEOUT_MS, FREEZE_HEALTH_TRIES, FREEZE_HEALTH_GAP_MS, WATCHDOG_SRC, watchdogImageCheck, watchdogDecision, type LlamaDeps,
} from './llamaServer';

const HOME = 'C:\\Users\\tester';
const j = (...p: string[]) => path.join(HOME, ...p);

describe('config: the flag (q4-default C1: default ON)', () => {
    it('unset, empty and "1" are on; "0" (also padded) is off', () => {
        expect(localLlamaEnabled({})).toBe(true);
        expect(localLlamaEnabled({ NATIVELY_LOCAL_LLAMA: '' })).toBe(true);
        expect(localLlamaEnabled({ NATIVELY_LOCAL_LLAMA: '1' })).toBe(true);
        expect(localLlamaEnabled({ NATIVELY_LOCAL_LLAMA: '0' })).toBe(false);
        expect(localLlamaEnabled({ NATIVELY_LOCAL_LLAMA: ' 0 ' })).toBe(false);
    });
    it('anything else throws, naming the variable', () => {
        expect(() => localLlamaEnabled({ NATIVELY_LOCAL_LLAMA: 'yes' })).toThrow(/NATIVELY_LOCAL_LLAMA="yes"/);
    });
    it('the Qwen fallback OFF turns it off (unset flag), and so does the shadow run (fallback 0 + shadow 1)', () => {
        expect(localLlamaEnabled({ NATIVELY_QWEN_FALLBACK: '0' })).toBe(false);
        expect(localLlamaEnabled({ NATIVELY_QWEN_FALLBACK: '0', NATIVELY_QWEN_SHADOW: '1' })).toBe(false);
        expect(localLlamaEnabled({ NATIVELY_QWEN_FALLBACK: '1' })).toBe(true);
    });
    it('a typo still throws when the fallback is off (it must not fly silently)', () => {
        expect(() => localLlamaEnabled({ NATIVELY_LOCAL_LLAMA: 'yes', NATIVELY_QWEN_FALLBACK: '0' })).toThrow(/NATIVELY_LOCAL_LLAMA="yes"/);
    });
    it('is read per call (a flip between two calls is seen)', () => {
        const env: NodeJS.ProcessEnv = { NATIVELY_LOCAL_LLAMA: '1' };
        const a = localLlamaEnabled(env);
        env.NATIVELY_LOCAL_LLAMA = '0';
        expect([a, localLlamaEnabled(env)]).toEqual([true, false]);
    });
});

describe('config: values', () => {
    it('defaults come from the injected home directory; the port is 8092 (the lab owns 8091)', () => {
        expect(llamaConfig({}, HOME)).toEqual({
            exe: j('natively-models', 'llama.cpp', 'b13016', 'llama-server.exe'),
            model: j('natively-models', 'dl-1207gsq', 'Qwen4-35B-A3B-GSQ-RCO-Q2_K_XL-00001-of-00002.gguf'),
            port: 8092,
            pidFile: j('.natively', 'llama-server.pid'),
            logFile: j('.natively', 'llama-server.log'),
        });
    });
    it('NATIVELY_LLAMA_EXE / _MODEL / _PORT override', () => {
        const c = llamaConfig({ NATIVELY_LLAMA_EXE: 'D:\\x\\llama-server.exe', NATIVELY_LLAMA_MODEL: 'D:\\x\\m.gguf', NATIVELY_LLAMA_PORT: '9000' }, HOME);
        expect(c).toMatchObject({ exe: 'D:\\x\\llama-server.exe', model: 'D:\\x\\m.gguf', port: 9000 });
        expect(c.pidFile).toBe(j('.natively', 'llama-server.pid'));   // the pid file is fixed, never an override
    });
    it('a bad port throws', () => {
        for (const bad of ['0', 'abc', '70000', '80.5', '-1']) expect(() => llamaConfig({ NATIVELY_LLAMA_PORT: bad }, HOME), bad).toThrow(/NATIVELY_LLAMA_PORT/);
    });
    it('the health cap is 240 s (Ollama cold load SP1 228 s; q4-1209 loads 15-23 s)', () => {
        expect(LLAMA_LOAD_TIMEOUT_MS).toBe(240_000);
    });
});

describe('config: the command line (q4-1209 config.mjs R0_FLAGS + flags.mjs buildArgs, port changed)', () => {
    const cfg = llamaConfig({}, HOME);
    const base = ['-m', cfg.model, '-ngl', '99', '-c', '16384', '-fa', 'on', '-b', '2048', '-ub', '1024', '-np', '1', '--cache-ram', '24576', '--jinja'];
    it('LLAMA_LOAD_MODE_NONE is true: the default command line carries -lm none (q4-1210: Available RAM min 9,870 MB vs 510 MB)', () => {
        expect(LLAMA_LOAD_MODE_NONE).toBe(true);
        expect(llamaArgs(cfg)).toContain('-lm');
        expect(llamaArgs(cfg).slice(llamaArgs(cfg).indexOf('-lm'), llamaArgs(cfg).indexOf('-lm') + 2)).toEqual(['-lm', 'none']);
    });
    it('without -lm none: the exact array', () => {
        expect(llamaArgs(cfg, false)).toEqual([...base, '--port', '8092']);
    });
    it('with -lm none: -lm none sits after --jinja and before --port', () => {
        expect(llamaArgs(cfg, true)).toEqual([...base, '-lm', 'none', '--port', '8092']);
    });
    it('the default follows the constant', () => {
        expect(llamaArgs(cfg)).toEqual(llamaArgs(cfg, LLAMA_LOAD_MODE_NONE));
    });
    it('the port in the args is the configured one', () => {
        expect(llamaArgs(llamaConfig({ NATIVELY_LLAMA_PORT: '9000' }, HOME), false).slice(-2)).toEqual(['--port', '9000']);
    });
});

describe('config: the startup lines', () => {
    it('the Qwen fallback flag is spelled as qwenFallback.ts spells it (llamaServer names it, does not import it)', () => {
        expect(() => describeLocalLlamaAtStartup({ NATIVELY_LOCAL_LLAMA: '1', [QWEN_FALLBACK_ENV]: '0' }, () => true, HOME)).toThrow(/needs the Qwen fallback on/);
    });
    const both = () => true;
    it('flag "0": one line, nothing read', () => {
        expect(describeLocalLlamaAtStartup({ NATIVELY_LOCAL_LLAMA: '0' }, () => { throw new Error('must not touch the disk'); }, HOME)).toEqual(['[Main] local llama: off']);
        expect(describeLocalLlamaAtStartup({ NATIVELY_LOCAL_LLAMA: '0', NATIVELY_LLAMA_PORT: 'junk' }, both, HOME)).toEqual(['[Main] local llama: off']);   // overrides are read only with the flag on
        expect(describeLocalLlamaAtStartup({ NATIVELY_LOCAL_LLAMA: '0', NATIVELY_QWEN_FALLBACK: '0' }, both, HOME)).toEqual(['[Main] local llama: off']);
    });
    it('unset flag with the fallback off: "off (qwen fallback off)", no throw, nothing read', () => {
        expect(describeLocalLlamaAtStartup({ NATIVELY_QWEN_FALLBACK: '0' }, () => { throw new Error('must not touch the disk'); }, HOME)).toEqual(['[Main] local llama: off (qwen fallback off)']);
    });
    it('unset flag, both files present: "on (default)" with model basename, port and the exact args', () => {
        const [line, ...rest] = describeLocalLlamaAtStartup({ NATIVELY_QWEN_SCREENSHOT: '0' }, both, HOME);
        expect(rest).toEqual([]);
        const cfg = llamaConfig({}, HOME);
        expect(line).toBe(`[Main] local llama: on (default) model=Qwen4-35B-A3B-GSQ-RCO-Q2_K_XL-00001-of-00002.gguf port=8092 args=${llamaArgs(cfg).join(' ')}`);
    });
    it('flag "1", both files present: "on" (explicit), same fields', () => {
        const [line, ...rest] = describeLocalLlamaAtStartup({ NATIVELY_LOCAL_LLAMA: '1', NATIVELY_QWEN_SCREENSHOT: '0' }, both, HOME);
        expect(rest).toEqual([]);
        const cfg = llamaConfig({}, HOME);
        expect(line).toBe(`[Main] local llama: on model=Qwen4-35B-A3B-GSQ-RCO-Q2_K_XL-00001-of-00002.gguf port=8092 args=${llamaArgs(cfg).join(' ')}`);
    });
    it('on (default or explicit), the exe or the model missing: UNAVAILABLE naming which (the exe first)', () => {
        const cfg = llamaConfig({}, HOME);
        expect(describeLocalLlamaAtStartup({ NATIVELY_LOCAL_LLAMA: '1' }, (p) => p !== cfg.exe, HOME)).toEqual(['[Main] local llama: UNAVAILABLE missing exe']);
        expect(describeLocalLlamaAtStartup({ NATIVELY_LOCAL_LLAMA: '1' }, (p) => p !== cfg.model, HOME)).toEqual(['[Main] local llama: UNAVAILABLE missing model']);
        expect(describeLocalLlamaAtStartup({ NATIVELY_LOCAL_LLAMA: '1' }, () => false, HOME)).toEqual(['[Main] local llama: UNAVAILABLE missing exe']);
    });
    it('flag on with NATIVELY_QWEN_FALLBACK=0 throws at describe time (the backup is a leg of the fallback)', () => {
        expect(() => describeLocalLlamaAtStartup({ NATIVELY_LOCAL_LLAMA: '1', NATIVELY_QWEN_FALLBACK: '0' }, both, HOME)).toThrow(/NATIVELY_QWEN_FALLBACK/);
    });
    it('a junk flag value throws', () => {
        expect(() => describeLocalLlamaAtStartup({ NATIVELY_LOCAL_LLAMA: 'maybe' }, both, HOME)).toThrow(/NATIVELY_LOCAL_LLAMA/);
    });
});

// ---------------------------------------------------------------------------------------------------------------------------
// Task 7: the lifecycle. Every effect is injected: spawn, fetch, the clock, process runner, kill, fs. Synthetic only.
// ---------------------------------------------------------------------------------------------------------------------------
const CFG = llamaConfig({}, HOME);
const SERVER_CMD = `"${CFG.exe}" -m "${CFG.model}" -ngl 99 -c 16384 -fa on -b 2048 -ub 1024 -np 1 --cache-ram 24576 --jinja --port 8092`;
const NETSTAT_OURS = (pid: number) => `  Proto  Local Address          Foreign Address        State           PID\r\n  TCP    127.0.0.1:8092         0.0.0.0:0              LISTENING       ${pid}\r\n  TCP    0.0.0.0:135            0.0.0.0:0              LISTENING       900\r\n`;
const NETSTAT_NONE = '  Proto  Local Address          Foreign Address        State           PID\r\n  TCP    0.0.0.0:135            0.0.0.0:0              LISTENING       900\r\n';
const CIM = (pid: number) => ['-NoProfile', '-Command', `(Get-CimInstance Win32_Process -Filter 'ProcessId=${pid}').CommandLine`];

class FakeChild extends EventEmitter {
    unref = vi.fn();
    constructor(public pid: number | undefined) { super(); }
}

type World = ReturnType<typeof world>;
/** health: the status for each /health poll in order (the last repeats); warm: the warm-up's behaviour. */
function world(o: { resources?: () => Promise<{ commitUsedMB: number; commitLimitMB: number; vramFreeMB: number }>; health?: number[]; warm?: 'ok' | 'fail' | 'hang'; netstat?: string; cmdlines?: Record<number, string | 'fail'>; alive?: number[]; pidFile?: string; files?: string[] } = {}) {
    let t = 0;
    const logs: string[] = [];
    const spawns: Array<{ file: string; args: string[]; opts: any; child: FakeChild }> = [];
    const runs: Array<{ file: string; args: string[]; timeoutMs: number }> = [];
    const syncs: Array<{ file: string; args: string[] }> = [];
    const logFileOps: string[][] = [];   // opens and renames, in order
    const fetches: Array<{ url: string; body?: any; signal?: AbortSignal; state: string }> = [];
    const fileMap = new Map<string, string>();
    if (o.pidFile !== undefined) fileMap.set(CFG.pidFile, o.pidFile);
    const present = new Set(o.files ?? [CFG.exe, CFG.model]);
    const health = o.health ?? [200];
    let healthN = 0;
    let nextPid = 4242;
    const killed: number[] = [];
    const alive = new Set(o.alive ?? []);
    const w = {
        t: () => t, logs, spawns, runs, syncs, logFileOps, fetches, fileMap, killed, alive,
        deps: {
            platform: 'win32', home: HOME, electronPid: 111, execPath: 'C:\\app\\electron.exe',
            now: () => t,
            sleep: async (ms: number, signal?: AbortSignal) => { if (signal?.aborted) throw new Error('aborted'); t += ms; await Promise.resolve(); },
            log: (m: string) => logs.push(m),
            isAlive: (pid: number) => alive.has(pid),
            fs: {
                existsSync: (p: string) => present.has(p) || fileMap.has(p),
                readFileSync: (p: string) => { if (!fileMap.has(p)) throw new Error('ENOENT'); return fileMap.get(p)!; },
                writeFileSync: (p: string, d: string) => { fileMap.set(p, String(d)); },
                unlinkSync: (p: string) => { fileMap.delete(p); },
                mkdirSync: (): void => undefined,
                openSync: (p: string): number => { logFileOps.push(['open', p]); return 7; }, closeSync: (): void => undefined,
                renameSync: (from: string, to: string): void => { logFileOps.push(['rename', from, to]); },
            },
            spawn: (file: string, args: string[], opts: any) => {
                const isWatchdog = file === 'C:\\app\\electron.exe';
                const child = new FakeChild(isWatchdog ? 5555 : nextPid++);
                spawns.push({ file, args, opts, child });
                return child as any;
            },
            run: async (file: string, args: string[], timeoutMs: number) => {
                runs.push({ file, args, timeoutMs });
                if (file === 'netstat') return o.netstat ?? NETSTAT_NONE;
                if (file === 'powershell') {
                    const pid = Number(/ProcessId=(\d+)/.exec(args[2])![1]);
                    const c = o.cmdlines?.[pid];
                    if (c === undefined || c === 'fail') throw new Error('lookup failed or timed out');
                    return c + '\r\n';
                }
                if (file === 'taskkill') { killed.push(Number(args[1])); alive.delete(Number(args[1])); return ''; }
                return '';
            },
            resources: o.resources ?? (async () => ({ commitUsedMB: 20_000, commitLimitMB: 60_000, vramFreeMB: 20_000 })),
            runSync: (file: string, args: string[]) => { syncs.push({ file, args }); if (file === 'taskkill') killed.push(Number(args[1])); },
            fetch: (async (url: string, init: RequestInit) => {
                const signal = (init?.signal ?? undefined) as AbortSignal | undefined;
                fetches.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined, signal, state: llamaState() });
                if (url.endsWith('/health')) {
                    const s = health[Math.min(healthN++, health.length - 1)];
                    return new Response(s === 200 ? '{"status":"ok"}' : '{"error":{"message":"Loading model"}}', { status: s });
                }
                if (o.warm === 'hang') return new Promise<Response>((_, rej) => signal?.addEventListener('abort', () => rej(new Error('The operation was aborted')), { once: true }));
                if (o.warm === 'fail') return new Response('boom', { status: 500 });
                t += 1200;
                return new Response(JSON.stringify({ choices: [{ message: { content: 'ok' }, finish_reason: 'length' }], timings: { prompt_n: 3300 }, usage: { prompt_tokens: 3300 } }), { status: 200 });
            }) as unknown as typeof fetch,
        } as unknown as LlamaDeps,
    };
    return w;
}
const ON1 = { NATIVELY_LOCAL_LLAMA: '1' };
const lines = (w: World) => w.logs.map((l) => l.replace(/^\[LLMHelper\] local llama: /, ''));
beforeEach(() => resetLlamaForTest());

describe('lifecycle: start', () => {
    it('spawns, polls /health (503 x3 then 200), warms up, reaches ready; one line per transition', async () => {
        const w = world({ health: [503, 503, 503, 200] });
        expect(llamaState()).toBe('off');
        await startLlama({ ...ON1, NATIVELY_QWEN_SCREENSHOT: '0' }, w.deps);   // the reader's own lines: 'the screenshot reader' below
        expect(llamaState()).toBe('ready');
        const sp = w.spawns.find((s) => s.file === CFG.exe)!;
        expect(sp.args).toEqual(llamaArgs(CFG));
        expect(sp.opts).toEqual({ windowsHide: true, stdio: ['ignore', 7, 7] });
        const l = lines(w);
        expect(l[0]).toBe('spawned pid=4242');
        expect(l[1]).toBe('ready 3000ms');
        expect(l[2]).toBe('warm ok 1200ms promptTok=3300');
        expect(l).toHaveLength(3);
        expect(w.fetches.filter((f) => f.url.endsWith('/health')).map((f) => f.state)).toEqual(['loading', 'loading', 'loading', 'loading']);
        expect(w.fetches.find((f) => f.url.includes('/v1/chat'))!.state).toBe('warming');
        expect(w.fetches[0].url).toBe('http://127.0.0.1:8092/health');
    });
    it('the warm-up: system === VERBAL_WHAT_TO_ANSWER_PROMPT, a ~300-char question, max_tokens 16, not streamed, the leg\'s sampling', async () => {
        const w = world();
        await startLlama(ON1, w.deps);
        const warm = w.fetches.find((f) => f.url === 'http://127.0.0.1:8092/v1/chat/completions')!;
        expect(warm.body.messages).toHaveLength(2);
        expect(warm.body.messages[0]).toEqual({ role: 'system', content: VERBAL_WHAT_TO_ANSWER_PROMPT });
        expect(warm.body.messages[1].role).toBe('user');
        expect(warm.body.messages[1].content.length).toBeGreaterThan(250);
        expect(warm.body.messages[1].content.length).toBeLessThan(400);
        expect(warm.body).toMatchObject({ ...LLAMA_SAMPLING, max_tokens: 16, stream: false });
    });
    it('M4: a failed warm-up is logged WITH its consequence, the server is killed and the state is down (a backup that cannot answer is not a backup); never throws', async () => {
        const w = world({ warm: 'fail' });
        await expect(startLlama(ON1, w.deps)).resolves.toBeUndefined();
        expect(lines(w).some((x) => /^warm failed HTTP 500 -> down$/.test(x))).toBe(true);
        expect(llamaState()).toBe('down');
        expect(w.killed).toContain(4242);
    });
    it('M4: the warm-up has its own 240 s timeout: a hung warm-up is `warm failed ... -> down`, not a hang; the server is killed', async () => {
        vi.useFakeTimers();
        try {
            const w = world({ warm: 'hang' });
            const p = startLlama(ON1, w.deps);
            await vi.advanceTimersByTimeAsync(239_999);
            expect(llamaState()).toBe('warming');
            await vi.advanceTimersByTimeAsync(1);
            await p;
            expect(lines(w).some((l) => /^warm failed warm-up timeout 240000ms -> down$/.test(l))).toBe(true);
            expect(llamaState()).toBe('down');
            expect(w.killed).toContain(4242);
        } finally { vi.useRealTimers(); }
    });
    it('the health cap is 240 s: the server never answers -> down, the child is killed, one line', async () => {
        const w = world({ health: [503] });
        await startLlama(ON1, w.deps);
        expect(llamaState()).toBe('down');
        expect(w.t()).toBeGreaterThanOrEqual(LLAMA_LOAD_TIMEOUT_MS);
        expect(w.t()).toBeLessThan(LLAMA_LOAD_TIMEOUT_MS + 2000);
        expect(lines(w).filter((x) => /load timeout/.test(x))).toHaveLength(1);
        expect(w.killed).toContain(4242);
    });
    it('the child exits during the load -> down, `exited code=<c>`, polling stops', async () => {
        const w = world({ health: [503] });
        const polls = () => w.fetches.filter((f) => f.url.endsWith('/health')).length;
        const origSleep = w.deps.sleep;
        w.deps.sleep = async (ms, s) => { if (polls() === 2) w.spawns[0].child.emit('exit', 1, null); await origSleep(ms, s); };
        await startLlama(ON1, w.deps);
        expect(llamaState()).toBe('down');
        expect(lines(w)).toContain('exited code=1');
        expect(polls()).toBe(2);
    });
    it('L2: a spawn "error" (ENOENT) -> `spawn error ENOENT`, down, no throw, no pid file, no watchdog', async () => {
        const w = world();
        const origSpawn = w.deps.spawn;
        w.deps.spawn = ((f: string, a: string[], o: any) => { const c = origSpawn(f, a, o) as unknown as FakeChild; (c as any).pid = undefined; queueMicrotask(() => c.emit('error', Object.assign(new Error('spawn ENOENT'), { code: 'ENOENT' }))); return c as any; }) as any;
        await expect(startLlama(ON1, w.deps)).resolves.toBeUndefined();
        expect(llamaState()).toBe('down');
        expect(lines(w)).toContain('spawn error ENOENT');
        expect(w.fileMap.has(CFG.pidFile)).toBe(false);
        expect(w.spawns.filter((s) => s.file === w.deps.execPath)).toHaveLength(0);
    });
    it('a second start while running is a no-op', async () => {
        const w = world();
        await startLlama(ON1, w.deps);
        const n = w.spawns.length;
        await startLlama(ON1, w.deps);
        expect(w.spawns).toHaveLength(n);
        expect(llamaState()).toBe('ready');
    });
    it('a server that exited mid-meeting is down (no handler set: no restart); the next start respawns', async () => {
        const w = world();
        await startLlama(ON1, w.deps);
        w.spawns[0].child.emit('exit', 3, null);
        expect(llamaState()).toBe('down');
        expect(lines(w)).toContain('exited code=3');
        await startLlama(ON1, w.deps);
        expect(w.spawns.filter((s) => s.file === CFG.exe)).toHaveLength(2);
        expect(llamaState()).toBe('ready');
    });
    it('missing exe or model: state unavailable, nothing spawned, no cleanup commands run', async () => {
        const noExe = world({ files: [CFG.model] });
        await startLlama(ON1, noExe.deps);
        expect(llamaState()).toBe('unavailable');
        expect(lines(noExe)).toEqual(['UNAVAILABLE missing exe']);
        expect(noExe.spawns).toHaveLength(0);
        expect(noExe.runs).toHaveLength(0);
        resetLlamaForTest();
        const noModel = world({ files: [CFG.exe] });
        await startLlama(ON1, noModel.deps);
        expect(lines(noModel)).toEqual(['UNAVAILABLE missing model']);
    });
    it('q4-default: llamaWhy() is the last log line of the latest start (the reason a backup line quotes), and a later start replaces it', async () => {
        const noModel = world({ files: [CFG.exe] });
        await startLlama(ON1, noModel.deps);
        expect(llamaWhy()).toBe('UNAVAILABLE missing model');
        const noExe = world({ files: [CFG.model] });
        await startLlama(ON1, noExe.deps);   // no reset in between: the second start's own last line is the reason now
        expect(llamaWhy()).toBe('UNAVAILABLE missing exe');
        resetLlamaForTest();
        expect(llamaWhy()).toBe('');
    });
    it('not win32: unavailable, nothing spawned', async () => {
        const w = world();
        await startLlama(ON1, { ...w.deps, platform: 'linux' });
        expect(llamaState()).toBe('unavailable');
        expect(w.spawns).toHaveLength(0);
    });
    it('the pid file is written {pid, exe, port, electronPid}', async () => {
        const w = world();
        await startLlama(ON1, w.deps);
        expect(JSON.parse(w.fileMap.get(CFG.pidFile)!)).toEqual({ pid: 4242, exe: CFG.exe, port: 8092, electronPid: 111 });
    });
});

describe('lifecycle: resource check before the spawn', () => {
    const LIMIT = 60_000;
    const maxUsed = LIMIT * LLAMA_COMMIT_CEILING - LLAMA_COMMIT_MB;   // 37,600: exactly at the ceiling passes
    const res = (commitUsedMB: number, vramFreeMB = 20_000, commitLimitMB = LIMIT) => async () => ({ commitUsedMB, commitLimitMB, vramFreeMB });
    it('constants carry the measured values', () => {
        expect([LLAMA_COMMIT_MB, LLAMA_COMMIT_CEILING, LLAMA_VRAM_MB]).toEqual([16_400, 0.9, 13_900]);
    });
    it('a fit passes and spawns', async () => {
        const w = world({ resources: res(20_000) });
        await startLlama(ON1, w.deps);
        expect(llamaState()).toBe('ready');
        expect(w.spawns.some((s) => s.file === CFG.exe)).toBe(true);
    });
    it('commit: one MB over the ceiling refuses, exactly at it and one MB under pass', async () => {
        const over = world({ resources: res(maxUsed + 1) });
        await startLlama(ON1, over.deps);
        expect(llamaState()).toBe('unavailable');
        expect(over.spawns).toHaveLength(0);
        expect(over.runs).toHaveLength(0);
        resetLlamaForTest();
        const at = world({ resources: res(maxUsed) });
        await startLlama(ON1, at.deps);
        expect(llamaState()).toBe('ready');
        resetLlamaForTest();
        const under = world({ resources: res(maxUsed - 1) });
        await startLlama(ON1, under.deps);
        expect(llamaState()).toBe('ready');
    });
    it('vram: one MiB under refuses, exactly 13,900 passes', async () => {
        const low = world({ resources: res(20_000, 13_899) });
        await startLlama(ON1, low.deps);
        expect(llamaState()).toBe('unavailable');
        expect(low.spawns).toHaveLength(0);
        resetLlamaForTest();
        const ok = world({ resources: res(20_000, 13_900) });
        await startLlama(ON1, ok.deps);
        expect(llamaState()).toBe('ready');
    });
    it('a probe that rejects is unavailable, nothing spawned', async () => {
        const w = world({ resources: async () => { throw new Error('nvidia-smi timed out'); } });
        await startLlama(ON1, w.deps);
        expect(llamaState()).toBe('unavailable');
        expect(w.spawns).toHaveLength(0);
        expect(lines(w)).toEqual(['UNAVAILABLE resource probe failed nvidia-smi timed out']);
    });
    it('refusal log text names the rule and the numbers', async () => {
        const c = world({ resources: res(38_100) });
        await startLlama(ON1, c.deps);
        expect(lines(c)).toEqual(['UNAVAILABLE commit 38,100+16,400 > 90% of 60,000 MB']);
        resetLlamaForTest();
        const v = world({ resources: res(20_000, 9_800) });
        await startLlama(ON1, v.deps);
        expect(lines(v)).toEqual(['UNAVAILABLE vram free 9,800 < 13,900 MiB']);
    });
    /** A probe that stays pending until released: a stop or a quit lands in its await (B1). */
    function gatedProbe() {
        let release!: (r: { commitUsedMB: number; commitLimitMB: number; vramFreeMB: number } | Error) => void;
        const probe = () => new Promise<{ commitUsedMB: number; commitLimitMB: number; vramFreeMB: number }>((ok, bad) => { release = (r) => (r instanceof Error ? bad(r) : ok(r)); });
        return { probe, release: (r: Parameters<typeof release>[0] = { commitUsedMB: 20_000, commitLimitMB: 60_000, vramFreeMB: 20_000 }) => release(r) };
    }
    const settle = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
    it('B1: a stop while the probe is pending wins: state off, nothing spawned, no UNAVAILABLE', async () => {
        const g = gatedProbe();
        const w = world({ resources: g.probe });
        const p = startLlama(ON1, w.deps);
        await settle();
        await stopLlama(w.deps);
        expect(llamaState()).toBe('off');
        g.release();
        await p;
        expect(w.spawns).toHaveLength(0);
        expect(w.runs).toHaveLength(0);
        expect(llamaState()).toBe('off');
        expect(lines(w).filter((l) => l.startsWith('UNAVAILABLE'))).toEqual([]);
    });
    it('B1: a stop while the probe is pending, then the probe rejects or refuses: still off, nothing logged as UNAVAILABLE', async () => {
        for (const outcome of [new Error('boom'), { commitUsedMB: 59_000, commitLimitMB: 60_000, vramFreeMB: 20_000 }, { commitUsedMB: 20_000, commitLimitMB: 60_000, vramFreeMB: 100 }]) {
            resetLlamaForTest();
            const g = gatedProbe();
            const w = world({ resources: g.probe });
            const p = startLlama(ON1, w.deps);
            await settle();
            await stopLlama(w.deps);
            g.release(outcome);
            await p;
            expect(llamaState()).toBe('off');
            expect(w.spawns).toHaveLength(0);
            expect(lines(w).filter((l) => l.startsWith('UNAVAILABLE'))).toEqual([]);
        }
    });
    it('B1: killLlamaSync (quit) while the probe is pending: nothing spawned', async () => {
        const g = gatedProbe();
        const w = world({ resources: g.probe });
        const p = startLlama(ON1, w.deps);
        await settle();
        killLlamaSync(w.deps);
        g.release();
        await p;
        await settle();
        expect(w.spawns).toHaveLength(0);
        expect(w.runs).toHaveLength(0);
        expect(['ready', 'warming']).not.toContain(llamaState());
    });
    it('the check runs after the file checks (a missing exe never reaches the probe)', async () => {
        const probe = vi.fn(res(20_000));
        const w = world({ files: [CFG.model], resources: probe });
        await startLlama(ON1, w.deps);
        expect(probe).not.toHaveBeenCalled();
        expect(lines(w)).toEqual(['UNAVAILABLE missing exe']);
    });
});

describe('resource probe: parsers and runner', () => {
    it('parseCommit converts bytes to MB and accepts the compact JSON', () => {
        expect(parseCommit('{"CommittedBytes":42949672960,"CommitLimit":64424509440}\r\n')).toEqual({ commitUsedMB: 40_960, commitLimitMB: 61_440 });
    });
    it('parseCommit refuses junk, non-numbers and limit <= 0, naming what was wrong', () => {
        expect(() => parseCommit('')).toThrow(/empty/);
        expect(() => parseCommit('not json')).toThrow(/not JSON/);
        expect(() => parseCommit('{"CommittedBytes":"x","CommitLimit":5}')).toThrow(/CommittedBytes/);
        expect(() => parseCommit('{"CommittedBytes":5}')).toThrow(/CommitLimit/);
        expect(() => parseCommit('{"CommittedBytes":5,"CommitLimit":0}')).toThrow(/CommitLimit/);
        expect(() => parseCommit('{"CommittedBytes":-1,"CommitLimit":5}')).toThrow(/CommittedBytes/);
    });
    it('parseVram takes the first line as MiB', () => {
        expect(parseVram('15000\r\n2000\r\n')).toBe(15_000);
        expect(parseVram(' 0 \n')).toBe(0);
    });
    it('parseVram refuses empty, non-numbers and negatives', () => {
        expect(() => parseVram('')).toThrow(/empty/);
        expect(() => parseVram('N/A\n')).toThrow(/not a number/);
        expect(() => parseVram('12 MiB')).toThrow(/not a number/);
        expect(() => parseVram('-5')).toThrow(/not a number/);
    });
    it('probeResources runs the two commands with the 15 s timeout (a cold first PowerShell CIM call measured 6.0 s: smoke 12-13 run A) and combines them', async () => {
        const calls: Array<[string, string[], number]> = [];
        const run = async (f: string, a: string[], t: number) => {
            calls.push([f, a, t]);
            return f === 'nvidia-smi' ? '15000\n' : '{"CommittedBytes":1048576000,"CommitLimit":2097152000}';
        };
        expect(await probeResources(run)).toEqual({ commitUsedMB: 1000, commitLimitMB: 2000, vramFreeMB: 15_000 });
        expect(calls).toEqual(expect.arrayContaining([
            ['powershell', ['-NoProfile', '-Command', '(Get-CimInstance Win32_PerfRawData_PerfOS_Memory | Select-Object CommittedBytes,CommitLimit | ConvertTo-Json -Compress)'], 15000],
            ['nvidia-smi', ['--query-gpu=memory.free', '--format=csv,noheader,nounits'], 15000],
        ]));
    });
    it('probeResources rejects when a command fails', async () => {
        await expect(probeResources(async () => { throw new Error('spawn nvidia-smi ENOENT'); })).rejects.toThrow(/ENOENT/);
    });
    it('T11 meetingResourcesLine: a good probe gives the numbers, with the percentage of the commit limit', async () => {
        const line = await meetingResourcesLine(async () => ({ commitUsedMB: 36_901, commitLimitMB: 60_117, vramFreeMB: 1_908 }));
        expect(line).toBe('[Main] meeting resources: commit 36,901/60,117 MB (61%) vram free 1908 MiB');
    });
    it('T11 meetingResourcesLine: a probe that throws gives `probe failed <msg>` and never throws; the tag is the callers own', async () => {
        await expect(meetingResourcesLine(async () => { throw new Error('nvidia-smi ENOENT'); })).resolves.toBe('[Main] meeting resources: probe failed nvidia-smi ENOENT');
        await expect(meetingResourcesLine(async () => { throw new Error('x'); }, '[LLMHelper] local backup resources:')).resolves.toBe('[LLMHelper] local backup resources: probe failed x');
    });
    it.skipIf(process.platform !== 'win32' || process.env.NATIVELY_LIVE_PROBE !== '1')('LIVE read-only: the real probe returns sane numbers on this machine', async () => {
        const r = await probeResources();
        console.log(`LIVE PROBE ${JSON.stringify(r)}`);
        expect(r.commitLimitMB).toBeGreaterThan(8_000);
        expect(r.commitUsedMB).toBeGreaterThan(0);
        expect(r.commitUsedMB).toBeLessThan(r.commitLimitMB);
        expect(r.vramFreeMB).toBeGreaterThanOrEqual(0);
        expect(r.vramFreeMB).toBeLessThanOrEqual(24_576);
    });
});

describe('lifecycle: stale and foreign listeners (H4, N6)', () => {
    it('a listener on the port with OUR command line is killed (`stale killed pid=<n>`) and the start goes on', async () => {
        const w = world({ netstat: NETSTAT_OURS(777), cmdlines: { 777: SERVER_CMD }, alive: [777] });
        await startLlama(ON1, w.deps);
        expect(w.killed).toContain(777);
        expect(lines(w)).toContain('stale killed pid=777');
        expect(llamaState()).toBe('ready');
        expect(lines(w).indexOf('stale killed pid=777')).toBeLessThan(lines(w).indexOf('spawned pid=4242'));
    });
    it('N6: the command line is read through powershell Get-CimInstance, async, with a 10 s timeout; netstat -ano finds the pid', async () => {
        const w = world({ netstat: NETSTAT_OURS(777), cmdlines: { 777: SERVER_CMD }, alive: [777] });
        await startLlama(ON1, w.deps);
        expect(w.runs.find((r) => r.file === 'netstat')).toEqual({ file: 'netstat', args: ['-ano'], timeoutMs: 10_000 });
        expect(w.runs.find((r) => r.file === 'powershell')).toEqual({ file: 'powershell', args: CIM(777), timeoutMs: 10_000 });
    });
    it('a FOREIGN listener is never killed: UNAVAILABLE port 8092 in use, nothing spawned', async () => {
        const w = world({ netstat: NETSTAT_OURS(888), cmdlines: { 888: 'C:\\Windows\\other.exe --port 8092' }, alive: [888] });
        await startLlama(ON1, w.deps);
        expect(w.killed).toEqual([]);
        expect(llamaState()).toBe('unavailable');
        expect(lines(w)).toContain('UNAVAILABLE port 8092 in use');
        expect(w.spawns).toHaveLength(0);
    });
    it('N6: a failed or timed-out lookup = foreign, not killed', async () => {
        const w = world({ netstat: NETSTAT_OURS(888), cmdlines: { 888: 'fail' }, alive: [888] });
        await startLlama(ON1, w.deps);
        expect(w.killed).toEqual([]);
        expect(llamaState()).toBe('unavailable');
        expect(w.spawns).toHaveLength(0);
    });
    it('our exe on ANOTHER port is not ours for this port (the --port must match)', async () => {
        const w = world({ netstat: NETSTAT_OURS(888), cmdlines: { 888: SERVER_CMD.replace('--port 8092', '--port 8091') }, alive: [888] });
        await startLlama(ON1, w.deps);
        expect(w.killed).toEqual([]);
        expect(llamaState()).toBe('unavailable');
    });
    it('a pid-file pid that is alive with our command line is killed and the pid file deleted, once even if netstat shows it too', async () => {
        const w = world({ pidFile: JSON.stringify({ pid: 777, exe: CFG.exe, port: 8092, electronPid: 5 }), netstat: NETSTAT_OURS(777), cmdlines: { 777: SERVER_CMD }, alive: [777] });
        await startLlama(ON1, w.deps);
        expect(w.killed.filter((p) => p === 777)).toHaveLength(1);
        expect(lines(w).filter((x) => x === 'stale killed pid=777')).toHaveLength(1);
    });
    it('a pid-file pid that is dead, or alive but foreign (pid reuse), is not killed; the stale file goes either way', async () => {
        const dead = world({ pidFile: JSON.stringify({ pid: 777, exe: CFG.exe, port: 8092, electronPid: 5 }) });
        await llamaStartupCleanup({}, dead.deps);
        expect(dead.killed).toEqual([]);
        expect(dead.fileMap.has(CFG.pidFile)).toBe(false);
        const reused = world({ pidFile: JSON.stringify({ pid: 777, exe: CFG.exe, port: 8092, electronPid: 5 }), cmdlines: { 777: 'C:\\Windows\\notepad.exe' }, alive: [777] });
        await llamaStartupCleanup({}, reused.deps);
        expect(reused.killed).toEqual([]);
        expect(reused.fileMap.has(CFG.pidFile)).toBe(false);
    });
    it('a corrupt pid file is deleted, nothing killed', async () => {
        const w = world({ pidFile: '{not json' });
        await llamaStartupCleanup({}, w.deps);
        expect(w.fileMap.has(CFG.pidFile)).toBe(false);
        expect(w.killed).toEqual([]);
    });
    it('a netstat failure does not stop the start (a busy port makes the server itself exit)', async () => {
        const w = world();
        const run = w.deps.run;
        w.deps.run = async (f, a, t) => { if (f === 'netstat') throw new Error('netstat failed'); return run(f, a, t); };
        await startLlama(ON1, w.deps);
        expect(llamaState()).toBe('ready');
    });
});

describe('lifecycle: startup cleanup (app start)', () => {
    it('flag OFF and no pid file: NO child process at all (nothing is run, nothing spawned, nothing logged)', async () => {
        const w = world();
        await llamaStartupCleanup({ NATIVELY_LOCAL_LLAMA: '0' }, w.deps);
        await llamaStartupCleanup({ NATIVELY_QWEN_FALLBACK: '0' }, w.deps);   // q4-default: unset is ON, so the off cases are '0' and the fallback off
        expect(w.runs).toEqual([]);
        expect(w.spawns).toEqual([]);
        expect(w.syncs).toEqual([]);
        expect(w.logs).toEqual([]);
    });
    it('flag ON: a stale listener of ours is killed at app start; nothing is spawned', async () => {
        const w = world({ netstat: NETSTAT_OURS(777), cmdlines: { 777: SERVER_CMD }, alive: [777] });
        await llamaStartupCleanup(ON1, w.deps);
        expect(w.killed).toEqual([777]);
        expect(w.spawns).toEqual([]);
        expect(lines(w)).toEqual(['stale killed pid=777']);
    });
    it('flag OFF but a pid file exists: the orphan is found through the file (and no netstat is run)', async () => {
        const w = world({ pidFile: JSON.stringify({ pid: 777, exe: CFG.exe, port: 8092, electronPid: 5 }), cmdlines: { 777: SERVER_CMD }, alive: [777] });
        await llamaStartupCleanup({ NATIVELY_LOCAL_LLAMA: '0' }, w.deps);
        expect(w.killed).toEqual([777]);
        expect(w.runs.some((r) => r.file === 'netstat')).toBe(false);
        expect(w.fileMap.has(CFG.pidFile)).toBe(false);
    });
    it('never throws, whatever the runner does', async () => {
        const w = world({ pidFile: JSON.stringify({ pid: 777, exe: CFG.exe, port: 8092, electronPid: 5 }), alive: [777] });
        w.deps.run = async () => { throw new Error('everything fails'); };
        await expect(llamaStartupCleanup(ON1, w.deps)).resolves.toBeUndefined();
    });
});

describe('lifecycle: stop, kill, watchdog', () => {
    it('stop: taskkill /PID <pid> /T /F, the pid file deleted, state off, `stopped`', async () => {
        const w = world();
        await startLlama(ON1, w.deps);
        await stopLlama(w.deps);
        expect(w.runs.filter((r) => r.file === 'taskkill').map((r) => r.args)).toContainEqual(['/PID', '4242', '/T', '/F']);
        expect(w.fileMap.has(CFG.pidFile)).toBe(false);
        expect(llamaState()).toBe('off');
        expect(lines(w).at(-1)).toBe('stopped');
    });
    it('stop during the warm-up aborts the warm-up request and kills the server', async () => {
        const w = world({ warm: 'hang' });
        const started = startLlama(ON1, w.deps);
        await vi.waitFor(() => expect(w.fetches.some((f) => f.url.includes('/v1/chat'))).toBe(true));
        expect(llamaState()).toBe('warming');
        const warm = w.fetches.find((f) => f.url.includes('/v1/chat'))!;
        expect(warm.signal!.aborted).toBe(false);
        await stopLlama(w.deps);
        await started;
        expect(warm.signal!.aborted).toBe(true);
        expect(w.killed).toContain(4242);
        expect(llamaState()).toBe('off');
        expect(lines(w).some((x) => /^warm failed/.test(x))).toBe(false);
    });
    it('stop during the load aborts the health wait', async () => {
        const w = world({ health: [503] });
        const origSleep = w.deps.sleep;
        let slept = 0;
        w.deps.sleep = async (ms, s) => { if (++slept === 3) void stopLlama(w.deps); await origSleep(ms, s); };
        await startLlama(ON1, w.deps);
        expect(llamaState()).toBe('off');
        expect(w.fetches.filter((f) => f.url.endsWith('/health')).length).toBeLessThan(10);
    });
    it('stop with nothing running is a quiet no-op', async () => {
        const w = world();
        await stopLlama(w.deps);
        expect(w.logs).toEqual([]);
        expect(w.runs).toEqual([]);
    });
    it('killSync: a synchronous taskkill and the pid file removed; idempotent; safe with nothing running', async () => {
        const w = world();
        killLlamaSync(w.deps);
        expect(w.syncs).toEqual([]);
        await startLlama(ON1, w.deps);
        killLlamaSync(w.deps);
        expect(w.syncs.filter((s) => s.file === 'taskkill').map((s) => s.args)).toContainEqual(['/PID', '4242', '/T', '/F']);
        expect(w.fileMap.has(CFG.pidFile)).toBe(false);
        const n = w.syncs.length;
        killLlamaSync(w.deps);
        expect(w.syncs).toHaveLength(n);
        expect(llamaState()).toBe('off');
    });
    it('N5: the watchdog is spawned with the exact command, options and arguments, then unref()ed', async () => {
        const w = world();
        await startLlama(ON1, w.deps);
        const wd = w.spawns.find((s) => s.file === 'C:\\app\\electron.exe')!;
        expect(wd.args).toEqual(['-e', WATCHDOG_SRC, '111', '4242']);
        expect(wd.opts).toEqual({ env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, detached: true, windowsHide: true, stdio: 'ignore' });
        expect(wd.child.unref).toHaveBeenCalledTimes(1);
    });
    it('N5: a watchdog spawn "error" is logged (`watchdog spawn error <code>`) and the server keeps running', async () => {
        const w = world();
        const origSpawn = w.deps.spawn;
        w.deps.spawn = ((f: string, a: string[], o: any) => { const c = origSpawn(f, a, o) as unknown as FakeChild; if (f === 'C:\\app\\electron.exe') queueMicrotask(() => c.emit('error', Object.assign(new Error('x'), { code: 'EACCES' }))); return c as any; }) as any;
        await startLlama(ON1, w.deps);
        expect(lines(w)).toContain('watchdog spawn error EACCES');
        expect(llamaState()).toBe('ready');
    });
    it('N5: the watchdog source polls once a second, re-checks the image before taskkill, and exits when the server is gone', () => {
        expect(WATCHDOG_SRC).toContain('setInterval');
        expect(WATCHDOG_SRC).toContain(', 1000)');
        expect(WATCHDOG_SRC).toContain('taskkill');
        expect(WATCHDOG_SRC).toContain('tasklist');
        expect(WATCHDOG_SRC.indexOf('tasklist')).toBeLessThan(WATCHDOG_SRC.indexOf('taskkill'));   // the image check comes before the kill
        expect(() => new Function(WATCHDOG_SRC)).not.toThrow();   // it parses as a script
    });
    it('N5: the extracted image check accepts only llama-server.exe with THAT pid (pid reuse)', () => {
        const ok = '"llama-server.exe","4242","Console","1","9,000,000 K"\r\n';
        expect(watchdogImageCheck(ok, 4242)).toBe(true);
        expect(watchdogImageCheck(ok, 4243)).toBe(false);
        expect(watchdogImageCheck('"chrome.exe","4242","Console","1","100 K"\r\n', 4242)).toBe(false);
        expect(watchdogImageCheck('INFO: No tasks are running which match the specified criteria.\r\n', 4242)).toBe(false);
        expect(watchdogImageCheck('', 4242)).toBe(false);
        expect(watchdogImageCheck('"LLAMA-SERVER.EXE","4242","Console","1","1 K"', 4242)).toBe(true);
    });
});

describe('lifecycle: H1 startup cleanup vs a meeting start', () => {
    it('H1: a SLOW startup cleanup never kills the server the meeting just spawned, nor deletes its pid file; the start waits for it', async () => {
        const w = world({ pidFile: JSON.stringify({ pid: 777, exe: CFG.exe, port: 8092, electronPid: 5 }), alive: [777] });
        let release!: () => void;
        const gate = new Promise<void>((r) => { release = r; });
        let gated = false;
        const inner = w.deps.run;
        w.deps.run = async (file: string, args: string[], ms: number) => {
            if (file === 'netstat') { await inner(file, args, ms); return w.spawns.some((s) => s.file === CFG.exe) ? NETSTAT_OURS(4242) : NETSTAT_NONE; }
            if (file === 'powershell') {
                const pid = Number(/ProcessId=(\d+)/.exec(args[2])![1]);
                if (!gated) { gated = true; await gate; }   // the app-start cleanup's lookup of the stale pid: slow (a cold PowerShell)
                return SERVER_CMD;
            }
            return inner(file, args, ms);
        };
        const c = llamaStartupCleanup(ON1, w.deps);
        const p = startLlama(ON1, w.deps);
        for (let i = 0; i < 20; i++) await Promise.resolve();
        expect(w.spawns.filter((s) => s.file === CFG.exe)).toHaveLength(0);   // the start is waiting for the cleanup
        release();
        await Promise.all([c, p]);
        expect(w.killed).toEqual([777]);   // never the new pid 4242
        expect(llamaState()).toBe('ready');
        expect(JSON.parse(w.fileMap.get(CFG.pidFile)!).pid).toBe(4242);
    });
    it('H1: a cleanup that runs while a session is up never kills the session\'s pid (listener or pid file)', async () => {
        const w = world();
        await startLlama(ON1, w.deps);
        w.deps.run = (async (file: string) => file === 'netstat' ? NETSTAT_OURS(4242) : file === 'powershell' ? SERVER_CMD : '') as LlamaDeps['run'];
        const killed: string[][] = [];
        const run = w.deps.run;
        w.deps.run = async (file: string, args: string[], ms: number) => { if (file === 'taskkill') killed.push(args); return run(file, args, ms); };
        w.alive.add(4242);
        await llamaStartupCleanup(ON1, w.deps);
        expect(killed).toEqual([]);
        expect(JSON.parse(w.fileMap.get(CFG.pidFile)!).pid).toBe(4242);
    });
});

describe('lifecycle: M2 stop vs a quick new meeting', () => {
    it('M2: the state leaves ready AT ONCE on stop; a start during the stop waits for it and spawns a fresh server; the new pid file survives the old stop', async () => {
        const w = world();
        await startLlama(ON1, w.deps);
        const first = w.spawns.filter((s) => s.file === CFG.exe);
        expect(first).toHaveLength(1);
        const p = stopLlama(w.deps);
        expect(llamaState()).toBe('off');   // before any of the stop's awaits land
        await startLlama(ON1, w.deps);
        await p;
        expect(w.spawns.filter((s) => s.file === CFG.exe)).toHaveLength(2);
        expect(llamaState()).toBe('ready');
        expect(JSON.parse(w.fileMap.get(CFG.pidFile)!).pid).toBe(4243);
        expect(w.killed).toContain(4242);
        expect(w.killed).not.toContain(4243);
    });
});

describe('lifecycle: N1 N2 a stop or a second start during a start\'s waits', () => {
    const STALE = () => JSON.stringify({ pid: 777, exe: CFG.exe, port: 8092, electronPid: 5 });
    /** powershell lookups: the FIRST one waits for `release`; netstat names the new server once one was spawned. */
    function slowFirstLookup(w: World) {
        let release!: () => void;
        const gate = new Promise<void>((r) => { release = r; });
        let gated = false;
        const inner = w.deps.run;
        w.deps.run = async (file: string, args: string[], ms: number) => {
            if (file === 'netstat') { await inner(file, args, ms); return w.spawns.some((s) => s.file === CFG.exe) ? NETSTAT_OURS(4242) : NETSTAT_NONE; }
            if (file === 'powershell') { if (!gated) { gated = true; await gate; } return SERVER_CMD; }
            return inner(file, args, ms);
        };
        return release;
    }
    const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
    it('N1: a stop while the start waits for the startup cleanup wins: state off, nothing spawned', async () => {
        const w = world({ pidFile: STALE(), alive: [777] });
        const release = slowFirstLookup(w);
        const c = llamaStartupCleanup(ON1, w.deps);
        const p = startLlama(ON1, w.deps);
        await flush();
        await stopLlama(w.deps);
        expect(llamaState()).toBe('off');
        release();
        await Promise.all([c, p]);
        expect(w.spawns.filter((s) => s.file === CFG.exe)).toHaveLength(0);
        expect(llamaState()).toBe('off');
    });
    it('N1: killLlamaSync (quit) while the start waits for the startup cleanup cancels it: nothing spawns', async () => {
        const w = world({ pidFile: STALE(), alive: [777] });
        const release = slowFirstLookup(w);
        const c = llamaStartupCleanup(ON1, w.deps);
        const p = startLlama(ON1, w.deps);
        await flush();
        killLlamaSync(w.deps);
        release();
        await Promise.all([c, p]);
        expect(w.spawns.filter((s) => s.file === CFG.exe)).toHaveLength(0);
    });    it('N1: start B waits for stop A, then B is stopped too: B never spawns', async () => {
        const w = world();
        await startLlama(ON1, w.deps);
        const pa = stopLlama(w.deps);
        const pb = startLlama(ON1, w.deps);
        await stopLlama(w.deps);
        await Promise.all([pa, pb]);
        expect(w.spawns.filter((s) => s.file === CFG.exe)).toHaveLength(1);   // only A's
        expect(llamaState()).toBe('off');
    });
    it('N2: start A (slow stale lookup), stop A, start B: B waits for A to unwind; A never kills B\'s server; B ends ready', async () => {
        const w = world({ pidFile: STALE(), alive: [777] });
        const release = slowFirstLookup(w);
        const pa = startLlama(ON1, w.deps);
        await flush();
        await stopLlama(w.deps);
        const pb = startLlama(ON1, w.deps);
        await flush();
        expect(w.spawns.filter((s) => s.file === CFG.exe)).toHaveLength(0);   // B waits for A's run to end
        release();
        await Promise.all([pa, pb]);
        expect(w.killed).toEqual([777]);   // the stale one only, never B's 4242
        expect(w.spawns.filter((s) => s.file === CFG.exe)).toHaveLength(1);
        expect(llamaState()).toBe('ready');
        expect(JSON.parse(w.fileMap.get(CFG.pidFile)!).pid).toBe(4242);
    });
});
describe('lifecycle: L2 health request timeout', () => {
    it('L2: a /health request that hangs is abandoned after 2 s and polled again (the 240 s cap cannot be postponed by a hung socket)', async () => {
        vi.useFakeTimers();
        try {
            const w = world();
            const inner = w.deps.fetch;
            let n = 0;
            w.deps.fetch = ((url: string, init: RequestInit) => {
                if (String(url).endsWith('/health') && n++ === 0) {
                    return new Promise<Response>((_, rej) => init.signal?.addEventListener('abort', () => rej(new Error('aborted')), { once: true }));
                }
                return (inner as any)(url, init);
            }) as unknown as typeof fetch;
            const p = startLlama(ON1, w.deps);
            await vi.advanceTimersByTimeAsync(1999);
            expect(llamaState()).toBe('loading');
            await vi.advanceTimersByTimeAsync(1);
            await p;
            expect(llamaState()).toBe('ready');
        } finally { vi.useRealTimers(); }
    });
});

describe('lifecycle: M3 the watchdog kill decision', () => {
    const OUT = (img: string, pid: number) => `"${img}","${pid}","Console","1","9,000 K"\r\n`;
    it('watchdogDecision: server gone -> exit; parent alive -> wait; parent dead + image matches -> kill; parent dead + other image / empty / no output -> exit', () => {
        expect(watchdogDecision(false, false, OUT('llama-server.exe', 9), 9, 'llama-server.exe')).toBe('exit');
        expect(watchdogDecision(true, true, OUT('llama-server.exe', 9), 9, 'llama-server.exe')).toBe('wait');
        expect(watchdogDecision(true, false, OUT('llama-server.exe', 9), 9, 'llama-server.exe')).toBe('kill');
        expect(watchdogDecision(true, false, OUT('chrome.exe', 9), 9, 'llama-server.exe')).toBe('exit');
        expect(watchdogDecision(true, false, OUT('llama-server.exe', 8), 9, 'llama-server.exe')).toBe('exit');
        expect(watchdogDecision(true, false, '', 9, 'llama-server.exe')).toBe('exit');
    });
    it('watchdogImageCheck takes the image name (default llama-server.exe), case-insensitive', () => {
        expect(watchdogImageCheck(OUT('node.exe', 5), 5, 'node.exe')).toBe(true);
        expect(watchdogImageCheck(OUT('node.exe', 5), 5)).toBe(false);
    });
    // The REAL watchdog source, run under node: a harmless node process stands in for the server, a short-lived one for Electron.
    // The expected image name is injected through the third argv (the app passes none: llama-server.exe) because no llama-server.exe exists here.
    const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM'; } };
    const until = async (cond: () => boolean, ms: number) => { const t0 = Date.now(); while (!cond() && Date.now() - t0 < ms) await new Promise((r) => setTimeout(r, 100)); return cond(); };
    async function runWatchdog(image: string | undefined) {
        const keep = ['-e', 'setInterval(function () {}, 1000)'];
        const server = cp.spawn(process.execPath, keep, { stdio: 'ignore', windowsHide: true });
        const parent = cp.spawn(process.execPath, ['-e', 'setTimeout(function () {}, 1500)'], { stdio: 'ignore', windowsHide: true });
        const argv = ['-e', WATCHDOG_SRC, String(parent.pid), String(server.pid), ...(image ? [image] : [])];
        const wd = cp.spawn(process.execPath, argv, { stdio: 'ignore', windowsHide: true });
        const wdExited = new Promise<void>((r) => wd.on('exit', () => r()));
        try {
            await until(() => !alive(parent.pid!), 6000);
            await Promise.race([wdExited, new Promise((r) => setTimeout(r, 5000))]);
            return { serverAlive: alive(server.pid!) };
        } finally { for (const c of [server, parent, wd]) { try { c.kill(); } catch { /* gone */ } } }
    }
    it.skipIf(process.platform !== 'win32')('REAL: the parent pid dies and the image name matches -> the watchdog kills the server', async () => {
        expect((await runWatchdog('node.exe')).serverAlive).toBe(false);
    }, 30_000);
    it.skipIf(process.platform !== 'win32')('REAL: the parent pid dies but the image name does NOT match (a reused pid) -> the server is left alone', async () => {
        expect((await runWatchdog(undefined)).serverAlive).toBe(true);   // the default image is llama-server.exe; this process is node.exe
    }, 30_000);
});

describe('lifecycle: the crash handler (a READY server that exits by itself)', () => {
    const exes = (w: World) => w.spawns.filter((s) => s.file === CFG.exe);
    /** Registers a handler that records the state it was called in. */
    const register = () => { const calls: string[] = []; setLlamaCrashHandler(() => { calls.push(llamaState()); }); return calls; };

    it('S1: an exit while ready calls the handler once, with the state already down', async () => {
        const w = world();
        const calls = register();
        await startLlama(ON1, w.deps);
        exes(w)[0].child.emit('exit', 1, null);
        exes(w)[0].child.emit('exit', 1, null);
        expect(calls).toEqual(['down']);
    });
    it('S2: no call on an exit while loading', async () => {
        const w = world({ health: [503] });
        const calls = register();
        const sleep = w.deps.sleep;
        w.deps.sleep = async (ms, s) => { w.spawns[0].child.emit('exit', 1, null); await sleep(ms, s); };
        await startLlama(ON1, w.deps);
        expect(lines(w)).toContain('exited code=1');
        expect(calls).toEqual([]);
    });
    it('S2: no call on an exit while warming', async () => {
        const w = world();
        const calls = register();
        const inner = w.deps.fetch;
        w.deps.fetch = (async (url: string, init: RequestInit) => {
            if (url.includes('/v1/chat')) { expect(llamaState()).toBe('warming'); w.spawns[0].child.emit('exit', 1, null); }
            return (inner as any)(url, init);
        }) as unknown as typeof fetch;
        await startLlama(ON1, w.deps);
        expect(lines(w)).toContain('exited code=1');
        expect(calls).toEqual([]);
    });
    it('S2: no call on the exit that follows stopLlama or killLlamaSync, also when a newer server is already ready', async () => {
        for (const end of [async (w: World) => { await stopLlama(w.deps); }, async (w: World) => { killLlamaSync(w.deps); }]) {
            resetLlamaForTest();
            const w = world();
            const calls = register();
            await startLlama(ON1, w.deps);
            await end(w);
            await startLlama(ON1, w.deps);
            exes(w)[0].child.emit('exit', 1, null);   // the OLD child's exit lands late
            expect(calls).toEqual([]);
            expect(llamaState()).toBe('ready');
        }
    });
    it('S3: one shot: a second crash without a new registration calls nothing', async () => {
        const w = world();
        const calls = register();
        await startLlama(ON1, w.deps);
        exes(w)[0].child.emit('exit', 1, null);
        await startLlama(ON1, w.deps);
        expect(llamaState()).toBe('ready');
        exes(w)[1].child.emit('exit', 1, null);
        expect(llamaState()).toBe('down');
        expect(calls).toHaveLength(1);
    });
    it('S4: the crashed server log is renamed to .crash before the next start opens it', async () => {
        const w = world();
        await startLlama(ON1, w.deps);
        exes(w)[0].child.emit('exit', 1, null);
        await startLlama(ON1, w.deps);
        expect(w.logFileOps).toEqual([['open', CFG.logFile], ['rename', CFG.logFile, `${CFG.logFile}.crash`], ['open', CFG.logFile]]);
    });
    it('S4: a rename that fails does not stop the handler', async () => {
        const w = world();
        const calls = register();
        w.deps.fs.renameSync = () => { throw new Error('EPERM'); };
        await startLlama(ON1, w.deps);
        exes(w)[0].child.emit('exit', 1, null);
        expect(calls).toEqual(['down']);
    });
    it('S5: crash, the new start pending in its probe, stopLlama: state off and nothing spawned', async () => {
        const fit = { commitUsedMB: 20_000, commitLimitMB: 60_000, vramFreeMB: 20_000 };
        let release: (() => void) | undefined;
        let n = 0;
        const w = world({ resources: () => (n++ === 0 ? Promise.resolve(fit) : new Promise((ok) => { release = () => ok(fit); })) });
        let restarted: Promise<void> | undefined;
        setLlamaCrashHandler(() => { restarted = startLlama(ON1, w.deps); });
        await startLlama(ON1, w.deps);
        exes(w)[0].child.emit('exit', 1, null);
        await vi.waitFor(() => expect(release).toBeDefined());
        await stopLlama(w.deps);
        release!();
        await restarted;
        expect(llamaState()).toBe('off');
        expect(exes(w)).toHaveLength(1);
    });
    it('S6: after a crash, a stop or a quit kills nothing: Windows may have reused the dead pids; the pid file still goes', async () => {
        for (const end of [async (w: World) => { await stopLlama(w.deps); }, async (w: World) => { killLlamaSync(w.deps); }]) {
            resetLlamaForTest();
            const w = world();
            await startLlama(ON1, w.deps);
            exes(w)[0].child.emit('exit', 1, null);
            await end(w);
            expect([...w.runs, ...w.syncs].filter((r) => r.file === 'taskkill')).toEqual([]);
            expect(w.fileMap.has(CFG.pidFile)).toBe(false);
            expect(llamaState()).toBe('off');
        }
    });
    it('S5b: a quit during the restart load kills the new server', async () => {
        const w = world();
        await startLlama(ON1, w.deps);
        exes(w)[0].child.emit('exit', 1, null);
        const sleep = w.deps.sleep;
        w.deps.fetch = (async (url: string) => { if (url.endsWith('/health')) { if (exes(w).length === 2) killLlamaSync(w.deps); return new Response('{}', { status: 503 }); } return new Response('{}'); }) as unknown as typeof fetch;
        w.deps.sleep = sleep;
        await startLlama(ON1, w.deps);
        expect(exes(w)).toHaveLength(2);
        expect(w.syncs.filter((s) => s.file === 'taskkill').map((s) => s.args[1])).toContain(String(exes(w)[1].child.pid));
        expect(llamaState()).toBe('off');
    });
});

describe('freeze check: a READY server that is alive but never answers', () => {
    const exes = (w: World) => w.spawns.filter((s) => s.file === CFG.exe);
    const kills = (w: World) => w.runs.filter((r) => r.file === 'taskkill').map((r) => Number(r.args[1]));
    type Answer = number | 'fail' | 'hang';
    /** A meeting on a ready server; from then on /health answers as `answers` says (the last repeats). */
    async function ready(answers: Answer[] = ['fail'], opts: Parameters<typeof world>[0] = {}) {
        const w = world(opts);
        const crashes: Array<{ state: string; why: string }> = [];
        setLlamaCrashHandler(() => { crashes.push({ state: llamaState(), why: llamaWhy() }); });
        await startLlama(ON1, w.deps);
        const probes: Array<{ url: string; signal: AbortSignal; at: number }> = [];
        const start = w.fetches.length;
        let n = 0;
        const inner = w.deps.fetch;
        w.deps.fetch = (async (url: string, init: RequestInit) => {
            if (!String(url).endsWith('/health')) return (inner as any)(url, init);
            const signal = init.signal as AbortSignal;
            probes.push({ url: String(url), signal, at: w.t() });
            const a = answers[Math.min(n++, answers.length - 1)];
            if (a === 'fail') throw new Error('ECONNRESET');
            if (a === 'hang') return new Promise<Response>((_, rej) => signal.addEventListener('abort', () => rej(new Error('The operation was aborted')), { once: true }));
            return new Response('{}', { status: a });
        }) as unknown as typeof fetch;
        w.logs.length = 0;
        expect(w.fetches.length).toBe(start);
        return { w, crashes, probes };
    }
    const FROZEN = 'frozen (no health answer after missed first word)';

    it('constants: two tries, 1,500 ms each, 500 ms apart', () => {
        expect([FREEZE_HEALTH_TIMEOUT_MS, FREEZE_HEALTH_TRIES, FREEZE_HEALTH_GAP_MS]).toEqual([1500, 2, 500]);
    });
    it('both tries fail: our pid is killed once, state down, the frozen line is last, .crash kept, onCrash once', async () => {
        const { w, crashes, probes } = await ready();
        const t0 = w.t();
        await checkLlamaFrozen('missed first word', w.deps);
        expect(probes.map((p) => p.url)).toEqual(['http://127.0.0.1:8092/health', 'http://127.0.0.1:8092/health']);
        expect(probes[1].at - t0).toBe(500);
        expect(kills(w)).toEqual([4242]);
        expect(llamaState()).toBe('down');
        expect(llamaWhy()).toBe(FROZEN);
        expect(lines(w)).toEqual([FROZEN]);
        expect(w.logFileOps.at(-1)).toEqual(['rename', CFG.logFile, `${CFG.logFile}.crash`]);
        expect(crashes).toEqual([{ state: 'down', why: FROZEN }]);
    });
    it('the handler runs only after the kill has resolved', async () => {
        const { w, crashes } = await ready();
        let done!: () => void;
        const run = w.deps.run;
        w.deps.run = (f, a, t) => (f === 'taskkill' ? new Promise<string>((ok) => { done = () => ok(''); }) : run(f, a, t));
        const p = checkLlamaFrozen('missed first word', w.deps);
        await vi.waitFor(() => expect(done).toBeDefined());
        expect(crashes).toEqual([]);
        done();
        await p;
        expect(crashes).toHaveLength(1);
    });
    it('a hung request is cut at 1,500 ms per try (not at 1,499)', async () => {
        const { w, probes } = await ready(['hang']);
        vi.useFakeTimers();
        try {
            const p = checkLlamaFrozen('missed first word', w.deps);
            await vi.advanceTimersByTimeAsync(1499);
            expect(probes[0].signal.aborted).toBe(false);
            await vi.advanceTimersByTimeAsync(1);
            expect(probes[0].signal.aborted).toBe(true);
            await vi.advanceTimersByTimeAsync(1500);
            await p;
            expect(kills(w)).toEqual([4242]);
            expect(vi.getTimerCount()).toBe(0);
        } finally { vi.useRealTimers(); }
    });
    for (const status of [200, 503]) {
        it(`any HTTP answer (${status}) is alive: one log line, nothing else changes`, async () => {
            const { w, crashes, probes } = await ready([status]);
            await checkLlamaFrozen('missed first word', w.deps);
            expect(probes).toHaveLength(1);
            expect(lines(w)).toEqual(['health ok after missed first word']);
            expect(kills(w)).toEqual([]);
            expect(crashes).toEqual([]);
            expect(llamaState()).toBe('ready');
        });
    }
    it('one failed try then an answer: nothing is killed', async () => {
        const { w, crashes, probes } = await ready(['fail', 200]);
        await checkLlamaFrozen('silence mid-answer', w.deps);
        expect(probes).toHaveLength(2);
        expect(lines(w)).toEqual(['health ok after silence mid-answer']);
        expect(kills(w)).toEqual([]);
        expect(crashes).toEqual([]);
        expect(llamaState()).toBe('ready');
    });
    for (const [name, end] of [['stopLlama (meeting end)', (w: World) => stopLlama(w.deps)], ['killLlamaSync (quit)', async (w: World) => killLlamaSync(w.deps)]] as const) {
        for (const when of [1, 2]) {
            it(`${name} during try ${when}: the check kills nothing, logs no frozen line, calls no handler`, async () => {
                const { w, crashes } = await ready();
                let n = 0, ended: Promise<void> | undefined;
                w.deps.fetch = (async () => { if (++n === when) ended = end(w); throw new Error('ECONNRESET'); }) as unknown as typeof fetch;
                await checkLlamaFrozen('missed first word', w.deps);
                await ended;
                expect(n).toBe(when);
                expect(kills(w).filter((p) => p === 4242).length + w.syncs.filter((s) => s.args[1] === '4242').length).toBe(1);   // the stop's own kill only
                expect(lines(w).some((l) => l.startsWith('frozen'))).toBe(false);
                expect(crashes).toEqual([]);
                expect(llamaState()).toBe('off');
            });
        }
    }
    it('a stop during the gap between the tries ends the check at once: no second fetch', async () => {
        const { w, crashes, probes } = await ready();
        const sleep = w.deps.sleep;
        w.deps.sleep = async (ms, s) => { await stopLlama(w.deps); await sleep(ms, s); };
        await checkLlamaFrozen('missed first word', w.deps);
        expect(probes).toHaveLength(1);
        expect(crashes).toEqual([]);
    });
    it('the server exits during the gap between the tries: no second fetch', async () => {
        const { w, probes } = await ready();
        const sleep = w.deps.sleep;
        w.deps.sleep = async (ms, s) => { exes(w)[0].child.emit('exit', 1, null); await sleep(ms, s); };
        await checkLlamaFrozen('missed first word', w.deps);
        expect(probes).toHaveLength(1);
        expect(kills(w)).toEqual([]);
    });
    it('an answered request leaves no timer behind', async () => {
        const { w } = await ready([200]);
        vi.useFakeTimers();
        try {
            await checkLlamaFrozen('missed first word', w.deps);
            expect(vi.getTimerCount()).toBe(0);
        } finally { vi.useRealTimers(); }
    });
    it('a stop while the kill is in flight: no handler, no rename, the state stays off', async () => {
        const { w, crashes } = await ready();
        const run = w.deps.run;
        let first = true, ended: Promise<void> | undefined;
        w.deps.run = async (f, a, t) => { const r = await run(f, a, t); if (f === 'taskkill' && first) { first = false; ended = stopLlama(w.deps); } return r; };
        await checkLlamaFrozen('missed first word', w.deps);
        await ended;
        expect(crashes).toEqual([]);
        expect(w.logFileOps.filter((o) => o[0] === 'rename')).toEqual([]);
        expect(llamaState()).toBe('off');
    });
    it('the server exits by itself during the check: the crash path handles it once, the check kills nothing', async () => {
        const { w, crashes } = await ready();
        w.deps.fetch = (async () => { exes(w)[0].child.emit('exit', 1, null); throw new Error('ECONNRESET'); }) as unknown as typeof fetch;
        await checkLlamaFrozen('missed first word', w.deps);
        expect(crashes).toHaveLength(1);
        expect(kills(w)).toEqual([]);
        expect(lines(w)).toEqual(['exited code=1']);
    });
    it("the kill's own exit event calls no second handler and logs nothing; a later stop then kills no reused pid", async () => {
        const { w, crashes } = await ready();
        await checkLlamaFrozen('missed first word', w.deps);
        setLlamaCrashHandler(() => { crashes.push({ state: 'second', why: '' }); });
        exes(w)[0].child.emit('exit', 1, null);
        expect(crashes).toHaveLength(1);
        expect(llamaWhy()).toBe(FROZEN);
        await stopLlama(w.deps);
        expect(kills(w)).toEqual([4242]);
        expect(w.fileMap.has(CFG.pidFile)).toBe(false);
    });
    it('a kill that failed (no exit event): the meeting end tries the same pid again', async () => {
        const { w } = await ready();
        await checkLlamaFrozen('missed first word', w.deps);
        await stopLlama(w.deps);
        expect(kills(w).filter((p) => p === 4242)).toHaveLength(2);
    });
    it('a second freeze after the one restart: down, server killed, no restart', async () => {
        const w = world();
        let restarts = 0, restarted: Promise<void> | undefined;
        setLlamaCrashHandler(() => { restarts++; restarted = startLlama(ON1, w.deps); });
        await startLlama(ON1, w.deps);
        const inner = w.deps.fetch;
        let frozen = true;
        w.deps.fetch = (async (url: string, init: RequestInit) => { if (frozen && String(url).endsWith('/health')) throw new Error('ECONNRESET'); return (inner as any)(url, init); }) as unknown as typeof fetch;
        await checkLlamaFrozen('missed first word', w.deps);
        frozen = false;
        await restarted;
        expect(llamaState()).toBe('ready');
        frozen = true;
        await checkLlamaFrozen('missed first word', w.deps);
        expect(restarts).toBe(1);
        expect(exes(w)).toHaveLength(2);
        expect(llamaState()).toBe('down');
        expect(kills(w)).toContain(exes(w)[1].child.pid);
    });
    it('concurrent calls: one check, one kill, one handler', async () => {
        const { w, crashes, probes } = await ready();
        await Promise.all([checkLlamaFrozen('missed first word', w.deps), checkLlamaFrozen('silence mid-answer', w.deps), checkLlamaFrozen('missed first word', w.deps)]);
        expect(probes).toHaveLength(2);
        expect(kills(w)).toEqual([4242]);
        expect(crashes).toHaveLength(1);
    });
    it('a finished check does not block the next one', async () => {
        const { w, probes } = await ready([200]);
        await checkLlamaFrozen('missed first word', w.deps);
        await checkLlamaFrozen('missed first word', w.deps);
        expect(probes).toHaveLength(2);
    });
    it('not ready (off, loading, warming, after a stop): no fetch', async () => {
        const w = world();
        const seen: string[] = [];
        const inner = w.deps.fetch;
        w.deps.fetch = (async (url: string, init: RequestInit) => {
            if (String(url).includes('/v1/chat')) { const n = w.fetches.length; await checkLlamaFrozen('missed first word', w.deps); seen.push(`warming ${w.fetches.length - n}`); }
            else { const n = w.fetches.length; await checkLlamaFrozen('missed first word', w.deps); seen.push(`loading ${w.fetches.length - n}`); }
            return (inner as any)(url, init);
        }) as unknown as typeof fetch;
        await checkLlamaFrozen('missed first word', w.deps);
        expect(w.fetches).toHaveLength(0);
        await startLlama(ON1, w.deps);
        expect(seen).toEqual(['loading 0', 'warming 0']);
        await stopLlama(w.deps);
        const n = w.fetches.length;
        await checkLlamaFrozen('missed first word', w.deps);
        expect(w.fetches).toHaveLength(n);
    });
    it('never throws: a failing kill and a failing handler are swallowed', async () => {
        const { w } = await ready();
        setLlamaCrashHandler(() => { throw new Error('handler boom'); });
        w.deps.run = async () => { throw new Error('taskkill boom'); };
        await expect(checkLlamaFrozen('missed first word', w.deps)).resolves.toBeUndefined();
        expect(llamaState()).toBe('down');
    });
});

// 27 Dec 2026: the screenshot reader (mmproj) behind NATIVELY_QWEN_SCREENSHOT (default on). With it the server answers pictures.
describe('the screenshot reader', () => {
    const MMPROJ = j('natively-models', 'dl-1207gsq', 'mmproj-Qwen4-35B-A3B-BF16.gguf');
    const withReader = { files: [CFG.exe, CFG.model, MMPROJ] };
    const mem = (vramFreeMB: number) => async () => ({ commitUsedMB: 20_000, commitLimitMB: 60_000, vramFreeMB });
    const serverArgs = (w: World) => w.spawns.find((s) => s.file === CFG.exe)?.args;
    const TODAY = ['-m', CFG.model, '-ngl', '99', '-c', '16384', '-fa', 'on', '-b', '2048', '-ub', '1024', '-np', '1', '--cache-ram', '24576', '--jinja', '-lm', 'none', '--port', '8092'];
    const READER = ['-m', CFG.model, '-ngl', '99', '-c', '8192', '-fa', 'on', '-b', '2048', '-ub', '512', '-np', '1', '--cache-ram', '24576', '--jinja', '--mmproj', MMPROJ, '-lm', 'none', '--port', '8092'];

    it('the switch: unset, empty, "1" on; "0" off; anything else counts as on, with one warning', () => {
        expect([{}, { NATIVELY_QWEN_SCREENSHOT: '' }, { NATIVELY_QWEN_SCREENSHOT: '1' }].map(qwenScreenshotEnabled)).toEqual([true, true, true]);
        expect(qwenScreenshotEnabled({ NATIVELY_QWEN_SCREENSHOT: ' 0 ' })).toBe(false);
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        expect([qwenScreenshotEnabled({ NATIVELY_QWEN_SCREENSHOT: 'off' }), qwenScreenshotEnabled({ NATIVELY_QWEN_SCREENSHOT: 'off' })]).toEqual([true, true]);
        expect(warn.mock.calls.map((c) => c.join(' '))).toEqual(['[LLMHelper] NATIVELY_QWEN_SCREENSHOT="off" is not "1" or "0"; counted as on']);
        warn.mockRestore();
    });
    it('the constants: 8192 context, 15,200 MiB with the reader, 13,900 without', () => {
        expect([LLAMA_VISION_CTX, LLAMA_VRAM_READER_MB, LLAMA_VRAM_MB]).toEqual([8192, 15_200, 13_900]);
    });
    it('file present and 15,200 MiB free: -c 8192 -ub 512 --mmproj, and the ready server sees images', async () => {
        const w = world({ ...withReader, resources: mem(15_200) });
        expect(llamaSeesImages()).toBe(false);
        await startLlama(ON1, w.deps);
        expect(serverArgs(w)).toEqual(READER);
        expect(llamaSeesImages()).toBe(true);
        expect(lines(w)).toContain('screenshot reader on');
        await stopLlama(w.deps);
        expect(llamaSeesImages()).toBe(false);
    });
    it('15,199 MiB free: today\'s arguments, the server still starts, one skip line with the figures', async () => {
        const w = world({ ...withReader, resources: mem(15_199) });
        await startLlama(ON1, w.deps);
        expect(serverArgs(w)).toEqual(TODAY);
        expect(llamaState()).toBe('ready');
        expect(llamaSeesImages()).toBe(false);
        expect(lines(w).filter((l) => l.startsWith('screenshot reader'))).toEqual(['screenshot reader skipped reason=vram free 15,199 < 15,200 MiB']);
    });
    it('below 13,900 MiB: unavailable as today', async () => {
        const w = world({ ...withReader, resources: mem(13_899) });
        await startLlama(ON1, w.deps);
        expect(llamaState()).toBe('unavailable');
        expect(llamaWhy()).toBe('UNAVAILABLE vram free 13,899 < 13,900 MiB');
    });
    it('the file missing: today\'s arguments and one skip line', async () => {
        const w = world({ resources: mem(16_000) });
        await startLlama(ON1, w.deps);
        expect(serverArgs(w)).toEqual(TODAY);
        expect(llamaSeesImages()).toBe(false);
        expect(lines(w).filter((l) => l.startsWith('screenshot reader'))).toEqual(['screenshot reader skipped reason=missing reader file']);
    });
    it('switch "0": today\'s arguments and memory check, no line about the reader', async () => {
        const w = world({ ...withReader, resources: mem(14_000) });
        await startLlama({ ...ON1, NATIVELY_QWEN_SCREENSHOT: '0' }, w.deps);
        expect(serverArgs(w)).toEqual(TODAY);
        expect(llamaState()).toBe('ready');
        expect(llamaSeesImages()).toBe(false);
        expect(lines(w)).toHaveLength(3);
    });
    it('notes, mode files and CV too long for 8,192: today\'s arguments, one line with the size', async () => {
        for (const [chars, args] of [[LLAMA_READER_FIXED_CHARS, READER], [LLAMA_READER_FIXED_CHARS + 1, TODAY]] as const) {
            resetLlamaForTest();
            setLlamaFixedContext(() => chars);
            const w = world(withReader);
            await startLlama(ON1, w.deps);
            expect(serverArgs(w)).toEqual(args);
            await stopLlama(w.deps);
            if (args === TODAY) expect(lines(w)).toContain('screenshot reader skipped reason=fixed context 9,601 chars > 9,600 (a spoken prompt could pass 8,192 tokens)');
        }
        setLlamaFixedContext(() => { throw new Error('boom'); });
        const w = world(withReader);
        await startLlama(ON1, w.deps);
        expect(serverArgs(w)).toEqual(TODAY);   // a size that cannot be read is not "small"
        setLlamaFixedContext(() => 0);
    });
    it('a spoken prompt the server refuses as too long calls the handler, once, and only for a server with the reader', async () => {
        const cb = vi.fn();
        const w = world(withReader);
        await startLlama(ON1, w.deps);
        setLlamaTooLongHandler(cb);
        noteLlamaPromptTooLong(); noteLlamaPromptTooLong();
        expect(cb).toHaveBeenCalledTimes(1);
        await stopLlama(w.deps);
        const plain = world();
        await startLlama(ON1, plain.deps);
        setLlamaTooLongHandler(cb);
        noteLlamaPromptTooLong();
        expect(cb).toHaveBeenCalledTimes(1);
    });
    it('the wait for memory: returns when both checks pass, gives up at 12 s, ends on cancel', async () => {
        const w = world({ resources: (() => { let n = 0; return async () => ({ commitUsedMB: 20_000, commitLimitMB: 60_000, vramFreeMB: n++ < 3 ? 13_899 : 13_900 }); })() });
        await waitForLlamaMemory(() => false, w.deps);
        expect(w.t()).toBe(4_000);
        const never = world({ resources: async () => ({ commitUsedMB: 20_000, commitLimitMB: 60_000, vramFreeMB: 9_000 }) });
        await waitForLlamaMemory(() => false, never.deps);
        expect(never.t()).toBe(LLAMA_MEMORY_WAIT_MS);
        const probeFails = world({ resources: async () => { throw new Error('no nvidia-smi'); } });
        await waitForLlamaMemory(() => false, probeFails.deps);
        expect(probeFails.t()).toBe(12_000);
        const gone = world();
        await waitForLlamaMemory(() => true, gone.deps);
        expect(gone.t()).toBe(0);
    });

    // the server fails only while it was started with the reader: 'warm' = its first request fails, 'exit' = it dies loading, 'hang' = never healthy
    function failing(how: 'warm' | 'exit' | 'hang', o: { always?: boolean; vram?: number[] } = {}) {
        let probe = 0;
        const vram = o.vram ?? [16_000];
        const w = world({ ...withReader, resources: async () => ({ commitUsedMB: 20_000, commitLimitMB: 60_000, vramFreeMB: vram[Math.min(probe++, vram.length - 1)] }) });
        const real = w.deps.fetch, spawn = w.deps.spawn;
        const bad = () => o.always || [...w.spawns].reverse().find((s) => s.file === CFG.exe)!.args.includes('--mmproj');
        w.deps.fetch = (async (url: string, init: RequestInit) => {
            if (bad() && how === 'hang') return new Response('{}', { status: 503 });
            if (bad() && how === 'warm' && url.includes('/v1/chat')) return new Response('boom', { status: 500 });
            return real(url, init);
        }) as typeof fetch;
        if (how === 'exit') w.deps.spawn = (file, args, opts) => { const c = spawn(file, args, opts) as any; if (file === CFG.exe && bad()) queueMicrotask(() => c.emit('exit', 1)); return c; };
        return w;
    }
    const servers = (w: World) => w.spawns.filter((s) => s.file === CFG.exe).map((s) => s.args);
    for (const how of ['warm', 'exit', 'hang'] as const) {
        it(`a load that fails with the reader (${how}) is started once more without it, with one line`, async () => {
            const w = failing(how);
            await startLlama(ON1, w.deps);
            expect(servers(w)).toEqual([READER, TODAY]);
            expect(llamaState()).toBe('ready');
            expect(llamaSeesImages()).toBe(false);
            expect(lines(w).filter((l) => l.startsWith('screenshot reader'))).toEqual([expect.stringMatching(/^screenshot reader dropped: the load failed \(.+\); starting once more without it$/)]);
        });
    }
    it('the second start makes today\'s memory check after the dead server\'s memory is back', async () => {
        const w = failing('warm', { vram: [16_000, 13_899] });
        const before = w.t();
        await startLlama(ON1, w.deps);
        expect(w.t() - before).toBeGreaterThanOrEqual(LLAMA_READER_RETRY_MS);
        expect(servers(w)).toEqual([READER]);
        expect(llamaState()).toBe('unavailable');
        expect(llamaWhy()).toBe('UNAVAILABLE vram free 13,899 < 13,900 MiB');
    });
    it('the second start fails too: down as today, two starts only', async () => {
        const w = failing('warm', { always: true });
        await startLlama(ON1, w.deps);
        expect(servers(w)).toEqual([READER, TODAY]);
        expect(llamaState()).toBe('down');
    });
    it('a meeting that ends during the wait starts nothing more', async () => {
        const w = failing('warm');
        const sleep = w.deps.sleep;
        w.deps.sleep = async (ms, signal) => { if (ms === LLAMA_READER_RETRY_MS) void stopLlama(w.deps); return sleep(ms, signal); };
        await startLlama(ON1, w.deps);
        expect(servers(w)).toEqual([READER]);
        expect(llamaState()).toBe('off');
    });

    it('the startup line shows the arguments the switch and the file give; a bad switch does not refuse the start', () => {
        const line = (env: NodeJS.ProcessEnv, exists: (p: string) => boolean) => describeLocalLlamaAtStartup(env, exists, HOME)[0];
        expect(line({}, () => true)).toContain(`args=${READER.join(' ')}`);
        expect(line({}, (p) => p !== MMPROJ)).toContain(`args=${TODAY.join(' ')}`);
        expect(line({ NATIVELY_QWEN_SCREENSHOT: '0' }, () => true)).toContain(`args=${TODAY.join(' ')}`);
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        expect(line({ NATIVELY_QWEN_SCREENSHOT: 'x' }, () => true)).toContain(`args=${READER.join(' ')}`);
        warn.mockRestore();
    });
});
