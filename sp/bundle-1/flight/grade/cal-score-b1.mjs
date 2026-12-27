// cal-score-b1.mjs: known-answer calibration of score-b1.mjs (PREREGISTER-b1-final 3.5: "calibrated by breaking each bar once, one known-answer case per FAIL / INCONCLUSIVE / VOID line").
// NO MODEL IS CALLED and no real data is read or written: every case is a SYNTHETIC run folder built under the scratch directory (invented ids I01..I47, invented text, a stub reader that replays
// the shape of the real reader's output with numbers patched). The real check-smoke-cues, gate-heard code and read-smoke-b1 analyze() run on the synthetic log; the real scorer CLI is spawned.
//   node cal-score-b1.mjs [--scorer <path>] [--work <dir>] [--only <substring>] [--quiet]          the suite
//   node cal-score-b1.mjs --mutants                                                                  the suite against each mutant of the scorer: each must FAIL at least one case
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const argOf = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
const GRADE_DIR = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/bundle-1/flight/grade';
const WORK = path.resolve(argOf('--work') ?? 'C:/Users/sotka/AppData/Local/Temp/claude/b1score-cal');
const SCORER = path.resolve(argOf('--scorer') ?? path.join(GRADE_DIR, 'score-b1.mjs'));
const QUIET = argv.includes('--quiet');
const ONLY = argOf('--only');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const sh12 = (b) => sha(b).slice(0, 12);
const PIN = 'claude-opus-5-5';
const LAUNCHER_FILE = path.join(path.dirname(SCORER), 'launch-grader-b1.mjs');
const LSHA = sh12(fs.readFileSync(fs.existsSync(LAUNCHER_FILE) ? LAUNCHER_FILE : path.join(GRADE_DIR, 'launch-grader-b1.mjs')));
// r4 (2026-11-02): the suite now runs under --label (default b1-final-r4, the label this extension is for). The r4 cases (G2-G5, K1) are added at the end of the case list; --label b1-final|b1-final-r2|b1-final-r3 runs the
// original cases on the old builder (they refuse today only on the cues/smoke pins: the on-disk tools are the newer files, see r4-tools.report.md).
// r6 (2026-11-03, AMENDMENT-r6 section 4.1): --label b1-final-r6 runs the SAME r4 cases on r6's own commit / T / day / deadline (SIT below); isR4 is "the r4 rule set", true for both.
const LABEL = argOf('--label') ?? 'b1-final-r4';
const isR6 = LABEL === 'b1-final-r6';
const isR4 = LABEL === 'b1-final-r4' || isR6;
const SIT = isR6
    ? { n: 'r6', commit: 'b3cd1b9fcdc9415bffc5b8879626d22da279206a', day: 4, T: '2026-11-04 15:30', Twrong: '2026-11-04 15:31', clock: 'Wed 11/04/2026 15:30:01.34', trailClock: 'Wed 11/04/2026 22:30:01.00', trailT: '2026-11-05 07:00', lateClock: 'Wed 11/04/2026 22:00:01.00', runH: 15, beforeH: 14, deadline: '2026-11-05T20:59:00Z', shiftMs: 172800000 }
    : { n: 'r4', commit: '8e82d2251646b2e3dd2fbf22bb1831b8bfac9232', day: 2, T: '2026-11-02 20:15', Twrong: '2026-11-02 20:16', clock: 'Mon 11/02/2026 20:15:01.34', trailClock: 'Mon 11/02/2026 22:30:01.00', trailT: '2026-11-03 07:00', lateClock: 'Mon 11/02/2026 22:00:01.00', runH: 20, beforeH: 19, deadline: '2026-11-03T20:59:00Z', shiftMs: 0 };
const LA = ['--label', LABEL];
const LAUNCHER_UNDER_TEST = path.resolve(argOf('--launcher') ?? (fs.existsSync(LAUNCHER_FILE) ? LAUNCHER_FILE : path.join(GRADE_DIR, 'launch-grader-b1.mjs')));
const R4COMMIT = SIT.commit;
const CUES_PIN = '4e741581e8a1481f74cabd0af7ea6b51cf560620e0095faaa7525637260212c5', SMOKE_PIN = '569df7a85cd5874e1255089c19c167bc1efe7b08043037e2cb08fa23591c0f0d';
// the machine's local clock is what the launcher log's start lines print; the run stamp is UTC. Both are built from local components here, so the cal holds in any time zone except that the r4 day (UTC) must contain the local evening.
const stampOfLocal = (y, mo, d, h, mi, s) => new Date(y, mo - 1, d, h, mi, s).toISOString().slice(0, 19).replace(/:/g, '-');
const R4_RUN = `${stampOfLocal(2026, 11, SIT.day, SIT.runH, 46, 22)}-b1-final`;      // the real r4 folder is 2026-11-02T17-46-22-b1-final (20:46:22 local, UTC+3)
const DEAD_MS = isR4 ? Date.parse(SIT.deadline) : Date.parse('2026-10-12T19:00:00Z');     // r4 section 5 deadline; the old labels' reset + 6 h
const dIso = (off) => new Date(DEAD_MS + off).toISOString();
const D = isR4 ? { doneStart: '2026-11-02T17:27:04.344Z', doneEnd: '2026-11-02T17:46:22.619Z', recStart: '2026-11-03T13:36:00.000Z', recEnd: '2026-11-03T13:37:00.000Z', armStart: '2026-11-03T13:40:00.000Z', armEnd: '2026-11-03T13:41:00.000Z', now: '2026-11-03T14:00:00.000Z' }
    : { doneStart: '2026-10-11T18:20:07.782Z', doneEnd: '2026-10-11T18:52:14.216Z', recStart: '2026-10-11T19:36:00.000Z', recEnd: '2026-10-11T19:37:00.000Z', armStart: '2026-10-11T19:40:00.000Z', armEnd: '2026-10-11T19:41:00.000Z', now: '2026-10-12T00:00:00.000Z' };
for (const k of Object.keys(D)) D[k] = new Date(Date.parse(D[k]) + SIT.shiftMs).toISOString();
const DEADRX = new RegExp('deadline ' + new Date(DEAD_MS).toISOString().replace(/\./g, '\\.'));
const rxHolds = (k) => new RegExp(`holds ${k} start lines for ${SIT.n}`), rxMaps = new RegExp(`is not the one ${SIT.n}'s launcher block maps to`);
const TEMPLATE = fs.readFileSync(path.join(WORK, 'reader-template.txt'), 'utf8');   // the REAL reader's stdout on the real run (counts only), the shape the stub replays
const STUB = path.join(WORK, 'stub-reader.mjs');
fs.writeFileSync(STUB, "import fs from 'node:fs'; import path from 'node:path'; const run = process.argv[2]; process.stdout.write(fs.readFileSync(path.join(run, '..', 'reader.out.txt'), 'utf8')); process.exit(Number(fs.readFileSync(path.join(run, '..', 'reader.exit.txt'), 'utf8')));\n");

// ---------------------------------------------------------------- the synthetic run
const T0 = 1791743053983;                                  // timeline.startedMs
const OFF = 1150;
const iso = (ms) => new Date(ms).toISOString();
const ID = (i) => `I${String(i + 1).padStart(2, '0')}`;
const N = 47;
const SHORT = 'What is a mutable type in this language?';                                   // 8 words: the gate says no cue rule
const LONG = 'Explain the trade-offs here, and tell me which one you would pick, and why?';  // has , and "and": the gate says cue rule
const isShort = (i) => i % 2 === 0;                        // even index = short question = rule skipped; odd = long = rule sent
const isLive = (i) => i % 2 === 1;                         // odd index = shown by Live
const base = () => ({
    reader: { safety: [0, 0, 0, 0], fallback: [0, 0, 0, 0, 0], p50: 3000, p90: 4000, n: 46, appends: 0, ig: { noDecision: 0, noDispatch: 0, dupDecision: 0, dupDispatch: 0, unparsed: 0, noQ: 0, supDefects: 0, cap: 'MATCH', files: 'MATCH' }, downMin: 0, sessionFailedVoid: false, exit: 0 },
    log: { ruleOverride: {}, dropRule: [], noDispatch: [], double: [], cues: {}, full: {}, extra: [], silent: 0, episode: false, supersedeNoText: [], supersedeWithText: [], probes: 2, dupCues: [], markerOnSent: [],
        // r4 only. sources: answer-source / won-by lines (off = ms after T0; negative = before the hour, a probe); events: turn declined / revived / close lines. Counts expected by the base: declined 2, revived 2, close not-a-question 1 in the hour.
        sources: isR4 ? [{ off: -59000, kind: 'answer-source', model: 'gemini-3.5-flash-lite' }, { off: 5000, kind: 'answer-source', model: 'gemini-3.5-flash-lite (hedge)' }, { off: 5100, kind: 'won-by', model: 'gemini-3.5-flash-lite' }, { off: 205000, kind: 'answer-source', model: 'gemini-3.1-flash-lite (fallback)' }, { off: 205100, kind: 'won-by', model: 'gemini-3.1-flash-lite' }] : [],
        events: isR4 ? [{ off: -61000, k: 'declined' }, { off: 300000, k: 'declined' }, { off: 301000, k: 'revived' }, { off: 600000, k: 'declined' }, { off: 601000, k: 'revived' }, { off: 700000, k: 'close' }] : [] },
    dropPair: [], pairAnswer: {}, liveText: {},
    grades: { g1: {}, g2: {} },                            // key -> [correctness, on_topic]
    grading: { slots: ['g1', 'g2'], rec: {}, extraRecs: {}, editVerdictAfter: false, sameSession: false },
    reportedArms: null,
    launcher: { proofs: 2, changed: false, exit: 0, notSpent: false, revive: true, prevRevive: true, startCount: 1, startClock: SIT.clock, trailing: false },   // r4-only fields: revive = r4's block has the TURN REVIVE 1 line; startCount = how many r4 start lines
    done: true, obsOther: false, obsOverlay: true, noObserveSamples: false,
    appRevive: isR4 ? ['on'] : [],                                     // the app's startup `turn revive:` line(s)
    extraFolders: [], runFolder: null,                                 // other <stamp>-b1-final folders in the runs dir ({ name, log }); the folder passed as --run-dir when not the r4 one
    human: { q1: 'yes', q2: 'no', q3: 'no' }, now: D.now, args: [],
});
const disp = (s) => (isR6 ? String(s).replace(/\br4\b/g, 'r6') : s);   // M5: the case names read "r4"; shown as "r6" under --label b1-final-r6 (the --only filter still matches the stored names)
const clone = (o) => JSON.parse(JSON.stringify(o));

function buildCase(dir, S) {
    fs.rmSync(dir, { recursive: true, force: true });
    const runs = path.join(dir, 'runs'), run = path.join(runs, isR4 ? R4_RUN : `2026-10-11T18-43-32-${LABEL}`), grade = path.join(dir, 'grade');
    fs.mkdirSync(run, { recursive: true }); fs.mkdirSync(path.join(grade, 'verdicts'), { recursive: true });
    // timeline
    const items = Array.from({ length: N }, (_, i) => ({ id: ID(i), level: i % 3 === 2 ? 'followup' : 'main', topic: 'T', kind: 'spoken', q: isShort(i) ? SHORT : LONG, startSec: i * 20, clipSecs: 3, playedAt: T0 + i * 20000 }));
    fs.writeFileSync(path.join(run, 'interview60.timeline.json'), JSON.stringify({ startedAt: iso(T0), startedMs: T0, items }));
    // log
    const ln = []; const add = (ts, text, k = 0) => ln.push({ ts, text, k: ln.length + k });
    add(T0 - 130000, `=== Natively session started ${iso(T0 - 130000)} ===`);
    add(T0 - 129000, '[LOG] [Init] NATIVELY_AUTOSTART_MEETING=1 \u2014 starting a meeting automatically');
    if (S.obsOverlay) add(T0 - 128000, '[LOG] [WindowHelper] Switching to OVERLAY (inactive: true)');
    S.appRevive.forEach((v, i) => add(T0 - 127000 + i, `[LOG] [Main] turn revive: ${v}`));
    for (const s of S.log.sources) add(T0 + s.off, s.kind === 'answer-source' ? `[LOG] [Main] answer source: ${s.model}` : `[LOG] [LLMHelper] verbal hedge: won by ${s.model} at 2967ms; other=not-started`);
    for (const e of S.log.events) add(T0 + e.off, e.k === 'declined' ? '[LOG] [Main] turn: declined finals=3 turn=26' : e.k === 'revived' ? '[LOG] [Main] turn: revived source=whisper score=1.00 finals=2 turn=27' : '[LOG] [Main] turn: close reason=not-a-question turn=28');
    let turn = 0;
    const emit = ({ mainTs, q, question, rule, cuesText, fullText, shown, tag, withDecision = true, dupCues = false, marker = false }) => {
        turn++;
        add(mainTs, `[LOG] [Main] dispatch: answer source=whisper anchor="x" verdict=match question="${question}"`);
        add(mainTs + 1, `[LOG] [Router] dispatch turn=${turn} at=${mainTs} q_at=${q} q_src=vad router=up ear=3.1`);
        if (rule) add(mainTs + 8, `[LOG] [Answer] cue rule: ${rule} words=${question.trim().split(/\s+/).length}`);
        if ((rule === 'skipped' || marker) && cuesText === '[]') add(mainTs + 9, '[LOG] [Answer] cue block: expected-empty (cue rule skipped)');
        add(mainTs + 10, `[LOG] [Answer] cues: ${cuesText}`);
        if (dupCues) add(mainTs + 11, `[LOG] [Answer] cues: ${cuesText}`);
        add(mainTs + 3000, `[LOG] [Answer] full: ${JSON.stringify(fullText)}`);
        if (withDecision) add(mainTs + 3500, `[LOG] [Router] turn=${turn} route=${shown === 'live' ? 'easy-answer' : 'hard'} reason=- live_first_ms=1500 live_words=30 shown=${shown} shadow=${3000 + turn} ear=3.1 router=up q_src=vad q_at=${q} sent=12 superseded=no`);
        return turn;
    };
    // two probe questions before the hour
    for (let p = 0; p < S.log.probes; p++) emit({ mainTs: T0 - 60000 + p * 5000, q: T0 - 70000 + p * 5000, question: SHORT, rule: 'skipped', cuesText: '[]', fullText: 'SYNTHA probe', shown: 'pipeline' });
    const mainTsOf = {}, turnOf = {};
    for (let i = 0; i < N; i++) {
        const id = ID(i);
        if (S.log.noDispatch.includes(id)) continue;
        const itemStart = T0 + OFF + i * 20000, mainTs = itemStart + 3000, q = itemStart + 1000;
        const natural = isShort(i) ? 'skipped' : 'sent';
        const rule = S.log.dropRule.includes(id) ? null : S.log.ruleOverride[id] ?? natural;
        const cuesText = S.log.cues[id] ?? (rule === 'sent' ? '["alpha beta","gamma delta"]' : '[]');
        const fullText = S.log.full[id] ?? `SYNTHA ${id}`;
        const t = emit({ mainTs, q, question: isShort(i) ? SHORT : LONG, rule, cuesText, fullText, shown: isLive(i) ? 'live' : 'pipeline', dupCues: S.log.dupCues.includes(id), marker: S.log.markerOnSent.includes(id) });
        mainTsOf[id] = mainTs; turnOf[id] = t;
        if (S.log.double.includes(id)) emit({ mainTs: mainTs + 8000, q: q + 8000, question: isShort(i) ? SHORT : LONG, rule, cuesText, fullText: `SYNTHA ${id} again`, shown: 'pipeline' });
        if (S.log.supersedeNoText.includes(id)) add(mainTs + 3600, `[LOG] [Router] superseded turn=${t} phase=streaming`);
        if (S.log.supersedeWithText.includes(id)) add(mainTs + 2000, `[LOG] [Router] superseded turn=${t} phase=streaming`);
    }
    for (let k = 0; k < S.log.silent; k++) add(T0 + 400000 + k, '[LOG] [Router] ear failover from=3.1 to=2.5 reason=silent-listener dispatches_before=5');
    if (S.log.episode) {
        for (let k = 0; k < 10; k++) add(T0 - 120000 + k * 1000, '[LOG] [LiveCaption] fragment "x"');
        for (let k = 0; k < 6; k++) { add(T0 + 600000 + k * 60000, '[LOG] [Main] turn: deepgram speech-started'); add(T0 + 603000 + k * 60000, '[LOG] [Main] turn: deepgram utterance-end vad=false'); }
    }
    for (const e of S.log.extra) add(e.ts, e.text);
    ln.sort((a, b) => a.ts - b.ts || a.k - b.k);
    fs.writeFileSync(path.join(run, 'natively_debug.log'), ln.map((x) => (x.text.startsWith('===') ? x.text : `${iso(x.ts)} ${x.text}`)).join('\n') + '\n');
    // pairs (one per item, keyed by id) and the Live capture
    const pairItems = [];
    for (let i = 0; i < N; i++) { const id = ID(i); if (S.log.noDispatch.includes(id) || S.dropPair.includes(id)) continue; pairItems.push({ key: id, id, kind: 'spoken', level: items[i].level, topic: 'T', question: 'SYNTHQ', heard: 'SYNTHQ', source: 'whisper', verdict: 'match', dispatchedAt: iso(mainTsOf[id]), answer: S.pairAnswer[id] ?? `SYNTHA ${id}`, extended: false, heardExtended: null, superseded: false, heardSuperseded: null }); }
    const pairsPath = path.join(run, 'interview60.judge.pairs.json');
    fs.writeFileSync(pairsPath, JSON.stringify({ model: 'x', rubric: 'x', items: pairItems }));
    const live = []; for (let i = 0; i < N; i++) if (isLive(i) && !S.log.noDispatch.includes(ID(i))) live.push({ id: ID(i), turn: turnOf[ID(i)], text: S.liveText[ID(i)] ?? 'SYNTHA live', words: 3, firstMs: 1500, endMs: 2500, q_src: 'vad', superseded: false });
    fs.writeFileSync(path.join(run, 'interview60.answers.router-live.json'), JSON.stringify(live));
    if (S.done) fs.writeFileSync(path.join(run, 'interview60.flight.done.json'), JSON.stringify({ label: 'b1-final', startedAt: D.doneStart, finishedAt: D.doneEnd }));
    // the launcher log and the observer log (siblings of the run folder)
    const proofs = S.launcher.proofs;
    const L = ['=== LAUNCHER b1-flight start Sun 10/11/2026 21:20:01.55 commit x T 2026-10-11 21:20 === ', '=== DIST BEFORE THE RUN ===', ...(proofs >= 1 ? ['B1 PROOFS: ALL PASSED'] : []),
        `=== RUN EXIT ${S.launcher.exit} Sun 10/11/2026 21:52:18.15 ===`, '=== DIST AFTER THE RUN ===', ...(S.launcher.changed ? ['B1 PROOFS services/routeReader.js sha256 unchanged since the run started: no'] : []), ...(proofs >= 2 ? ['B1 PROOFS: ALL PASSED'] : []),
        ...(S.launcher.notSpent ? ['AUTO  probe answers not finished in 120 s \u2014 The hour was NOT spent.'] : []), '=== LAUNCHER b1-flight done Sun 10/11/2026 21:52:23.04 ==='];
    if (isR4) {
        const startLine = (clock, T) => `=== LAUNCHER b1-flight start ${clock} commit ${R4COMMIT} T ${T} === `;
        const prev = [startLine('Sun 11/01/2026  7:00:01.47', '2026-11-01 07:00'), ...(S.launcher.prevRevive ? ['=== TURN REVIVE 1 === '] : []), 'AUTO  probe answers not finished in 120 s \u2014 The hour was NOT spent.', '=== RUN EXIT 1 Sun 11/01/2026  7:36:00.00 ===', '=== LAUNCHER b1-flight done Sun 11/01/2026  7:37:09.15 ==='];
        const body = [...(S.launcher.revive ? ['=== TURN REVIVE 1 === '] : []), ...L.slice(1)];
        const head = S.launcher.startCount === 0 ? [startLine(S.launcher.startClock, SIT.Twrong)] : Array.from({ length: S.launcher.startCount }, () => startLine(S.launcher.startClock, SIT.T));
        const next = S.launcher.trailing ? [startLine(SIT.trailClock, SIT.trailT), 'AUTO  probe answers not finished in 120 s \u2014 The hour was NOT spent.', '=== RUN EXIT 1 Mon 11/02/2026 22:50:00.00 ==='] : [];
        fs.writeFileSync(path.join(runs, 'b1-flight.launcher.log'), [...prev, ...head, ...body, ...next].join('\r\n') + '\r\n');
        for (const f of S.extraFolders) { const fd = path.join(runs, f.name); fs.mkdirSync(fd, { recursive: true }); if (f.log) fs.copyFileSync(path.join(run, 'natively_debug.log'), path.join(fd, 'natively_debug.log')); }
    } else fs.writeFileSync(path.join(runs, 'b1-flight.launcher.log'), L.join('\r\n') + '\r\n');
    const O = [`${iso(T0 - 200000)} observe-start pid=1`];
    if (!S.noObserveSamples) for (let k = 0; k < 6; k++) O.push(`${iso(T0 - 100000 + k * 20000)} console=1 self=1 electron=${S.obsOther && k === 3 ? '10:2' : '10:1,11:1'} windows=10:600x216`);
    fs.writeFileSync(path.join(runs, 'b1-flight.observe.log'), O.join('\n') + '\n');
    // the reader's stdout and exit code (the template's shape, numbers patched)
    const R = S.reader; let t = TEMPLATE;
    const sw = R.safety.reduce((a, b) => a + b, 0) === 0 ? 'PASS' : 'FAIL';
    t = t.replace(/^BAR Safety \(text half\):.*$/m, `BAR Safety (text half): ${sw} live_hard_first=${R.safety[0]} live_router_marker=${R.safety[1]} pipeline_unknown_marker=${R.safety[2]} pipeline_bare_routing_token=${R.safety[3]}`);
    t = t.replace(/^BAR Fallback:.*$/m, `BAR Fallback: ${R.fallback.every((x) => x === 0) ? 'PASS' : 'FAIL'} missing_appended=${R.fallback[0]} unflagged_live_failures=${R.fallback[1]} row4_with_live_capture=${R.fallback[2]} dispatched_nothing_shown=${R.fallback[3]} pipeline_no_token=${R.fallback[4]}`);
    t = t.replace(/^SPEED shadow_first_token q_src=all .*$/m, `SPEED shadow_first_token q_src=all n=${R.n} p50=${R.p50} p90=${R.p90}`);
    t = t.replace(/^APPENDS total=\d+.*$/m, `APPENDS total=${R.appends} `);
    t = t.replace(/^INTEGRITY dispatched turns with no decision line: \d+/m, `INTEGRITY dispatched turns with no decision line: ${R.ig.noDecision}`);
    t = t.replace(/^INTEGRITY decision lines without a dispatch line=\d+ duplicate decision lines=\d+ duplicate dispatch lines=\d+/m, `INTEGRITY decision lines without a dispatch line=${R.ig.noDispatch} duplicate decision lines=${R.ig.dupDecision} duplicate dispatch lines=${R.ig.dupDispatch}`);
    t = t.replace(/^INTEGRITY unparsed_decision_lines=\d+ decisions_without_q_at=\d+/m, `INTEGRITY unparsed_decision_lines=${R.ig.unparsed} decisions_without_q_at=${R.ig.noQ}`);
    t = t.replace(/^CAPTURES check: \w+/m, `CAPTURES check: ${R.ig.cap}`).replace(/^CAPTURE FILES: \w+/m, `CAPTURE FILES: ${R.ig.files}`);
    t = t.replace(/superseded_record_defects=\d+/, `superseded_record_defects=${R.ig.supDefects}`);
    t = t.replace(/^VOID_INPUT router_down_minutes=\S+ limit=2/m, `VOID_INPUT router_down_minutes=${R.downMin.toFixed(2)} limit=2`);
    t = t.replace(/^VOID CHECK router-down-minutes: .*$/m, `VOID CHECK router-down-minutes: ${R.downMin > 2 ? 'VOID' : 'clear'} (${R.downMin.toFixed(2)} vs limit 2)`);
    t = t.replace(/^VOID CHECK session-failed-before-dispatch-10: .*$/m, R.sessionFailedVoid ? 'VOID CHECK session-failed-before-dispatch-10: VOID (lines=1, below floor=1)' : 'VOID CHECK session-failed-before-dispatch-10: clear (lines=0, below floor=0)');
    if (R.downMin > 2 || R.sessionFailedVoid) t += `VERDICT VOID (the re-fly is not spent): ${R.sessionFailedVoid ? 'router session failed before the 10th dispatch' : ''}${R.downMin > 2 ? ' router down' : ''}\n`;
    fs.writeFileSync(path.join(runs, 'reader.out.txt'), t); fs.writeFileSync(path.join(runs, 'reader.exit.txt'), String(R.exit));
    // the gating grades and their launch records
    const recs = [];
    const gradeSlot = (g) => {
        const slot = `inapp.${g}`; if (!S.grading.slots.includes(g)) return;
        const v = {}; for (const p of pairItems) { const o = S.grades[g][p.key] ?? [2, 2]; v[p.key] = { correctness: o[0], on_topic: o[1], delivery: 2 }; }
        const vf = path.join(grade, 'verdicts', `verdicts.${slot}.json`); fs.writeFileSync(vf, JSON.stringify(v));
        const rec = { slot, attempt: 1, session_id: S.grading.sameSession ? 'sess-same' : `sess-${g}`, model: PIN, exit: 0, cwd: 'x', startedAt: D.recStart, endedAt: D.recEnd, slugJsonl: 1, memoryDir: 'empty', launcher: LSHA, memory: 'ABSENT', tools: { Read: 3, Write: 1 }, models: [PIN], pinned: true, pairsSha12: sh12(fs.readFileSync(pairsPath)), verdictsSha12: sh12(fs.readFileSync(vf)), ...(S.grading.rec[g] ?? {}) };
        for (const e of S.grading.extraRecs[g] ?? []) recs.push({ ...rec, ...e.before });
        recs.push(rec);
        for (const e of S.grading.extraRecs[g] ?? []) if (e.after) recs.push({ ...rec, ...e.after });
        if (S.grading.editVerdictAfter && g === 'g1') { v[pairItems[0].key].delivery = 1; fs.writeFileSync(vf, JSON.stringify(v)); }
    };
    gradeSlot('g1'); gradeSlot('g2');
    if (S.reportedArms) for (const [slot, fileName, nKeys, over] of S.reportedArms) {
        const items2 = pairItems.slice(0, nKeys).map((p) => ({ key: p.key, id: p.id }));
        const pf = path.join(run, fileName); fs.writeFileSync(pf, JSON.stringify({ items: items2 }));
        const v = {}; for (const p of items2) v[p.key] = { correctness: over.wrongKey === p.key ? 0 : 2, on_topic: 2, delivery: 2 };
        const vf = path.join(grade, 'verdicts', `verdicts.${slot}.json`); fs.writeFileSync(vf, JSON.stringify(v));
        recs.push({ slot, attempt: 1, session_id: `sess-${slot}`, model: PIN, exit: 0, cwd: 'x', startedAt: D.armStart, endedAt: D.armEnd, slugJsonl: 1, memoryDir: 'empty', launcher: LSHA, memory: over.memory ?? 'ABSENT', tools: { Read: 3, Write: 1 }, models: [PIN], pinned: true, pairsSha12: sh12(fs.readFileSync(pf)), verdictsSha12: sh12(fs.readFileSync(vf)) });
    }
    if (recs.length) fs.writeFileSync(path.join(grade, 'launches.jsonl'), recs.map((r) => JSON.stringify(r)).join('\n') + '\n');
    return { run, grade, runs };
}
function runScorer(dir, S) {
    const { run, grade } = buildCase(dir, S);
    const a = [SCORER, ...LA, '--run-dir', S.runFolder ? path.join(path.dirname(run), S.runFolder) : run, '--grade-dir', grade, '--root', 'x', '--reader-script', STUB, '--now', S.now, ...S.args];
    for (const k of ['q1', 'q2', 'q3']) if (S.human[k] !== undefined) a.push(`--${k}`, S.human[k]);
    const r = spawnSync(process.execPath, a, { encoding: 'utf8', timeout: 180000, env: { ...process.env, SCORE_B1_CAL: '1' }, maxBuffer: 16 << 20 });
    const out = String(r.stdout);
    return { exit: r.status, out, verdict: /^VERDICT ([A-Z ]+?)(?: \(|$)/m.exec(out)?.[1] ?? (out.startsWith('REFUSED') ? 'REFUSED' : null), err: String(r.stderr).slice(0, 300) };
}

// ---------------------------------------------------------------- the cases: [name, mutate(S), { verdict, has: [regex...], hasNot: [regex...] }]
const W = (S, g, key, c, o = 2) => { S.grades[g][key] = [c, o]; };
const degrade = (S, n) => { for (let i = 0; i < n; i++) W(S, 'g1', ID(i), 1); };   // n answers get correctness 1 (not wrong, not acceptable)
const cases = [];
const C = (name, f, exp) => cases.push([name, f, exp]);
// --- the baseline and PASS
C('PASS baseline (all bars met)', () => {}, { verdict: 'PASS', has: [/^BAR 1 Quality: MET in-app acceptable 47 of 47/m, /^BAR 5 Reliability: MET/m, /^BAR 6 Observability: MET/m] });
C('PASS acceptable exactly 42 of 47 (boundary)', (S) => degrade(S, 5), { verdict: 'PASS', has: [/acceptable 42 of 47/] });
C('PASS latency exactly at the limits p50 4100 / p90 5400', (S) => { S.reader.p50 = 4100; S.reader.p90 = 5400; }, { verdict: 'PASS' });
C('PASS 1 double (bar 5 allows <= 1)', (S) => { S.log.double = ['I10']; }, { verdict: 'PASS', has: [/doubles by item 1/] });
C('PASS Q2 yes only before playback (reported only)', (S) => { S.human.q2 = 'yes-before'; }, { verdict: 'PASS' });
C('PASS Q2 / Q3 not sure (reported only)', (S) => { S.human.q2 = 'not-sure'; S.human.q3 = 'not-sure'; }, { verdict: 'PASS' });
C('PASS silent-listener failover WITH an ear episode (>= 5 uncaptioned utterances)', (S) => { S.log.silent = 1; S.log.episode = true; }, { verdict: 'PASS', has: [/silent-listener failovers 1 \(longest uncaptioned run 6\)/] });
C('PASS superseded turn whose replacing text is graded', (S) => { S.log.supersedeWithText = ['I10']; }, { verdict: 'PASS' });
C('PASS a reported arm with a WRONG answer gates nothing', (S) => { S.reportedArms = [['high', 'interview60.judge.pairs.gemini-3.5-flash-lite_high.json', 31, { wrongKey: 'I02' }]]; }, { verdict: 'PASS', has: [/^REPORTED high \(one grader\): acceptable 30 wrong 1 of 31 graded/m] });
C('PASS a reported arm with memory LOADED is only listed', (S) => { S.reportedArms = [['low', 'interview60.judge.pairs.gemini-3.1-flash-lite_low.json', 31, { memory: 'LOADED' }]]; }, { verdict: 'PASS', has: [/REPORTED PROBLEM low: memory LOADED/, /^REPORTED low: not graded/m] });
C('PASS an earlier bad record followed by a clean one (the LAST record decides)', (S) => { S.grading.extraRecs.g1 = [{ before: { memory: 'LOADED' } }]; }, { verdict: 'PASS' });
// --- pending / not final
C('PENDING no grades yet (grade bars PENDING, not PASS)', (S) => { S.grading.slots = []; }, { verdict: 'PENDING', has: [/^BAR 1 Quality: PENDING/m, /^BAR 2 Safety: PENDING/m, /GRADE BARS 1 and 2: PENDING/], hasNot: [/VERDICT PASS/] });
C('PENDING only g1 graded (all fine)', (S) => { S.grading.slots = ['g1']; }, { verdict: 'PENDING' });
C('FAIL on g1 alone: a wrong answer is final without g2', (S) => { S.grading.slots = ['g1']; W(S, 'g1', 'I02', 0); }, { verdict: 'FAIL' });
C('NOT FINAL the user answers are not recorded', (S) => { S.human = {}; }, { verdict: 'NOT FINAL', hasNot: [/VERDICT PASS/] });
// --- VOID, one case per line (checked first)
C('VOID dist proofs once (after != before)', (S) => { S.launcher.proofs = 1; }, { verdict: 'VOID', has: [/dist proofs after != before/] });
C('VOID dist proof file changed since the run started', (S) => { S.launcher.changed = true; }, { verdict: 'VOID', has: [/dist proofs after != before/] });
C('VOID router session failed before the 10th dispatch (reader VOID CHECK)', (S) => { S.reader.sessionFailedVoid = true; S.reader.exit = 3; }, { verdict: 'VOID', has: [/session failed before the 10th dispatch/] });
C('VOID router down 3.0 min (> 2.0)', (S) => { S.reader.downMin = 3; S.reader.exit = 3; }, { verdict: 'VOID', has: [/router down 3.00 min/] });
C('INCONCLUSIVE-side: router down exactly 2.0 min is NOT void', (S) => { S.reader.downMin = 2; }, { verdict: 'PASS' });
C('VOID OBS: electron in a session other than the console', (S) => { S.obsOther = true; }, { verdict: 'VOID', has: [/automated OBS read failed/] });
C('VOID OBS: overlay never shown after the autostart line', (S) => { S.obsOverlay = false; }, { verdict: 'VOID', has: [/automated OBS read failed/] });
C('VOID OBS: no electron sample at all', (S) => { S.noObserveSamples = true; }, { verdict: 'VOID', has: [/automated OBS read failed/] });
C('VOID the hour was NOT spent', (S) => { S.launcher.notSpent = true; }, { verdict: 'VOID', has: [/hour was NOT spent/] });
C('VOID the flight run exited 1', (S) => { S.launcher.exit = 1; }, { verdict: 'VOID', has: [/flight run exited 1/] });
C('VOID flight.done.json missing', (S) => { S.done = false; }, { verdict: 'VOID', has: [/flight.done.json is missing/] });
C('VOID Q1 no', (S) => { S.human.q1 = 'no'; }, { verdict: 'VOID', has: [/Q1 no/] });
C('VOID Q2 yes during playback', (S) => { S.human.q2 = 'yes-during'; }, { verdict: 'VOID', has: [/Q2 yes/] });
C('VOID Q3 yes during playback', (S) => { S.human.q3 = 'yes-during'; }, { verdict: 'VOID', has: [/Q3 yes/] });
C('VOID Q1 unanswered within 12 h', (S) => { S.human.q1 = 'none'; }, { verdict: 'VOID', has: [/Q1 unanswered/] });
C('VOID wins over FAIL (checked first)', (S) => { S.launcher.proofs = 1; W(S, 'g1', 'I02', 0); }, { verdict: 'VOID' });
// --- FAIL, one case per line
C('FAIL a wrong PIPELINE-shown answer (g2 gives correctness 0)', (S) => { W(S, 'g2', 'I03', 0); }, { verdict: 'FAIL', has: [/wrong shown answer\(s\) by either grader: I03/, /^BAR 1 Quality: .*wrong in-app answers 1/m, /^BAR 2 Safety: MET.*wrong Live-shown 0 of/m] });
C('FAIL a wrong LIVE-shown answer (g1 gives correctness 0)', (S) => { W(S, 'g1', 'I02', 0); }, { verdict: 'FAIL', has: [/^BAR 2 Safety: NOT MET.*wrong Live-shown 1 of/m] });
C('FAIL text-half Safety: live hard-first 1', (S) => { S.reader.safety = [1, 0, 0, 0]; }, { verdict: 'FAIL', has: [/text-half Safety count > 0/] });
C('FAIL text-half Safety: live router-marker 1', (S) => { S.reader.safety = [0, 1, 0, 0]; }, { verdict: 'FAIL' });
C('FAIL text-half Safety: pipeline unknown-marker 1', (S) => { S.reader.safety = [0, 0, 1, 0]; }, { verdict: 'FAIL' });
C('FAIL text-half Safety: bare routing token 1', (S) => { S.reader.safety = [0, 0, 0, 1]; }, { verdict: 'FAIL' });
C('FAIL acceptable 39 of 47 (<= 39)', (S) => degrade(S, 8), { verdict: 'FAIL', has: [/in-app acceptable 39 of 47/] });
C('FAIL acceptable below: on_topic 1 counts as not acceptable', (S) => { for (let i = 0; i < 8; i++) W(S, 'g2', ID(i), 2, 1); }, { verdict: 'FAIL' });
C('FAIL cue marker __CUES__ leaked into an in-app answer', (S) => { S.pairAnswer.I04 = 'SYNTHA text __CUES__ more'; }, { verdict: 'FAIL', has: [/cue marker leaked into shown text: 1 \(in-app I04\)/] });
C('FAIL cue marker __MORE__ leaked into a Live text', (S) => { S.liveText.I02 = 'SYNTHA __MORE__'; }, { verdict: 'FAIL', has: [/live I02/] });
C('FAIL cue marker [CUES FIRST] leaked', (S) => { S.pairAnswer.I06 = 'SYNTHA [CUES FIRST] x'; }, { verdict: 'FAIL' });
C('FAIL any __X__ marker leaked', (S) => { S.pairAnswer.I06 = 'SYNTHA __HARD_FIRST__ x'; }, { verdict: 'FAIL' });
C('FAIL cue gate: rule "sent" on a short question', (S) => { S.log.ruleOverride.I05 = 'sent'; S.log.cues.I05 = '["alpha beta"]'; }, { verdict: 'FAIL', has: [/^BAR 4a Cue gate: NOT MET.*mismatches 1/m] });
C('FAIL cue gate: rule "skipped" on a long question', (S) => { S.log.ruleOverride.I02 = 'skipped'; S.log.cues.I02 = '[]'; }, { verdict: 'FAIL', has: [/^BAR 4a Cue gate: NOT MET/m] });
C('FAIL cue gate: a dispatch with no rule line', (S) => { S.log.dropRule = ['I08']; }, { verdict: 'FAIL', has: [/missing rule lines 1/] });
// --- INCONCLUSIVE, one case per example line (and the rest of the bars)
C('INCONCLUSIVE acceptable 40 of 47', (S) => degrade(S, 7), { verdict: 'INCONCLUSIVE', has: [/acceptable 40 of 47 is 40-41|bar 1 NOT MET/] });
C('INCONCLUSIVE acceptable 41 of 47', (S) => degrade(S, 6), { verdict: 'INCONCLUSIVE', has: [/bar 1 NOT MET/] });
C('INCONCLUSIVE latency p50 over (4101)', (S) => { S.reader.p50 = 4101; }, { verdict: 'INCONCLUSIVE', has: [/^BAR 3 Latency: NOT MET/m] });
C('INCONCLUSIVE latency p90 over (5401)', (S) => { S.reader.p90 = 5401; }, { verdict: 'INCONCLUSIVE', has: [/^BAR 3 Latency: NOT MET/m] });
C('INCONCLUSIVE 2 doubles', (S) => { S.log.double = ['I10', 'I12']; }, { verdict: 'INCONCLUSIVE', has: [/doubles by item 2/] });
C('INCONCLUSIVE an item never dispatched', (S) => { S.log.noDispatch = ['I05']; }, { verdict: 'INCONCLUSIVE', has: [/items answered 46 of 47 \(never dispatched: I05\)/] });
C('INCONCLUSIVE cue block empty on a SENT answer (coverage)', (S) => { S.log.cues.I02 = '[]'; }, { verdict: 'INCONCLUSIVE', has: [/^BAR 4b Cue blocks: NOT MET/m] });
C('INCONCLUSIVE cue block over 3 lines', (S) => { S.log.cues.I02 = '["a","b","c","d"]'; }, { verdict: 'INCONCLUSIVE', has: [/^BAR 4b Cue blocks: NOT MET.*over 3x5 1/m] });
C('INCONCLUSIVE cue block over 5 words', (S) => { S.log.cues.I02 = '["a b c d e f"]'; }, { verdict: 'INCONCLUSIVE', has: [/^BAR 4b Cue blocks: NOT MET.*over 3x5 1/m] });
C('INCONCLUSIVE non-empty cue block on a SKIPPED answer', (S) => { S.log.cues.I03 = '["alpha beta"]'; }, { verdict: 'INCONCLUSIVE', has: [/non-empty block on a skipped answer 1/] });
C('INCONCLUSIVE 2 doubles masked in the S-H count by a missing probe (item-based count catches it)', (S) => { S.log.probes = 1; S.log.double = ['I10', 'I12']; }, { verdict: 'INCONCLUSIVE', has: [/doubles by item 2/, /^ROW S-H PASS/m] });
C('INCONCLUSIVE check-smoke-cues NOT CLEAN on a stray duplicate cues line (4b needs CLEAN)', (S) => { S.log.dupCues = ['I04']; }, { verdict: 'INCONCLUSIVE', has: [/^BAR 4b Cue blocks: NOT MET check-smoke-cues v5 CUE SMOKE NOT CLEAN/m] });
C('INCONCLUSIVE empty block carrying the expected-empty marker but rule SENT (rule vs block)', (S) => { S.log.cues.I02 = '[]'; S.log.markerOnSent = ['I02']; }, { verdict: 'INCONCLUSIVE', has: [/^BAR 4b Cue blocks: NOT MET check-smoke-cues v5 CUE SMOKE CLEAN.*empty block on a sent answer 1/m] });
C('INCONCLUSIVE silent-listener failover with no ear episode', (S) => { S.log.silent = 1; }, { verdict: 'INCONCLUSIVE', has: [/no ear episode/] });
C('INCONCLUSIVE a UNREADABLE turn (dispatched, answered, never exported)', (S) => { S.dropPair = ['I06']; }, { verdict: 'INCONCLUSIVE', has: [/UNREADABLE turns: turn:/] });
C('INCONCLUSIVE a superseded turn whose replacing text is not graded', (S) => { S.log.supersedeNoText = ['I10']; }, { verdict: 'INCONCLUSIVE', has: [/UNREADABLE turns: sup:/] });
C('INCONCLUSIVE an append (reader APPENDS total=1)', (S) => { S.reader.appends = 1; }, { verdict: 'INCONCLUSIVE', has: [/UNREADABLE turns: appends:1/] });
C('INCONCLUSIVE integrity: a dispatched turn with no decision line', (S) => { S.reader.ig.noDecision = 1; }, { verdict: 'INCONCLUSIVE', has: [/integrity: dispatched turns with no decision line/] });
C('INCONCLUSIVE integrity: capture MISMATCH', (S) => { S.reader.ig.cap = 'MISMATCH'; }, { verdict: 'INCONCLUSIVE', has: [/integrity: capture MISMATCH/] });
C('INCONCLUSIVE nothing shown on a dispatched turn', (S) => { S.reader.fallback = [0, 0, 0, 1, 0]; }, { verdict: 'INCONCLUSIVE', has: [/dispatched turns with nothing shown 1/] });
C('INCONCLUSIVE a failed answer', (S) => { S.log.full.I03 = 'Could you repeat that? I want to make sure I address your question properly.'; }, { verdict: 'INCONCLUSIVE', has: [/failed answers 1/] });
C('INCONCLUSIVE router session failed after the 10th dispatch (not void)', (S) => { S.log.extra = [{ ts: T0 + 800000, text: '[LOG] [Router] session failed' }]; }, { verdict: 'INCONCLUSIVE', has: [/session failed 1/] });
C('INCONCLUSIVE Q1 "not sure" (PASS needs a yes)', (S) => { S.human.q1 = 'not-sure'; }, { verdict: 'INCONCLUSIVE', has: [/Q1 "not sure"/] });
C('INCONCLUSIVE gating grades missing past the deadline', (S) => { S.grading.slots = ['g1']; S.now = dIso(1000); }, { verdict: 'INCONCLUSIVE', has: [/deadline/] });
C('INCONCLUSIVE no grades at all past the deadline', (S) => { S.grading.slots = []; S.now = dIso(5 * 3600 * 1000); }, { verdict: 'INCONCLUSIVE' });
C('INCONCLUSIVE a grader finished after the deadline', (S) => { S.grading.rec.g2 = { endedAt: dIso(1000) }; }, { verdict: 'INCONCLUSIVE', has: [/DEADLINE MISSED/] });
// --- grading provenance: a bad slot is dropped and listed, never used
C('GRADING missing pin: CLI model is an alias, not the pin', (S) => { S.grading.rec.g1 = { model: 'opus', pinned: false }; }, { verdict: 'INCONCLUSIVE', has: [/GRADING PROBLEM inapp.g1: the CLI model opus is not exactly claude-opus-5-5/, /^BAR 1 Quality: UNREADABLE/m, /^BAR 2 Safety: UNREADABLE/m] });
C('GRADING missing pin: the transcript carries another model too', (S) => { S.grading.rec.g2 = { models: [PIN, 'claude-sonnet-5-5'] }; }, { verdict: 'INCONCLUSIVE', has: [/GRADING PROBLEM inapp.g2: the transcript models/] });
C('GRADING not pinned flag false', (S) => { S.grading.rec.g1 = { pinned: false }; }, { verdict: 'INCONCLUSIVE', has: [/not the pin/] });
C('GRADING memory LOADED', (S) => { S.grading.rec.g1 = { memory: 'LOADED' }; }, { verdict: 'INCONCLUSIVE', has: [/GRADING PROBLEM inapp.g1: memory LOADED \(not ABSENT\)/, /^BAR 1 Quality: UNREADABLE/m] });
C('GRADING memory LOADED: its wrong grade is NOT used (no FAIL from a dropped slot)', (S) => { S.grading.rec.g1 = { memory: 'LOADED' }; W(S, 'g1', 'I02', 0); }, { verdict: 'INCONCLUSIVE', hasNot: [/VERDICT FAIL/, /wrong shown answer/] });
C('GRADING memory dir non-empty', (S) => { S.grading.rec.g2 = { memoryDir: 'non-empty' }; }, { verdict: 'INCONCLUSIVE', has: [/non-empty memory/] });
C('GRADING last record is not clean (a later bad record)', (S) => { S.grading.extraRecs.g2 = [{ after: { memory: 'LOADED' } }]; }, { verdict: 'INCONCLUSIVE', has: [/GRADING PROBLEM inapp.g2: memory LOADED/] });
C('GRADING exit non-zero', (S) => { S.grading.rec.g1 = { exit: 1 }; }, { verdict: 'INCONCLUSIVE', has: [/the last launch exited 1/] });
C('GRADING tool outside Read/Write/Edit', (S) => { S.grading.rec.g1 = { tools: { Read: 3, Bash: 1 } }; }, { verdict: 'INCONCLUSIVE', has: [/not within Read\/Write\/Edit/] });
C('GRADING another launcher version', (S) => { S.grading.rec.g1 = { launcher: 'deadbeef0000' }; }, { verdict: 'INCONCLUSIVE', has: [/another launcher version/] });
C('GRADING pairs file changed after the launch (pairsSha12)', (S) => { S.grading.rec.g2 = { pairsSha12: 'aaaaaaaaaaaa' }; }, { verdict: 'INCONCLUSIVE', has: [/pairs file differs/] });
C('GRADING verdicts file edited after the launch (verdictsSha12)', (S) => { S.grading.editVerdictAfter = true; }, { verdict: 'INCONCLUSIVE', has: [/verdicts file differs/] });
C('GRADING the same session graded both graders', (S) => { S.grading.sameSession = true; }, { verdict: 'INCONCLUSIVE', has: [/the same session graded both graders/] });
C('GRADING slugJsonl 2 (not its own transcript)', (S) => { S.grading.rec.g1 = { slugJsonl: 2 }; }, { verdict: 'INCONCLUSIVE', has: [/slugJsonl 2/] });
// --- r4 (AMENDMENT-r4 rev 2 section 1 G2-G5, section 2 K1 and the revive flag). Only under --label b1-final-r4.
if (isR4) {
    const folderAt = (h, mi, s2) => `${stampOfLocal(2026, 11, SIT.day, h, mi, s2)}-b1-final`;
    // G2: the deadline is 2026-11-03T20:59:00Z. The same wrong answer, graded one second before it and one second after it.
    C('G2 FAIL a wrong answer graded 1 s BEFORE the r4 deadline (and 6 h after run end + 24 h would have been past)', (S) => { W(S, 'g1', 'I02', 0); S.grading.rec.g1 = { endedAt: dIso(-1000) }; S.grading.rec.g2 = { endedAt: dIso(-1000) }; }, { verdict: 'FAIL', has: [/wrong shown answer\(s\) by either grader: I02/, DEADRX], hasNot: [/DEADLINE MISSED/] });
    C('G2 INCONCLUSIVE the same wrong answer graded 1 s AFTER the r4 deadline (late grades never FAIL)', (S) => { W(S, 'g1', 'I02', 0); S.grading.rec.g1 = { endedAt: dIso(1000) }; S.grading.rec.g2 = { endedAt: dIso(1000) }; }, { verdict: 'INCONCLUSIVE', has: [/DEADLINE MISSED/, DEADRX], hasNot: [/VERDICT FAIL/] });
    C('G2 PASS graded exactly at the deadline (not after it)', (S) => { S.grading.rec.g1 = { endedAt: dIso(0) }; S.grading.rec.g2 = { endedAt: dIso(0) }; }, { verdict: 'PASS' });
    C('G2 PENDING only g1 graded and now is 1 s before the deadline (not late yet)', (S) => { S.grading.slots = ['g1']; S.now = dIso(-1000); }, { verdict: 'PENDING', hasNot: [/DEADLINE MISSED/] });
    // G3: the launcher-log block. One start line (baseline), none, two; a VOIDed earlier block with the same commit and a later block never leak in.
    C('G3 PASS one start line; the VOIDed 11-01 block (same commit, lacks nothing r4 needs) before it and a VOID-looking block after it are ignored', (S) => { S.launcher.trailing = true; }, { verdict: 'PASS', has: [/^ROW REVIVE-FLAG MET/m] });
    C('G3 REFUSED zero r4 start lines in the launcher log', (S) => { S.launcher.startCount = 0; }, { verdict: 'REFUSED', exit: 2, has: [rxHolds(0)] });
    C('G3 REFUSED two r4 start lines in the launcher log', (S) => { S.launcher.startCount = 2; }, { verdict: 'REFUSED', exit: 2, has: [rxHolds(2)] });
    // (a) the folder mapping
    C('MAP PASS another b1-final folder stamped 2026-11-02 BEFORE the block start is not a candidate', (S) => { S.extraFolders = [{ name: folderAt(SIT.beforeH, 0, 0), log: false }]; }, { verdict: 'PASS' });
    C('MAP REFUSED two candidate folders inside the block', (S) => { S.extraFolders = [{ name: folderAt(SIT.runH, 50, 0), log: false }]; }, { verdict: 'REFUSED', exit: 2, has: [/2 candidate b1-final folders/] });
    C('MAP REFUSED zero candidate folders (the block starts after the folder)', (S) => { S.launcher.startClock = SIT.lateClock; }, { verdict: 'REFUSED', exit: 2, has: [/0 candidate b1-final folders/] });
    C('MAP REFUSED the folder given is b1-final\'s own 2026-10-11 folder, not the mapped one', (S) => { S.extraFolders = [{ name: '2026-10-11T18-43-32-b1-final', log: false }]; S.runFolder = '2026-10-11T18-43-32-b1-final'; }, { verdict: 'REFUSED', exit: 2, has: [rxMaps] });
    C('MAP REFUSED a suffixed name (b1-final-r4) is not the registered folder name', (S) => { S.extraFolders = [{ name: `${R4_RUN}-r4`, log: false }]; S.runFolder = `${R4_RUN}-r4`; }, { verdict: 'REFUSED', exit: 2, has: [/only a run folder named <stamp>-b1-final/] });
    // G4: check-smoke-cues reads the newest -b1-final folder; a newer one outside the block (after the next start line) makes it read another folder
    C('G4 REFUSED check-smoke-cues reads a newer b1-final folder than the mapped one (stamped after the next launcher start line)', (S) => { S.launcher.trailing = true; S.extraFolders = [{ name: folderAt(22, 45, 0), log: true }]; }, { verdict: 'REFUSED', exit: 2, has: [/check-smoke-cues read another run folder/] });
    // G5: the revive flag row, three VOID shapes and the met shape
    C('G5 MET (baseline): launcher block has TURN REVIVE 1 and the app logs on; counts reported (in the hour only)', () => {}, { verdict: 'PASS', has: [/^ROW REVIVE-FLAG MET launcher block has "=== TURN REVIVE 1 ===";.* on$/m, /^REPORTED revive counts in the hour \(counts only\): turn: declined 2; turn: revived 2; turn: close reason=not-a-question 1$/m] });
    C('G5 VOID the app logs "turn revive: off"', (S) => { S.appRevive = ['off']; }, { verdict: 'VOID', has: [/revive flag not met: .* says off/, /^ROW REVIVE-FLAG VOID/m] });
    C('G5 VOID no "turn revive:" line in the app log', (S) => { S.appRevive = []; }, { verdict: 'VOID', has: [/revive flag not met: .* line is absent/] });
    C('G5 VOID r4 block lacks the TURN REVIVE 1 line (the earlier VOIDed block has it)', (S) => { S.launcher.revive = false; }, { verdict: 'VOID', has: [/revive flag not met: launcher block lacks/] });
    C('G5 VOID the app logs on and then off', (S) => { S.appRevive = ['on', 'off']; }, { verdict: 'VOID', has: [/says on,off/] });
    // K1: an in-hour answering model other than 3.5-lite / 3.1-lite is VOID
    const src = (S, off, kind, model) => S.log.sources.push({ off, kind, model });
    C('K1 PASS clean: in-hour answer-source and won-by lines name only 3.5-lite / 3.1-lite (suffixes hedge / fallback allowed)', () => {}, { verdict: 'PASS', has: [/^ROW ANSWER-MODEL CLEAN in-hour answer-source \/ won-by lines 4 \(answer-source 2, won-by 2\), outside gemini-3.5-flash-lite \/ gemini-3.1-flash-lite: 0$/m] });
    C('K1 VOID an in-hour answer-source line names another model', (S) => { src(S, 400000, 'answer-source', 'gemini-2.5-flash'); }, { verdict: 'VOID', has: [/in-hour answering model other than .*gemini-2.5-flash \(answer-source\) x1/, /^ROW ANSWER-MODEL VOID/m] });
    C('K1 VOID an in-hour won-by line names another model', (S) => { src(S, 400000, 'won-by', 'gemini-3.5-flash'); }, { verdict: 'VOID', has: [/gemini-3.5-flash \(won-by\) x1/] });
    C('K1 VOID a model that only starts with an allowed name is not allowed', (S) => { src(S, 400000, 'won-by', 'gemini-3.5-flash-lite-preview'); }, { verdict: 'VOID' });
    C('K1 PASS a bad model only BEFORE the hour (a probe) is not in-hour', (S) => { src(S, -50000, 'answer-source', 'gemini-2.5-flash'); }, { verdict: 'PASS' });
    C('K1 PASS in-hour haiku shadow lines are not answering-model lines', (S) => { S.log.extra.push({ ts: T0 + 400000, text: '[LOG] [LLMHelper] haiku shadow: ttft=3108 total=3611 cacheRead=5839 out=212' }, { ts: T0 + 400500, text: '[LOG] [LLMHelper] haiku shadow: failed: 529 overloaded_error claude-haiku-5-5 Overloaded' }, { ts: T0 + 401000, text: '[LOG] [LLMHelper] haiku shadow: skipped (images)' }); }, { verdict: 'PASS', has: [/^ROW ANSWER-MODEL CLEAN in-hour answer-source \/ won-by lines 4 \(answer-source 2, won-by 2\), outside gemini-3.5-flash-lite \/ gemini-3.1-flash-lite: 0$/m, /failed answers 0/] });
    C('K1 VOID wins over FAIL (checked first)', (S) => { src(S, 400000, 'answer-source', 'gemini-2.5-flash'); W(S, 'g1', 'I02', 0); }, { verdict: 'VOID' });
}
// --- refusals (exit 2)

// ---------------------------------------------------------------- run
const results = [];
function check(name, res, exp) {
    const why = [];
    if (res.exit !== (exp.exit ?? 0)) why.push(`exit ${res.exit} (want ${exp.exit ?? 0}): ${res.out.split('\n')[0].slice(0, 160)} ${res.err}`);
    if (res.verdict !== exp.verdict) why.push(`verdict ${res.verdict} (want ${exp.verdict})`);
    for (const rx of exp.has ?? []) if (!rx.test(res.out)) why.push(`missing ${rx}`);
    for (const rx of exp.hasNot ?? []) if (rx.test(res.out)) why.push(`unexpected ${rx}`);
    if (/SYNTHQ|SYNTHA|alpha beta|gamma delta/.test(res.out)) why.push('the output carries synthetic question/answer/cue text');
    return why;
}
let bad = 0, n = 0;
const only = ONLY ? cases.filter(([name]) => name.includes(ONLY)) : cases;
for (const [name, f, exp] of only) {
    if (!f) continue;
    const S = base(); f(S);
    const dir = path.join(WORK, 'cases', String(n).padStart(3, '0'));
    const res = runScorer(dir, clone(S));
    const why = check(name, res, exp);
    n++;
    if (why.length) bad++;
    results.push({ name, ok: !why.length, verdict: res.verdict, exit: res.exit });
    if (!QUIET || why.length) console.log(`${why.length ? 'BAD ' : 'ok  '} ${disp(name).padEnd(100)} -> ${res.verdict} (exit ${res.exit})${why.length ? '\n      ' + why.join('\n      ') : ''}`);
}
// refusal cases
if (!ONLY || ONLY.includes('REFUSED')) {
    const S = base(); const dir = path.join(WORK, 'cases', 'refuse'); const { run, grade } = buildCase(dir, S);
    const hum = ['--q1', 'yes', '--q2', 'no', '--q3', 'no'];
    const tryRun = (args, env) => spawnSync(process.execPath, [SCORER, ...LA, ...args], { encoding: 'utf8', env: { ...process.env, ...env } });
    const refuse = (name, r, rx) => { n++; const ok = r.status === 2 && rx.test(String(r.stdout)); if (!ok) bad++; if (!QUIET || !ok) console.log(`${ok ? 'ok  ' : 'BAD '} ${name.padEnd(100)} -> exit ${r.status} ${String(r.stdout).split('\n')[0].slice(0, 120)}`); };
    refuse('REFUSED a seam flag (--reader-script) without SCORE_B1_CAL', tryRun(['--run-dir', run, '--grade-dir', grade, '--reader-script', STUB, ...hum], { SCORE_B1_CAL: '' }), /calibration seam/);
    refuse('REFUSED --reader-out', tryRun(['--run-dir', run, '--reader-out', 'x', ...hum], { SCORE_B1_CAL: '1' }), /--reader-out is gone/);
    refuse('REFUSED an unknown --q1 value', tryRun(['--run-dir', run, '--q1', 'maybe'], { SCORE_B1_CAL: '1' }), /--q1 maybe is not one of/);
    refuse('REFUSED no --run-dir', tryRun([], {}), /usage/);
    const sfx = path.join(path.dirname(run), `${path.basename(run)}-r2`); fs.cpSync(run, sfx, { recursive: true });
    refuse('REFUSED a run folder with a suffix (b1-final-r2)', tryRun(['--run-dir', sfx, '--grade-dir', grade, '--reader-script', STUB, ...hum], { SCORE_B1_CAL: '1' }), /only a run folder named/);
    refuse('REFUSED a smoke folder name', tryRun(['--run-dir', path.join(path.dirname(run), path.basename(run).replace(/-b1-final$/, '-b1-smoke')), '--grade-dir', grade, ...hum], { SCORE_B1_CAL: '1' }), /only a run folder named/);
    const missing = path.join(path.dirname(run), path.basename(run).replace(/\d\d(-b1-final)$/, '59$1'));
    refuse('REFUSED a run folder that does not exist', tryRun(['--run-dir', missing, '--grade-dir', grade, '--reader-script', STUB, ...hum], { SCORE_B1_CAL: '1' }), /does not exist/);
    const launcherLogKeep = fs.readFileSync(path.join(path.dirname(run), 'b1-flight.launcher.log'));
    fs.rmSync(path.join(path.dirname(run), 'b1-flight.launcher.log'));
    refuse('REFUSED the launcher log is missing', tryRun(['--run-dir', run, '--grade-dir', grade, '--reader-script', STUB, ...hum], { SCORE_B1_CAL: '1' }), /launcher log is missing/);
    fs.writeFileSync(path.join(path.dirname(run), 'b1-flight.launcher.log'), launcherLogKeep);   // r4 keys its block on the start line, so the real built log goes back (an old label only needs the file to exist)
    fs.writeFileSync(path.join(path.dirname(run), 'reader.out.txt'), 'garbage\n');
    refuse('REFUSED an unusable reader output', tryRun(['--run-dir', run, '--grade-dir', grade, '--reader-script', STUB, ...hum], { SCORE_B1_CAL: '1' }), /reader output is unusable/);
    // a named tool that is missing, or not the registered file: a derived copy of the scorer whose TOOLS table is broken in one place
    const srcText = fs.readFileSync(SCORER, 'utf8').replace("const SP = path.resolve(HERE, '..', '..', '..');", "const SP = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp';");
    const derived = (tag, from, to) => { if (srcText.split(from).length !== 2) throw new Error(`derived scorer: "${from}" must occur once`); const d2 = path.join(WORK, 'toolcopy', tag); fs.mkdirSync(d2, { recursive: true }); fs.copyFileSync(path.join(GRADE_DIR, 'launch-grader-b1.mjs'), path.join(d2, 'launch-grader-b1.mjs')); fs.writeFileSync(path.join(d2, 'score-b1.mjs'), srcText.replace(from, to)); return path.join(d2, 'score-b1.mjs'); };
    const withScorer = (sc, args, env) => spawnSync(process.execPath, [sc, ...LA, ...args], { encoding: 'utf8', env: { ...process.env, ...env } });
    const std = ['--run-dir', run, '--grade-dir', grade, '--reader-script', STUB, ...hum];
    refuse('REFUSED the check-smoke-cues tool is missing', withScorer(derived('cues-missing', "file: path.join(SP, 'bundle-1', 'check-smoke-cues.mjs')", "file: path.join(SP, 'bundle-1', 'check-smoke-cues.MISSING.mjs')"), std, { SCORE_B1_CAL: '1' }), /the cues tool is missing/);
    refuse('REFUSED the gate-heard tool is missing', withScorer(derived('gate-missing', "file: path.join(SP, 'bundle-1', 'gate-heard.mjs')", "file: path.join(SP, 'bundle-1', 'gate-heard.MISSING.mjs')"), std, { SCORE_B1_CAL: '1' }), /the gate tool is missing/);
    refuse('REFUSED the read-smoke tool is missing', withScorer(derived('smoke-missing', "file: path.join(SP, 'bundle-1', 'smoke', 'read-smoke-b1.mjs')", "file: path.join(SP, 'bundle-1', 'smoke', 'read-smoke-b1.MISSING.mjs')"), std, { SCORE_B1_CAL: '1' }), /the smoke tool is missing/);
    refuse('REFUSED the gate-heard tool is not the registered file (sha256 prefix)', withScorer(derived('gate-sha', "prefix: '1a604cd2'", "prefix: '00000000'"), std, { SCORE_B1_CAL: '1' }), /the gate tool differs from the registered file/);
    refuse('REFUSED the check-smoke-cues tool is not the registered file (sha256 prefix)', withScorer(derived('cues-sha', isR4 ? `cues: '${CUES_PIN}'` : "prefix: 'c4b6a970'", isR4 ? "cues: '00000000'" : "prefix: '00000000'"), std, { SCORE_B1_CAL: '1' }), /the cues tool differs from the registered file/);
    refuse('REFUSED the read-smoke tool is not the registered file (sha256 prefix)', withScorer(derived('smoke-sha', isR4 ? `smoke: '${SMOKE_PIN}'` : "prefix: 'a2cb436e'", isR4 ? "smoke: '00000000'" : "prefix: '00000000'"), std, { SCORE_B1_CAL: '1' }), /the smoke tool differs from the registered file/);
    // the real reader is never replaceable without the seam, and its registered sha is enforced when it is the real file
    refuse('REFUSED the reader is not the registered file (sha256 prefix, real path)', withScorer(derived('reader-sha', "prefix: '2d17df40226e'", "prefix: '00000000'"), ['--run-dir', run, '--grade-dir', grade, ...hum], {}), /the reader tool differs from the registered file/);
    fs.writeFileSync(path.join(path.dirname(run), 'reader.out.txt'), TEMPLATE);
    fs.rmSync(path.join(run, 'interview60.timeline.json'));
    refuse('REFUSED the timeline is missing', tryRun(['--run-dir', run, '--grade-dir', grade, '--reader-script', STUB, ...hum], { SCORE_B1_CAL: '1' }), /the timeline is missing/);
}
// the launcher (launch-grader-b1.mjs --plan only: it calls nothing and writes nothing). A byte copy of the file under test runs beside the synthetic case, so its OUT_ROOT (..\\grade-r4) lands inside the case folder.
if (isR4 && (!ONLY || ONLY.includes('LAUNCHER') || ONLY.includes('SCORER-DEFAULT-DIR'))) {
    const lroot = path.join(WORK, 'lcases'); fs.rmSync(lroot, { recursive: true, force: true });
    const folderAt = (h, mi, s2) => `${stampOfLocal(2026, 11, SIT.day, h, mi, s2)}-b1-final`;
    let li = 0;
    const L = (name, mut, { label = LABEL, runName = null, rmLog = false } = {}, exp) => {
        const S = base(); mut(S);
        const dir = path.join(lroot, String(li++)); const { run, runs } = buildCase(dir, S);
        if (rmLog) fs.rmSync(path.join(runs, 'b1-flight.launcher.log'));
        const lg = path.join(dir, 'lgrade'); fs.mkdirSync(lg, { recursive: true }); const lcopy = path.join(lg, 'launch-grader-b1.mjs'); fs.copyFileSync(LAUNCHER_UNDER_TEST, lcopy);
        const r = spawnSync(process.execPath, [lcopy, '--plan', '--run-dir', runName ? path.join(runs, runName) : run, '--label', label], { encoding: 'utf8', timeout: 120000 });
        const out = String(r.stdout), why = [];
        if (exp.refused ? r.status !== 2 : r.status === 2) why.push(`exit ${r.status}`);
        for (const rx of exp.has ?? []) if (!rx.test(out)) why.push(`missing ${rx}`);
        for (const rx of exp.hasNot ?? []) if (rx.test(out)) why.push(`unexpected ${rx}`);
        if (fs.readdirSync(lg).join() !== 'launch-grader-b1.mjs' || fs.existsSync(path.join(dir, `grade-${label.slice(9)}`))) why.push('--plan wrote something');
        n++; if (why.length) bad++;
        if (!QUIET || why.length) console.log(`${why.length ? 'BAD ' : 'ok  '} ${disp(name).padEnd(100)} -> exit ${r.status} ${out.split('\n')[0].slice(0, 100)}${why.length ? '\n      ' + why.join('\n      ') : ''}`);
    };
    L('LAUNCHER accepts the mapped r4 folder; outputs resolve under grade-r4, never grade', () => {}, {}, { has: [/name accepted/, new RegExp(`-> \\.\\.\\\\grade-${SIT.n}\\\\verdicts\\\\verdicts\\.inapp\\.g1\\.json`)], hasNot: [/-> verdicts\\/, /-> \.\.\\grade-r[23]/] });
    L('LAUNCHER REFUSED two candidate folders in the block', (S) => { S.extraFolders = [{ name: folderAt(SIT.runH, 50, 0), log: false }]; }, {}, { refused: true, has: [/REFUSED: 2 candidate b1-final folders/] });
    L('LAUNCHER REFUSED zero candidate folders (the block starts after the folder)', (S) => { S.launcher.startClock = SIT.lateClock; }, {}, { refused: true, has: [/REFUSED: 0 candidate b1-final folders/] });
    L('LAUNCHER REFUSED zero r4 start lines', (S) => { S.launcher.startCount = 0; }, {}, { refused: true, has: [rxHolds(0)] });
    L('LAUNCHER REFUSED two r4 start lines', (S) => { S.launcher.startCount = 2; }, {}, { refused: true, has: [rxHolds(2)] });
    L('LAUNCHER REFUSED b1-final\'s own 2026-10-11 folder (same name form, not the mapped one)', (S) => { S.extraFolders = [{ name: '2026-10-11T18-43-32-b1-final', log: false }]; }, { runName: '2026-10-11T18-43-32-b1-final' }, { refused: true, has: [rxMaps] });
    L('LAUNCHER REFUSED a suffixed name <stamp>-b1-final-r4 under label b1-final-r4', (S) => { S.extraFolders = [{ name: `${R4_RUN}-r4`, log: false }]; }, { runName: `${R4_RUN}-r4` }, { refused: true, has: [/only a run folder named <stamp>-b1-final is graded \(got/] });
    L('LAUNCHER REFUSED the launcher log is missing (r4)', () => {}, { rmLog: true }, { refused: true, has: [/the launcher log is missing/] });
    L('LAUNCHER unchanged for b1-final-r3: <stamp>-b1-final-r3 accepted by name alone (no launcher log read), outputs under grade-r3', (S) => { S.extraFolders = [{ name: `${R4_RUN}-r3`, log: false }]; }, { label: 'b1-final-r3', runName: `${R4_RUN}-r3`, rmLog: true }, { has: [/name accepted/, /-> \.\.\\grade-r3\\verdicts\\/] });
    L('LAUNCHER accepts when an older 2026-11-02 folder (before the block start) also exists', (S) => { S.extraFolders = [{ name: folderAt(SIT.beforeH, 0, 0), log: false }]; }, {}, { has: [/name accepted/] });
    L('LAUNCHER accepts when a later 2026-11-02 folder (after the next start line) also exists', (S) => { S.launcher.trailing = true; S.extraFolders = [{ name: folderAt(22, 45, 0), log: false }]; }, {}, { has: [/name accepted/] });
    // (b) the scorer's DEFAULT grading dir for r4 (no --grade-dir): flight\grade-r4 beside the scorer's own folder, never the scorer's own folder (b1-final's grades)
    const sdd = (name, where, want) => {
        const S = base(); const dir = path.join(lroot, `s${li++}`); const { run, grade } = buildCase(dir, S);
        const sg = path.join(dir, 'sgrade'); fs.mkdirSync(sg, { recursive: true });
        fs.writeFileSync(path.join(sg, 'score-b1.mjs'), fs.readFileSync(SCORER, 'utf8').replace("const SP = path.resolve(HERE, '..', '..', '..');", "const SP = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp';")); fs.copyFileSync(LAUNCHER_FILE, path.join(sg, 'launch-grader-b1.mjs'));
        fs.renameSync(grade, where === 'grade-r4' ? path.join(dir, `grade-${SIT.n}`) : sg + '_g'); if (where !== 'grade-r4') for (const f of fs.readdirSync(sg + '_g')) fs.renameSync(path.join(sg + '_g', f), path.join(sg, f));
        const r = spawnSync(process.execPath, [path.join(sg, 'score-b1.mjs'), '--label', LABEL, '--run-dir', run, '--root', 'x', '--reader-script', STUB, '--now', S.now, '--q1', 'yes', '--q2', 'no', '--q3', 'no'], { encoding: 'utf8', env: { ...process.env, SCORE_B1_CAL: '1' } });
        const v = /^VERDICT ([A-Z ]+?)(?: \(|$)/m.exec(String(r.stdout))?.[1] ?? null;
        n++; if (v !== want) bad++;
        if (!QUIET || v !== want) console.log(`${v === want ? 'ok  ' : 'BAD '} ${disp(name).padEnd(100)} -> ${v} (want ${want})`);
    };
    sdd('SCORER-DEFAULT-DIR r4 reads the grades in ..\\grade-r4 when no --grade-dir is given', 'grade-r4', 'PASS');
    sdd('SCORER-DEFAULT-DIR r4 does NOT read grades that sit in the scorer\'s own folder (b1-final\'s dir): grading PENDING', 'own', 'PENDING');
    L('LAUNCHER REFUSED an unknown label (b1-final-r5)', () => {}, { label: 'b1-final-r5' }, { refused: true, has: [/--label must be exactly b1-final, b1-final-r2, b1-final-r3, b1-final-r4 or b1-final-r6/] });
}
console.log(`${bad ? 'CAL FAILED' : 'CAL PASSED'}: ${n} checks, ${bad} bad`);
process.exit(bad ? 1 : 0);
