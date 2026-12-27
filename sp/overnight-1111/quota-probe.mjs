// One minimal request per model; prints HTTP status and, on 429, only the quota ids/limits Google names (never the key).
// node quota-probe.mjs [model...]   (key read in-process from MAIN/.env)
import fs from 'node:fs';
const env = fs.readFileSync('C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.env', 'utf8');
const key = /^GEMINI_API_KEY=(.*)$/m.exec(env)?.[1]?.trim().replace(/^["']|["']$/g, '');
if (!key) { console.log('no GEMINI_API_KEY line'); process.exit(2); }
const models = process.argv.slice(2).length ? process.argv.slice(2) : ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];
for (const m of models) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Say OK.' }] }], generationConfig: { maxOutputTokens: 4 } }) });
    const j = await r.json().catch(() => ({}));
    const q = (j.error?.details ?? []).flatMap((d) => d.violations ?? []).map((v) => `${v.quotaId ?? '?'} limit=${v.quotaValue ?? '?'}`);
    const retry = (j.error?.details ?? []).find((d) => d.retryDelay)?.retryDelay;
    console.log(`${m}: HTTP ${r.status}${j.error ? ` ${j.error.status}` : ''}${q.length ? ` | ${q.join('; ')}` : ''}${retry ? ` | retryDelay ${retry}` : ''}`);
}
