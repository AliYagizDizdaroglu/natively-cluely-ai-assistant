// Health probe before the 11-21 smoke/flight: N sequential short requests per model, prints HTTP status + latency only (never the key, never text).
// node gemini-health.mjs [n=3]
import fs from 'node:fs';
const env = fs.readFileSync('C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.env', 'utf8');
const key = /^GEMINI_API_KEY=(.*)$/m.exec(env)?.[1]?.trim().replace(/^["']|["']$/g, '');
if (!key) { console.log('no GEMINI_API_KEY line'); process.exit(2); }
const n = Number(process.argv[2] || 3);
const models = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];
let bad = 0;
for (const m of models) for (let i = 0; i < n; i++) {
  const t = Date.now();
  let status = 'ERR', st = '';
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'In two sentences, what is a hash map?' }] }], generationConfig: { maxOutputTokens: 80 } }) });
    const j = await r.json().catch(() => ({}));
    status = r.status; st = j.error?.status ?? '';
  } catch (e) { st = e.name; }
  if (status !== 200) bad++;
  console.log(`${new Date().toISOString()} ${m} #${i + 1}: HTTP ${status} ${st} ${Date.now() - t} ms`);
}
console.log(`non-200: ${bad} of ${n * models.length}`);
