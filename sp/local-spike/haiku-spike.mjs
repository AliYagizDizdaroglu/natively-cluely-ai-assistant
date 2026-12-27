// Spike 2026-11-03 (throwaway, lab only): replay r4's 43 captured app prompts (system + user, byte for byte) through
// claude-haiku-5-5 with the app's shipped filter chain and the golden verbal checks, as local-spike.mjs does for Ollama.
// Question: which Haiku thinking setting to fly as the shadow leg (TTFT, total, words, quality), and does the system block cache.
//   node --env-file=<MAIN>/.env haiku-spike.mjs <arm name> --thinking off|adaptive --effort low|medium|high
// Key: CLAUDE_API_KEY, read in-process, never printed. baseURL pinned to api.anthropic.com (this shell sets ANTHROPIC_BASE_URL).
// Writes answers\interview60.answers.<arm>.json in the captured-high arm's record shape. Prints ids, timings and check names only.
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { pathToFileURL, fileURLToPath } from 'url';

const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const GOLD = `${MAIN}/electron/test/golden`;
const RUN = `${GOLD}/interview60.runs/2026-11-02T17-46-22-b1-final`;
const require = createRequire(`${MAIN}/package.json`);
const Anthropic = require('@anthropic-ai/sdk').default ?? require('@anthropic-ai/sdk');
const P = require(`${MAIN}/dist-electron/electron/llm/prompts.js`);
const { filterVerbalLines, stripSuggestionBlock, stripSpokenNotation, filterCodeFences, stripCueBlock } = require(`${MAIN}/dist-electron/electron/llm/verbalStreamFilter.js`);
const { VERBAL_CHECKS } = await import(pathToFileURL(`${GOLD}/problems.verbal.mjs`).href);
const { carriesCueRule } = await import(pathToFileURL(`${GOLD}/cueArm.mjs`).href);

const ARM = process.argv[2];
const flag = (n) => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : null; };
const THINKING = flag('--thinking'), EFFORT = flag('--effort');
if (!ARM || !['off', 'adaptive'].includes(THINKING) || !['low', 'medium', 'high', 'xhigh', 'max'].includes(EFFORT)) {
    console.error('usage: node --env-file=<MAIN>/.env haiku-spike.mjs <arm> --thinking off|adaptive --effort low|medium|high|xhigh|max'); process.exit(2);
}
if (!process.env.CLAUDE_API_KEY) { console.error('CLAUDE_API_KEY not set'); process.exit(2); }
const client = new Anthropic({ apiKey: process.env.CLAUDE_API_KEY, baseURL: 'https://api.anthropic.com' });

const CAPTURED = JSON.parse(fs.readFileSync(`${RUN}/interview60.prompts.json`, 'utf8'));
const BASE = JSON.parse(fs.readFileSync(`${RUN}/interview60.answers.gemini-3.5-flash-lite_captured-high.json`, 'utf8'));
const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, 'answers', `interview60.answers.${ARM}.json`);
fs.mkdirSync(path.dirname(OUT), { recursive: true });
const store = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const words = (s) => (s.trim().match(/\S+/g) || []).length;

// No temperature/top_p/top_k (Haiku 5.5 rejects non-default sampling). The system block carries the cache breakpoint: it is
// byte-identical across the hour (2 variants), the user part is not (shares 20 chars with the previous prompt).
async function ask(system, user) {
    const t0 = Date.now();
    const stream = client.messages.stream({
        model: 'claude-haiku-5-5', max_tokens: 8000,
        thinking: THINKING === 'off' ? { type: 'disabled' } : { type: 'adaptive' },
        output_config: { effort: EFFORT },
        system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
        messages: [{ role: 'user', content: user }],
    });
    let raw = '', ttft = null, thinkChars = 0;
    for await (const ev of stream) {
        if (ev.type !== 'content_block_delta') continue;
        if (ev.delta.type === 'text_delta') { if (ttft === null) ttft = Date.now() - t0; raw += ev.delta.text; }
        else if (ev.delta.type === 'thinking_delta') thinkChars += ev.delta.thinking.length;
    }
    const msg = await stream.finalMessage();
    const total = Date.now() - t0;
    const u = msg.usage ?? {};
    async function* gen() { for (const ch of raw) yield ch; }
    let spoken = '', offers = null, cues = [];
    for await (const p of stripSpokenNotation(stripSuggestionBlock(filterVerbalLines(filterCodeFences(stripCueBlock(gen(), (c) => { cues = c; }))), (o) => { offers = o; }))) spoken += p;
    spoken = spoken.trim();
    return { spoken, offers, cues, words: words(spoken), ttft, total, finish: msg.stop_reason, rawLen: raw.length, raw, thoughts: thinkChars ? `${thinkChars} chars` : 0,
        inTok: u.input_tokens, outTok: u.output_tokens, cacheRead: u.cache_read_input_tokens ?? 0, cacheWrite: u.cache_creation_input_tokens ?? 0 };
}

const ids = Object.keys(BASE);
console.log(`HAIKU SPIKE arm=${ARM} thinking=${THINKING} effort=${EFFORT} ${ids.length} captured prompts`);
for (const id of ids) {
    if (store[id]?.spoken) continue;
    const c = CAPTURED[id], b = BASE[id];
    let r;
    try { r = await ask(c.system, c.user); } catch (e) { console.log(`  ${id.padEnd(4)} ERROR ${e.status ?? ''} ${(e.message ?? '').slice(0, 160)}`); store[id] = { id, q: b.q, model: ARM, transientError: e.message }; continue; }
    const expectCues = carriesCueRule(c.system, P.CUE_RULE);
    const ctx = { spoken: r.spoken, offers: r.offers, cues: r.cues, sentinel: P.SUGGESTIONS_SENTINEL, cuesSentinel: P.CUES_SENTINEL, cueMaxLines: P.CUE_MAX_LINES, cueMaxWords: P.CUE_MAX_WORDS, budget: P.SPOKEN_WORD_BUDGET, wordCount: r.words };
    const checks = Object.fromEntries(Object.entries(VERBAL_CHECKS).filter(([n]) => expectCues || !n.startsWith('cues_')).map(([n, f]) => [n, f(ctx).ok]));
    store[id] = { id: b.id, q: b.q, gapMs: b.gapMs, route: b.route, class: b.class, level: b.level, topic: b.topic, model: ARM, ...r, checks };
    const bad = Object.entries(checks).filter(([, ok]) => !ok).map(([n]) => n);
    console.log(`  ${id.padEnd(4)} ${String(r.words).padStart(3)}w  ttft ${String(r.ttft).padStart(5)}ms  total ${String(r.total).padStart(5)}ms  in ${r.inTok} cacheR ${r.cacheRead} cacheW ${r.cacheWrite} out ${r.outTok}  ${r.finish}  ${bad.length ? 'FAIL ' + bad.join(',') : 'ok'}`);
    fs.writeFileSync(OUT, JSON.stringify(store, null, 1));
    await sleep(300);
}
const done = Object.values(store).filter((v) => v.spoken);
const pct = (a, p) => a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))];
const sum = (a) => a.reduce((x, y) => x + (y ?? 0), 0);
const T = done.map((v) => v.ttft), TT = done.map((v) => v.total), W = done.map((v) => v.words);
console.log(`\n  answered ${done.length}/${ids.length}  errors ${Object.values(store).filter((v) => v.transientError).length}`);
if (done.length) {
    console.log(`  TTFT   p50 ${pct(T, .5)}ms  p90 ${pct(T, .9)}ms  max ${Math.max(...T)}ms`);
    console.log(`  TOTAL  p50 ${pct(TT, .5)}ms  p90 ${pct(TT, .9)}ms  max ${Math.max(...TT)}ms`);
    console.log(`  words  median ${pct(W, .5)}  max ${Math.max(...W)}`);
    const inT = sum(done.map((v) => v.inTok)), cr = sum(done.map((v) => v.cacheRead)), cw = sum(done.map((v) => v.cacheWrite)), out = sum(done.map((v) => v.outTok));
    console.log(`  tokens uncached-in ${inT} cache-read ${cr} cache-write ${cw} out ${out}  cache hits ${done.filter((v) => v.cacheRead > 0).length}/${done.length}`);
    console.log(`  cost $${((inT * 0.10 + cr * 0.01 + cw * 0.125 + out * 0.50) / 1e6).toFixed(4)} (list: in 0.10, cache read 0.01, 5-min write 0.125, out 0.50 per MTok)`);
    for (const n of Object.keys(done[0].checks)) console.log(`  ${n.padEnd(18)} ${done.filter((v) => v.checks[n]).length}/${done.length}`);
}
