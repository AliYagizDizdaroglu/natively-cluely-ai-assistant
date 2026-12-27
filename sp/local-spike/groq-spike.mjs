// Spike 2026-11-03 (throwaway, lab only): replay r4's captured app prompts (system + user, byte for byte) through Groq's
// qwen/qwen3.8-27b (free tier) with the app's shipped filter chain and the golden verbal checks, as haiku-spike.mjs does for Haiku.
// Free tier = 7K input tokens/min and 200K tokens/day, so calls are paced ~70 s apart, a 429 waits its stated retry time, and the run
// stops when the day's token budget would not cover another call. TTFT = first ANSWER token (reasoning excluded).
//   node --env-file=<MAIN>/.env groq-spike.mjs <arm> [--effort low|medium|...] [--max N]
// Key GROQ_API_KEY read in-process, never printed. Writes answers\interview60.answers.<arm>.json. Prints ids, timings and check names only.
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { pathToFileURL, fileURLToPath } from 'url';

const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const GOLD = `${MAIN}/electron/test/golden`;
const RUN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/local-spike/run/2026-11-02T17-46-22-b1-final';
const require = createRequire(`${MAIN}/package.json`);
const P = require(`${MAIN}/dist-electron/electron/llm/prompts.js`);
const { filterVerbalLines, stripSuggestionBlock, stripSpokenNotation, filterCodeFences, stripCueBlock } = require(`${MAIN}/dist-electron/electron/llm/verbalStreamFilter.js`);
const { VERBAL_CHECKS } = await import(pathToFileURL(`${GOLD}/problems.verbal.mjs`).href);
const { carriesCueRule } = await import(pathToFileURL(`${GOLD}/cueArm.mjs`).href);

const ARM = process.argv[2];
const flag = (n) => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : null; };
const EFFORT = flag('--effort'), MAX = Number(flag('--max') ?? 43);
if (!ARM) { console.error('usage: node --env-file=<MAIN>/.env groq-spike.mjs <arm> [--effort e] [--max N]'); process.exit(2); }
if (!process.env.GROQ_API_KEY) { console.error('GROQ_API_KEY not set'); process.exit(2); }
const CAPTURED = JSON.parse(fs.readFileSync(`${RUN}/interview60.prompts.json`, 'utf8'));
const BASE = JSON.parse(fs.readFileSync(`${RUN}/interview60.answers.gemini-3.5-flash-lite_captured-high.json`, 'utf8'));
const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, 'answers', `interview60.answers.${ARM}.json`);
const store = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const words = (s) => (s.trim().match(/\S+/g) || []).length;
const parseWait = (msg) => { const m = /try again in ([\d.]+)s/.exec(msg) || /try again in (\d+)m([\d.]+)s/.exec(msg); return m ? (m.length === 3 ? (+m[1] * 60 + +m[2]) : +m[1]) * 1000 + 2000 : 65000; };

async function ask(system, user) {
    for (let attempt = 1; ; attempt++) {
        const t0 = Date.now();
        const r = await fetch('https://api.groq.com/openai/v1/chat/completions', { method: 'POST',
            headers: { authorization: `Bearer ${process.env.GROQ_API_KEY}`, 'content-type': 'application/json' },
            body: JSON.stringify({ model: 'qwen/qwen3.8-27b', stream: true, stream_options: { include_usage: true }, max_completion_tokens: 4096,
                messages: [{ role: 'system', content: system }, { role: 'user', content: user }], ...(EFFORT && { reasoning_effort: EFFORT }), reasoning_format: 'parsed' }) });
        const remTok = Number(r.headers.get('x-ratelimit-remaining-tokens'));
        if (r.status === 429) { const msg = await r.text(); if (/per day|TPD|tokens per day/i.test(msg)) throw Object.assign(new Error('daily token limit'), { daily: true }); const w = parseWait(msg); console.log(`    429 (minute), waiting ${Math.round(w / 1000)} s`); await sleep(w); continue; }
        if (!r.ok) throw new Error(`HTTP ${r.status} ${(await r.text()).slice(0, 200)}`);
        const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '', ttft = null, raw = '', reason = 0, usage = null;
        for (;;) { const { value, done } = await rd.read(); if (done) break; buf += dec.decode(value, { stream: true }); let i;
            while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!l.startsWith('data:') || l === 'data: [DONE]') continue;
                const j = JSON.parse(l.slice(5)); const d = j.choices?.[0]?.delta ?? {};
                if (d.reasoning) reason += d.reasoning.length;
                if (d.content) { if (ttft === null) ttft = Date.now() - t0; raw += d.content; }
                if (j.usage || j.x_groq?.usage) usage = j.usage ?? j.x_groq.usage; } }
        const total = Date.now() - t0;
        async function* gen() { for (const ch of raw) yield ch; }
        let spoken = '', offers = null, cues = [];
        for await (const p of stripSpokenNotation(stripSuggestionBlock(filterVerbalLines(filterCodeFences(stripCueBlock(gen(), (c) => { cues = c; }))), (o) => { offers = o; }))) spoken += p;
        spoken = spoken.trim();
        return { spoken, offers, cues, words: words(spoken), ttft, total, rawLen: raw.length, raw, thoughts: reason ? `${reason} chars` : 0, promptTokens: usage?.prompt_tokens, outTokens: usage?.completion_tokens, attempts: attempt, remTok };
    }
}

const ids = Object.keys(BASE).slice(0, MAX);
console.log(`GROQ SPIKE arm=${ARM} model=qwen/qwen3.8-27b effort=${EFFORT ?? '(default)'} up to ${ids.length} prompts`);
let last = 0;
for (const id of ids) {
    if (store[id]?.spoken) continue;
    const wait = last + 70000 - Date.now(); if (wait > 0) await sleep(wait);
    last = Date.now();
    const c = CAPTURED[id], b = BASE[id];
    let r;
    try { r = await ask(c.system, c.user); } catch (e) { console.log(`  ${id.padEnd(4)} STOP ${e.message}`); if (e.daily) break; continue; }
    const expectCues = carriesCueRule(c.system, P.CUE_RULE);
    const ctx = { spoken: r.spoken, offers: r.offers, cues: r.cues, sentinel: P.SUGGESTIONS_SENTINEL, cuesSentinel: P.CUES_SENTINEL, cueMaxLines: P.CUE_MAX_LINES, cueMaxWords: P.CUE_MAX_WORDS, budget: P.SPOKEN_WORD_BUDGET, wordCount: r.words };
    const checks = Object.fromEntries(Object.entries(VERBAL_CHECKS).filter(([n]) => expectCues || !n.startsWith('cues_')).map(([n, f]) => [n, f(ctx).ok]));
    store[id] = { id: b.id, q: b.q, gapMs: b.gapMs, route: b.route, class: b.class, level: b.level, topic: b.topic, model: ARM, ...r, checks };
    const bad = Object.entries(checks).filter(([, ok]) => !ok).map(([n]) => n);
    console.log(`  ${id.padEnd(4)} ${String(r.words).padStart(3)}w  ttft ${String(r.ttft).padStart(5)}ms  total ${String(r.total).padStart(5)}ms  think ${r.thoughts}  ptok ${r.promptTokens} out ${r.outTokens}  ${bad.length ? 'FAIL ' + bad.join(',') : 'ok'}`);
    fs.writeFileSync(OUT, JSON.stringify(store, null, 1));
}
const done = Object.values(store).filter((v) => v.spoken);
const pct = (a, p) => a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))];
console.log(`\n  answered ${done.length}/${ids.length}`);
if (done.length) {
    const T = done.map((v) => v.ttft), TT = done.map((v) => v.total), W = done.map((v) => v.words);
    console.log(`  TTFT   p50 ${pct(T, .5)}ms  p90 ${pct(T, .9)}ms  max ${Math.max(...T)}ms`);
    console.log(`  TOTAL  p50 ${pct(TT, .5)}ms  p90 ${pct(TT, .9)}ms  max ${Math.max(...TT)}ms`);
    console.log(`  words  median ${pct(W, .5)}  max ${Math.max(...W)}`);
    for (const n of Object.keys(done[0].checks)) console.log(`  ${n.padEnd(18)} ${done.filter((v) => v.checks[n]).length}/${done.length}`);
}
