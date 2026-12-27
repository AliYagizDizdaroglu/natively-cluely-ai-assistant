// lib6p.mjs: shared pieces of the 6-path tooling (REGISTER-6paths.md rev 2a, sha256 80fa2266...1fbd). Extends grade4s\lib4s.mjs (imported, never edited).
// Pins; the Live rows for ALL 47 items (lib4s.liveRows reads mains only); A' (captured-high follow-ups) with its HIGH gate; the REAL router labels
// from the r2 flight's verbal-diag.log; the verdict/key reader shared by the old (4s) and new (6p) grade sets. Prints ids and numbers only, never question or answer text.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as L4 from '../grade4s/lib4s.mjs';
import { launchProblem } from '../grade4s/score-4s.mjs';

export * from '../grade4s/lib4s.mjs';
export const G6 = path.dirname(fileURLToPath(import.meta.url));
export const G4DIR = L4.G4;
export const REG_FILE = `${L4.ET}/REGISTER-6paths.md`;
export const REG_SHA_PREFIX = '80fa2266', REG_SHA_SUFFIX = '1fbd';
export const SEED6 = 'blind:6path:et-relcheck:v1';
export const R2_DIR = `${L4.MAIN}/electron/test/golden/interview60.runs/2026-10-13T03-23-31-b1-final-r2`;
export const APRIME_FILE = `${R2_DIR}/interview60.answers.gemini-3.5-flash-lite_captured-high.json`;
export const APRIME_SHA = '65f0da8da6494ca04e5a389371372de0029f941bb279d6b6b3b0876c64e9bc64';
export const FLIGHT_DONE = `${R2_DIR}/interview60.flight.done.json`;
export const TIMELINE = `${R2_DIR}/interview60.timeline.json`;
export const DIAG_LOG = `${R2_DIR}/verbal-diag.log`;
export const NA_APRIME = ['EF02', 'EF07'];                       // registration: no captured prompt, so no A' answer
export const FAMILIES = { bare: { model: 'gemini-3.8-live', level: 'bare' }, low: { model: 'gemini-3.8-live-extended-thinking', level: 'low' }, medium: { model: 'gemini-3.8-live-extended-thinking', level: 'medium' } };
export const REPS = ['r1', 'r2'];
export const RUN_NAMES = REPS.flatMap((r) => Object.keys(FAMILIES).map((f) => `${f}-${r}`));
export const EXPECT_REAL = { 'easy-answer': 18, hard: 16, invalid: 13 };
export const EXPECT_INVALID = ['RH03', 'RH05', 'RH07', 'RH12', 'RH17', 'RH18', 'RH19', 'RE09', 'RE14', 'RE20', 'RH08', 'EF04', 'RH10'];
export const GRADERS = ['g1', 'g2'];

/** The registration must hash as the rev 2a this tooling was built to (a changed registration = re-read it and conform the tools). */
export function verifyReg(file = REG_FILE) {
    const s = L4.shaFile(file);
    if (!s.startsWith(REG_SHA_PREFIX) || !s.endsWith(REG_SHA_SUFFIX)) throw new Error(`REGISTER-6paths.md changed: sha256 ${s} (this tooling is built to ${REG_SHA_PREFIX}...${REG_SHA_SUFFIX}); re-read it and conform the tools`);
    return s;
}
/** The 4-source pins (prereg + 7 pinned files) plus the registration. */
export function verifyPins(opts = {}) { const out = L4.verifyPins(opts); out.Register = verifyReg(opts.register ?? REG_FILE); return out; }

/** Items: lib4s.loadItems plus follow-ups; a follow-up's parent must be a main (the packet question = parent text + own text). */
export async function loadItems6(opts) {
    const it = await L4.loadItems(opts);
    const followups = it.all.filter((i) => i.parent), byId = Object.fromEntries(it.all.map((i) => [i.id, i]));
    if (it.mains.length !== 31 || followups.length !== 16) throw new Error(`expected 31 mains + 16 follow-ups, found ${it.mains.length} + ${followups.length}`);
    for (const f of followups) { const p = byId[f.parent]; if (!p || p.parent) throw new Error(`follow-up ${f.id}: parent ${f.parent} is not a main`); if (f.route !== 'HARD') throw new Error(`follow-up ${f.id}: route ${f.route}, the registration says every follow-up is HARD in I`); }
    const group = Object.fromEntries(it.all.map((i) => [i.id, i.parent ? 'FOLLOW-UP' : i.route]));
    const question = Object.fromEntries(it.all.map((i) => [i.id, i.parent ? `[Earlier question] ${byId[i.parent].text}\n[Follow-up question] ${i.text}` : i.text]));
    return { ...it, followups, group, question, ids: it.all.map((i) => i.id) };
}

// ---------------------------------------------------------------- Live rows for all 47 items (derived from lib4s.liveRows, which skips follow-ups)
const parseRunName = (name) => { const m = /^(bare|low|medium)-(r[12])$/.exec(name); if (!m) throw new Error(`unknown Live run ${name}`); return { fam: m[1], rep: m[2], ...FAMILIES[m[1]] }; };
const QUIET_MS = 30000;
export function liveRowsAll(name, items, { runsDir = `${L4.ET}/runs`, quietMs = 120000, skipFresh = false } = {}) {
    const reg = parseRunName(name), f = `${runsDir}/${name}.json`, g = `${runsDir}/${name}.answers.json`;
    if (!fs.existsSync(f) || !fs.existsSync(g)) throw new Error(`${name}.json / .answers.json not found in ${runsDir}`);
    if (!skipFresh) for (const x of [f, g]) { const age = Date.now() - fs.statSync(x).mtimeMs; if (age < quietMs) throw new Error(`${path.basename(x)} was written ${Math.round(age / 1000)} s ago; it may still be in production (needs > ${quietMs / 1000} s)`); }
    const R = JSON.parse(fs.readFileSync(f, 'utf8')), AN = JSON.parse(fs.readFileSync(g, 'utf8')).answers;
    if (R.model !== reg.model || R.level !== reg.level || R.dry) throw new Error(`${name}: run model/level/dry = ${R.model}/${R.level}/${R.dry}, registered ${reg.model}/${reg.level}/false`);
    const { itemTurns, classify } = L4.detector();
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
            if (!text) text = '(no answer)';
        } else if (c.outcome === 'silent') { outcome = 'nonanswer'; text = '(no answer)'; detMs = QUIET_MS; }
        else throw new Error(`${name} ${it.id}: unknown outcome ${c.outcome}`);
        if (typeof text !== 'string' || !text.trim()) throw new Error(`${name} ${it.id}: empty graded text for outcome ${c.outcome}`);
        const startMs = c.out ? c.out.first : null, endMs = m.lastOutputTextMs;
        if (outcome === 'answered' && !(Number.isFinite(startMs) && Number.isFinite(endMs))) throw new Error(`${name} ${it.id}: an answer outcome without finite start/end (${startMs}/${endMs})`);
        rows[it.id] = { id: it.id, route: it.route, outcome, rawOutcome: c.outcome, text, detMs, startMs, endMs, errAfterAnswer: c.errAfterAnswer, cut: m.interrupted > 0 || m.endReason === 'cap' };
    }
    const unplayed = items.all.filter((i) => !played.has(i.id)).map((i) => i.id);
    if (unplayed.length) throw new Error(`${name} did not play ${unplayed.length} of 47 items [${unplayed}]`);
    const abnormal = R.sessions.filter((s) => s.closed && s.closed.code !== 1000).length;
    return { rows, meta: { run: name, model: R.model, level: R.level, systemSha12: R.systemSha12, sessions: R.sessions.length, retries: R.sessions.filter((s) => s.attempt === 2).length, abnormalCloses: abnormal, runSha256: L4.shaFile(f), answersSha256: L4.shaFile(g) } };
}
export const outcomeCounts = (rows) => { const c = { answered: 0, apology: 0, nonanswer: 0 }; for (const r of Object.values(rows)) c[r.outcome]++; return c; };

// ---------------------------------------------------------------- A' (captured-high follow-ups)
export function flightCodeFromGit(commit) {
    try { return execFileSync('git', ['-C', L4.MAIN, 'show', `${commit}:electron/test/golden/interview60.flight.mjs`], { encoding: 'utf8', maxBuffer: 1 << 26 }); }
    catch (e) { throw new Error(`cannot read the flight code at commit ${commit} (git show failed: ${String(e.message).split('\n')[0].slice(0, 80)}); the HIGH gate cannot be checked`); }
}
/** The captured-high arm's thinking level, from the flight CODE at the flight's commit (not the filename): must be HIGH on gemini-3.5-flash-lite. Returns the level read. */
export function aprimeThinkingGate(flightSrc) {
    const model = /ANSWER_MODELS\s*=\s*\[\s*'([^']+)'\s*,\s*'([^']+)'\s*\]/.exec(flightSrc);
    if (!model) throw new Error('A\' gate: ANSWER_MODELS not found in the flight code');
    const arm = /\{\s*model:\s*ANSWER_MODELS\[(\d)\]\s*,\s*tag:\s*'captured-high'\s*,\s*captured:\s*true\s*,\s*args:\s*\[([^\]]*)\]\s*\}/.exec(flightSrc);
    if (!arm) throw new Error('A\' gate: the captured-high arm definition was not found in the flight code');
    const args = arm[2].split(',').map((s) => s.trim().replace(/^'|'$/g, '')).filter(Boolean);
    const at = args.indexOf('--thinking'), level = at >= 0 ? args[at + 1] : null;
    if (level !== 'HIGH') throw new Error(`A' gate: the flight code gives captured-high thinking level ${level}, not HIGH`);
    const m = model[Number(arm[1]) + 1];
    if (m !== 'gemini-3.5-flash-lite') throw new Error(`A' gate: captured-high runs on ${m}, not gemini-3.5-flash-lite`);
    return { level, model: m };
}
export function loadAprime(items, { file = APRIME_FILE, doneFile = FLIGHT_DONE, flightSrc = null, wantSha = APRIME_SHA } = {}) {
    const raw = fs.readFileSync(file), sha = L4.sha256(raw);
    if (sha !== wantSha) throw new Error(`A' file sha256 ${sha} != the registered ${wantSha}`);
    const done = JSON.parse(fs.readFileSync(doneFile, 'utf8'));
    if (!/^[0-9a-f]{40}$/.test(done.commit ?? '')) throw new Error('A\' gate: the flight record has no commit');
    if (!(done.arms ?? '').split(',').includes('captured-high')) throw new Error(`A' gate: the flight record's arms (${done.arms}) do not include captured-high`);
    const gate = aprimeThinkingGate(flightSrc ?? flightCodeFromGit(done.commit));
    const ans = JSON.parse(raw.toString('utf8')), byId = {};
    const want = items.followups.map((f) => f.id).filter((id) => !NA_APRIME.includes(id));
    const missing = items.followups.map((f) => f.id).filter((id) => ans[id] === undefined);
    if (JSON.stringify(missing.sort()) !== JSON.stringify([...NA_APRIME].sort())) throw new Error(`A': follow-ups without an answer are [${missing}], the registration says exactly [${NA_APRIME}]`);
    for (const id of want) {
        const a = ans[id];
        if (a.model !== 'gemini-3.5-flash-lite_captured-high') throw new Error(`A' ${id}: model field ${a.model}`);
        if (typeof a.spoken !== 'string' || !a.spoken.trim()) throw new Error(`A' ${id}: blank spoken text`);
        if (!Number.isFinite(a.ttft) || !Number.isFinite(a.total)) throw new Error(`A' ${id}: no ttft/total`);
        byId[id] = { spoken: a.spoken, ttft: a.ttft, total: a.total };
    }
    return { sha, byId, missing, gate, commit: done.commit };
}

// ---------------------------------------------------------------- REAL labels (registration: Routing labels)
/** `[ts] [Router] turn=N route=R k=v ...` lines of a verbal-diag.log text. */
export function parseRouteLines(text) {
    const out = []; let order = 0;
    for (const line of text.split('\n')) {
        const m = /^\[([^\]]+)\] \[Router\] turn=(\d+) route=(\S+)(.*)$/.exec(line);
        if (!m) continue;
        const kv = {}; for (const x of m[4].matchAll(/(\w+)=(\S+)/g)) kv[x[1]] = x[2];
        out.push({ order: order++, tsMs: Date.parse(m[1]), turn: Number(m[2]), route: m[3], kv, qAt: kv.q_at !== undefined && /^\d+$/.test(kv.q_at) ? Number(kv.q_at) : null });
    }
    return out;
}
/** Play windows [playedAt, next playedAt); the last item's window ends at endedMs (N3, inclusive). */
export function playWindows(timeline, rules = {}) {
    const lastToEnded = rules.lastWindowToEnded ?? true;
    const its = [...timeline.items].sort((a, b) => a.playedAt - b.playedAt);
    if (!Number.isFinite(timeline.startedMs) || !Number.isFinite(timeline.endedMs)) throw new Error('timeline: no startedMs/endedMs');
    return its.map((it, i) => ({ id: it.id, from: it.playedAt, to: i + 1 < its.length ? its[i + 1].playedAt : (lastToEnded ? timeline.endedMs : it.playedAt), last: i + 1 === its.length }));
}
const inWindow = (w, q) => q >= w.from && (w.last ? q <= w.to && (w.to > w.from) : q < w.to);
/**
 * REAL route per item. In-window lines (q_at in startedMs..endedMs) are grouped by turn; superseded=yes lines are dropped (a line without `superseded=` counts as not superseded);
 * per turn the LAST remaining line counts; the turn's item = the window containing its q_at. Refuses unless every item has exactly one turn.
 * rules (calibration mutants): lastLine, dropSuperseded, lastWindowToEnded.
 */
export function realRoutes({ logText, timeline, ids, rules = {} }) {
    const R = { lastLine: true, dropSuperseded: true, lastWindowToEnded: true, ...rules };
    const lines = parseRouteLines(logText), wins = playWindows(timeline, R);
    const winSet = new Set(wins.map((w) => w.id));
    if (JSON.stringify([...winSet].sort()) !== JSON.stringify([...ids].sort())) throw new Error('timeline items differ from the 47 ids of I');
    const inRange = lines.filter((l) => l.qAt !== null && l.qAt >= timeline.startedMs && l.qAt <= timeline.endedMs);
    const noQ = lines.filter((l) => l.qAt === null && l.tsMs >= timeline.startedMs && l.tsMs <= timeline.endedMs);
    if (noQ.length) throw new Error(`${noQ.length} route line(s) inside the flight window have no q_at (turns ${noQ.map((l) => l.turn)})`);
    const byTurn = new Map();
    for (const l of inRange) { if (!byTurn.has(l.turn)) byTurn.set(l.turn, []); byTurn.get(l.turn).push(l); }
    const byId = {}, droppedTurns = [];
    for (const [turn, ls] of [...byTurn.entries()].sort((a, b) => a[0] - b[0])) {
        const kept = R.dropSuperseded ? ls.filter((l) => l.kv.superseded !== 'yes') : ls;
        if (!kept.length) { droppedTurns.push(turn); continue; }
        const pick = R.lastLine ? kept.at(-1) : kept[0];
        if (new Set(kept.map((l) => l.qAt)).size !== 1) throw new Error(`turn ${turn}: its route lines carry different q_at values`);
        if (!['easy-answer', 'hard', 'invalid'].includes(pick.route)) throw new Error(`turn ${turn}: unknown route ${pick.route}`);
        const w = wins.filter((x) => inWindow(x, pick.qAt));
        if (w.length !== 1) throw new Error(`turn ${turn}: q_at ${pick.qAt} falls in ${w.length} play windows`);
        (byId[w[0].id] ??= []).push({ turn, raw: pick.route, qAt: pick.qAt, lines: ls.length });
    }
    const bad = ids.filter((id) => (byId[id]?.length ?? 0) !== 1);
    if (bad.length) throw new Error(`the build needs exactly one turn per item; wrong for [${bad.map((id) => `${id}:${byId[id]?.length ?? 0}`)}]`);
    const real = {}, counts = { 'easy-answer': 0, hard: 0, invalid: 0 };
    for (const id of ids) { const t = byId[id][0]; counts[t.raw]++; real[id] = { raw: t.raw, route: t.raw === 'easy-answer' ? 'EASY' : t.raw === 'hard' ? 'HARD' : 'INVALID', turn: t.turn, qAt: t.qAt, lines: t.lines }; }
    return { real, counts, nLines: inRange.length, nTurns: byTurn.size, droppedTurns, windows: wins };
}
/** The registration's expected 18/16/13 and its 13 invalid ids. */
export function checkRealExpectations(rr) {
    for (const k of Object.keys(EXPECT_REAL)) if (rr.counts[k] !== EXPECT_REAL[k]) throw new Error(`REAL counts ${JSON.stringify(rr.counts)} differ from the registered ${JSON.stringify(EXPECT_REAL)}`);
    const inv = Object.keys(rr.real).filter((id) => rr.real[id].route === 'INVALID').sort();
    if (JSON.stringify(inv) !== JSON.stringify([...EXPECT_INVALID].sort())) throw new Error(`REAL-invalid ids [${inv}] differ from the registered [${EXPECT_INVALID}]`);
}
export function loadRealFromFiles({ logFile = DIAG_LOG, timelineFile = TIMELINE, ids, rules } = {}) {
    return realRoutes({ logText: fs.readFileSync(logFile, 'utf8'), timeline: JSON.parse(fs.readFileSync(timelineFile, 'utf8')), ids, rules });
}

// ---------------------------------------------------------------- verdict sets (old = 4s, new = 6p)
const sha12 = (b) => L4.sha256(b).slice(0, 12);
function readVerdicts(file, keys) {
    let v; try { v = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new Error(`${path.basename(file)}: not valid JSON (${e.message.slice(0, 60)})`); }
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error(`${path.basename(file)}: not a JSON object`);
    const extra = Object.keys(v).filter((k) => !keys.has(k));
    if (extra.length) throw new Error(`${path.basename(file)}: grades keys that are not in its pairs file: ${extra.join(',')}`);
    for (const k of keys) { const s = v[k]; if (!s || ![s.correctness, s.on_topic, s.delivery].every((x) => [0, 1, 2].includes(x))) throw new Error(`${path.basename(file)}: no valid verdict (integers 0-2) for ${k}`); }
    return v;
}
/**
 * Reads a grade set (kind '4s' = grade4s, '6p' = grade6p) in the prereg order: all verdict files present and valid -> launch audit (non-dry) -> key (sha vs the build record) ->
 * { rec, grades: {source label: {id: {g1,g2}}} } with the key's own source labels. Throws on anything missing/duplicated.
 */
export function loadGradeSet({ dir, kind, skipAudit = false }) {
    const BLIND = path.join(dir, 'blind'), KEYHOLD = path.join(dir, 'keyhold'), VERD = path.join(dir, 'verdicts');
    const recFile = path.join(KEYHOLD, `build-record-${kind}.json`), keyFile = path.join(KEYHOLD, `key-${kind}.json`);
    if (!fs.existsSync(recFile)) throw new Error(`no build record at ${recFile}`);
    const rec = JSON.parse(fs.readFileSync(recFile, 'utf8')), DRY = !!rec.dry;
    const files = Object.keys(rec.packets).flatMap((f) => GRADERS.map((g) => ({ file: f, g, tag: `${f}.${g}`, pairs: path.join(BLIND, `pairs.${f}.json`), verdicts: path.join(VERD, `verdicts.${f}.${g}.json`) })));
    const missing = files.filter((x) => !fs.existsSync(x.verdicts)).map((x) => x.tag);
    if (missing.length) throw new Error(`${kind}: verdict files missing: ${missing.join(', ')} (${files.length - missing.length}/${files.length} present); the key is not opened`);
    const byTag = {}, keysOfFile = {};
    for (const x of files) {
        if (L4.shaFile(x.pairs) !== rec.packets[x.file].sha256) throw new Error(`pairs.${x.file}.json differs from the packet sha in the ${kind} build record`);
        const keys = new Set(JSON.parse(fs.readFileSync(x.pairs, 'utf8')).items.map((i) => i.key));
        keysOfFile[x.file] = keys; byTag[x.tag] = readVerdicts(x.verdicts, keys);
    }
    if (!DRY && !skipAudit) {
        const lf = path.join(dir, 'launches.jsonl');
        if (!fs.existsSync(lf)) throw new Error(`${kind}: no launches.jsonl: the graders were not run through the launcher`);
        const launches = fs.readFileSync(lf, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
        const lsha = sha12(fs.readFileSync(path.join(dir, `launch-grader-${kind}.mjs`)));
        const bad = files.map((x) => [x.tag, launchProblem(x.tag, launches, x, lsha)]).filter(([, p]) => p);
        if (bad.length) throw new Error(`${kind}: grader attempts not clean: ${bad.map(([t, p]) => `${t}: ${p}`).join(' | ')}`);
    }
    if (L4.shaFile(keyFile) !== rec.keySha256) throw new Error(`${kind}: the key file differs from the sha recorded at build time`);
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
