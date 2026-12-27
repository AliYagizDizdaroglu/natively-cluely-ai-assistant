// L38P (PREREGISTER-l38p.md): the pipeline on L38F's six answer-based chains. Per chain and rep: the parent call,
// then the follow-up in shape W (parent answer in the transcript + the 200-char preview) and shape E (preview only).
// The request and filter chain are followup-questions-run.mjs's (interview60.answers.mjs's answerStreamedGemini).
// Writes runs/l38p.json after every call; resumable by rerunning (a record without error is kept).
//   node run.mjs --dry      section headers and lengths only; no key, no call
//   node run.mjs
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const MODEL = 'gemini-3.5-flash-lite', THINKING = 'HIGH', REPS = [1, 2, 3];
const GENERATION_CONFIG = { temperature: 0.4, maxOutputTokens: 65536, thinkingConfig: { thinkingLevel: THINKING } };
const DRY = process.argv.includes('--dry');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const words = (s) => (s.trim().match(/\S+/g) || []).length;

const L38F = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'l38f', 'items.json'), 'utf8'));
const CHAINS = [1, 2, 3, 4, 5, 6].map((k) => ({ k, ap: L38F.text[`AP${k}`], af: L38F.text[`AF${k}`] }));
const P = JSON.parse(fs.readFileSync(`${MAIN}/electron/test/golden/interview60.runs/2026-09-22T08-22-50-s50m/interview60.prompts.json`, 'utf8'));
const BASE = P.S1Q03F;
const lines = BASE.user.split('\n');
const uq = lines.findIndex((l) => l.startsWith('USER QUESTION:'));
const intentStart = lines.findIndex((l, i) => i > uq && l === '<intent_and_shape>');
const intentEnd = lines.findIndex((l, i) => i > intentStart && l === '</intent_and_shape>');
const trailer = lines.findLast((l) => l.startsWith('YOUR RESPONSE AS THE CANDIDATE'));
if (uq < 0 || intentStart !== uq + 1 || intentEnd < 0 || !trailer) { console.log('REFUSED: template sections not found'); process.exit(2); }
const PREFIX = lines.slice(0, uq + 1).join('\n');                    // CONTEXT (profile) + "USER QUESTION:"
const INTENT = lines.slice(intentStart, intentEnd + 1).join('\n');
const OLD_TEXTS = lines.slice(uq + 1).filter((l) => /^\[(INTERVIEWER|ASSISTANT)\]: /.test(l) || /^\d+\. "/.test(l)).map((l) => l.replace(/^\[[A-Z]+\]: |^\d+\. "/, '').slice(0, 30));

const preview = (a) => (a.length > 200 ? a.substring(0, 200) + '...' : a);   // TemporalContextBuilder.formatPreviousResponses
function userTurn({ prev, transcript }) {
    const parts = [PREFIX, INTENT, ''];
    if (prev) parts.push('PREVIOUS RESPONSES (Avoid Repetition):', `1. "${prev}"`, '');
    parts.push('INTERVIEWER JUST SAID:', ...transcript, '', trailer);
    const u = parts.join('\n');
    for (const t of OLD_TEXTS) if (t.length >= 8 && u.slice(PREFIX.length).includes(t)) throw new Error(`leftover template text: ${t}`);
    return u;
}
const parentUser = (c) => userTurn({ transcript: [`[INTERVIEWER]: ${c.ap}`] });
const wUser = (c, ans) => userTurn({ prev: preview(ans), transcript: [`[INTERVIEWER]: ${c.ap}`, `[ASSISTANT]: ${ans.toLowerCase()}`, `[INTERVIEWER]: ${c.af}`] });
const eUser = (c, ans) => userTurn({ prev: preview(ans), transcript: [`[INTERVIEWER]: ${c.af}`] });

const shape = (u) => u.slice(PREFIX.length).split('\n').map((l) => (l.match(/^(\[[A-Z]+\]|<\/?intent_and_shape>|[A-Z][A-Z ()]+:|\d+\. ")/)?.[1] ?? (l ? '(text)' : '(blank)')) + ` ${l.length}`).join(' | ');
if (DRY) {
    const fake = 'x'.repeat(450);
    console.log(`template S1Q03F: prefix ${PREFIX.length} chars, old texts checked ${OLD_TEXTS.length}, system ${BASE.system.length}`);
    console.log('parent:', shape(parentUser(CHAINS[0])));
    console.log('W:     ', shape(wUser(CHAINS[0], fake)));
    console.log('E:     ', shape(eUser(CHAINS[0], fake)));
    console.log(`${CHAINS.length} chains x ${REPS.length} reps x 3 calls = ${CHAINS.length * REPS.length * 3}; no key read`);
    process.exit(0);
}

const require = createRequire(path.join(MAIN, 'package.json'));
const { filterVerbalLines, stripSuggestionBlock, stripSpokenNotation, filterCodeFences } = require(path.join(MAIN, 'dist-electron/electron/llm/verbalStreamFilter.js'));
const KEY = fs.readFileSync(path.join(MAIN, '.env'), 'utf8').match(/^GEMINI_API_KEY=(.+)$/m)?.[1]?.trim();
if (!KEY) { console.log('REFUSED: no GEMINI_API_KEY'); process.exit(2); }

async function ask(user) {
    const body = { contents: [{ role: 'user', parts: [{ text: user }] }], systemInstruction: { parts: [{ text: BASE.system }] }, generationConfig: GENERATION_CONFIG };
    const url = `https://generativelanguage.googleapis.com/v1alpha/models/${MODEL}:streamGenerateContent?alt=sse`;
    const t0 = Date.now();
    const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': KEY }, body: JSON.stringify(body) });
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
            const piece = (cand?.content?.parts || []).map((p) => p.text || '').join('');
            if (piece) { if (ttft === null) ttft = Date.now() - t0; raw += piece; }
            if (cand?.finishReason) finish = cand.finishReason;
            if (j.usageMetadata) thoughts = j.usageMetadata.thoughtsTokenCount ?? 0;
        }
    }
    async function* gen() { for (const ch of raw) yield ch; }
    let spoken = '';
    for await (const p of stripSpokenNotation(stripSuggestionBlock(filterVerbalLines(filterCodeFences(gen())), () => {}))) spoken += p;
    spoken = spoken.trim();
    return { spoken, words: words(spoken), ttft, finish, thoughts, rawLen: raw.length };
}

const OUT = path.join(HERE, 'runs', 'l38p.json');
fs.mkdirSync(path.dirname(OUT), { recursive: true });
const S = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : { model: MODEL, thinking: THINKING, template: 's50m S1Q03F', records: {} };
const save = () => fs.writeFileSync(OUT, JSON.stringify(S, null, 1));
for (const rep of REPS) for (const c of CHAINS) {
    const key = (s) => `${s}${c.k}-r${rep}`;
    const run = async (s, user) => {
        if (S.records[key(s)] && !S.records[key(s)].error) return S.records[key(s)];
        const r = { ...(await ask(user)), at: new Date().toISOString() };
        S.records[key(s)] = r; save();
        console.log(`${key(s).padEnd(8)} ${r.error ?? `${r.words} words, ttft ${r.ttft} ms, ${r.finish}`}`);
        await sleep(1500);
        return r;
    };
    const p = await run('P', parentUser(c));
    if (p.error || !p.spoken) { console.log(`${key('P')}: no parent answer, W/E skipped`); continue; }
    await run('W', wUser(c, p.spoken));
    await run('E', eUser(c, p.spoken));
}
save();
console.log(`wrote ${OUT}`);
