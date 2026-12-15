// Unit tests must never reach the Anthropic API whatever the shell exports: the haiku shadow fires on
// NATIVELY_HAIKU_SHADOW=1 + a Claude key. Tests that need either set it themselves (LLMHelper.haikuShadow.test.ts).
delete process.env.NATIVELY_HAIKU_SHADOW;
delete process.env.CLAUDE_API_KEY;

// The local-Qwen fallback is ON when NATIVELY_QWEN_FALLBACK is unset, and a dev machine may have Ollama running: start every test file
// with it explicitly OFF. A test that needs it on sets '1'; one that tests the default deletes the variable inside the test.
process.env.NATIVELY_QWEN_FALLBACK = '0';
// q4-1210: the answer guard (default ON in the app) and the llama-server backup (default OFF) are both pinned OFF, so every existing
// suite runs with both off (hedgeBaseline stays byte-identical); a new test that needs one opts in by setting it.
process.env.NATIVELY_ANSWER_GUARD = '0';
delete process.env.NATIVELY_LOCAL_LLAMA;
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
