// Unit tests must never reach the Anthropic API whatever the shell exports: the haiku shadow fires on
// NATIVELY_HAIKU_SHADOW=1 + a Claude key. Tests that need either set it themselves (LLMHelper.haikuShadow.test.ts).
delete process.env.NATIVELY_HAIKU_SHADOW;
delete process.env.CLAUDE_API_KEY;

// The local-Qwen fallback is ON when NATIVELY_QWEN_FALLBACK is unset, and a dev machine may have Ollama running: start every test file
// with it explicitly OFF. A test that needs it on sets '1'; one that tests the default deletes the variable inside the test.
process.env.NATIVELY_QWEN_FALLBACK = '0';
// The early read is OFF by default and a dev shell may export it: tests that exercise it set it themselves (qwenEarlyRead.hedge.test.ts).
delete process.env.NATIVELY_QWEN_EARLY_READ;
// Backstop: a test that reaches Ollama's port with the REAL fetch (nothing stubbed it) fails loudly. vi.stubGlobal('fetch', ...) replaces
// this wrapper, so tests that stub fetch are unaffected.
const realFetch = globalThis.fetch;
if (realFetch) {
    globalThis.fetch = ((input: any, init?: any) => {
        const url = typeof input === 'string' ? input : input?.url ?? String(input);
        if (/(127\.0\.0\.1|localhost|\[::1\]):11434/.test(url)) throw new Error(`test reached Ollama (${url}) with the real fetch: stub fetch`);
        return realFetch(input, init);
    }) as typeof fetch;
}
