// A frozen llama-server through the meeting scope: qwenMeetingStart registers the restart, the freeze check kills and hands over, the
// ONE restart runs. The real llamaServer lifecycle with fake spawn/fetch: nothing is started, no port is touched.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { EventEmitter } from 'events';

const fake = vi.hoisted(() => ({ deps: {} as any }));
vi.mock('./llamaServer', async (orig) => {
    const real = await orig<typeof import('./llamaServer')>();
    return {
        ...real,
        startLlama: (env: NodeJS.ProcessEnv) => real.startLlama(env, fake.deps),
        stopLlama: () => real.stopLlama(fake.deps),
        meetingResourcesLine: async () => 'resources (fake)',
        // the leg calls it without deps: the real check must never get the real taskkill here
        checkLlamaFrozen: (reason: string, deps?: any) => real.checkLlamaFrozen(reason, deps ?? fake.deps),
    };
});

import { checkLlamaFrozen, startLlama, setLlamaCrashHandler, llamaState, resetLlamaForTest } from './llamaServer';
import { llamaChatStream } from './llamaLocal';
import { QwenDeadlineError } from './qwenLocal';
import { qwenMeetingStart, qwenMeetingEnd, backupBackend, setBackupForTest } from './qwenFallback';
import { LLAMA_MEMORY_WAIT_MS } from './llamaServer';
import { captureConsole } from './hedgeTestKit';

const ENV = { NATIVELY_QWEN_FALLBACK: '1', NATIVELY_LOCAL_LLAMA: '1' } as NodeJS.ProcessEnv;
let spawned: number[], killed: number[], frozen: boolean;
let children: EventEmitter[];
let cons: ReturnType<typeof captureConsole>;

beforeEach(() => {
    vi.useFakeTimers();
    resetLlamaForTest(); setBackupForTest('llama');
    spawned = []; killed = []; frozen = false; children = [];
    let pid = 100;
    fake.deps = {
        platform: 'win32', home: 'C:\\Users\\tester', electronPid: 1, execPath: 'electron.exe',
        log: (m: string) => console.log(`[LLMHelper] local llama: ${m}`),
        isAlive: () => false,
        fs: {
            existsSync: (p: string) => !p.endsWith('.pid'), readFileSync: () => { throw new Error('ENOENT'); }, writeFileSync: (): void => undefined,
            unlinkSync: (): void => undefined, mkdirSync: (): void => undefined, openSync: () => 7, closeSync: (): void => undefined, renameSync: (): void => undefined,
        },
        spawn: (file: string) => {
            const child = Object.assign(new EventEmitter(), { pid: file === 'electron.exe' ? 999 : pid++, unref: (): void => undefined });
            if (file !== 'electron.exe') { spawned.push(child.pid); children.push(child); frozen = false; }   // a new process answers again
            return child;
        },
        run: async (file: string, args: string[]) => { if (file === 'taskkill') killed.push(Number(args[1])); return ''; },
        resources: async () => ({ commitUsedMB: 20_000, commitLimitMB: 60_000, vramFreeMB: 20_000 }),
        fetch: async () => { if (frozen) throw new Error('ECONNRESET'); return new Response('{"choices":[]}', { status: 200 }); },
    };
    cons = captureConsole();
});
afterEach(async () => { await qwenMeetingEnd(ENV); cons.restore(); vi.useRealTimers(); });

const backupLines = () => cons.lines.filter((l) => /local backup: /.test(l));

describe('meeting scope: a frozen server', () => {
    it('frozen -> killed -> restarted once after the delay -> `restarted after frozen`', async () => {
        await qwenMeetingStart(ENV);
        expect(llamaState()).toBe('ready');
        frozen = true;
        const check = checkLlamaFrozen('missed first word', fake.deps);
        await vi.advanceTimersByTimeAsync(500);
        await check;
        expect(killed).toEqual([100]);
        await vi.advanceTimersByTimeAsync(LLAMA_MEMORY_WAIT_MS);
        expect(llamaState()).toBe('ready');
        expect(backupBackend(ENV)).toBe('llama');
        expect(spawned).toEqual([100, 101]);
        expect(backupLines().at(-1)).toBe('[LLMHelper] local backup: llama (restarted after frozen (no health answer after missed first word))');
    });
    it('the meeting ends before the delay is over: no restart', async () => {
        await qwenMeetingStart(ENV);
        frozen = true;
        const check = checkLlamaFrozen('missed first word', fake.deps);
        await vi.advanceTimersByTimeAsync(500);
        await check;
        await qwenMeetingEnd(ENV);
        await vi.advanceTimersByTimeAsync(LLAMA_MEMORY_WAIT_MS);
        expect(spawned).toEqual([100]);
        expect(llamaState()).toBe('off');
    });
});

describe('the one restart is used up', () => {
    const NONE = (why: string) => `[LLMHelper] local backup: NONE (llama ${why}; the one restart is used)`;
    const FROZEN = 'frozen (no health answer after missed first word)';
    const freeze = async () => { frozen = true; const c = checkLlamaFrozen('missed first word', fake.deps); await vi.advanceTimersByTimeAsync(500); await c; };
    async function restarted() {
        await qwenMeetingStart(ENV);
        await freeze();
        await vi.advanceTimersByTimeAsync(LLAMA_MEMORY_WAIT_MS);
        expect(llamaState()).toBe('ready');
        cons.lines.length = 0;
    }
    it('a second freeze: one NONE line with the reason, no restart', async () => {
        await restarted();
        await freeze();
        await vi.advanceTimersByTimeAsync(LLAMA_MEMORY_WAIT_MS);
        expect(backupLines()).toEqual([NONE(FROZEN)]);
        expect(spawned).toEqual([100, 101]);
    });
    it('a crash after the restart: the same line', async () => {
        await restarted();
        children[1].emit('exit', 1, null);
        await vi.advanceTimersByTimeAsync(LLAMA_MEMORY_WAIT_MS);
        expect(backupLines()).toEqual([NONE('exited code=1')]);
        expect(spawned).toEqual([100, 101]);
    });
});

describe('the real leg joined to the real check', () => {
    it('a frozen server: deadline -> check -> one kill, state down, the handler once', async () => {
        let crashes = 0;
        setLlamaCrashHandler(() => { crashes++; });
        await startLlama(ENV);
        frozen = true;
        const hang = ((_u: string, init: RequestInit) => new Promise<Response>((_, rej) => init.signal!.addEventListener('abort', () => rej(new Error('aborted')), { once: true }))) as unknown as typeof fetch;
        const settled = llamaChatStream({ systemInstruction: 'SYS', userMessage: 'USER', fetchImpl: hang }).next().then((): unknown => null, (e: unknown): unknown => e);
        await vi.advanceTimersByTimeAsync(8333);
        expect(await settled).toBeInstanceOf(QwenDeadlineError);
        await vi.advanceTimersByTimeAsync(500);
        expect(killed).toEqual([100]);
        expect(llamaState()).toBe('down');
        expect(crashes).toBe(1);
    });
});
