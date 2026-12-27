// mutants-score-b1-r6.mjs: the r4 mutant suite (mutants-score-b1-r4.mjs) re-aimed at --label b1-final-r6 (AMENDMENT-r6 section 4.1: exactly r4's rules, its own commit / T / day / deadline). Every cal run passes --label b1-final-r6;
// S04 (the deadline constant) and S26 / L10 (label acceptance) are re-written for r6, and S27-S31 / L11-L13 break the r6-only constants once each.
// (original header) "break each new rule once" for the r4 extension of score-b1.mjs / launch-grader-b1.mjs (AMENDMENT-r4 rev 2 section 1, G1-G5, K1). NO MODEL IS CALLED, NO NETWORK: every child runs under the
// A8 no-network preload (NODE_OPTIONS --import), and the fetch attempts of all processes are totalled at the end.
//   node mutants-score-b1-r4.mjs [--work <dir>]      each mutation is applied once to a COPY of the scorer or launcher; the cal cases that name the rule must then FAIL (exit 1, a BAD line). A control run on the
//                                                    unmutated copy with the same --only must pass first. Survivors are listed, never hidden.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const WORK = path.resolve(argv.includes('--work') ? argv[argv.indexOf('--work') + 1] : 'C:/Users/sotka/natively-fixtures/b1score-cal');
const SCORER = path.join(HERE, 'score-b1.mjs'), LAUNCHER = path.join(HERE, 'launch-grader-b1.mjs'), CAL = path.join(HERE, 'cal-score-b1.mjs');
const NONET = pathToFileURL('C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/flight-eq/A8/cal-mut/nonet.mjs').href;
const LOG = path.join(WORK, 'mutants-nonet.log');
fs.rmSync(LOG, { force: true });
const env = { ...process.env, NODE_OPTIONS: `--import=${NONET}`, A8_NONET_LOG: LOG };
const sText = fs.readFileSync(SCORER, 'utf8'), lText = fs.readFileSync(LAUNCHER, 'utf8');
const SP_LINE = "const SP = path.resolve(HERE, '..', '..', '..');", SP_ABS = "const SP = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp';";

// [id, 'score'|'launch', from, to, --only substring, what it breaks]
const M = [
    ['S01', 'score', "(IS_R4 && R4.pins[name]) || TOOLS[name].prefix", "TOOLS[name].prefix", 'PASS baseline', 'G1: r4 uses the old cues/smoke pins (the on-disk tools are the new files)'],
    ['S02', 'score', "startsWith(pinOf(name))", "startsWith('')", 'REFUSED', 'G1: the tool sha check passes any file'],
    ['S03', 'score', "IS_R4 ? R4.deadlineMs : Number.isFinite", "Number.isFinite", 'G2 FAIL', 'G2: r4 keeps the run end + 24 h / reset + 6 h deadline'],
    ['S04', 'score', "Date.parse('2026-11-05T20:59:00Z')", "Date.parse('2026-11-05T21:59:00Z')", 'G2 ', 'G2: the r6 deadline constant is an hour late'],
    ['S05', 'score', "if (at.length !== 1) throw refusal(`the launcher log holds", "if (at.length < 1) throw refusal(`the launcher log holds", 'G3 REFUSED two', 'G3: two start lines are accepted'],
    ['S06', 'score', "l.includes(`commit ${R4.commit} T ${R4.T} ===`) ? [i] : []));\n    if (at.length !== 1) throw refusal", "l.includes(`commit ${R4.commit}`) ? [i] : []));\n    if (at.length !== 1) throw refusal", 'G3 PASS', 'G3: the block is keyed on the commit alone (the VOIDed 11-01 block shares it)'],
    ['S07', 'score', "if (mapped.length !== 1) throw", "if (mapped.length < 1) throw", 'MAP REFUSED two', '(a): two candidate folders are accepted'],
    ['S08', 'score', "if (mapped[0] !== folder) throw", "if (false) throw", 'MAP REFUSED the folder given', '(a): any b1-final folder is scored'],
    ['S09', 'score', "return t >= from && t < to; }).sort();", "return t < to; }).sort();", 'MAP PASS another', '(a): the block start is not a lower bound'],
    ['S10', 'score', "return t >= from && t < to; }).sort();", "return t >= from; }).sort();", 'G4 REFUSED', '(a): the next start line is not an upper bound'],
    ['S11', 'score', "if (check.summaryDir !== folder) throw", "if (false) throw", 'G4 REFUSED', 'G4: check-smoke-cues may read another folder'],
    ['S12', 'score', "[TOOLS.cues.file, FOLDER_LABEL, '--runs', runs]", "[TOOLS.cues.file, REGISTERED_RUN_LABEL, '--runs', runs]", 'PASS baseline', 'G4: check-smoke-cues is called with the unmapped label'],
    ['S13', 'score', "ltext = IS_R4 ? r4block.text : li >= 0", "ltext = li >= 0", 'G3 PASS', 'G3: r4 reads the LAST start line of the shared log, not its own block'],
    ['S14', 'score', "r4.launcherHasRevive1 && r4.appRevive.length > 0", "r4.appRevive.length > 0", 'G5 VOID r4 block lacks', 'G5: the launcher line is not required'],
    ['S15', 'score', "r4.appRevive.length > 0 && r4.appRevive.every", "r4.appRevive.every", 'G5 VOID no', 'G5: a missing app line counts as met'],
    ['S16', 'score', "r4.appRevive.every((v) => v === 'on')", "r4.appRevive.some((v) => v === 'on')", 'G5 VOID the app logs on and then off', 'G5: one "on" among others is enough'],
    ['S17', 'score', "launcherHasRevive1: /=== TURN REVIVE 1 ===/.test(ltext)", "launcherHasRevive1: /=== TURN REVIVE 1 ===/.test(lt)", 'G5 VOID r4 block lacks', 'G5: the TURN REVIVE line is searched in the whole shared log'],
    ['S18', 'score', "e.k === k && inHr(e.ts)", "e.k === k", 'G5 MET', 'G5 counts: lines before the hour are counted'],
    ['S19', 'score', "!R4.models.includes(m.model)", "false", 'K1 VOID', 'K1: no model is ever wrong'],
    ['S20', 'score', "models: log.srcLines.filter((s) => inHr(s.ts))", "models: log.srcLines", 'K1 PASS a bad model only BEFORE', 'K1: a probe (before the hour) counts as in-hour'],
    ['S21', 'score', "won by (\\S+) at /.exec(msg)", "won by (\\S+) at XX/.exec(msg)", 'K1 VOID an in-hour won-by', 'K1: won-by lines are not read'],
    ['S32', 'score', "verbal hedge: won by (\\S+) at /.exec(msg)", "(?:verbal hedge: won by |haiku shadow: (?:failed: )?)(\\S+)/.exec(msg)", 'K1 PASS in-hour haiku', 'K1: haiku shadow lines are read as won-by lines (B2)'],
    ['S22', 'score', "msg.startsWith('[Main] answer source: ')) log.srcLines", "msg.startsWith('[Main] answer source: XX')) log.srcLines", 'K1 VOID an in-hour answer-source', 'K1: answer-source lines are not read'],
    ['S23', 'score', "!R4.models.includes(m.model)", "!R4.models.some((a) => m.model.startsWith(a))", 'K1 VOID a model that only starts', 'K1: an allowed name as a prefix passes'],
    ['S24', 'score', "superseded (\\d+), (?:router-appended \\d+, )?cue lines", "superseded (\\d+), cue lines", 'a failed answer', 'G1 side effect: the new cues summary (router-appended) is not parsed, so failed answers read 0'],
    ['S25', 'score', "REGISTERED_RUN_LABEL === 'b1-final' ? HERE : path.join(HERE, '..', 'grade-'", "true ? HERE : path.join(HERE, '..', 'grade-'", 'SCORER-DEFAULT-DIR', '(b): r4 reads the grading dir of b1-final itself'],
    ['S26', 'score', "&& v !== 'b1-final-r6' && v !== 'b1-final-r4') { console.log(`REFUSED", "&& true && v !== 'b1-final-r4') { console.log(`REFUSED", 'PASS baseline', 'label: b1-final-r6 is not accepted'],
    ['S27', 'score', "commit: IS_R6 ? 'b3cd1b9fcdc9415bffc5b8879626d22da279206a' :", "commit: IS_R6 ? '8e82d2251646b2e3dd2fbf22bb1831b8bfac9232' :", 'G3 PASS one start line', 'r6: the block is keyed on r4\'s commit'],
    ['S28', 'score', "T: IS_R6 ? '2026-11-04 15:30' :", "T: IS_R6 ? '2026-11-04 15:31' :", 'G3 PASS one start line', 'r6: the block is keyed on another T'],
    ['S29', 'score', "day: IS_R6 ? '2026-11-04' :", "day: IS_R6 ? '2026-11-02' :", 'MAP PASS another', 'r6: the folder mapping looks at r4\'s day'],
    ['S30', 'score', "export const IS_R4 = REGISTERED_RUN_LABEL === 'b1-final-r4' || IS_R6;", "export const IS_R4 = REGISTERED_RUN_LABEL === 'b1-final-r4';", 'G5 VOID the app logs', 'r6 does not get the r4 rule set (G1-G5, K1)'],
    ['S31', 'score', "IS_R6 ? Date.parse('2026-11-05T20:59:00Z') : Date.parse", "IS_R6 ? Date.parse('2026-11-03T20:59:00Z') : Date.parse", 'G2 FAIL', 'r6: the deadline is r4\'s'],
    ['L01', 'launch', "RUN_LABEL === 'b1-final' ? HERE :", "true ? HERE :", 'LAUNCHER accepts the mapped', '(b): the launcher writes into b1-final\'s own folders'],
    ['L02', 'launch', "if (m.names.length !== 1) return", "if (m.names.length < 1) return", 'LAUNCHER REFUSED two candidate', '(a): two candidate folders are accepted'],
    ['L03', 'launch', "return m.names[0] === name ? null :", "return true ? null :", 'LAUNCHER REFUSED b1-final', '(a): any b1-final folder is graded'],
    ['L04', 'launch', "if (at.length !== 1) return { problem", "if (at.length < 1) return { problem", 'LAUNCHER REFUSED two r4 start', 'G3: two start lines are accepted'],
    ['L05', 'launch', "l.includes(`commit ${R4.commit} T ${R4.T} ===`) ? [i] : []));\n    if (at.length !== 1) return", "l.includes(`commit ${R4.commit}`) ? [i] : []));\n    if (at.length !== 1) return", 'LAUNCHER accepts the mapped', 'G3: the block is keyed on the commit alone'],
    ['L06', 'launch', "return t >= from && t < to; }).sort() };", "return t < to; }).sort() };", 'LAUNCHER accepts when an older', '(a): the block start is not a lower bound'],
    ['L07', 'launch', "return t >= from && t < to; }).sort() };", "return t >= from; }).sort() };", 'LAUNCHER accepts when a later', '(a): the next start line is not an upper bound'],
    ['L08', 'launch', "if (!IS_R4) return null;", "", 'LAUNCHER unchanged for b1-final-r3', 'old labels now need the r4 launcher block'],
    ['L09', 'launch', "runFolderPattern(FOLDER_LABEL).test(name)", "runFolderPattern(REGISTERED_RUN_LABEL).test(name)", 'LAUNCHER accepts the mapped', 'label: the r4 folder is demanded to be named ...-b1-final-r4'],
    ['L10', 'launch', "&& v !== 'b1-final-r6' && v !== 'b1-final-r4') { console.log", "&& true && v !== 'b1-final-r4') { console.log", 'LAUNCHER accepts the mapped', 'label: b1-final-r6 is not accepted'],
    ['L11', 'launch', "commit: IS_R6 ? 'b3cd1b9fcdc9415bffc5b8879626d22da279206a' :", "commit: IS_R6 ? '8e82d2251646b2e3dd2fbf22bb1831b8bfac9232' :", 'LAUNCHER accepts the mapped', 'r6: the block is keyed on r4\'s commit'],
    ['L12', 'launch', "day: IS_R6 ? '2026-11-04' :", "day: IS_R6 ? '2026-11-02' :", 'LAUNCHER REFUSED two candidate', 'r6: the folder mapping looks at r4\'s day'],
    ['L13', 'launch', "const IS_R4 = RUN_LABEL === 'b1-final-r4' || IS_R6;", "const IS_R4 = RUN_LABEL === 'b1-final-r4';", 'LAUNCHER accepts the mapped', 'r6 does not get the r4 rule set in the launcher'],
];

const once = (text, from, id) => { if (text.split(from).length !== 2) throw new Error(`${id}: "${from.slice(0, 60)}" must occur exactly once (found ${text.split(from).length - 1})`); };
const runCal = (scorer, launcher, only) => {
    const a = [CAL, '--work', WORK, '--scorer', scorer, '--launcher', launcher, '--only', only, '--quiet', '--label', 'b1-final-r6'];
    const r = spawnSync(process.execPath, a, { encoding: 'utf8', env, timeout: 600000, maxBuffer: 64 << 20 });
    return { status: r.status, out: String(r.stdout), bad: String(r.stdout).split('\n').filter((l) => l.startsWith('BAD ')) };
};
const mkCopy = (id, s, l) => { const d = path.join(WORK, 'r6mut', id); fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'score-b1.mjs'), s.replace(SP_LINE, SP_ABS)); fs.writeFileSync(path.join(d, 'launch-grader-b1.mjs'), l); return d; };

let survivors = 0, controlsBad = 0;
const baseDir = mkCopy('control', sText, lText);
for (const [id, kind, from, to, only, what] of M) {
    once(kind === 'score' ? sText : lText, from, id);
    const ctl = runCal(path.join(baseDir, 'score-b1.mjs'), path.join(baseDir, 'launch-grader-b1.mjs'), only);
    if (ctl.status !== 0) { controlsBad++; console.log(`CONTROL FAILED ${id} (--only "${only}"): ${ctl.out.split('\n').slice(-3).join(' | ')}`); continue; }
    const d = mkCopy(id, kind === 'score' ? sText.replace(from, () => to) : sText, kind === 'launch' ? lText.replace(from, () => to) : lText);
    const r = runCal(path.join(d, 'score-b1.mjs'), path.join(d, 'launch-grader-b1.mjs'), only);
    const killed = r.status === 1 && r.bad.length > 0;
    if (!killed) survivors++;
    console.log(`${killed ? 'KILLED  ' : 'SURVIVED'} ${id} ${what} -> cal exit ${r.status}, ${r.bad.length} case(s) BAD${killed ? `: ${r.bad[0].slice(5, 90).trim()}` : ''}`);
}
const fetches = fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8').split('\n').filter(Boolean).reduce((a, l) => a + Number(l.split(' ').at(-1)), 0) : 0, procs = fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8').split('\n').filter(Boolean).length : 0;
console.log(`MUTANTS: ${M.length} mutations, ${survivors} survived, ${controlsBad} bad controls; no-network preload: ${procs} processes, ${fetches} fetch attempts`);
process.exit(survivors || controlsBad || fetches ? 1 : 0);
