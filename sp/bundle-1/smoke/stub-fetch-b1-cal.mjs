// stub-fetch-b1-cal.mjs: calibration preload for guard-b1.mjs children (after the no-network preload, which it replaces fetch on top of). Calibration only: never loaded by a launcher.
// Active only when HAIKU_STUB_LOG is set: globalThis.fetch then answers HTTP HAIKU_STUB_STATUS (default 200) WITHOUT leaving the machine, and appends one JSON line describing the request
// it was given. The key is never written: only whether the x-api-key header is present and whether it equals HAIKU_STUB_EXPECT_KEY (a fake value the cal made up).
import fs from 'node:fs';

if (process.env.HAIKU_STUB_LOG) {
    globalThis.fetch = async (url, init = {}) => {
        const h = init.headers ?? {};
        let body = {};
        try { body = JSON.parse(init.body ?? '{}'); } catch { /* recorded as empty */ }
        const status = Number(process.env.HAIKU_STUB_STATUS ?? 200);
        fs.appendFileSync(process.env.HAIKU_STUB_LOG, JSON.stringify({
            url: String(url), method: init.method, model: body.model, max_tokens: body.max_tokens, prompt_words: String(body.messages?.[0]?.content ?? '').trim().split(/\s+/).length,
            has_key: typeof h['x-api-key'] === 'string' && h['x-api-key'].length > 0, key_is_expected: h['x-api-key'] === process.env.HAIKU_STUB_EXPECT_KEY,
            version: h['anthropic-version'], has_signal: !!init.signal, status,
        }) + '\n');
        return { status, text: async () => '' };
    };
}
