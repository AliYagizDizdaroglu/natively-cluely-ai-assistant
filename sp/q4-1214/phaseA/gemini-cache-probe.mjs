// q4-1214 Phase A extra (lab, throwaway): does Gemini's automatic (implicit) cache already hit our prompts?
// Run through the key wrapper: node ../../q4-1210/launch/run-with-main-env.mjs gemini-cache-probe.mjs
// 3 requests per model (prompt A, A again, then the next captured prompt B): 6 requests of the free daily quota.
// Prints token counts only (usageMetadata), never prompt or answer text, never the key.
import fs from 'fs';
const RUN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-llama/electron/test/golden/interview60.runs/2026-12-13T13-59-30-f3-drill';
const OUT = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/q4-1214/phaseA/out';
const KEY = process.env.GEMINI_API_KEY;
if (!KEY) { console.error('REFUSED: GEMINI_API_KEY not in the environment (run through run-with-main-env.mjs)'); process.exit(2); }
const P = JSON.parse(fs.readFileSync(`${RUN}/interview60.prompts.json`, 'utf8'));
const ids = Object.keys(P).filter((k) => typeof P[k]?.system === 'string' && typeof P[k]?.user === 'string');
// A and B must share the system part, so a prefix hit is possible.
let A, B; for (let i = 1; i < ids.length; i++) if (P[ids[i - 1]].system === P[ids[i]].system) { A = ids[i - 1]; B = ids[i]; break; }
if (!A) { console.error('REFUSED: no consecutive pair with the same system part'); process.exit(2); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(model, id) {
    const t0 = Date.now();
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': KEY },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: P[id].system }] }, contents: [{ role: 'user', parts: [{ text: P[id].user }] }],
            generationConfig: { maxOutputTokens: 8 } }) });
    const j = await r.json().catch(() => ({}));
    const u = j.usageMetadata ?? {};
    return { model, id, http: r.status, ms: Date.now() - t0, promptTokens: u.promptTokenCount ?? null, cachedTokens: u.cachedContentTokenCount ?? 0 };
}
const rows = [];
for (const model of ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']) {
    for (const id of [A, A, B]) { const x = await call(model, id); rows.push(x); console.log(`${model} ${id} HTTP ${x.http} ${x.ms} ms | prompt ${x.promptTokens} | cached ${x.cachedTokens}`); await sleep(2000); }
}
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(`${OUT}/gemini-cache.json`, JSON.stringify(rows, null, 2));
