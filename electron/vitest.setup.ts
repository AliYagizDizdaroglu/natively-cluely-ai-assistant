import { vi } from 'vitest';
// Unit tests must never reach the Anthropic API whatever the shell exports: the haiku shadow fires on
// NATIVELY_HAIKU_SHADOW=1 + a Claude key. Tests that need either set it themselves (LLMHelper.haikuShadow.test.ts).
delete process.env.NATIVELY_HAIKU_SHADOW;
delete process.env.CLAUDE_API_KEY;

// The local-Qwen fallback is ON when NATIVELY_QWEN_FALLBACK is unset, and a dev machine may have Ollama running: start every test file
// with it explicitly OFF. A test that needs it on sets '1'; one that tests the default deletes the variable inside the test.
process.env.NATIVELY_QWEN_FALLBACK = '0';
// q4-1210: the answer guard (default ON in the app) and the llama-server backup are both pinned OFF, so every existing suite runs with
// both off (hedgeBaseline stays byte-identical); a new test that needs one opts in by setting it. q4-default: the llama flag is ON when
// unset, so it is pinned to '0' (a deleted variable would now mean ON); a test of the default deletes the variable inside the test.
process.env.NATIVELY_ANSWER_GUARD = '0';
process.env.NATIVELY_LOCAL_LLAMA = '0';
// q4-default C9 / REVIEW-r1 N1: a PARTIAL child_process guard. Only the binaries that would touch the real llama-server, the real pid
// file's process, or the machine's memory probes throw (llama-server, taskkill, netstat, nvidia-smi, powershell); every other spawn
// (the watchdog tests' node, the export scripts' spawnSync) passes through to the real one. Both the bare and the node: id are mocked.
// (A function declaration: vi.mock is hoisted above every const of this file.)
async function guardedChildProcess(orig: () => Promise<typeof import('child_process')>) {
    const GUARDED = new Set(['llama-server', 'taskkill', 'netstat', 'nvidia-smi', 'powershell']);
    const real = await orig();
    const check = (file: unknown) => {
        const base = String(file).split(/[\\/]/).pop()!.toLowerCase().replace(/\.(exe|cmd|bat)$/, '');
        if (GUARDED.has(base)) throw new Error(`child_process guard: a unit test tried to run ${String(file)} (llama-server, taskkill, netstat, nvidia-smi and powershell are refused in unit tests); inject a fake runner`);
    };
    const wrap = <K extends 'spawn' | 'spawnSync' | 'execFile' | 'execFileSync'>(k: K) =>
        ((file: unknown, ...rest: unknown[]) => { check(file); return (real[k] as (...a: unknown[]) => unknown)(file, ...rest); }) as unknown as (typeof real)[K];
    const guarded = { spawn: wrap('spawn'), spawnSync: wrap('spawnSync'), execFile: wrap('execFile'), execFileSync: wrap('execFileSync') };
    return { ...real, ...guarded, default: { ...real, ...guarded } };
}
vi.mock('child_process', guardedChildProcess);
vi.mock('node:child_process', guardedChildProcess);
// Backstop: a test that reaches Ollama's port (11434) or the llama-server ports (8091 lab, 8092 app) with the REAL fetch (nothing stubbed
// it) fails loudly. vi.stubGlobal('fetch', ...) replaces this wrapper, so tests that stub fetch are unaffected.
const realFetch = globalThis.fetch;
if (realFetch) {
    globalThis.fetch = ((input: any, init?: any) => {
        const url = typeof input === 'string' ? input : input?.url ?? String(input);
        if (/(127\.0\.0\.1|localhost|\[::1\]):(11434|8091|8092)\b/.test(url)) throw new Error(`test reached a local model server (${url}) with the real fetch: stub fetch`);
        return realFetch(input, init);
    }) as typeof fetch;
}
