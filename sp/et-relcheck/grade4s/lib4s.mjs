// lib4s.mjs: shared pieces of the 4-source tooling (PREREGISTER-4source.md rev 2a, sha256 4f715d17...c444).
// Pins, sha checks, the pinned detector (analyze.mjs's own source, evaluated, never imported: importing it would rewrite summary.json),
// the Live row extraction, the normaliser, the seeded shuffle. Prints ids and numbers only; never question or answer text.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const SP = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp';
export const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
export const ET = `${SP}/et-relcheck`;
export const G4 = path.dirname(fileURLToPath(import.meta.url));
export const A_FILE = `${MAIN}/electron/test/golden/interview60.runs/2026-10-13T03-23-31-b1-final-r2/interview60.answers.gemini-3.5-flash-lite_high.json`;
export const A_JUDGE_PAIRS = `${MAIN}/electron/test/golden/interview60.runs/2026-10-13T03-23-31-b1-final-r2/interview60.judge.pairs.gemini-3.5-flash-lite_high.json`; // model + rubric text only
export const A_SHA_PREFIX = 'bf05b5c5', A_SHA_SUFFIX = 'cde9f685';
export const PREREG = `${ET}/PREREGISTER-4source.md`;
export const SOURCES = ['A', 'B', 'C', 'D'];
export const LIVE_RUNS = { B: { run: 'bare-r1', model: 'gemini-3.8-live', level: 'bare' }, C: { run: 'low-r1', model: 'gemini-3.8-live-extended-thinking', level: 'low' }, D: { run: 'medium-r1', model: 'gemini-3.8-live-extended-thinking', level: 'medium' } };
export const SEED = 'blind:4source:et-relcheck:v1';
export const MAX_PER_FILE = 40;

// full sha256 of every pinned file (PREREGISTER-4source.md, "Pinned files")
export const PINS = {
    Q: [`${SP}/router-default/stage/task-12/electron/test/golden/live40.questions.mjs`, 'e820f5bbc78552204c0d70d521d9a26f0431e1dec6e10550d38f2ef48f07d9c2'],
    I: [`${SP}/live40/items.json`, 'e531772bdc6e9c23865156286d8441c51521c62be74413bc56322090c81b2aaf'],
    Detector: [`${ET}/analyze.mjs`, '23040922979fd3e8bb81613e20c1c15f59741815f3fb25eb827fffdfaff72ce9'],
    Harness: [`${ET}/run.mjs`, '4fcfd5de13102ea733367268cba64ad77424f683429bb4b4c03e770ae4c4d1a3'],
    Rubric: [`${SP}/router-default/grade/rd-grader-dispatch.txt`, 'ad35cdefdd086dbca3e08ff41672622e586a2de9b119691ba36068e6a5f6d822'],
    GraderPrompt: [`${MAIN}/electron/test/golden/interview60.grader-prompt.md`, 'dfed74d4101469bc3f24351119f2a804457bec2aa088d182fa747511a4e3be90'],
    LauncherPattern: [`${SP}/router-default/grade/launch-grader-rd.mjs`, 'edfef2aa8a98a64862d11e2031e06169d744da521a2ba2b76a5a0c2d1c1c5bd2'],
};
export const PREREG_SHA_PREFIX = '4f715d17', PREREG_SHA_SUFFIX = 'c444';

export const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
export const shaFile = (f) => sha256(fs.readFileSync(f));
export const refuse = (m) => { console.log(`REFUSED: ${m}`); process.exit(2); };
export function pct(a, p) { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const i = (s.length - 1) * p; const lo = Math.floor(i), hi = Math.ceil(i); return Math.round(s[lo] + (s[hi] - s[lo]) * (i - lo)); } // same interpolation as analyze.mjs

/** Throws (message names the file) unless the prereg and every pinned file hash exactly. Returns { name: sha }. */
export function verifyPins({ prereg = PREREG, files = {} } = {}) { // prereg/files = test seams (calibration feeds a changed copy)
    const out = {};
    const ps = shaFile(prereg);
    if (!ps.startsWith(PREREG_SHA_PREFIX) || !ps.endsWith(PREREG_SHA_SUFFIX)) throw new Error(`the sealed prereg changed: sha256 ${ps} (expected ${PREREG_SHA_PREFIX}...${PREREG_SHA_SUFFIX})`);
    out.Prereg = ps;
    for (const [name, [file0, want]] of Object.entries(PINS)) {
        const file = files[name] ?? file0;
        if (!fs.existsSync(file)) throw new Error(`pinned file ${name} is missing: ${file}`);
        const got = shaFile(file);
        if (got !== want) throw new Error(`pinned file ${name} changed: ${got} != ${want} (${file})`);
        out[name] = got;
    }
    return out;
}
/** A's answers file: prefix/suffix check (prereg), full sha printed and returned. */
export function checkAFile(file = A_FILE) {
    const raw = fs.readFileSync(file), sha = sha256(raw);
    if (!sha.startsWith(A_SHA_PREFIX) || !sha.endsWith(A_SHA_SUFFIX)) throw new Error(`A's answers file sha ${sha} does not start ${A_SHA_PREFIX} and end ${A_SHA_SUFFIX}`);
    return { sha, answers: JSON.parse(raw.toString('utf8')) };
}

/** Items per the prereg: mains = I items without `parent`; EASY/HARD = I.route; Q.level must equal I.route on every id. */
export async function loadItems({ iFile = PINS.I[0], qFile = PINS.Q[0] } = {}) {
    const I = JSON.parse(fs.readFileSync(iFile, 'utf8')).items;
    const Q = (await import(pathToFileURL(qFile).href)).LIVE40;
    const qById = new Map(Q.map((q) => [q.id, q]));
    if (qById.size !== I.length || Q.length !== I.length) throw new Error(`Q has ${Q.length} items, I has ${I.length}`);
    for (const it of I) {
        const q = qById.get(it.id);
        if (!q) throw new Error(`${it.id} is in I but not in Q`);
        if (q.level !== it.route) throw new Error(`${it.id}: Q.level ${q.level} != I.route ${it.route}`);
        if (it.route !== 'EASY' && it.route !== 'HARD') throw new Error(`${it.id}: route ${it.route}`);
    }
    const mains = I.filter((i) => !i.parent);
    return { all: I, mains, route: Object.fromEntries(I.map((i) => [i.id, i.route])), text: Object.fromEntries(I.map((i) => [i.id, i.text])) };
}
/** A: read, and check its ids equal the mains. Returns { sha, byId } with byId[id] = { spoken, ttft, total }. */
export function loadA(mains) {
    const { sha, answers } = checkAFile();
    const ids = Object.keys(answers).sort(), want = mains.map((m) => m.id).sort();
    if (JSON.stringify(ids) !== JSON.stringify(want)) throw new Error(`A's ids differ from the mains of I: missing [${want.filter((x) => !ids.includes(x))}] extra [${ids.filter((x) => !want.includes(x))}]`);
    const byId = {};
    for (const id of want) {
        const a = answers[id];
        if (typeof a.spoken !== 'string' || !a.spoken.trim()) throw new Error(`A ${id}: blank spoken text`);
        if (!Number.isFinite(a.ttft) || !Number.isFinite(a.total)) throw new Error(`A ${id}: no ttft/total`);
        byId[id] = { spoken: a.spoken, ttft: a.ttft, total: a.total };
    }
    return { sha, byId };
}

// ---------------------------------------------------------------- the pinned detector (analyze.mjs's own text)
let _det;
export function detector() {
    if (_det) return _det;
    const src = fs.readFileSync(PINS.Detector[0], 'utf8');
    if (shaFile(PINS.Detector[0]) !== PINS.Detector[1]) throw new Error('analyze.mjs changed');
    const a = src.indexOf('const ANSWER_WORDS'), b = src.indexOf("if (process.argv.includes('--calib'))");
    if (a < 0 || b < a) throw new Error('analyze.mjs: detector region not found');
    _det = new Function(`${src.slice(a, b).replace(/export function/g, 'function')}\nreturn { itemTurns, classify, ERR_RE };`)();
    return _det;
}

const QUIET_MS = 30000; // prereg: silent = 30 s; non-answer = last holding-turn text + 30 s
/**
 * Live rows for the mains of one run, read the way analyze.mjs reads (runs/<name>.json + .answers.json).
 * Row: { id, route, outcome: 'answered'|'apology'|'nonanswer', rawOutcome, text, detMs (apology/nonanswer), startMs, endMs, errAfterAnswer, cut }.
 * Throws on any main that was not played, any char-slicing mismatch, a model/level that is not the registered one.
 */
export function liveRows(source, items, { runsDir = `${ET}/runs`, quietMs = 120000, skipFresh = false, run = null } = {}) {
    const reg = { ...LIVE_RUNS[source], ...(run ? { run } : {}) }, f = `${runsDir}/${reg.run}.json`, g = `${runsDir}/${reg.run}.answers.json`;
    if (!fs.existsSync(f) || !fs.existsSync(g)) throw new Error(`source ${source}: ${reg.run}.json / .answers.json not found in ${runsDir}`);
    if (!skipFresh) for (const x of [f, g]) { const age = Date.now() - fs.statSync(x).mtimeMs; if (age < quietMs) throw new Error(`source ${source}: ${path.basename(x)} was written ${Math.round(age / 1000)} s ago; it may still be in production`); }
    const R = JSON.parse(fs.readFileSync(f, 'utf8')), AN = JSON.parse(fs.readFileSync(g, 'utf8')).answers;
    if (R.model !== reg.model || R.level !== reg.level || R.dry) throw new Error(`source ${source}: run model/level/dry = ${R.model}/${R.level}/${R.dry}, registered ${reg.model}/${reg.level}/false`);
    const { itemTurns, classify } = detector();
    const rows = {}, played = new Set();
    for (const it of items.all) {
        const evs = R.events.filter((e) => e.item === it.id);
        const ce = evs.find((e) => e.kind === 'clipEnd');
        if (!ce) { if (!it.parent) throw new Error(`source ${source}: main ${it.id} was not played (no events/clipEnd)`); continue; }
        played.add(it.id);
        if (it.parent) continue;
        let pos = 0; const full = AN[it.id]?.text ?? '';
        const textOf = (e) => { if (e.t < ce.t) return ''; const s = full.slice(pos, pos + e.chars); pos += e.chars; return s; };
        const { turns } = itemTurns(evs, textOf);
        if (pos !== full.length) throw new Error(`source ${source} ${it.id}: char slicing mismatch ${pos} vs ${full.length}`);
        const c = classify(turns), m = R.metrics[it.id];
        if (!m) throw new Error(`source ${source} ${it.id}: no metrics entry`);
        let outcome, text, detMs = null;
        if (c.outcome === 'answered') { outcome = 'answered'; text = c.out.text; }
        else if (c.outcome === 'error') { outcome = 'apology'; text = c.out.text; detMs = c.out.first; }
        else if (c.outcome === 'nonanswer') {
            outcome = 'nonanswer';
            const withText = turns.filter((t) => t.text.trim());
            text = withText.map((t) => t.text.trim()).join(' ');
            detMs = (withText.length ? withText.at(-1).last : 0) + QUIET_MS;
            if (!text) text = '(no answer)'; // all holding turns empty: graded as silent, detected at the quiet rule (prereg is silent on this corner; reported in TOOLING.report.md)
        } else if (c.outcome === 'silent') { outcome = 'nonanswer'; text = '(no answer)'; detMs = QUIET_MS; }
        else throw new Error(`source ${source} ${it.id}: unknown outcome ${c.outcome}`);
        if (typeof text !== 'string' || !text.trim()) throw new Error(`source ${source} ${it.id}: empty graded text for outcome ${c.outcome}`);
        rows[it.id] = { id: it.id, route: it.route, outcome, rawOutcome: c.outcome, text, detMs, startMs: c.out ? c.out.first : null, endMs: m.lastOutputTextMs, errAfterAnswer: c.errAfterAnswer,
            cut: m.interrupted > 0 || m.endReason === 'cap' };
    }
    const unplayed = items.all.filter((i) => !played.has(i.id)).map((i) => i.id);
    if (unplayed.length) throw new Error(`source ${source}: ${reg.run} did not play ${unplayed.length} of 47 items [${unplayed}]`);
    const abnormal = R.sessions.filter((s) => s.closed && s.closed.code !== 1000).length;
    return { rows, meta: { run: reg.run, model: R.model, level: R.level, systemSha12: R.systemSha12, sessions: R.sessions.length, retries: R.sessions.filter((s) => s.attempt === 2).length, abnormalCloses: abnormal, runSha256: shaFile(f), answersSha256: shaFile(g) } };
}

/** One normaliser for every source (prereg Grading): markdown stripped: headings, bullets, emphasis, code fences. */
export function normalise(s) {
    let t = String(s).replace(/\r\n?/g, '\n');
    t = t.replace(/^\s*(```|~~~).*$/gm, ' ');                       // code fences
    t = t.replace(/^\s{0,3}#{1,6}\s+/gm, '');                       // headings
    t = t.replace(/^\s*(?:[-*+\u2022]|\d+[.)])\s+/gm, '');          // bullets / numbered
    t = t.replace(/(\*\*|__)(?=\S)([\s\S]*?\S)\1/g, '$2');          // bold
    t = t.replace(/(^|[^\w*])\*(?=\S)([^*\n]*?\S)\*(?!\w)/g, '$1$2'); // *emphasis*
    t = t.replace(/(^|[^\w])_(?=\S)([^_\n]*?\S)_(?!\w)/g, '$1$2');   // _emphasis_
    t = t.replace(/`([^`]*)`/g, '$1');                              // inline code
    return t.replace(/\s*\n\s*/g, ' ').replace(/[ \t]{2,}/g, ' ').trim();
}

// seeded FNV-1a rng + Fisher-Yates (same construction as router-default/build-blind-rd.mjs; copied so a change there cannot move this shuffle)
export function rng(seedText) {
    let h = 2166136261;
    for (const c of seedText) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
    return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}
export const shuffle = (a, r) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
/** n items into ceil(n/max) contiguous slices, sizes differing by at most 1, larger first. */
export function cutSizes(n, max = MAX_PER_FILE) { const k = Math.ceil(n / max), base = Math.floor(n / k), extra = n % k; return Array.from({ length: k }, (_, i) => base + (i < extra ? 1 : 0)); }
