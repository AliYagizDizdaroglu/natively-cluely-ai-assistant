// L38H hard path (PREREGISTER-l38h.md): the 10 hard ids on gemini-3.8-flash (default thinking) and gemini-3.5-flash-lite
// HIGH, s50m's captured prompt, back to back, order alternating; ONE try per call. Also --extra <id> <question> for a
// simple item Live marked hard (3.8 Flash only). Writes runs/hard.json after every call; never retries.
//   node hard.mjs --dry | node hard.mjs | node hard.mjs --extra X6 "question text"
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const IDS = ['S1Q02', 'S1Q02F', 'S1Q04', 'S1Q04F', 'S1Q05', 'S1Q05F', 'S1Q07', 'S1Q07F', 'S2Q02', 'S2Q02F'];
const P = JSON.parse(fs.readFileSync(`${MAIN}/electron/test/golden/interview60.runs/2026-09-22T08-22-50-s50m/interview60.prompts.json`, 'utf8'));
for (const id of IDS) if (!P[id]?.system || !P[id]?.user) { console.log(`REFUSED: ${id} has no captured prompt`); process.exit(2); }
const MODELS = { flash37: { model: 'gemini-3.7-flash', config: { temperature: 0.4, maxOutputTokens: 65536 } }, flash:{ model: 'gemini-3.8-flash', config: { temperature: 0.4, maxOutputTokens: 65536 } }, lite: { model: 'gemini-3.5-flash-lite', config: { temperature: 0.4, maxOutputTokens: 65536, thinkingConfig: { thinkingLevel: 'HIGH' } } } };
const OUT = path.join(HERE, 'runs', 'hard.json');
const extraAt = process.argv.indexOf('--extra');
if (process.argv.includes('--dry')) { IDS.forEach((id, i) => console.log(`${id} ${i % 2 === 0 ? 'flash,lite' : 'lite,flash'} system ${P[id].system.length} user ${P[id].user.length}`)); process.exit(0); }
const require = createRequire(path.join(MAIN, 'package.json'));
const { filterVerbalLines, stripSuggestionBlock, stripSpokenNotation, filterCodeFences } = require(path.join(MAIN, 'dist-electron/electron/llm/verbalStreamFilter.js'));
const KEY = fs.readFileSync(path.join(MAIN, '.env'), 'utf8').match(/^GEMINI_API_KEY=(.+)$/m)?.[1]?.trim();
if (!KEY) { console.log('REFUSED: no GEMINI_API_KEY'); process.exit(2); }
const words = (s) => (s.trim().match(/\S+/g) || []).length;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function ask(which, system, user) {
    const { model, config } = MODELS[which];
    const body = { contents: [{ role: 'user', parts: [{ text: user }] }], systemInstruction: { parts: [{ text: system }] }, generationConfig: config };
    const t0 = Date.now();
    let res;
    try { res = await fetch(`https://generativelanguage.googleapis.com/v1alpha/models/${model}:streamGenerateContent?alt=sse`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': KEY }, body: JSON.stringify(body) }); }
    catch (e) { return { model, error: `fetch: ${String(e.message).slice(0, 60)}` }; }
    if (!res.ok) return { model, error: `HTTP ${res.status}` };
    const reader = res.body.getReader(); const dec = new TextDecoder();
    let buf = '', raw = '', ttft = null, finish = null, thoughts = null;
    for (;;) {
        const { value, done } = await reader.read(); if (done) break;
        buf += dec.decode(value, { stream: true }); let i;
        while ((i = buf.indexOf('\n')) >= 0) {
            const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
            if (!line.startsWith('data:')) continue;
            let j; try { j = JSON.parse(line.slice(5).trim()); } catch { continue; }
            const cand = j.candidates?.[0];
            const piece = (cand?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || '').join('');
            if (piece) { if (ttft === null) ttft = Date.now() - t0; raw += piece; }
            if (cand?.finishReason) finish = cand.finishReason;
            if (j.usageMetadata) thoughts = j.usageMetadata.thoughtsTokenCount ?? 0;
        }
    }
    async function* gen() { for (const ch of raw) yield ch; }
    let spoken = '';
    for await (const p of stripSpokenNotation(stripSuggestionBlock(filterVerbalLines(filterCodeFences(gen())), () => {}))) spoken += p;
    spoken = spoken.trim();
    return { model, spoken, words: words(spoken), ttft, total: Date.now() - t0, finish, thoughts, rawLen: raw.length };
}
fs.mkdirSync(path.dirname(OUT), { recursive: true });
const S = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : { records: {} };
const save = () => fs.writeFileSync(OUT, JSON.stringify(S, null, 1));
const once = async (key, which, system, user) => {
    if (S.records[key]) { console.log(`${key}: already called (one try only), kept`); return; }
    const r = { ...(await ask(which, system, user)), at: new Date().toISOString() };
    S.records[key] = r; save();
    console.log(`${key.padEnd(14)} ${r.error ?? `${r.words} words, ttft ${r.ttft} ms, thoughts ${r.thoughts}, ${r.finish}`}`);
    await sleep(1500);
};
if (extraAt > 0) {
    const id = process.argv[extraAt + 1], q = process.argv[extraAt + 2];
    if (!id || !q) { console.log('usage: --extra <id> <question>'); process.exit(2); }
    const which = process.argv.includes('--lite-only') ? 'lite' : 'flash';
    await once(`${id}-${which}`, which, P.S1Q08.system, `INTERVIEWER JUST SAID:\n[INTERVIEWER]: ${q}\n\nYOUR RESPONSE AS THE CANDIDATE (spoken aloud, first person, no clarifying questions back):`);
} else {
    const liteOnly = process.argv.includes('--lite-only');   // variant B: the hard path on 3.5-lite HIGH alone
    const only37 = process.argv.includes('--flash37');        // variant C: gemini-3.7-flash alone
    for (const [i, id] of IDS.entries()) for (const which of only37 ? ['flash37'] : liteOnly ? ['lite'] : i % 2 === 0 ? ['flash', 'lite'] : ['lite', 'flash']) await once(`${id}-${which}`, which, P[id].system, P[id].user);
}
save();
