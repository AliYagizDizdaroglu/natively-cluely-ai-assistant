// Plan 2026-09-30-cue-mode-small-cues, Task 6 Step 4: the simple-question probe on the SHIPPED prompt. Reported,
// never gating. The re-smoke's captured prompts carry the shipped cue rule; the probe swaps only the interviewer's
// question into one captured user turn (spike 3/6's method) and never edits the rule. Every raw block also goes through
// the BUILT trimCues with the dist's own limits. Prints cue lines and counts only: never prose, never the profile.
//   node probe-shipped.mjs --run <run dir> [--reps 4] [--base S1Q08F] [--dry]      MODELS=3.1 or 3.5 runs one model
// Refuses (exit 3) unless EVERY captured system prompt carries the dist's CUE_SHAPE_RULE, and unless the dist has the
// v2 exports at all. Pure parts (checkPrompts, buildItems, measures) are calibrated by cal-probe-shipped.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

export const SPIKE = [
    ['X1', 'Is XGBoost a bagging or a boosting method?'],
    ['X2', 'Would you normalize features for a random forest?'],
    ['X3', 'What does Kubernetes HPA scale on by default?'],
    ['X4', 'Parquet or CSV for the feature snapshots?'],
    ['X5', "What's the time complexity of pushing onto a binary heap?"],
    ['X6', 'Batch or online scoring for the nightly churn list?'],
    ['M1', 'Why do Docker layers matter for build times?'],
];
// Fresh simple questions, invented 2026-09-30 before any probe call; none appears in holdout40.questions.mjs or
// scenario50.questions.mjs (grep of logistic, L1/L2, sparse, regulari, hash map, tuple, TCP/UDP, 404, status code,
// k-means, unsupervised, cluster: no hit in holdout40; S1Q01F's logistic regression is why F1 is not about it).
export const FRESH = [
    ['F1', 'Is k-means supervised or unsupervised?'],
    ['F2', 'L1 or L2 regularization when you want sparse weights?'],
    ['F3', "What's the average time complexity of a hash map lookup?"],
    ['F4', 'Is a Python tuple mutable?'],
    ['F5', 'TCP or UDP for a live video call?'],
    ['F6', 'Which HTTP status code means the resource was not found?'],
];
// Does the FIRST cue line carry the direct answer? X1-X6 exactly as spike6.mjs; F1-F6 fixed with the questions.
export const TERMS = {
    X1: /boost/i, X2: /\bno\b|\bnot\b|n't|unnecessary|invarian/i, X3: /cpu/i, X4: /parquet/i, X5: /log/i, X6: /batch/i,
    F1: /unsupervised/i, F2: /\bl1\b|lasso/i, F3: /o\(1\)|constant/i, F4: /\bno\b|\bnot\b|n't|immutable/i, F5: /udp/i, F6: /404/,
};
const INTERVIEWER = /\[INTERVIEWER\]: [^\n]*\n/;

/** Every captured system prompt must carry the shipped shape rule. Returns the ids that do not (empty = accepted). */
export function checkPrompts(prompts, shapeRule) {
    if (typeof shapeRule !== 'string' || shapeRule.length < 20) throw new Error('no CUE_SHAPE_RULE to check against');
    const ids = Object.keys(prompts).filter((id) => prompts[id]?.system);
    if (!ids.length) return ['(no captured system prompt at all)'];
    return ids.filter((id) => !prompts[id].system.includes(shapeRule));
}

/** The probe's items: each question swapped into the base's user turn, the base's system prompt unchanged. */
export function buildItems(prompts, baseId) {
    const base = prompts[baseId];
    if (!base?.system || !base?.user) throw new Error(`base ${baseId} was not captured with a system and a user turn`);
    if (!INTERVIEWER.test(base.user)) throw new Error(`base ${baseId}'s user turn has no [INTERVIEWER] line`);
    return [...SPIKE.map((x) => [...x, 'spike']), ...FRESH.map((x) => [...x, 'fresh'])].map(([id, q, set]) => {
        const user = base.user.replace(INTERVIEWER, () => `[INTERVIEWER]: ${q}\n`);
        if (!user.includes(`[INTERVIEWER]: ${q}\n`)) throw new Error(`${id}: question not swapped in`);
        return { id, set, kind: id === 'M1' ? 'medium' : 'simple', q, system: base.system, user };
    });
}

const words = (s) => (String(s).match(/\S+/g) ?? []).length;
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };

/** Measures for one model x set, on the displayed block (`shown`) and the raw block (`rawCues`). */
export function measures(rows, model, set) {
    const mine = rows.filter((r) => r.model === model && r.set === set);
    const simple = mine.filter((r) => r.kind === 'simple');
    const on = (key) => {
        const carries = (r) => r[key].length >= 1 && Boolean(TERMS[r.id]?.test(r[key][0]));
        const blocks = mine.filter((r) => r.hasText);
        return {
            empties: blocks.filter((r) => r[key].length === 0).length,
            oneLineAnswer: simple.filter((r) => r.hasText && r[key].length === 1 && carries(r)).length,
            answerFirst: simple.filter((r) => r.hasText && carries(r)).length,
            over3: blocks.filter((r) => r[key].length > 3).length,
            longLines: blocks.reduce((a, r) => a + r[key].filter((c) => words(c) > 5).length, 0),
            wordsP50: med(blocks.filter((r) => r[key].length).map((r) => r[key].reduce((a, c) => a + words(c), 0))),
        };
    };
    return {
        n: mine.length, nSimple: simple.length,
        noText: mine.filter((r) => !r.hasText).map((r) => `${r.id}#${r.rep}`),
        // final review I1: a block with at least one line and NO spoken answer under it. In the app that answer shows
        // "Could you repeat that?" and no cue, so a one-line-answer count must never hide it.
        blockOnly: mine.filter((r) => r.hasText && r.rawCues.length >= 1 && r.proseWords === 0).map((r) => `${r.id}#${r.rep}`),
        trimmed: mine.filter((r) => r.dropped.length || r.cut.length || r.cleaned.length).length,
        // the split the plan names: blocks that lost a line, blocks with a cut line, blocks with a cleaned line
        dropped: mine.filter((r) => r.dropped.length).length, cut: mine.filter((r) => r.cut.length).length, cleaned: mine.filter((r) => r.cleaned.length).length,
        shown: on('shown'), raw: on('rawCues'),
    };
}

if (process.argv[1] && path.basename(process.argv[1]) === 'probe-shipped.mjs') {
    const HERE = path.dirname(fileURLToPath(import.meta.url));
    const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
    const WT = `${MAIN}/.claude/worktrees/whole-turn`;
    const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
    const RUN = arg('--run');
    const REPS = Number(arg('--reps', '4'));
    const BASE_ID = arg('--base', 'S1Q08F');
    const DRY = process.argv.includes('--dry');
    const refuse = (why) => { console.log(`REFUSED: ${why}`); process.exit(3); };
    if (!RUN) refuse('--run <run dir> is required');
    const require = createRequire(`${WT}/package.json`);
    const P = require(`${WT}/dist-electron/electron/llm/prompts.js`);
    const F = require(`${WT}/dist-electron/electron/llm/verbalStreamFilter.js`);
    if (typeof P.CUE_SHAPE_RULE !== 'string' || typeof F.trimCues !== 'function' || !Number.isInteger(P.CUE_MAX_LINES) || !Number.isInteger(P.CUE_MAX_WORDS))
        refuse('the worktree dist has no CUE_SHAPE_RULE / trimCues / CUE_MAX_LINES / CUE_MAX_WORDS: build the v2 dist first');
    // final review M4: `auto` snapshots verbal-prompts.log but only a flight builds the JSON from it
    if (!fs.existsSync(path.join(RUN, 'interview60.prompts.json'))) refuse('the run folder has no interview60.prompts.json: build it first, from the worktree, with `node electron/test/golden/interview60.prompts.mjs <run dir>`');
    const prompts = JSON.parse(fs.readFileSync(path.join(RUN, 'interview60.prompts.json'), 'utf8'));
    const lacking = checkPrompts(prompts, P.CUE_SHAPE_RULE);
    if (lacking.length) refuse(`${lacking.length} captured system prompt(s) lack the dist's CUE_SHAPE_RULE (${lacking.slice(0, 5).join(', ')}): not a run of this build`);
    let items;
    try { items = buildItems(prompts, BASE_ID); } catch (e) { refuse(e.message); }
    console.log(`dist CUE_SHAPE_RULE: ${P.CUE_SHAPE_RULE}`);
    console.log(`limits from the dist: ${P.CUE_MAX_LINES} lines x ${P.CUE_MAX_WORDS} words; base ${BASE_ID}; ${items.length} items x ${REPS} reps`);
    const MODELS = [
        { name: '3.1-lite LOW', model: 'gemini-3.1-flash-lite', config: { thinkingConfig: { thinkingLevel: 'LOW' } } },
        { name: '3.5-lite HIGH', model: 'gemini-3.5-flash-lite', config: { thinkingConfig: { thinkingLevel: 'HIGH' } } },
    ].filter((m) => !process.env.MODELS || process.env.MODELS.split(',').some((k) => m.name.startsWith(k)));
    if (DRY) { for (const it of items) console.log(`DRY ${it.id} (${it.set}/${it.kind}) system ${it.system.length}, user ${it.user.length}`); process.exit(0); }
    const KEY = fs.readFileSync(`${MAIN}/.env`, 'utf8').match(/^GEMINI_API_KEY=(.+)$/m)?.[1]?.trim();
    if (!KEY) refuse('GEMINI_API_KEY is not set in MAIN .env');
    async function ask(system, user, m) {   // spike6.mjs's call, unchanged
        const body = { contents: [{ role: 'user', parts: [{ text: user }] }], systemInstruction: { parts: [{ text: system }] }, generationConfig: { temperature: 0.4, maxOutputTokens: 65536, ...m.config } };
        for (let attempt = 0; attempt < 3; attempt++) {
            const res = await fetch(`https://generativelanguage.googleapis.com/v1alpha/models/${m.model}:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': KEY }, body: JSON.stringify(body) });
            if (res.ok) { const j = await res.json(); return (j.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join(''); }
            if (res.status === 429 || res.status >= 500) { await new Promise((r) => setTimeout(r, 6000 * (attempt + 1))); continue; }
            throw new Error(`HTTP ${res.status}`);
        }
        return null;
    }
    const out = [];
    const file = path.join(HERE, `probe-shipped-${process.env.MODELS ?? 'both'}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
    for (const it of items) for (const m of MODELS) for (let rep = 1; rep <= REPS; rep++) {
        const raw = await ask(it.system, it.user, m);
        if (raw == null) { console.log(`${it.id} ${m.name} rep${rep}: no answer (3 attempts)`); continue; }
        const parsed = F.extractCues(raw);
        const rawCues = parsed.cues;
        const t = F.trimCues(rawCues, P.CUE_MAX_LINES, P.CUE_MAX_WORDS);
        const row = { id: it.id, set: it.set, kind: it.kind, model: m.name, rep, hasText: raw.trim().length > 0, rawCues, shown: t.cues, dropped: t.dropped, cut: t.cut, cleaned: t.cleaned, proseWords: words(parsed.prose), raw };
        out.push(row);
        fs.writeFileSync(file, JSON.stringify(out, null, 1));
        const trim = row.dropped.length || row.cut.length || row.cleaned.length ? `  TRIMMED raw ${JSON.stringify(rawCues)}` : '';
        console.log(`${it.id.padEnd(3)} ${it.set.padEnd(5)} ${m.name.padEnd(13)} rep${rep}: shown ${JSON.stringify(row.shown)}${trim}`);
    }
    console.log('\nset    model          n  noText trimmed(drop/cut/clean) | shown: empty 1-line-ans ans-first over3 long words | raw: empty 1-line-ans ans-first over3 long words');
    for (const set of ['spike', 'fresh']) for (const m of MODELS) {
        const x = measures(out, m.name, set);
        const f = (o) => `${String(o.empties).padStart(5)} ${String(o.oneLineAnswer).padStart(12)} ${String(o.answerFirst).padStart(9)} ${String(o.over3).padStart(5)} ${String(o.longLines).padStart(4)} ${String(o.wordsP50).padStart(5)}`;
        console.log(`${set.padEnd(6)} ${m.name.padEnd(13)} ${String(x.n).padStart(3)} ${String(x.noText.length).padStart(6)} ${`${x.trimmed}(${x.dropped}/${x.cut}/${x.cleaned})`.padStart(23)} | ${f(x.shown)} | ${f(x.raw)}   (simple n ${x.nSimple})${x.noText.length ? `  no text: ${x.noText.join(',')}` : ''}`);
        console.log(`       block-only answers (a block, no spoken answer under it): ${x.blockOnly.length}${x.blockOnly.length ? `  ${x.blockOnly.join(',')}` : ''}`);
    }
    console.log(`rows written: ${file}`);
}
