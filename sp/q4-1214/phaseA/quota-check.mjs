// One tiny request per model; prints HTTP status and the error's status/quota ids only (never the key, never text).
const KEY = process.env.GEMINI_API_KEY;
if (!KEY) { console.error('REFUSED: no GEMINI_API_KEY (run through run-with-main-env.mjs)'); process.exit(2); }
for (const model of ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': KEY },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Say OK.' }] }], generationConfig: { maxOutputTokens: 4 } }) });
    const j = await r.json().catch(() => ({}));
    const v = (j.error?.details ?? []).flatMap((d) => d.violations ?? []).map((x) => `${x.quotaId ?? ''}${x.quotaValue ? '=' + x.quotaValue : ''}`);
    const retry = (j.error?.details ?? []).find((d) => d.retryDelay)?.retryDelay;
    console.log(`${model} HTTP ${r.status} ${j.error?.status ?? 'ok'} ${v.join(',')} ${retry ? 'retry ' + retry : ''}`);
}
