// N1 (2026-10-22 09:50): one tiny call each to the two answer models before the r3 flight. Key via --env-file, header only, never printed.
const KEY = process.env.GEMINI_API_KEY;
if (!KEY) { console.error('GEMINI_API_KEY is not set (run with --env-file)'); process.exit(2); }
for (const [model, level] of [['gemini-3.1-flash-lite', 'low'], ['gemini-3.5-flash-lite', 'high']]) {
  const t0 = performance.now();
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': KEY },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'In one sentence: what is a Docker image?' }] }], generationConfig: { temperature: 0.4, thinkingConfig: { thinkingLevel: level } } }) });
    const j = await r.json(), ms = Math.round(performance.now() - t0);
    const words = (j.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('').split(/\s+/).filter(Boolean).length;
    console.log(`${model} ${level}: HTTP ${r.status} ${r.ok ? `${ms} ms, ${words} words` : (j?.error?.status ?? '')}`);
  } catch (e) { console.log(`${model}: network error ${e.message}`); }
}
