// Builds slots.json (the grader-slot validity a8-decide reads) from the OUTPUTS of the three existing grader-check tools, per slot ATTEMPT,
// so no model / memory / audit fact is typed by hand (review I5):
//   h40d-grader-models.mjs   `<tag>: {"claude-opus-5-5":n} PINNED|NOT PINNED  (...)`      -> the model read from the transcript
//   check-grader-memory.mjs  `<tag>: ABSENT|LOADED  projectMemory=.. claudeMem=..  (...)`  -> memory
//   audit-graders.mjs        `<tag> (<id>): N tool inputs [...]; clean|FLAGGED ..; bash=[..]; dispatch=match` -> audit
// An attempt is valid only if ALL THREE lines are found for its tags and read: model exactly claude-opus-5-5 and PINNED, memory ABSENT,
// audit clean with dispatch=match. A missing line is invalid ("not found"), never valid by absence. Per (file, grader) slot the LATEST VALID
// attempt is used; a slot with 3 attempts (the original plus two replacements, rev1 A8r.4) and none valid is `exhausted` (INCOMPLETE, no remedy).
//
// attempts file (JSON array; paths relative to it): [{ file:'blind-01', grader:'g1', attempt:1, slot:'a8b01-g1',
//     models:{file,tag}, memory:{file,tag}, audit:{file,tag}, verdicts:'<the verdicts file THIS attempt wrote>' }, ...]
// N2: the chosen attempt's verdicts file is sha256-bound in slots.json (verdictsSha); a8-decide reads blind/verdicts.<file>.<g>.json and refuses unless
//     that file has this sha, so verdicts left over from an earlier (invalid) attempt can never be scored.
// N3: the manifest is cross-checked against the grader launcher's log (launch-grader-eq PAIRS mode appends {slot, attempt, ...} to launches.arms.jsonl):
//     every logged a8b* attempt must be in the manifest and every manifest attempt in the log; one attempt = one tag across its three tool outputs;
//     the tag is the one the slot derives (slotTag); attempt numbers run 1..n. PAIRS mode refuses blind-N.gX style tags, hence a8bNN-gX.
//   node a8-slots.mjs --attempts <attempts.json> --launches <launches.arms.jsonl> [--out <slots.json>]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GRADER_MODEL, sha } from './a8-common.mjs';

const lineOf = (text, prefix) => text.split('\n').find((l) => l.startsWith(prefix)) ?? null;
export function parseModels(text, tag) {
    const l = lineOf(text, `${tag}: {`);
    if (!l) return null;
    const m = /^.*?: (\{.*?\}) (NOT PINNED|PINNED)\b/.exec(l);
    if (!m) return null;
    const keys = Object.keys(JSON.parse(m[1]));
    return { models: keys, model: keys.join('+'), pinned: m[2] === 'PINNED' && keys.length === 1 && keys[0] === GRADER_MODEL };
}
export function parseMemory(text, tag) {
    const l = lineOf(text, `${tag}: `);
    const m = l && /^.*?: (LOADED|ABSENT)\b/.exec(l);
    return m ? m[1] : null;
}
export function parseAudit(text, tag) {
    const l = lineOf(text, `${tag} (`);
    if (!l) return null;
    return { clean: /; clean;/.test(l) && /dispatch=match/.test(l) && !/FLAGGED/.test(l) };
}
/** The launch tag of a slot: blind-07 / g2 -> a8b07-g2. */
export const slotTag = (file, grader) => `a8b${String(file).replace(/^blind-/, '')}-${grader}`;
const A8_TAG = /^a8b\d+-g[12]$/;
/** Problems (empty = consistent) between the manifest and the launch log. `launches`: parsed lines of launches.arms.jsonl. */
export function crossCheck(attempts, launches) {
    const problems = [];
    const key = (slot, n) => `${slot}#${n}`;
    const inManifest = new Set(), inLog = new Set();
    for (const a of attempts) {
        const want = slotTag(a.file, a.grader);
        if (a.slot !== want) problems.push(`${a.file}.${a.grader} attempt ${a.attempt}: labelled ${a.slot}, but the slot derives ${want}`);
        const tags = new Set([a.slot, a.models.tag, a.memory.tag, a.audit.tag]);
        if (tags.size !== 1) problems.push(`${a.file}.${a.grader} attempt ${a.attempt}: the three tool outputs must be read under one tag (the slot's ${a.slot}); got ${[...tags].join(', ')}`);
        inManifest.add(key(a.slot, a.attempt));
    }
    for (const l of launches) if (A8_TAG.test(l.slot ?? '')) inLog.add(key(l.slot, l.attempt));
    for (const k of inLog) if (!inManifest.has(k)) { const [t, n] = k.split('#'); problems.push(`${t} attempt ${n} is in the launch log but not in the manifest (an attempt left out of the manifest)`); }
    for (const k of inManifest) if (!inLog.has(k)) { const [t, n] = k.split('#'); problems.push(`${t} attempt ${n} is in the manifest but the launch log has no launch for it (never launched)`); }
    const per = new Map();
    for (const k of new Set([...inManifest, ...inLog])) { const [t, n] = k.split('#'); (per.get(t) ?? per.set(t, []).get(t)).push(Number(n)); }
    for (const [t, ns] of per) { ns.sort((x, y) => x - y); if (ns.some((n, i) => n !== i + 1)) problems.push(`${t}: attempt numbers ${ns.join(',')} are not 1..n (a gap or a restart)`); if (ns.length > 3) problems.push(`${t}: ${ns.length} attempts, the slot allows 3`); }
    return problems;
}
const rd = (f, cache) => (cache.has(f) ? cache.get(f) : (cache.set(f, fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : ''), cache.get(f)));

/** attempts: see the header. `base` resolves relative file paths. Returns { slots: [...] }. */
export function buildSlots(attempts, base = '.') {
    const cache = new Map();
    const abs = (f) => (path.isAbsolute(f) ? f : path.resolve(base, f));
    const bySlot = new Map();
    for (const a of attempts) { const k = `${a.file}|${a.grader}`; (bySlot.get(k) ?? bySlot.set(k, []).get(k)).push(a); }
    const slots = [];
    for (const list of bySlot.values()) {
        list.sort((x, y) => x.attempt - y.attempt);
        const read = list.map((a) => {
            const mo = parseModels(rd(abs(a.models.file), cache), a.models.tag), me = parseMemory(rd(abs(a.memory.file), cache), a.memory.tag), au = parseAudit(rd(abs(a.audit.file), cache), a.audit.tag);
            const why = [];
            if (!mo) why.push(`model line not found for ${a.models.tag}`); else if (!mo.pinned) why.push(`model ${mo.model} is not exactly ${GRADER_MODEL} (PINNED)`);
            if (!me) why.push(`memory line not found for ${a.memory.tag}`); else if (me !== 'ABSENT') why.push(`memory ${me}`);
            if (!au) why.push(`audit line not found for ${a.audit.tag}`); else if (!au.clean) why.push('audit not clean (flagged or dispatch not matching)');
            const vp = a.verdicts ? abs(a.verdicts) : null;
            if (!vp || !fs.existsSync(vp)) why.push('verdicts file missing (the attempt names none, or it does not exist)');
            return { a, mo, me, au, valid: why.length === 0, why: why.join('; '), vsha: vp && fs.existsSync(vp) ? sha(fs.readFileSync(vp)) : null };
        });
        const validOnes = read.filter((r) => r.valid);
        const use = validOnes.length ? validOnes[validOnes.length - 1] : read[read.length - 1];
        slots.push({
            file: list[0].file, grader: list[0].grader,
            model: use.mo ? use.mo.model : 'not found', memory: use.me ?? 'not found', audit: use.au ? (use.au.clean ? 'clean' : 'flagged') : 'not found',
            attempt: validOnes.length ? use.a.attempt : null, attempts: list.length, verdictsSha: validOnes.length ? use.vsha : null,
            exhausted: !validOnes.length && list.length >= 3,
            invalidReasons: read.filter((r) => !r.valid).map((r) => r.why),
        });
    }
    return { slots };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const argv = process.argv.slice(2);
    const arg = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
    const af = arg('--attempts');
    if (!af) { console.log('usage: a8-slots.mjs --attempts <attempts.json> [--out <slots.json>]'); process.exit(2); }
    const attempts = JSON.parse(fs.readFileSync(af, 'utf8'));
    const lf = arg('--launches');
    if (!lf) { console.log('REFUSED: --launches <launches.arms.jsonl> is required: the manifest is cross-checked against the grader launcher\'s log'); process.exit(2); }
    const launches = fs.readFileSync(lf, 'utf8').split('\n').filter(Boolean).map((x) => JSON.parse(x));
    const problems = crossCheck(attempts, launches);
    if (problems.length) { for (const p of problems) console.log(`CROSS-CHECK: ${p}`); console.log(`REFUSED: ${problems.length} manifest / launch-log problem(s); slots.json not written`); process.exit(2); }
    const { slots } = buildSlots(attempts, path.dirname(path.resolve(af)));
    const out = arg('--out') ?? path.join(path.dirname(path.resolve(af)), 'slots.json');
    fs.writeFileSync(out, JSON.stringify(slots, null, 1));
    console.log(`a8-slots: ${attempts.length} attempts -> ${slots.length} slots; valid ${slots.filter((s) => s.attempt !== null).length}, invalid ${slots.filter((s) => s.attempt === null && !s.exhausted).length}, exhausted ${slots.filter((s) => s.exhausted).length}; written ${out}`);
    for (const s of slots.filter((x) => x.attempt === null)) console.log(`  ${s.file}.${s.grader}: ${s.exhausted ? 'EXHAUSTED' : 'invalid'} after ${s.attempts} attempt(s): ${s.invalidReasons.join(' | ')}`);
}
