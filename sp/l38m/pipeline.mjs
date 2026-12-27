// L38M pipeline (PREREGISTER-l38m.md): gemini-3.5-flash-lite HIGH on every turn, L38P's template (s50m S1Q03F); a
// follow-up in shape W with the pipeline's OWN parent answer. One try per call. Writes runs/pipeline.json after each
// call; a rerun keeps records without an error and never retries one with an error (one try).
//   node pipeline.mjs [--dry]
//   node pipeline.mjs --model gemini-3.8-flash --ids A,B,...   (the 3.8 Flash re-ask: identical prompts, own file)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
const MODEL = arg('--model') ?? 'gemini-3.5-flash-lite';
const ONLY = arg('--ids')?.split(',');
const GEN = MODEL === 'gemini-3.5-flash-lite' ? { temperature: 0.4, maxOutputTokens: 65536, thinkingConfig: { thinkingLevel: 'HIGH' } } : { temperature: 0.4, maxOutputTokens: 65536 };
const DRY = process.argv.includes('--dry');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const words = (s) => (s.trim().match(/\S+/g) || []).length;
const ITEMS = JSON.parse(fs.readFileSync(path.join(HERE, 'items.json'), 'utf8'));
const P = JSON.parse(fs.readFileSync(`${MAIN}/electron/test/golden/interview60.runs/2026-09-22T08-22-50-s50m/interview60.prompts.json`, 'utf8'));
const BASE = P.S1Q03F;
const lines = BASE.user.split('\n');
const uq = lines.findIndex((l) => l.startsWith('USER QUESTION:'));
const intentStart = lines.findIndex((l, i) => i > uq && l === '<intent_and_shape>');
const intentEnd = lines.findIndex((l, i) => i > intentStart && l === '</intent_and_shape>');
const trailer = lines.findLast((l) => l.startsWith('YOUR RESPONSE AS THE CANDIDATE'));
if (uq < 0 || intentStart !== uq + 1 || intentEnd < 0 || !trailer) { console.log('REFUSED: template sections not found'); process.exit(2); }
const PREFIX = lines.slice(0, uq + 1).join('\n');
const INTENT = lines.slice(intentStart, intentEnd + 1).join('\n');
const OLD_TEXTS = lines.slice(uq + 1).filter((l) => /^\[(INTERVIEWER|ASSISTANT)\]: /.test(l) || /^\d+\. "/.test(l)).map((l) => l.replace(/^\[[A-Z]+\]: |^\d+\. "/, '').slice(0, 30));
const preview = (a) => (a.length > 200 ? a.substring(0, 200) + '...' : a);
function userTurn({ prev, transcript }) {
    const parts = [PREFIX, INTENT, ''];
    if (prev) parts.push('PREVIOUS RESPONSES (Avoid Repetition):', `1. "${prev}"`, '');
    parts.push('INTERVIEWER JUST SAID:', ...transcript, '', trailer);
    const u = parts.join('\n');
    for (const t of OLD_TEXTS) if (t.length >= 8 && u.slice(PREFIX.length).includes(t)) throw new Error(`leftover template text: ${t}`);
    return u;
}
export const promptFor = (id, parentAnswer) => {
    const par = ITEMS.parent[id];
    if (!par) return userTurn({ transcript: [`[INTERVIEWER]: ${ITEMS.text[id]}`] });
    return userTurn({ prev: preview(parentAnswer), transcript: [`[INTERVIEWER]: ${ITEMS.text[par]}`, `[ASSISTANT]: ${parentAnswer.toLowerCase()}`, `[INTERVIEWER]: ${ITEMS.text[id]}`] });
};
if (DRY) { console.log(`prefix ${PREFIX.length} chars, system ${BASE.system.length}, turns ${ITEMS.chains.flat().length}, model ${MODEL}; no key read`); process.exit(0); }

const require = createRequire(path.join(MAIN, 'package.json'));
const { filterVerbalLines, stripSuggestionBlock, stripSpokenNotation, filterCodeFences } = require(path.join(MAIN, 'dist-electron/electron/llm/verbalStreamFilter.js'));
const KEY = fs.readFileSync(path.join(MAIN, '.env'), 'utf8').match(/^GEMINI_API_KEY=(.+)$/m)?.[1]?.trim();
if (!KEY) { console.log('REFUSED: no GEMINI_API_KEY'); process.exit(2); }
async function ask(user) {
    const body = { contents: [{ role: 'user', parts: [{ text: user }] }], systemInstruction: { parts: [{ text: BASE.system }] }, generationConfig: GEN };
    const t0 = Date.now();
    let res;
    try { res = await fetch(`https://generativelanguage.googleapis.com/v1alpha/models/${MODEL}:streamGenerateContent?alt=sse`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': KEY }, body: JSON.stringify(body) }); }
    catch (e) { return { error: `fetch: ${String(e.message).slice(0, 60)}` }; }
    if (!res.ok) return { error: `HTTP ${res.status}` };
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
    return { spoken, words: words(spoken), ttft, total: Date.now() - t0, finish, thoughts, rawLen: raw.length };
}
// --tag separates the pre-09:30 quota try from a later window, so a refused call is not a spent one-try.
const OUT = path.join(HERE, 'runs', MODEL === 'gemini-3.5-flash-lite' ? 'pipeline.json' : `reask-${MODEL}${arg('--tag') ? '-' + arg('--tag') : ''}.json`);
fs.mkdirSync(path.dirname(OUT), { recursive: true });
const S = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : { model: MODEL, gen: GEN, template: 's50m S1Q03F', records: {} };
const save = () => fs.writeFileSync(OUT, JSON.stringify(S, null, 1));
const BASEPIPE = MODEL === 'gemini-3.5-flash-lite' ? S : JSON.parse(fs.readFileSync(path.join(HERE, 'runs', 'pipeline.json'), 'utf8'));
for (const chain of ITEMS.chains) for (const id of chain) {
    if (ONLY && !ONLY.includes(id)) continue;
    if (S.records[id]) { console.log(`${id}: already called (one try), kept`); continue; }
    const par = ITEMS.parent[id];
    // A follow-up's prompt always carries the 3.5-lite pipeline's parent answer (identical prompts across models).
    const parentAnswer = par ? BASEPIPE.records[par]?.spoken : null;
    if (par && !parentAnswer) { S.records[id] = { error: 'no parent answer', at: new Date().toISOString() }; save(); console.log(`${id}: no parent answer, hole`); continue; }
    const r = { ...(await ask(promptFor(id, parentAnswer))), at: new Date().toISOString() };
    S.records[id] = r; save();
    console.log(`${id.padEnd(6)} ${r.error ?? `${r.words} words, ttft ${r.ttft} ms, thoughts ${r.thoughts}, ${r.finish}`}`);
    await sleep(1200);
}
save();
console.log(`wrote ${OUT}`);
