// fix-1123 spoken-commands bench: shared constants and pure helpers. NO network, NO model. Derived from overnight-1020/af/bench/common.mjs.
// Binding requirements: ../REGISTRATION-spoken-commands.md (Revision 3). Every value below is the registration's, verbatim.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

export const SP = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp';
export const LAB = `${SP}/fix-1123`;
export const BENCH = `${LAB}/bench`;
export const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
export const GOLDEN = `${MAIN}/electron/test/golden`;
export const SRC = `${GOLDEN}/interview60.runs/2026-11-22T07-52-57-b1-final/interview60.prompts.json`;
export const REGISTRATION = `${LAB}/REGISTRATION-spoken-commands.md`;
export const REG_SHA12 = '3af6c320e1bd';            // Revision 3 (the file changed from Revision 2 / 19f2d92a2629 while this bench was being built)
export const GRADER_PROMPT = `${GOLDEN}/interview60.grader-prompt.md`;
export const GRADER_PROMPT_SHA12 = 'dfed74d41014';  // registration section 3
export const WRAP = `${SP}/claude-grader.cjs`;
export const PIN = 'claude-opus-5-5';
export const SEED = 'blind:fix-1123:spoken-commands';

export const D = {
    arms: `${BENCH}/arms`, runs: `${BENCH}/runs`, refiltered: `${BENCH}/refiltered`, blind: `${BENCH}/blind`, keyhold: `${BENCH}/keyhold`,
    grade: `${BENCH}/grade`, verdicts: `${BENCH}/grade/verdicts`, ledger: `${BENCH}/ledger.jsonl`, design: `${BENCH}/design.json`, void: `${BENCH}/VOID.json`,
    resume: `${BENCH}/resume.json`, status: `${BENCH}/status`,
};

// ---- the frozen rule (section 1) and its anchor
export const RULE = '- Say command and tool names as words, and describe command-line flags, options and file paths by what they do, never as literal syntax or spelled-out symbols: say "unpack the archive with tar", not "tar dash x f".';
export const ANCHOR = '\n- Still first person, still open with substance, still no questions back.';

// ---- items
export const EXCLUDED = ['EF02', 'RH15', 'RH20'];                    // live40 (47) minus these = the 44 captured ids
export const TARGET = 'RE18';
export const PROBE = 'RH13';
export const TOOL_IDS = ['RE02', 'EF01', 'RE06', 'RE17', 'EF07', 'RE18'];   // R6: a new both-graders-wrong id here still FAILs N2

// ---- models (as the app sends them: front leg 3.5-lite HIGH, back leg 3.1-lite LOW)
export const MODELS = { m35: { id: 'gemini-3.5-flash-lite', thinking: 'HIGH' }, m31: { id: 'gemini-3.1-flash-lite', thinking: 'LOW' } };
export const MKS = Object.keys(MODELS);
export const ARMS = ['C', 'T'];
export const DEFAULT_CAP = 260;           // section 5: HTTP attempts per lite model
export const RESUME_CAP_AFTER_CAP_VOID = 330;   // Revision 3 change 2
// TST = UTC+3 (machine clock: Turkey Standard Time)
export const RESUME_DEADLINE_ISO = '2026-11-23T11:00:00Z';   // 14:00 TST
export const GRADING_DEADLINE_ISO = '2026-11-23T12:15:00Z';  // 15:15 TST (cut 2: grading still running = the rule stays out)
export const VERDICT_DEADLINE_ISO = '2026-11-23T12:30:00Z';  // 15:30 TST

// ---- designs. full = section 2; cut1 = section 6 cut 1 (rep 2 dropped, RE18 reps 2..10 as extras).
//   groups: one pairs file per (model, group); a group holds one full-set rep plus its RE18 extra reps.
//   n1Slack: N1 passes when T >= C - n1Slack; n3: an id counts when all its remaining C answers are acceptable and at most tMax of its remaining T are, ids with fewer than minPairs pairs are skipped; n4 compares over RH13's remaining pairs, T >= C - 1.
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
export const DESIGNS = {
    full: { name: 'full', mainReps: [1, 2], extraReps: range(3, 10), groups: { 1: { main: 1, extras: range(3, 6) }, 2: { main: 2, extras: range(7, 10) } }, n1Slack: 6, n1Of: 172, n3: { minPairs: 3, tMax: 1 }, noise: true, sessionsPlanned: 8, sessionsMax: 10 },
    cut1: { name: 'cut1', mainReps: [1], extraReps: range(2, 10), groups: { 1: { main: 1, extras: range(2, 10) } }, n1Slack: 4, n1Of: 86, n3: { minPairs: 2, tMax: 0 }, noise: false, sessionsPlanned: 4, sessionsMax: 6 },
};
export const readDesign = () => { if (!fs.existsSync(D.design)) throw new Error(`${D.design} missing: run build-arms.mjs --design cut1|full`); const j = JSON.parse(fs.readFileSync(D.design, 'utf8')); if (!DESIGNS[j.design]) throw new Error(`design.json names unknown design ${j.design}`); return DESIGNS[j.design]; };
export const tagOf = (mk, arm, rep) => `sc-${mk}-${arm}${rep}`;
/** The runner invocations of one model in call order: arms interleaved C1 T1 (C2 T2), then the single-id RE18 extras C T per rep. */
export function runsFor(design, mk) {
    const out = [];
    for (const rep of design.mainReps) for (const arm of ARMS) out.push({ mk, arm, rep, tag: tagOf(mk, arm, rep), only: 'ALL' });
    for (const rep of design.extraReps) for (const arm of ARMS) out.push({ mk, arm, rep, tag: tagOf(mk, arm, rep), only: TARGET });
    return out;
}
/** The (model, rep) answer slots a pairs file holds: its main rep (all ids) and its extras (RE18 only). */
export const filesOf = (design) => MKS.flatMap((mk) => Object.entries(design.groups).map(([g, grp]) => ({ mk, g: Number(g), tag: `${mk}-g${g}`, main: grp.main, extras: grp.extras })));
export const graderTags = (design) => filesOf(design).flatMap((f) => [`${f.tag}.g1`, `${f.tag}.g2`]);

// ---- hashing / io
export const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');
export const sha12 = (b) => sha256(b).slice(0, 12);
export const sha16 = (b) => sha256(b).slice(0, 16);
export const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
export const writeJsonNew = (p, v) => { if (fs.existsSync(p)) throw new Error(`${p} exists: refusing to overwrite`); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify(v, null, 1)); };
/** Registration hash procedure (last line excluded). */
export const registrationSha12 = (file = REGISTRATION) => { const s = fs.readFileSync(file, 'utf8'); const i = s.trimEnd().lastIndexOf('\n'); return crypto.createHash('sha256').update(s.slice(0, i + 1), 'utf8').digest('hex').slice(0, 12); };

// ---- text / stats helpers
export const words = (s) => (s.trim().match(/\S+/g) || []).length;          // the runner's words()
export const count = (s, sub) => s.split(sub).length - 1;
export const median = (a) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
/** nearest-rank percentile, p in (0,1] */
export const pctile = (a, p) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.max(0, Math.ceil(p * s.length) - 1))]; };

// ---- MAIN (read-only)
export async function loadLive40() { const { LIVE40 } = await import(pathToFileURL(`${GOLDEN}/live40.questions.mjs`).href); return LIVE40; }
/** The 44 ids derived (not typed) from live40; refuses unless the captures' keys equal it. */
export function expectedIds(live40, captures) {
    const ids = live40.map((i) => i.id).filter((id) => !EXCLUDED.includes(id));
    if (live40.length !== 47 || ids.length !== 44) throw new Error(`live40 has ${live40.length} items and ${ids.length} after exclusions; need 47 and 44`);
    if (captures) {
        const keys = Object.keys(captures);
        const a = new Set(ids), b = new Set(keys);
        if (a.size !== b.size || [...a].some((x) => !b.has(x))) throw new Error(`the captures' ${keys.length} ids differ from live40 minus {${EXCLUDED}}`);
    }
    for (const id of [TARGET, PROBE, ...TOOL_IDS]) if (!ids.includes(id)) throw new Error(`${id} is not among the 44 ids`);
    return ids;
}
const req = createRequire(`${MAIN}/package.json`);
export const dist = (rel) => req(`${MAIN}/dist-electron/electron/llm/${rel}`);
export const DIST_FILES = ['unknownMarkerFilter.js', 'verbalStreamFilter.js'].map((f) => `${MAIN}/dist-electron/electron/llm/${f}`);
export const distShas = () => Object.fromEntries(DIST_FILES.map((f) => [path.basename(f), sha16(fs.readFileSync(f))]));

/** hole = a missing answer, finish != STOP, or a transientError (registration section 4). */
export const isHole = (e) => !e || !!e.transientError || e.finish !== 'STOP';   // exactly section 4; an EMPTY heard answer is not a hole (it goes to the graders)
export const incomplete = (store, ids) => ids.filter((id) => isHole(store?.[id]));
