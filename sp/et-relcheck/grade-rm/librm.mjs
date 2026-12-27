// librm.mjs: shared pieces of the rematch tooling (REGISTER-rematch.md rev 3a, sha256 1c84221f...6c0c67). Extends grade6p\lib6p.mjs (imported, never edited).
// Pins (4-source prereg, 7 pinned files, REGISTER-6paths rev 2a, the rematch registration); the app-prompt source and pins (answerprompt\, run-app.mjs, the app run files); the
// harness diff rule; the Live rows (copy of lib6p.liveRowsAll with the app family added); the F5/F6 text mapping; the batch composition; the verdict/key reader.
// Prints ids and numbers only, never question or answer text.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as L6 from '../grade6p/lib6p.mjs';
import { launchProblem } from '../grade4s/score-4s.mjs';

export * from '../grade6p/lib6p.mjs';
const { ET, MAIN, SP, shaFile, sha256, PINS, GRADERS } = L6;

export const GRM = path.dirname(fileURLToPath(import.meta.url));
export const RM_REG_FILE = `${ET}/REGISTER-rematch.md`;
export const RM_REG_SHA = '01409ee5375a3a7c0dbad1e6079240a542e96165ac584cf53070499a9a8ab38c';
export const SEEDS = { 1: 'blind:rematch:et-relcheck:v1', 2: 'blind:rematch:et-relcheck:v2' };   // round 2 = the ONE allowed re-grade (new seed, recorded)
export const N_FILES_RM = 5, MAX_PER_FILE_RM = 28;                  // registration: 139 answers, 5 files of <= 28
export const APP_DIR = `${ET}/answerprompt`, RUN_APP_FILE = `${ET}/run-app.mjs`, RUN_HARNESS_FILE = PINS.Harness[0];
export const APP_RUNS = ['ans-r1', 'ans-r2'];
export const APP_FAM = { model: 'gemini-3.8-live', level: 'bare' };
export const FLIGHT_INSTR_SHA12 = 'e29bf3810128', FLIGHT_CTX_SHA12 = 'b2a43a2159a2';
export const ROUTER_INSTR_REL = 'electron/audio/routerInstruction.ts';
export const SUBST_CTX = `${SP}/bundle-1/routing/substitute-context.txt`;
export const NO_ANSWER = '(no answer)';
export const sha12 = (b) => sha256(b).slice(0, 12);

/** grade-rm\ (round 1), grade-rm\round2\ (the one re-grade); dry builds live under grade-rm\dry\. */
export const baseDir = ({ round = 1, dry = false } = {}) => path.join(GRM, dry ? 'dry' : '', round === 2 ? 'round2' : '');

// ---------------------------------------------------------------- pins
export function verifyRmReg(file = RM_REG_FILE) {
    const s = shaFile(file);
    if (s !== RM_REG_SHA) throw new Error(`REGISTER-rematch.md changed: sha256 ${s} (this tooling is built to ${RM_REG_SHA}); re-read it and conform the tools`);
    return s;
}
/** 4-source pins + REGISTER-6paths rev 2a (via lib6p) + the rematch registration rev 3a. */
export function verifyPinsRm(opts = {}) { const out = L6.verifyPins(opts); out.RematchRegister = verifyRmReg(opts.rmRegister ?? RM_REG_FILE); return out; }

// ---------------------------------------------------------------- Live rows: lib6p.liveRowsAll with the app family (a copy: lib6p is never edited)
const FAM_RX = /^(bare|low|medium|ans)-(r[12])$/;
const famOf = (base) => { const m = FAM_RX.exec(base); if (!m) throw new Error(`unknown Live run ${base}`); return { fam: m[1], rep: m[2], ...(m[1] === 'ans' ? APP_FAM : L6.FAMILIES[m[1]]) }; };
const QUIET_MS = 30000;
/**
 * name = the logical run (ans-r1); fileBase = the file actually read (default the same; the dry build reads bare-r1 for ans-r1).
 * Identical to lib6p.liveRowsAll for bare/low/medium (calibration proves 0 mismatch); `app` is gemini-3.8-live/bare like the bare family.
 */
export function liveRowsRm(name, items, { runsDir = `${ET}/runs`, quietMs = 120000, skipFresh = false, fileBase = name } = {}) {
    for (const x of [name, fileBase]) if (/^app-r|ROUTERPROMPT/.test(x)) throw new Error(`${x}: app-r* and *ROUTERPROMPT* run files are VOID (REGISTER-rematch rev 3): refusing to read them`);
    const reg = famOf(fileBase), f = `${runsDir}/${fileBase}.json`, g = `${runsDir}/${fileBase}.answers.json`;
    if (!fs.existsSync(f) || !fs.existsSync(g)) throw new Error(`${fileBase}.json / .answers.json not found in ${runsDir}`);
    if (!skipFresh) for (const x of [f, g]) { const age = Date.now() - fs.statSync(x).mtimeMs; if (age < quietMs) throw new Error(`${path.basename(x)} was written ${Math.round(age / 1000)} s ago; it may still be in production (needs > ${quietMs / 1000} s)`); }
    const R = JSON.parse(fs.readFileSync(f, 'utf8')), AN = JSON.parse(fs.readFileSync(g, 'utf8')).answers;
    if (R.model !== reg.model || R.level !== reg.level || R.dry) throw new Error(`${fileBase}: run model/level/dry = ${R.model}/${R.level}/${R.dry}, registered ${reg.model}/${reg.level}/false`);
    if (fileBase === name && reg.fam === 'ans' && R.name !== name) throw new Error(`${name}: the run file's own name is "${R.name}"`);
    const { itemTurns, classify } = L6.detector();
    const rows = {}, played = new Set();
    for (const it of items.all) {
        const evs = R.events.filter((e) => e.item === it.id);
        const ce = evs.find((e) => e.kind === 'clipEnd');
        if (!ce) continue;
        played.add(it.id);
        let pos = 0; const full = AN[it.id]?.text ?? '';
        const textOf = (e) => { if (e.t < ce.t) return ''; const s = full.slice(pos, pos + e.chars); pos += e.chars; return s; };
        const { turns } = itemTurns(evs, textOf);
        if (pos !== full.length) throw new Error(`${name} ${it.id}: char slicing mismatch ${pos} vs ${full.length}`);
        const c = classify(turns), m = R.metrics[it.id];
        if (!m) throw new Error(`${name} ${it.id}: no metrics entry`);
        let outcome, text, detMs = null;
        if (c.outcome === 'answered') { outcome = 'answered'; text = c.out.text; }
        else if (c.outcome === 'error') { outcome = 'apology'; text = c.out.text; detMs = c.out.first; }
        else if (c.outcome === 'nonanswer') {
            outcome = 'nonanswer';
            const withText = turns.filter((t) => t.text.trim());
            text = withText.map((t) => t.text.trim()).join(' ');
            detMs = (withText.length ? withText.at(-1).last : 0) + QUIET_MS;
            if (!text) text = NO_ANSWER;
        } else if (c.outcome === 'silent') { outcome = 'nonanswer'; text = NO_ANSWER; detMs = QUIET_MS; }
        else throw new Error(`${name} ${it.id}: unknown outcome ${c.outcome}`);
        if (typeof text !== 'string' || !text.trim()) throw new Error(`${name} ${it.id}: empty graded text for outcome ${c.outcome}`);
        const startMs = c.out ? c.out.first : null, endMs = m.lastOutputTextMs;
        if (outcome === 'answered' && !(Number.isFinite(startMs) && Number.isFinite(endMs))) throw new Error(`${name} ${it.id}: an answer outcome without finite start/end (${startMs}/${endMs})`);
        rows[it.id] = { id: it.id, route: it.route, outcome, rawOutcome: c.outcome, text, detMs, startMs, endMs, errAfterAnswer: c.errAfterAnswer, cut: m.interrupted > 0 || m.endReason === 'cap' };
    }
    const unplayed = items.all.filter((i) => !played.has(i.id)).map((i) => i.id);
    if (unplayed.length) throw new Error(`${name} did not play ${unplayed.length} of 47 items [${unplayed}]`);
    const abnormal = R.sessions.filter((s) => s.closed && s.closed.code !== 1000).length;
    return { rows, raw: R, meta: { run: name, file: fileBase, model: R.model, level: R.level, systemSha12: R.systemSha12, t0Iso: R.t0Iso, sessions: R.sessions.length, retries: R.sessions.filter((s) => s.attempt === 2).length, abnormalCloses: abnormal, runSha256: shaFile(f), answersSha256: shaFile(g) } };
}
/** Registration: an abnormal-close chain takes the ONE retry; a chain whose final session is abnormal / incomplete (or missing) = refuse. Returns null or the reason. */
export function sessionsProblem(R) {
    const chains = (R.chains ?? []).map((c) => c.chain);
    if (!chains.length) return 'no chains in the run file';
    for (const c of chains) {
        const ss = R.sessions.filter((s) => s.chain === c);
        if (!ss.length) return `chain ${c} has no session`;
        if (ss.length > 2 || ss.some((s, i) => s.attempt !== i + 1)) return `chain ${c}: attempts ${ss.map((s) => s.attempt)} (the one retry only)`;
        const last = ss.at(-1);
        if (last.abnormal || last.complete !== true) return `chain ${c}: its final session (attempt ${last.attempt}) is abnormal/incomplete${ss.length === 1 ? ' and the one retry was not taken' : ''}`;
    }
    const extra = R.sessions.filter((s) => !chains.includes(s.chain)).map((s) => s.chain);
    return extra.length ? `sessions of unknown chains [${extra}]` : null;
}

// ---------------------------------------------------------------- F5 / F6: what is graded for an app item
export const ROUTE_TOKENS = ['easy-answer', 'hard', 'invalid'];
const ROUTE_ONLY_RX = /^\W*(?:easy-answer|hard|invalid)\W*$/i;
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Marker strings of the app prompt: `__X__` blocks; the route vocabulary (fixed list) plus any word the prompt says to say as "the single word X". */
export function markerStrings(promptText) {
    const dunder = [...new Set(promptText.match(/__[A-Z0-9_]+__/g) ?? [])];
    const words = new Set(ROUTE_TOKENS);
    for (const m of promptText.matchAll(/single word\s+["'`]?([A-Za-z][\w-]*)/gi)) words.add(m[1].toLowerCase());
    return { dunder, words: [...words] };
}
/** 'only' = the turn is nothing but marker strings / punctuation; 'present' = it carries a `__X__` marker or STARTS with a marker word; else null. */
export function markerKind(text, M) {
    let t = String(text);
    const hasDunder = M.dunder.some((d) => t.includes(d));
    for (const d of M.dunder) t = t.split(d).join(' ');
    const wordRx = M.words.length ? new RegExp(`(?<![\\w-])(?:${M.words.map(esc).join('|')})(?![\\w-])`, 'gi') : null;
    const residue = wordRx ? t.replace(wordRx, ' ') : t;
    if (!/[A-Za-z0-9]/.test(residue)) return 'only';
    if (hasDunder) return 'present';
    if (wordRx && new RegExp(`^\\W*(?:${M.words.map(esc).join('|')})(?![\\w-])`, 'i').test(t)) return 'present';
    return null;
}
/** The text graded for an app item: error / nonanswer / silent / marker-only = `(no answer)` (stays in every denominator); everything else unchanged. */
export function gradedText(row, M) {
    if (row.outcome === 'apology') return { text: NO_ANSWER, why: 'error' };
    if (row.outcome === 'nonanswer') return { text: NO_ANSWER, why: row.rawOutcome === 'silent' ? 'silent' : 'nonanswer' };
    const { prose } = extractCues(String(row.text)), cued = prose !== String(row.text);   // the app strips the cue block from the spoken answer (rev 3a note)
    const k = markerKind(prose, M);
    if (k === 'only') return { text: NO_ANSWER, why: 'marker-only', cued, route: ROUTE_ONLY_RX.test(prose) };
    return { text: prose, why: null, marker: k, cued };
}

// ---------------------------------------------------------------- the batch (shared by the build and the compose, so both agree on what was graded)
/** [{ source, id, text, why, marker }] in build order: ans-r1 (47), ans-r2 (47), A' (14), A anchors (31). */
export function batchEntries({ items, appRows, A, AP, M }) {
    const out = [];
    for (const n of APP_RUNS) for (const id of items.ids) { const g = gradedText(appRows[n][id], M); out.push({ source: n, id, text: g.text, why: g.why, marker: g.marker ?? null, cued: !!g.cued, route: !!g.route }); }
    for (const f of items.followups) if (AP.byId[f.id]) out.push({ source: 'Aprime', id: f.id, text: AP.byId[f.id].spoken, why: null, marker: null });
    for (const m of items.mains) out.push({ source: 'Aanchor', id: m.id, text: A.byId[m.id].spoken, why: null, marker: null });
    return out;
}
export const expectedBatchKeys = (items, aprimeNa) => {
    const want = new Set();
    for (const n of APP_RUNS) for (const id of items.ids) want.add(`${n}|${id}`);
    for (const f of items.followups) if (!aprimeNa.includes(f.id)) want.add(`Aprime|${f.id}`);
    for (const m of items.mains) want.add(`Aanchor|${m.id}`);
    return want;
};

// ---------------------------------------------------------------- run-app.mjs = run.mjs + SYSTEM swap only
export const SYSTEM_BLOCK_RX = /\bSYSTEM\b|systemFor|system-file|INSTRUCTION_SHA256|LIVE_MODE/;
/** LCS line diff. removed/added = [{ n (1-based line in a / b), line }]. */
export function lineDiff(aText, bText) {
    const a = aText.split('\n'), b = bText.split('\n'), n = a.length, m = b.length;
    const T = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) T[i][j] = a[i] === b[j] ? T[i + 1][j + 1] + 1 : Math.max(T[i + 1][j], T[i][j + 1]);
    const removed = [], added = []; let i = 0, j = 0;
    while (i < n || j < m) {
        if (i < n && j < m && a[i] === b[j]) { i++; j++; }
        else if (j < m && (i >= n || T[i][j + 1] >= T[i + 1][j])) { added.push({ n: j + 1, line: b[j] }); j++; }
        else { removed.push({ n: i + 1, line: a[i] }); i++; }
    }
    return { removed, added };
}
/** null or the reason: every changed line of `diff run.mjs run-app.mjs` must be in the system-instruction block; harness-diff.txt (if given) must show the same changed lines. */
export function harnessDiffProblem(runText, runAppText, harnessDiffText = null) {
    const d = lineDiff(runText, runAppText);
    if (!d.removed.length && !d.added.length) return { problem: 'run-app.mjs is identical to run.mjs (no system swap)', d };
    const out = [...d.removed.map((x) => ({ side: 'run.mjs', ...x })), ...d.added.map((x) => ({ side: 'run-app.mjs', ...x }))].filter((x) => !SYSTEM_BLOCK_RX.test(x.line));
    if (out.length) return { problem: `run-app.mjs differs from run.mjs outside the system-instruction block: ${out.map((x) => `${x.side}:${x.n}`).join(', ')}`, d };
    if (harnessDiffText !== null) {
        const fromTxt = (p) => harnessDiffText.split('\n').filter((l) => l.startsWith(p)).map((l) => l.slice(2).replace(/\r$/, '')).sort();
        const mine = (arr) => arr.map((x) => x.line.replace(/\r$/, '')).sort();
        if (JSON.stringify(fromTxt('< ')) !== JSON.stringify(mine(d.removed)) || JSON.stringify(fromTxt('> ')) !== JSON.stringify(mine(d.added))) return { problem: 'answerprompt\\harness-diff.txt does not show the changed lines of diff run.mjs run-app.mjs', d };
    }
    return { problem: null, d };
}

// ---------------------------------------------------------------- the answer prompt (rev 3a): which prompt, from where, pinned
export const R2_PROMPTS_FILE = `${L6.R2_DIR}/interview60.prompts.json`;
export const ANS_SHA256 = '4d93c8d6bb96d09603db6a06b55563f27385581e9d16c96517f6664879462a8b';      // REGISTER-rematch rev 3a, Pins
export const LONG_SHA12 = '4d93c8d6bb96', SHORT_SHA12 = 'd2afcc1f0512', LONG_N = 22, SHORT_N = 21, LONG_CHARS = 17195, SHORT_CHARS = 16223;   // rev 3a G1
export const CUE_BLOCK_LINES = [145, 155];                                     // rev 3a G1: long lines 145-155 (1-based, inclusive) = the [CUES FIRST] block the short variant lacks
export const ANSWER_PROMPT_REL = 'electron/llm/prompts.ts', CUE_STRIP_REL = 'electron/llm/verbalStreamFilter.ts';
const gitMain = (...a) => execFileSync('git', ['-C', MAIN, ...a], { encoding: 'utf8' }).trim();

/** G2 (ii): hits of the roster question strings in the prompt text. `questions` = { id: text }. Counts: full string, 40-char prefix (raw), and the same on whitespace-collapsed lower case. */
export function questionHits(promptText, questions) {
    const squash = (s) => String(s).replace(/\s+/g, ' ').trim().toLowerCase(), P = promptText, PS = squash(promptText);
    const hit = { full: [], prefix: [], fullSquashed: [], prefixSquashed: [] };
    for (const [id, q] of Object.entries(questions)) {
        const s = String(q);
        if (s && P.includes(s)) hit.full.push(id);
        if (s && P.includes(s.slice(0, 40))) hit.prefix.push(id);
        const t = squash(s);
        if (t && PS.includes(t)) hit.fullSquashed.push(id);
        if (t && PS.includes(t.slice(0, 40))) hit.prefixSquashed.push(id);
    }
    return hit;
}
/** G2 (i)+(ii) and G1 on a prompts.json object { id: { system } }; returns the record or throws naming what was violated. */
export function variantsProblem(P, ids, questions, ansText) {
    const by = {};
    for (const [id, v] of Object.entries(P)) { if (typeof v?.system !== 'string') throw new Error(`prompts.json[${id}] has no system string`); const h = sha256(Buffer.from(v.system, 'utf8')); (by[h] ??= []).push(id); }
    const hs = Object.keys(by);
    if (hs.length !== 2) throw new Error(`G1: ${hs.length} system variants in the captured prompts (registered: 2; a third variant = refuse)`);
    const longH = hs.find((h) => h.startsWith(LONG_SHA12)), shortH = hs.find((h) => h.startsWith(SHORT_SHA12));
    if (!longH || !shortH) throw new Error(`G1: the variants' sha12 are ${hs.map((h) => h.slice(0, 12))}, registered long ${LONG_SHA12} / short ${SHORT_SHA12}`);
    if (by[longH].length !== LONG_N || by[shortH].length !== SHORT_N) throw new Error(`G1: variant sizes long ${by[longH].length} / short ${by[shortH].length}, registered ${LONG_N} / ${SHORT_N}`);
    // G2 (i): the long string is byte-identical across its ids (one sha, above) and equals answer-system.txt
    if (longH !== ANS_SHA256 || sha256(Buffer.from(ansText, 'utf8')) !== longH) throw new Error('G2(i): the long-variant string (sha256 across all its ids) is not answer-system.txt');
    const longText = P[by[longH][0]].system, shortText = P[by[shortH][0]].system;
    if (longText.length !== LONG_CHARS || shortText.length !== SHORT_CHARS) throw new Error(`G1: char counts long ${longText.length} / short ${shortText.length}, registered ${LONG_CHARS} / ${SHORT_CHARS}`);
    const ll = longText.split('\n'), cut = [...ll.slice(0, CUE_BLOCK_LINES[0] - 1), ...ll.slice(CUE_BLOCK_LINES[1])].join('\n');
    if (cut !== shortText) throw new Error(`G1: short is not long minus lines ${CUE_BLOCK_LINES.join('-')}`);
    const blockHead = ll[CUE_BLOCK_LINES[0] - 1].trim();
    if (!/^\[CUES FIRST\]/.test(blockHead) && !/^\[CUES FIRST\]/.test(ll[CUE_BLOCK_LINES[0]].trim())) throw new Error('G1: the removed block is not headed [CUES FIRST]');
    const noCapture = ids.filter((id) => !P[id]);
    const hits = questionHits(ansText, questions);
    // calibrated positive: a question appended to a copy of the prompt must hit (full and prefix, raw and squashed)
    const probeId = Object.keys(questions)[0], pos = questionHits(`${ansText}\n${questions[probeId]}`, { [probeId]: questions[probeId] });
    if (!(pos.full.length && pos.prefix.length && pos.fullSquashed.length && pos.prefixSquashed.length)) throw new Error('G2(ii): the substring check missed a known positive (its calibration failed)');
    const nHit = Object.values(hits).map((a) => a.length);
    if (nHit.some((n) => n > 0)) throw new Error(`G2(ii): live40 question string(s) occur in answer-system.txt: full [${hits.full}] prefix [${hits.prefix}] full-squashed [${hits.fullSquashed}] prefix-squashed [${hits.prefixSquashed}]`);
    return {
        longIds: by[longH], shortIds: by[shortH], longSha12: longH.slice(0, 12), shortSha12: shortH.slice(0, 12), captured: Object.keys(P).length, noCaptureIds: noCapture,
        removedBlockLines: CUE_BLOCK_LINES, removedBlockKind: 'turn-dependent [CUES FIRST] cue block (CUE_RULE), not profile/knowledge',
        g2: { i: `byte-identical across ${by[longH].length} long-variant ids (one sha256), equals answer-system.txt`, ii: { questions: Object.keys(questions).length, hitsFull: hits.full.length, hitsPrefix40: hits.prefix.length, hitsFullSquashed: hits.fullSquashed.length, hitsPrefix40Squashed: hits.prefixSquashed.length, positiveControl: 'a question appended to a copy hit (full, prefix, squashed)' } },
    };
}
/**
 * Verifies answerprompt\ (rev 3a): sha.txt (sha256/chars/bytes) vs answer-system.txt; byte equality with the r2 flight's prompts.json[RE01].system; G1 (two variants, long chosen)
 * and G2 (identical across the long ids; no live40 question string in the prompt). `questions` = the roster text by id. Names the answer prompt's source in MAIN and the cue block's.
 */
export function promptSource({ appDir = APP_DIR, promptsFile = R2_PROMPTS_FILE, questions, ids } = {}) {
    const shaTxt = fs.readFileSync(path.join(appDir, 'sha.txt'), 'utf8');
    const m = /sha256 ([0-9a-f]{64})\s+chars (\d+)\s+bytes (\d+)/.exec(shaTxt);
    if (!m) throw new Error('answerprompt\\sha.txt is not in the rev 3 format (sha256 / chars / bytes lines): the prompt source is not recognised');
    const sysBuf = fs.readFileSync(path.join(appDir, 'answer-system.txt')), sys = sysBuf.toString('utf8');
    if (sha256(sysBuf) !== m[1] || sys.length !== Number(m[2]) || sysBuf.length !== Number(m[3])) throw new Error('answerprompt\\answer-system.txt does not match the sha/chars/bytes in sha.txt');
    if (m[1] !== ANS_SHA256) throw new Error(`answer-system.txt sha256 ${m[1].slice(0, 8)}... is not the registered ${ANS_SHA256.slice(0, 8)}...`);
    if (!questions || !ids) throw new Error('promptSource needs the roster questions and ids (G2)');
    const P = JSON.parse(fs.readFileSync(promptsFile, 'utf8'));
    const first = Object.keys(P)[0];
    if (!P.RE01 || P.RE01.system !== sys) throw new Error(`answer-system.txt is not prompts.json[RE01].system of the r2 flight (${path.basename(promptsFile)}, first key ${first})`);
    const v = variantsProblem(P, ids, questions, sys);
    const dirty = gitMain('status', '--porcelain', '--', ANSWER_PROMPT_REL, CUE_STRIP_REL);
    if (dirty) throw new Error(`${ANSWER_PROMPT_REL} / ${CUE_STRIP_REL} have uncommitted changes in MAIN: the sources cannot be named by a commit`);
    const wordNumbers = [...sys.matchAll(/(\d+)(?:\s*to\s*(\d+))?\s*words?/gi)].map((x) => (x[2] ? `${x[1]}-${x[2]}` : x[1]));
    return {
        kind: 'ANSWER prompt: the system part 3.5-lite HIGH received in the r2 flight (captured, long variant)', extractedFrom: `${path.basename(promptsFile)} [RE01].system (flight 2026-10-13T03-23-31-b1-final-r2)`,
        answerPromptSource: { file: ANSWER_PROMPT_REL, symbols: ['VERBAL_WHAT_TO_ANSWER_PROMPT = VERBAL_TYPED_PROMPT + CUE_RULE'], note: 'the captured system string is the runtime assembly (prompt + user_context profile/knowledge); the symbol names its static part' },
        mainHead: gitMain('rev-parse', 'HEAD'), answerPromptLastCommit: gitMain('log', '-1', '--format=%H', '--', ANSWER_PROMPT_REL),
        systemSha256: m[1], systemSha12: m[1].slice(0, 12), systemChars: sys.length, systemBytes: sysBuf.length,
        routerInstructionSha12Flight: FLIGHT_INSTR_SHA12, equalsRouterInstruction: m[1].slice(0, 12) === FLIGHT_INSTR_SHA12, wordNumbers, hasKnowledgeBlock: /Candidate profile|<user_context>/i.test(sys),
        contextToggleState: 'NOT DERIVABLE FROM THE FILES: the controller states it in the result note', variants: v, text: sys,
    };
}

// ---------------------------------------------------------------- the cue block (rev 3a note): the app strips it from the spoken answer; so does the graded text
// Port of extractCues() in MAIN electron/llm/verbalStreamFilter.ts (the whole-text twin of stripCueBlock, the streaming strip; its comment: 0 of 200,000 fuzz cases differ).
const CUES_SENTINEL = '__CUES__', CUE_LINE = /^(\d+)\s*\|\s*(.+)$/;
const cuePhrase = (mm) => mm[2].trim().replace(/^["'`]|["'`]$/g, '');
export function extractCues(text) {
    const lines = text.split('\n');
    let i = 0;
    while (i < lines.length && lines[i].trim() === '') i++;
    if (i === lines.length) return { cues: [], prose: text };
    const first = lines[i].trimStart();
    if (!first.startsWith(CUES_SENTINEL)) return { cues: [], prose: text };
    lines[i] = first.slice(CUES_SENTINEL.length);
    const cues = [];
    for (; i < lines.length; i++) {
        const t = lines[i].trim();
        if (t === '') continue;
        const mm = t.match(CUE_LINE);
        if (!mm) break;
        const phrase = cuePhrase(mm);
        if (phrase) cues.push(phrase);
    }
    return { cues, prose: lines.slice(i).join('\n') };
}
/** The TS text of the port's source in MAIN (sentinel, CUE_LINE, cuePhrase, extractCues), for the pin and for calibration. */
export function cueStripSourceText(root = MAIN) {
    const src = fs.readFileSync(path.join(root, CUE_STRIP_REL), 'utf8');
    const pick = (rx, what) => { const x = rx.exec(src); if (!x) throw new Error(`${CUE_STRIP_REL}: ${what} not found`); return x[0]; };
    return [pick(/const CUES_SENTINEL = [^\n]*\n/, 'CUES_SENTINEL'), pick(/const CUE_LINE = [^\n]*\n/, 'CUE_LINE'), pick(/const cuePhrase = [^\n]*\n/, 'cuePhrase'), pick(/export function extractCues[\s\S]*?\n}\n/, 'extractCues')].join('');
}
export const CUE_STRIP_SRC_SHA12 = 'c7b8efc1be07';
export function cueStripRecord() {
    const text = cueStripSourceText(), sh = sha12(Buffer.from(text, 'utf8'));
    if (sh !== CUE_STRIP_SRC_SHA12) throw new Error(`${CUE_STRIP_REL}: the cue-strip source (sha12 ${sh}) differs from the one this tool was ported from (${CUE_STRIP_SRC_SHA12}); re-port extractCues`);
    if (gitMain('status', '--porcelain', '--', CUE_STRIP_REL)) throw new Error(`${CUE_STRIP_REL} has uncommitted changes in MAIN`);
    return { file: CUE_STRIP_REL, functions: ['extractCues (whole text)', 'stripCueBlock (streaming twin)'], sourceSha12: sh, mainHead: gitMain('rev-parse', 'HEAD'), lastCommit: gitMain('log', '-1', '--format=%H', '--', CUE_STRIP_REL) };
}

// ---------------------------------------------------------------- pins of the app artefacts (recorded at the build, re-checked by launcher and compose)
export function appPinsNow({ appDir, runAppFile, runsDir, runFileNames }) {
    const files = fs.readdirSync(appDir).filter((f) => fs.statSync(path.join(appDir, f)).isFile()).sort();
    return { appDir, runAppFile, runsDir, answerprompt: Object.fromEntries(files.map((f) => [f, shaFile(path.join(appDir, f))])), runApp: shaFile(runAppFile), runFiles: Object.fromEntries(runFileNames.map((f) => [f, shaFile(path.join(runsDir, f))])) };
}
/** null or the reason: any answerprompt\ file added/removed/changed, run-app.mjs changed, an app run file changed since the build. */
export function appPinsProblem(rec) {
    const p = rec.appPins;
    if (!p) return 'the build record has no app pins';
    let now; try { now = appPinsNow({ appDir: p.appDir, runAppFile: p.runAppFile, runsDir: p.runsDir, runFileNames: Object.keys(p.runFiles) }); } catch (e) { return `app artefact unreadable: ${e.message.slice(0, 80)}`; }
    const bad = [];
    for (const f of new Set([...Object.keys(p.answerprompt), ...Object.keys(now.answerprompt)])) if (p.answerprompt[f] !== now.answerprompt[f]) bad.push(`answerprompt\\${f}`);
    if (p.runApp !== now.runApp) bad.push('run-app.mjs');
    for (const f of Object.keys(p.runFiles)) if (p.runFiles[f] !== now.runFiles[f]) bad.push(`runs\\${f}`);
    return bad.length ? `changed since the build: ${bad.join(', ')}` : null;
}

// ---------------------------------------------------------------- the REAL labels + F11 reconciliation
/** lib6p.loadRealFromFiles + the registration's extra checks: every in-window invalid line is shown=pipeline; the raw counts are returned for printing (F11). */
export function realChecked(ids, { logFile = L6.DIAG_LOG, timelineFile = L6.TIMELINE } = {}) {
    const logText = fs.readFileSync(logFile, 'utf8'), TL = JSON.parse(fs.readFileSync(timelineFile, 'utf8'));
    const rr = L6.realRoutes({ logText, timeline: TL, ids });
    L6.checkRealExpectations(rr);
    const lines = L6.parseRouteLines(logText), inQ = lines.filter((l) => l.qAt !== null && l.qAt >= TL.startedMs && l.qAt <= TL.endedMs), inTs = lines.filter((l) => l.tsMs >= TL.startedMs && l.tsMs <= TL.endedMs);
    const inv = inQ.filter((l) => l.route === 'invalid'), bad = inv.filter((l) => l.kv.shown !== 'pipeline');
    if (bad.length) throw new Error(`${bad.length} in-window invalid Router line(s) are not shown=pipeline (turns ${bad.map((l) => l.turn)}): the registration says all 13 are shown=pipeline`);
    const reasons = {}; for (const l of inv) reasons[l.kv.reason ?? '-'] = (reasons[l.kv.reason ?? '-'] ?? 0) + 1;
    return { rr, counts: { routerLinesInLog: lines.length, withQatInWindow: inQ.length, timestampInWindow: inTs.length, turns: rr.nTurns, invalidLines: inv.length, invalidReasonsByLine: reasons } };
}

// ---------------------------------------------------------------- verdict sets (the rematch batch): lib6p.loadGradeSet with kind 'rm' and an explicit launcher file
export function loadGradeSetRm({ dir, launcherFile = path.join(GRM, 'launch-grader-rm.mjs'), skipAudit = false }) {
    const kind = 'rm', BLIND = path.join(dir, 'blind'), KEYHOLD = path.join(dir, 'keyhold'), VERD = path.join(dir, 'verdicts');
    const recFile = path.join(KEYHOLD, `build-record-${kind}.json`), keyFile = path.join(KEYHOLD, `key-${kind}.json`);
    if (!fs.existsSync(recFile)) throw new Error(`no build record at ${recFile}`);
    const rec = JSON.parse(fs.readFileSync(recFile, 'utf8')), DRY = !!rec.dry;
    const files = Object.keys(rec.packets).flatMap((f) => GRADERS.map((g) => ({ file: f, g, tag: `${f}.${g}`, pairs: path.join(BLIND, `pairs.${f}.json`), verdicts: path.join(VERD, `verdicts.${f}.${g}.json`) })));
    const missing = files.filter((x) => !fs.existsSync(x.verdicts)).map((x) => x.tag);
    if (missing.length) throw new Error(`${kind}: verdict files missing: ${missing.join(', ')} (${files.length - missing.length}/${files.length} present); the key is not opened`);
    const byTag = {}, keysOfFile = {};
    for (const x of files) {
        if (shaFile(x.pairs) !== rec.packets[x.file].sha256) throw new Error(`pairs.${x.file}.json differs from the packet sha in the ${kind} build record`);
        const keys = new Set(JSON.parse(fs.readFileSync(x.pairs, 'utf8')).items.map((i) => i.key));
        keysOfFile[x.file] = keys;
        let v; try { v = JSON.parse(fs.readFileSync(x.verdicts, 'utf8')); } catch (e) { throw new Error(`${path.basename(x.verdicts)}: not valid JSON (${e.message.slice(0, 60)})`); }
        if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error(`${path.basename(x.verdicts)}: not a JSON object`);
        const extra = Object.keys(v).filter((k) => !keys.has(k));
        if (extra.length) throw new Error(`${path.basename(x.verdicts)}: grades keys that are not in its pairs file: ${extra.join(',')}`);
        for (const k of keys) { const s = v[k]; if (!s || ![s.correctness, s.on_topic, s.delivery].every((y) => [0, 1, 2].includes(y))) throw new Error(`${path.basename(x.verdicts)}: no valid verdict (integers 0-2) for ${k}`); }
        byTag[x.tag] = v;
    }
    if (!DRY && !skipAudit) {
        const lf = path.join(dir, 'launches.jsonl');
        if (!fs.existsSync(lf)) throw new Error(`${kind}: no launches.jsonl: the graders were not run through the launcher`);
        const launches = fs.readFileSync(lf, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
        const lsha = sha12(fs.readFileSync(launcherFile));
        const bad = files.map((x) => [x.tag, launchProblem(x.tag, launches, x, lsha)]).filter(([, p]) => p);
        if (bad.length) throw new Error(`${kind}: grader attempts not clean: ${bad.map(([t, p]) => `${t}: ${p}`).join(' | ')}`);
    }
    if (shaFile(keyFile) !== rec.keySha256) throw new Error(`${kind}: the key file differs from the sha recorded at build time`);
    const key = JSON.parse(fs.readFileSync(keyFile, 'utf8')).map, grades = {};
    for (const f of Object.keys(rec.packets)) for (const k of keysOfFile[f]) {
        const km = key[k]; if (!km || km.file !== f) throw new Error(`${kind}: key ${k} is not in the map for ${f}`);
        const g = (grades[km.source] ??= {});
        if (g[km.id]) throw new Error(`${kind}: ${km.source} ${km.id} was graded twice`);
        const toG = (v) => ({ correctness: v.correctness, on_topic: v.on_topic, delivery: v.delivery });
        g[km.id] = { g1: toG(byTag[`${f}.g1`][k]), g2: toG(byTag[`${f}.g2`][k]) };
    }
    return { rec, grades, key, audited: !DRY && !skipAudit };
}
