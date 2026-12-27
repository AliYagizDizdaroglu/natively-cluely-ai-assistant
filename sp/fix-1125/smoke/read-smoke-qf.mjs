// read-smoke-qf.mjs (SPEC-qwen-fallback section 7 / Task 7): a COPY of bundle-1\smoke\read-smoke-b1.mjs, every original row kept, plus the QF rows (analyzeQf, below).
//   node read-smoke-qf.mjs --self-test --real-log <natively_debug.log of the 2026-11-24 smoke>   the b1 calibration, then the QF calibration (each QF row broken once) and the un-drilled real log
//   The QF rows: QF-FLAG, QF-E, QF-S, QF-B, QF-ONLY, QF-TTFT, QF-CHAIN, QF-WARM (definitions in the spec, section 7; readings print ids, counts and times only).
// Original header: reads the bundle-1 smoke (SPEC-bundle-1 7.4 as amended by AMENDMENT-A1 section 3) from the newest run folder ending in -<label> and writes
// bundle-1\smoke\SMOKE-READ.txt. IDS, COUNTS AND LOG-LINE NAMES ONLY: no question or answer text is copied (check-smoke-cues v5 is run as a child and only its
// summary line, its hedge line and its verdict are kept). Reads logs; no model call; no key; MAIN is only read.
//   node read-smoke-b1.mjs --label b1-smoke [--observe <observe.log>] [--runs <dir>] [--launcher-log <file>] [--out <file>]     (cwd = MAIN)
//   node read-smoke-b1.mjs --self-test       calibration on synthetic logs: a passing smoke, then each bar broken once (must flip exactly that row)
// Exit 0 = every applicable row PASS, 1 = some row FAIL, 2 = nothing to read, 14 = VOID (newest run folder predates this launcher run, no launcher log, or the app never started;
// --reread skips that check to read an older run on purpose). Rows:
//   S-H     every dispatched question answered (or superseded), doubles <= 1 (dispatches - (roster + 2 probe)), 0 hard failures (failed answers, session failed, drill refused), dist proofs passed twice
//   S-R1/S-R2  routing, REPORTED ONLY (A1): route x shown counts outside the drill windows
//   S-SL    0 `reason=silent-listener` outside the ear-mute window
//   S-CUE   check-smoke-cues v5 CLEAN, well-formed >= 90 percent, 0 cue blocks over 3 lines x 5 words
//   D1      router-drop: close <= 1 s after T, up <= 5 s after T, dispatches while down are row-1 pipeline and answered, first dispatch after up has router=up, 0 session failed
//   D2      ear-mute: 0 silent-listener before T; failover to 2.5 judged by the 5th interviewer utterance after T; ear model 2.5; a caption within 2 utterances; dispatches in the window answered
//   OBS     the app's electron processes ran in the console session (SessionId == console) and the overlay was shown (`[WindowHelper] Switching to OVERLAY`)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const B1 = path.join(HERE, '..', '..', 'bundle-1');   // check-smoke-cues.mjs lives in bundle-1 (this file sits in fix-1125\smoke)
const GRACE_MS = 10_000;           // earSilence graceMs (SPEC 5.2): an utterance is judged this long after it ends
const DROP_WINDOW_MS = 120_000;    // SPEC 7.4: [T, T + 120 s]
const MUTE_AFTER_CAPTION_MS = 60_000;
const PROBE_QUESTIONS = 2;         // the harness probe clip, answered by the app before the hour (counted in the dispatches)

const ts = (l) => { const m = /^(\d{4}-\d\d-\d\dT[\d:.]+Z) /.exec(l); return m ? Date.parse(m[1]) : NaN; };
const hms = (ms) => new Date(ms).toISOString().slice(11, 23) + 'Z';
const kv = (l, k) => new RegExp(`(?:^|\\s)${k}=(\\S+)`).exec(l)?.[1];

/** Pure: the whole reading from the log lines. ctx = { rosterItems, observeLines, launcherText, cueSmoke:{status,summary,hedge,verdict,wellFormedPct,over} } */
export function analyze(lines, ctx) {
    const rows = []; const info = [];
    const row = (id, ok, reading) => rows.push({ id, ok, reading });
    const L = lines.map((l) => ({ l, t: ts(l) })).filter((x) => Number.isFinite(x.t));
    const of = (pred) => L.filter((x) => pred(x.l));
    // ---- the drill's own lines
    const armed = of((l) => l.includes('[Drill] armed '));
    const refused = of((l) => l.includes('[Drill] refused'));
    const dropLine = of((l) => /\[Drill\] router-drop$/.test(l.trim()) || /\[Drill\] router-drop\s*$/.test(l))[0];
    const dropSkipped = of((l) => l.includes('[Drill] router-drop skipped'))[0];
    const muteLine = of((l) => l.includes('[Drill] ear-mute model='))[0];
    const closes = of((l) => l.includes('[Router] session close'));
    const ups = of((l) => l.includes('[Router] session up'));
    const failedSessions = of((l) => l.includes('[Router] session failed'));
    const silent = of((l) => l.includes('reason=silent-listener') && l.includes('[Router] ear failover'));
    const earModels = of((l) => l.includes('[Router] ear model='));
    const captions = of((l) => l.includes('[LiveCaption] fragment'));
    const uttEnds = of((l) => l.includes('[Main] turn: deepgram utterance-end'));
    const dispatches = of((l) => l.includes('[Router] dispatch turn='));
    // decision lines only: a dup or unpaired router turn's line (shown=-) can come after its turn's decision line (2026-10-26 smoke, turn 21)
    const turns = of((l) => /\[Router\] turn=\d+ route=/.test(l) && !/ reason=(dup|unpaired) /.test(l));
    const turnById = new Map(); for (const x of turns) turnById.set(kv(x.l, 'turn'), x);
    const answered = (id) => { const x = turnById.get(id); if (!x) return false; const s = kv(x.l, 'shown'); return s === 'live' || s === 'pipeline'; };
    const superseded = (id) => { const x = turnById.get(id); return !!x && kv(x.l, 'superseded') === 'yes'; };
    const first2_5 = earModels.find((x) => x.l.includes('gemini-2.5-flash-native-audio-latest') && (!muteLine || x.t >= muteLine.t));
    const failover = silent[0];
    const tDrop = dropLine?.t; const tMute = muteLine?.t;
    const dropWin = tDrop != null ? [tDrop, tDrop + DROP_WINDOW_MS] : null;
    let muteEnd = null;
    const cap25 = first2_5 ? captions.find((x) => x.t >= first2_5.t) : null;
    if (tMute != null) muteEnd = cap25 ? cap25.t + MUTE_AFTER_CAPTION_MS : (L.length ? L[L.length - 1].t : tMute);
    const muteWin = tMute != null ? [tMute, muteEnd] : null;
    const inWin = (t, w) => w && t >= w[0] && t <= w[1];

    // ---- S-H
    const dTurns = dispatches.map((x) => kv(x.l, 'turn'));
    // A drilled answer (QF drill) can be slow, fail or be superseded by design: such a router dispatch (within 3 s of the drilled answer's own `dispatch: answer` line) is
    // reported as INFO, never counted against S-H (final review finding 10). ctx.drilledDispatchT comes from analyzeQf.
    const isDrilledDisp = (x) => (ctx.drilledDispatchT ?? []).some((t) => Math.abs(x.t - t) <= 3000);
    const unansweredAllDisp = dispatches.filter((x) => !answered(kv(x.l, 'turn')) && !superseded(kv(x.l, 'turn')));
    const unanswered = unansweredAllDisp.filter((x) => !isDrilledDisp(x)).map((x) => kv(x.l, 'turn'));
    const unansweredDrilled = unansweredAllDisp.filter(isDrilledDisp).map((x) => kv(x.l, 'turn'));
    if (ctx.drilledDispatchT) info.push(`S-H drill INFO (not failed): ${ctx.drilledDispatchT.length} drilled dispatch(es) excluded from "unanswered"; unanswered among them ${unansweredDrilled.length}${unansweredDrilled.length ? ' [turn ' + unansweredDrilled.join(',') + ']' : ''}`);
    const expected = (ctx.rosterItems ?? 47) + PROBE_QUESTIONS;
    const doubles = Math.max(0, dTurns.length - expected);
    const sessionFailed = failedSessions.length;
    const hardFail = (ctx.cueSmoke?.failedAnswers ?? 0) + sessionFailed + refused.length;
    const distOk = ctx.launcherText == null ? null : (ctx.launcherText.split('B1 PROOFS: ALL PASSED').length - 1) >= 2;
    // a roster id with no dispatch in its play window is a lost question (2026-10-28 06-03-05 run: RE14 lost to a not-a-question close, S-H printed PASS at 48 of 49).
    // No allowance is registered anywhere (SPEC 7.4 / A1 name none), so every missing id is a FAIL. Matching: the dispatch's q_at inside the item's window (ctx.rosterWindows, built from the timeline).
    const dQ = dispatches.map((x) => Number(kv(x.l, 'q_at'))).filter(Number.isFinite);
    const missingIds = ctx.rosterWindows ? ctx.rosterWindows.filter((w) => !dQ.some((q) => q >= w.s && q < w.e)).map((w) => w.id) : null;
    const lost = dTurns.length < expected || (missingIds?.length ?? 0) > 0;
    row('S-H', unanswered.length === 0 && doubles <= 1 && hardFail === 0 && distOk !== false && !lost,
        `${lost ? `LOST QUESTION: no dispatch for roster id(s) ${missingIds?.length ? missingIds.join(',') : 'n/a (no play windows to name them)'}; ` : ''}dispatches ${dTurns.length} (expected ${expected} = roster ${ctx.rosterItems ?? 47} + ${PROBE_QUESTIONS} probe), turn lines ${turns.length}, unanswered ${unanswered.length}${unanswered.length ? ' [turn ' + unanswered.join(',') + ']' : ''}, superseded ${dTurns.filter(superseded).length}, doubles ${doubles} (bar <= 1), hard failures ${hardFail} (failed answers ${ctx.cueSmoke?.failedAnswers ?? 'n/a'}, session failed ${sessionFailed}, drill refused ${refused.length}), dist proofs passed ${distOk === null ? 'n/a' : distOk ? 'before and after' : 'NOT twice'}`);

    // ---- S-R1 / S-R2: reported only
    const cnt = {};
    for (const x of turns) { if (inWin(x.t, dropWin) || inWin(x.t, muteWin)) continue; const k = `${kv(x.l, 'route')}/${kv(x.l, 'shown')}`; cnt[k] = (cnt[k] ?? 0) + 1; }
    info.push(`S-R1/S-R2 REPORTED ONLY (A1, no routing claim): turn lines outside the drill windows by route/shown: ${Object.entries(cnt).map(([k, v]) => `${k} ${v}`).join(', ') || 'none'}`);

    // ---- S-FLAG: the launcher's NATIVELY_TURN_REVIVE (ctx.turnReviveSet, '0'|'1'|null) against what the app logged at startup (`[Main] turn revive: on|off`, interviewerTurn.ts).
    //      The launcher set 1 and the app does not say on = the env never reached the process (or an old build): FAIL. Set 0 and the app says on: FAIL (the reverse leak).
    const reviveLine = of((l) => l.includes('[Main] turn revive: '))[0];
    const reviveApp = reviveLine ? /\[Main\] turn revive: (\S+)/.exec(reviveLine.l)?.[1] : undefined;
    const reviveSet = ctx.turnReviveSet ?? null;
    const nRevived = of((l) => l.includes('[Main] turn: revived ')).length;
    const nDeclined = of((l) => l.includes('[Main] turn: declined ')).length;
    info.push(`S-FLAG INFO: [Main] turn revive: ${reviveApp ?? 'NOT LOGGED'}; launcher set ${reviveSet ?? 'unknown'}; revived ${nRevived}, declined ${nDeclined} lines`);
    const flagBad = (reviveSet === '1' && reviveApp !== 'on') || (reviveSet === '0' && reviveApp === 'on');
    if (reviveSet !== null) row('S-FLAG', !flagBad, `launcher set NATIVELY_TURN_REVIVE=${reviveSet}; app logged "turn revive: ${reviveApp ?? 'NOT LOGGED'}"${flagBad ? ' - the environment did not reach the process as set' : ''}`);

    // ---- S-SL
    const slOut = silent.filter((x) => !inWin(x.t, muteWin));
    row('S-SL', slOut.length === 0, `silent-listener failover lines outside the ear-mute window: ${slOut.length} of ${silent.length}${muteWin ? ` (window ${hms(muteWin[0])}..${hms(muteWin[1])})` : ' (no ear-mute window: the drill did not mute)'}`);

    // ---- S-CUE
    const cs = ctx.cueSmoke;
    if (!cs || cs.status === 2) row('S-CUE', false, `check-smoke-cues v5 could not read the run (exit ${cs ? cs.status : 'n/a'})`);
    else row('S-CUE', cs.status === 0 && cs.wellFormedPct >= 90 && cs.over === 0, `check-smoke-cues v5 ${cs.verdict}; ${cs.summary}; well-formed ${cs.wellFormedPct.toFixed(1)} percent (bar >= 90), blocks over 3x5: ${cs.over}`);

    // ---- D1
    if (!dropLine) {
        row('D1', false, dropSkipped ? '[Drill] router-drop skipped: the router was already down at T' : `no [Drill] router-drop line (armed ${armed.length}, refused ${refused.length})`);
    } else {
        const close = closes.find((x) => x.t >= tDrop);
        const up = ups.find((x) => x.t > tDrop && (!close || x.t >= close.t));
        const closeMs = close ? close.t - tDrop : null, upMs = up ? up.t - tDrop : null;
        const downDisp = dispatches.filter((x) => close && x.t >= close.t && (!up || x.t < up.t));
        const downBad = downDisp.filter((x) => kv(x.l, 'router') !== 'down' || !answered(kv(x.l, 'turn')) || kv(turnById.get(kv(x.l, 'turn'))?.l ?? '', 'shown') !== 'pipeline');
        const after = up ? dispatches.find((x) => x.t > up.t) : null;
        const afterOk = !after || kv(after.l, 'router') === 'up';
        const failedInWin = failedSessions.filter((x) => x.t >= tDrop).length;
        row('D1', closeMs != null && closeMs <= 1000 && upMs != null && upMs <= 5000 && downBad.length === 0 && afterOk && failedInWin === 0,
            `T ${hms(tDrop)}; session close +${closeMs ?? 'MISSING'} ms (bar <= 1000); session up +${upMs ?? 'MISSING'} ms (bar <= 5000); dispatches while down ${downDisp.length}${downDisp.length === 0 ? ' (none arrived in the gap: that bar is vacuous)' : ''}, not row-1 pipeline answered ${downBad.length}; first dispatch after up router=${after ? kv(after.l, 'router') : 'n/a (none)'}; session failed after T ${failedInWin}`);
    }

    // ---- D2
    if (!muteLine) {
        row('D2', false, `no [Drill] ear-mute line (armed ${armed.length}, refused ${refused.length})`);
    } else {
        const before = silent.filter((x) => x.t < tMute).length;
        const uAfter = uttEnds.filter((x) => x.t > tMute);
        const uJudged = failover ? uAfter.filter((x) => x.t <= failover.t - GRACE_MS).length : null;
        const failoverOk = !!failover && uJudged <= 5;
        const model25 = !!first2_5 && !!failover && first2_5.t >= failover.t;
        let capNote = 'n/a'; let capOk = false;
        if (first2_5) {
            const uNext = uttEnds.filter((x) => x.t > first2_5.t).slice(0, 2);
            const limit = (uNext.length === 2 ? uNext[1].t : Infinity) + GRACE_MS;
            const c = captions.find((x) => x.t >= first2_5.t);
            capOk = !!c && c.t <= limit; capNote = c ? `+${c.t - first2_5.t} ms after ear model 2.5` : 'MISSING';
        }
        const winDisp = dispatches.filter((x) => inWin(x.t, muteWin));
        const winBad = winDisp.filter((x) => !answered(kv(x.l, 'turn')) && !superseded(kv(x.l, 'turn')));
        row('D2', before === 0 && failoverOk && model25 && capOk && winBad.length === 0,
            `T ${hms(tMute)}; silent-listener before T ${before} (bar 0); failover ${failover ? `at +${failover.t - tMute} ms, judged after ${uJudged} interviewer utterance(s) past T (bar <= 5)` : 'MISSING'}; ear model 2.5 line ${first2_5 ? `at ${hms(first2_5.t)}` : 'MISSING'}; first caption on 2.5 ${capNote} (bar: within 2 utterances); dispatches in the window ${winDisp.length}, unanswered ${winBad.length}`);
    }

    // ---- OBS
    const ob = ctx.observeLines;
    // the overlay must be shown AFTER the autostart line (the harness autostart now calls setWindowMode('overlay', true)); an earlier one does not count
    const autoIdx = L.findIndex((x) => x.l.includes('NATIVELY_AUTOSTART_MEETING=1') && x.l.includes('starting a meeting automatically'));
    const overlay = autoIdx < 0 ? 0 : L.slice(autoIdx + 1).filter((x) => x.l.includes('[WindowHelper] Switching to OVERLAY')).length;
    const launcherShown = of((l) => l.includes('[WindowHelper] Switching to LAUNCHER')).length;
    if (!ob) row('OBS', false, 'no observe log: the sampler did not run');
    else {
        const samples = ob.map((l) => /console=(\d+) self=(\d+) electron=(\S+) windows=(\S+)/.exec(l)).filter(Boolean).map((m) => ({ console: +m[1], self: +m[2], el: m[3] === 'none' ? [] : m[3].split(',').map((p) => +p.split(':')[1]), win: m[4] === 'none' ? [] : m[4].split(',').map((p) => p.split(':')[1]) }));
        const withApp = samples.filter((s) => s.el.length > 0);
        const wrong = withApp.filter((s) => s.el.some((sid) => sid !== s.console || sid === 0));
        const sizes = [...new Set(withApp.flatMap((s) => s.win))];
        const sessOk = withApp.length > 0 && wrong.length === 0;
        row('OBS', sessOk && overlay >= 1,
            `samples ${samples.length}, with electron ${withApp.length}, in a session other than the console ${wrong.length} (console ${[...new Set(samples.map((s) => s.console))].join('/')}); visible electron window sizes seen: ${sizes.join(' ') || 'none'}; overlay shown ([WindowHelper] Switching to OVERLAY) ${overlay} time(s), launcher shown ${launcherShown} time(s)${overlay === 0 ? ' - no OVERLAY switch after the autostart line, so the answers go to a window nobody sees' : ''}`);
    }

    // ---- drill evidence lines (the user's list)
    const nextDispAfterDrop = tDrop != null ? dispatches.find((x) => x.t > tDrop) : null;
    const ev = (name, x, extra = '') => `EVIDENCE ${name}: ${x ? `found ${hms(x.t)}${extra}` : 'MISSING'}`;
    const evidence = [
        ev('[Drill] router-drop', dropLine),
        ev('router reconnect ([Router] session up after the drop)', tDrop != null ? ups.find((x) => x.t > tDrop) : null),
        ev('pipeline answered the next question after the drop', nextDispAfterDrop && answered(kv(nextDispAfterDrop.l, 'turn')) ? nextDispAfterDrop : null, nextDispAfterDrop ? ` (turn ${kv(nextDispAfterDrop.l, 'turn')}, shown=${kv(turnById.get(kv(nextDispAfterDrop.l, 'turn'))?.l ?? '', 'shown')}, router=${kv(nextDispAfterDrop.l, 'router')})` : ''),
        ev('[Drill] ear-mute', muteLine),
        ev('[Router] ear failover from=3.1 to=2.5 reason=silent-listener', failover),
        ev('[Router] ear model=gemini-2.5-flash-native-audio-latest', first2_5),
        ev('captions resumed on 2.5 ([LiveCaption] after the 2.5 ear)', cap25),
    ];
    return { rows, info, evidence, drill: { armed: armed.map((x) => x.l.slice(x.l.indexOf('[Drill] armed ')).trim()), refused: refused.length } };
}

/** Pure: why this read must be VOID, or null. launcherText = the launcher log from its LAST `=== LAUNCHER b1-smoke start` line on (null = no log); dirName = the newest run folder name
 *  (yyyy-MM-ddTHH-mm-ss in UTC). VOID when the folder predates T of this launcher run (the 2026-10-28 07:00 start failure re-read the 10-27 folder and printed 6 PASS), when the log is
 *  missing, or when the app never started (`APP START ... attempt N of N failed`). A plain non-zero `=== RUN EXIT` is NOT void by itself: a smoke whose gate fails (e.g. the judge row
 *  not run) exits 1 on every run, folder and all. T is `T yyyy-MM-dd HH:mm` local time on the launcher's own machine. */
export function voidReason(launcherText, dirName) {
    if (launcherText == null) return 'no launcher log: cannot prove the run folder belongs to this launcher run (pass --reread to read an older run on purpose)';
    const t = /=== LAUNCHER b1-smoke start .* T (\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d) ===/.exec(launcherText);
    if (!t) return 'launcher log has no "=== LAUNCHER b1-smoke start ... T <time>" line';
    const tMs = new Date(+t[1], +t[2] - 1, +t[3], +t[4], +t[5]).getTime();
    const f = /^(\d{4})-(\d\d)-(\d\d)T(\d\d)-(\d\d)-(\d\d)-/.exec(dirName);
    if (!f) return `run folder name ${dirName} has no timestamp`;
    const fMs = Date.UTC(+f[1], +f[2] - 1, +f[3], +f[4], +f[5], +f[6]);
    if (fMs < tMs) return `newest run folder ${dirName} (${new Date(fMs).toISOString()}) predates this launcher run (T ${t[1]}-${t[2]}-${t[3]} ${t[4]}:${t[5]} local): the app did not produce a run`;
    const failed = /APP START\s+attempt (\d+) of \1 failed/.exec(launcherText);
    if (failed) return `the app never started: "APP START attempt ${failed[1]} of ${failed[1]} failed" in the launcher log${/=== RUN EXIT (\d+)/.exec(launcherText) ? ' (RUN EXIT ' + /=== RUN EXIT (\d+)/.exec(launcherText)[1] + ')' : ''}`;
    return null;
}

// ===================================================================================================================================================
// QF rows (SPEC-qwen-fallback section 7): the Qwen fallback leg, the Gemini-fail drill and the circuit breaker. Pure over the log lines. COUNTS, IDS, TIMES ONLY:
// the cue and answer lines are parsed in place and never copied out.
const QF_WINDOW_MS = 30_000;    // QF-E / QF-S: the three lines appear within 30 s of the answer's first drill line
const QF_SCAN_MS = 60_000;      // QF-CHAIN / QF-TTFT: how far after the first drill line an answer's own lines are looked for
const wordsOf = (s) => String(s).trim().split(/\s+/).filter(Boolean).length;
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null; };

export function analyzeQf(lines) {
    const rows = []; const info = [];
    const row = (id, ok, reading) => rows.push({ id, ok, reading });
    const L = lines.map((l, i) => ({ l, t: ts(l), i })).filter((x) => Number.isFinite(x.t));
    const of = (re) => L.filter((x) => re.test(x.l));
    const noDrill = (what) => `no drill: ${what}`;

    // ---- the lines
    const fbOn = of(/\[Main\] qwen fallback: on /)[0];
    const shadowOff = of(/\[Main\] qwen shadow: disabled/)[0];
    const startup = fbOn ? /breaker=(\d+)\/(\d+)min/.exec(fbOn.l) : null;
    const breakerN = startup ? +startup[1] : 3, breakerMin = startup ? +startup[2] : 3;
    const armedLine = of(/\[Drill\] armed gemini-fail /)[0];
    const armedSpec = armedLine ? armedLine.l.slice(armedLine.l.indexOf('gemini-fail ') + 'gemini-fail '.length).trim() : null;
    const drillLines = of(/\[Drill\] gemini-fail answer=\d+ kind=(both|stall|b31) round=(first|redirect)$/);
    const dispatches = of(/\[Main\] dispatch: answer /);
    const qstarts = of(/\[Main\] answer queue: start turn=\d+ /);
    const fails = of(/\[Main\] answer failed turn=/);
    const wons = of(/\[LLMHelper\] verbal hedge: won by /);
    const sources = of(/\[Main\] answer source: \S+ \((hedge|fallback)\)$/);
    const qleg = of(/\[LLMHelper\] qwen leg: /);
    const qlegStarts = qleg.filter((x) => /qwen leg: start /.test(x.l));
    const brk = of(/\[LLMHelper\] qwen breaker: /).map((x) => ({ ...x, msg: x.l.slice(x.l.indexOf('qwen breaker: ') + 'qwen breaker: '.length).trim() }));
    const hedges = of(/\[LLMHelper\] verbal hedge: front=\S+ back=\S+/).map((x) => ({ ...x, front: /front=(\S+)/.exec(x.l)[1], back: /back=(\S+)/.exec(x.l)[1] }));
    const interrupts = of(/\[Main\] dispatch: supersede |_what_to_say stream aborted by new generation/);
    const lastT = L.length ? L[L.length - 1].t : 0;

    // ---- QF-FLAG
    row('QF-FLAG', !!fbOn && !!shadowOff,
        `"[Main] qwen fallback: on" ${fbOn ? 'present' : 'ABSENT (not on)'}; "[Main] qwen shadow: disabled" ${shadowOff ? 'present' : 'ABSENT'}${fbOn ? ` (breaker ${breakerN}/${breakerMin}min)` : ''}`);

    // ---- drilled answers (R10). One entry per answer ordinal n, from its FIRST drill line.
    const byN = new Map();
    for (const x of drillLines) { const n = +/answer=(\d+)/.exec(x.l)[1]; if (!byN.has(n)) byN.set(n, { n, kind: /kind=(\S+)/.exec(x.l)[1], first: x, lines: [] }); byN.get(n).lines.push(x); }
    const named = (d) => {   // the turn: the MORE RECENT of the latest `answer queue: start turn=N` and the latest `dispatch: answer` before the drill line
        const s = [...qstarts].reverse().find((x) => x.i < d.first.i); const q = [...dispatches].reverse().find((x) => x.i < d.first.i);
        if (s && (!q || s.i > q.i)) return { turn: /turn=(\d+)/.exec(s.l)[1], by: 'queue start' };
        return { turn: q ? `dispatch@${hms(q.t)}` : 'unknown', by: q ? 'dispatch' : 'none' };
    };
    const answers = [...byN.values()].filter((d) => d.kind !== 'b31').map((d) => {
        const nm = named(d);
        const wonLine = wons.find((x) => x.i > d.first.i);
        const endLine = wonLine ?? null;
        const cut = interrupts.find((x) => x.i > d.first.i && (!endLine || x.i < endLine.i));
        const failedAny = fails.some((x) => x.i > d.first.i && x.t <= d.first.t + QF_WINDOW_MS && (nm.by !== 'queue start' || x.l.includes(`turn=${nm.turn} `)));
        return { ...d, turn: nm.turn, endLine, failedAny, exercised: !cut, end: endLine ? endLine.t : d.first.t + QF_WINDOW_MS };
    });
    const exercised = answers.filter((a) => a.exercised);
    const notExercised = answers.filter((a) => !a.exercised);
    if (notExercised.length) info.push(`QF NOT EXERCISED (superseded or aborted by a new generation): ${notExercised.map((a) => `answer ${a.n} (${a.kind}, turn ${a.turn})`).join(', ')}`);
    info.push(`QF drill: armed ${armedSpec ?? 'NO [Drill] armed gemini-fail line'}; drilled answers ${answers.map((a) => `${a.n}:${a.kind}`).join(' ') || 'none'}`);

    // ---- QF-E / QF-S
    const seqRow = (id, kind, startRe, label) => {
        const mine = answers.filter((a) => a.kind === kind);
        if (!armedSpec && !mine.length) return row(id, false, noDrill(`no [Drill] armed gemini-fail line and no ${kind} drill line`));
        const ex = mine.filter((a) => a.exercised);
        if (!ex.length) return row(id, false, `armed but 0 exercised ${kind} answers (bar: at least 1)${mine.length ? '; not exercised: ' + mine.map((a) => `answer ${a.n} turn ${a.turn}`).join(', ') : ' (no drill line at all)'}`);
        const res = ex.map((a) => {
            const t0 = a.first.t, lim = t0 + QF_WINDOW_MS;
            const s = qlegStarts.find((x) => x.t >= t0 && x.t <= lim && startRe.test(x.l));
            const w = s && wons.find((x) => x.i > s.i && x.t <= lim && / won by qwen-local at /.test(x.l));
            const src = w && sources.find((x) => x.i > w.i && x.t <= lim && /answer source: qwen-local \(hedge\)$/.test(x.l));
            return { a, ok: !!s && !!w && !!src && !a.failedAny, s: !!s, w: !!w, src: !!src, failed: a.failedAny };
        });
        row(id, res.every((r) => r.ok), `${label}: exercised ${ex.length} of ${mine.length} drilled; ${res.map((r) => `answer ${r.a.n} turn ${r.a.turn}: start ${r.s ? 'ok' : 'MISSING'}, won by qwen-local ${r.w ? 'ok' : 'MISSING'}, source qwen-local (hedge) ${r.src ? 'ok' : 'MISSING'}${r.failed ? ', ANSWER FAILED' : ''}`).join('; ')} (in order, within 30 s of the first drill line)`);
    };
    seqRow('QF-E', 'both', /reason=both-failed round=redirect /, 'both-failed rescue');
    seqRow('QF-S', 'stall', /reason=stall /, 'stall rescue');

    // ---- QF-B: the circuit breaker
    const opens = brk.filter((x) => /^(re-)?OPEN \d+min$/.test(x.msg));
    const halfs = brk.filter((x) => x.msg === 'HALF-OPEN');
    const failLines = brk.filter((x) => /^3\.1-lite failure /.test(x.msg));
    const drillFails = failLines.filter((x) => /\(drill\)$/.test(x.msg) && !/not counted/.test(x.msg));
    const realFails = failLines.filter((x) => !/\(drill\)$/.test(x.msg));
    const windowLines = brk.filter((x) => /^window \S+ -> \S+( \(meeting end\))? answers=\d+ qwen-local=\d+ gemini=\d+$/.test(x.msg));
    if (!opens.length && !drillFails.length) {
        row('QF-B', false, noDrill(`0 breaker OPEN lines and 0 drill failure lines${armedSpec && /b31@/.test(armedSpec) ? ' (b31 was armed but never recorded)' : ''}`));
    } else {
        const bad = [];
        const first = opens[0];
        let iNote;
        if (!first) { bad.push('(i) no OPEN line'); iNote = 'no OPEN'; }
        else {
            const prev = [...brk].reverse().find((x) => x.i < first.i);
            const pre = drillFails.filter((x) => x.i < first.i);
            const full = prev && new RegExp(`^3\\.1-lite failure ${breakerN}/${breakerN} \\(drill\\)$`).test(prev.msg);
            if (full) iNote = `OPEN at ${hms(first.t)} right after "failure ${breakerN}/${breakerN} (drill)"`;
            else if (!pre.length) iNote = `OPEN at ${hms(first.t)} PRE-OPENED BY REAL FAILURES (no drill failure line before it); bars (ii)-(v) read from it`;
            else { bad.push(`(i) OPEN at ${hms(first.t)} is not immediately preceded by "failure ${breakerN}/${breakerN} (drill)" (previous breaker line: ${prev ? prev.msg.replace(/\(.*/, '').trim() : 'none'})`); iNote = 'OPEN misplaced'; }
        }
        // windows: [OPEN or re-OPEN, next HALF-OPEN)
        const wins = opens.map((o) => ({ o, h: halfs.find((x) => x.i > o.i) ?? null }));
        const listed = [], violatedII = [];
        for (const w of wins) {
            for (const h of hedges) {
                if (h.i <= w.o.i || (w.h && h.i >= w.h.i) || h.front !== 'gemini-3.5-flash-lite') continue;
                const seg = Math.max(...[...dispatches, ...qstarts].filter((x) => x.i < h.i).map((x) => x.i), -1);
                const earlier = qleg.some((x) => x.i > seg && x.i < h.i && /qwen leg: (start|skipped)/.test(x.l));
                if (earlier) listed.push(h.t); else if (h.back !== 'qwen-local') violatedII.push(h.t);
            }
        }
        if (violatedII.length) bad.push(`(ii) ${violatedII.length} hedge(s) in the OPEN window with front=gemini-3.5-flash-lite and back!=qwen-local (${violatedII.map(hms).join(', ')})`);
        // (iii) each HALF-OPEN at or after its OPEN + M; a window the run ended inside (before OPEN + M) has no HALF-OPEN due
        const iii = [];
        for (const w of wins) {
            const due = w.o.t + breakerMin * 60_000;
            if (w.h) { if (w.h.t < due) iii.push(`HALF-OPEN at ${hms(w.h.t)} before OPEN+${breakerMin}min (${hms(due)})`); }
            else if (lastT >= due && !windowLines.some((x) => / \(meeting end\) /.test(x.msg) && x.i > w.o.i)) iii.push(`no HALF-OPEN after OPEN ${hms(w.o.t)} although the log runs past OPEN+${breakerMin}min`);
        }
        if (iii.length) bad.push(`(iii) ${iii.join('; ')}`);
        // (iv) a hedge at or after the latest OPEN + M logs back=qwen-local
        const iv = hedges.filter((h) => { const o = [...opens].reverse().find((x) => x.i < h.i); return o && h.t >= o.t + breakerMin * 60_000 && h.back === 'qwen-local'; });
        if (iv.length) bad.push(`(iv) ${iv.length} hedge(s) at or after OPEN+${breakerMin}min log back=qwen-local (${iv.map((h) => hms(h.t)).join(', ')})`);
        // (v) the window line, either form
        const lineVals = windowLines.map((x) => `${/ \(meeting end\) /.test(x.msg) ? 'meeting-end form' : 'HALF-OPEN form'} qwen-local=${/qwen-local=(\d+)/.exec(x.msg)[1]} gemini=${/gemini=(\d+)/.exec(x.msg)[1]} answers=${/answers=(\d+)/.exec(x.msg)[1]}`);
        if (!windowLines.length) bad.push('(v) no "qwen breaker: window" line (either form)');
        row('QF-B', bad.length === 0,
            `${bad.length ? bad.join('; ') + '; ' : ''}(i) ${iNote}; drill failure lines ${drillFails.length}, real counted failures ${realFails.length}${realFails.length ? ' at ' + realFails.map((x) => hms(x.t)).join(', ') : ''}; OPEN lines ${opens.length}, HALF-OPEN ${halfs.length}, CLOSED ${brk.filter((x) => x.msg === 'CLOSED').length}; OPEN-window hedges listed not failed (skipped or an earlier qwen leg) ${listed.length}; window line(s): ${lineVals.join(' | ') || 'NONE'}`);
        info.push(`QF-B windows: ${wins.map((w) => `${hms(w.o.t)}..${w.h ? hms(w.h.t) : 'run end'}`).join(', ')}`);
        // the qwen-local share by start reason, reported
        const reasons = {}; for (const x of qlegStarts) { const r = /reason=(\S+)/.exec(x.l)[1]; reasons[r] = (reasons[r] ?? 0) + 1; }
        info.push(`QF qwen leg starts by reason: ${Object.entries(reasons).map(([k, v]) => `${k} ${v}`).join(', ') || 'none'}`);
    }

    // ---- QF-ONLY: outside drilled answers and an OPEN window, 0 `qwen leg: start`
    {
        const drilledWin = answers.map((a) => [a.first.t, Math.max(a.end, a.first.t + QF_WINDOW_MS)]);
        // b31 answers: the answer carrying a (drill) failure line is a drilled answer; its window is the answer's own hedges
        for (const x of drillFails) drilledWin.push([x.t, x.t + QF_WINDOW_MS]);
        const openWin = opens.map((o) => { const h = halfs.find((x) => x.i > o.i); return [o.t, h ? h.t : Infinity]; });
        const outside = qlegStarts.filter((x) => ![...drilledWin, ...openWin].some(([a, b]) => x.t >= a && x.t <= b));
        const real = outside.filter((x) => /reason=stall /.test(x.l));
        const bad = outside.filter((x) => !/reason=stall /.test(x.l));
        if (!qlegStarts.length && !answers.length && !opens.length) row('QF-ONLY', false, noDrill('0 qwen leg start lines and no drill, so there is nothing for this row to check (vacuous)'));
        else row('QF-ONLY', bad.length === 0, `qwen leg start lines ${qlegStarts.length}; outside drilled answers and the OPEN window ${outside.length}: not allowed ${bad.length}${bad.length ? ' at ' + bad.map((x) => hms(x.t)).join(', ') : ''}; real-stall starts listed, not failed ${real.length}${real.length ? ' at ' + real.map((x) => hms(x.t)).join(', ') : ''}`);
    }

    // ---- QF-TTFT
    if (!exercised.length) row('QF-TTFT', false, noDrill('0 exercised drilled answers'));
    else {
        const bad = [], legMs = [], promptMs = [];
        let starts = 0;
        for (const a of exercised) {
            const lo = a.first.i, hi = a.first.t + QF_SCAN_MS;
            const mine = qleg.filter((x) => x.i > lo - 1 && x.t <= hi);
            mine.forEach((x, k) => {
                if (!/qwen leg: start /.test(x.l)) return;
                starts++;
                const rest = []; for (let j = k + 1; j < mine.length && !/qwen leg: start /.test(mine[j].l); j++) rest.push(mine[j]);
                const ft = rest.find((y) => /qwen leg: first token at /.test(y.l));
                if (!ft) bad.push(`answer ${a.n}: no first token line`);
                else legMs.push(+/\(leg (\d+)ms\)/.exec(ft.l)[1]);
                for (const y of rest) { if (/aborted reason=deadline/.test(y.l)) bad.push(`answer ${a.n}: deadline abort`); if (/qwen leg: failed:/.test(y.l)) bad.push(`answer ${a.n}: failed`); }
            });
            for (const y of mine) { const m = /qwen leg: done .*promptMs=(\d+)/.exec(y.l); if (m) promptMs.push(+m[1]); }
        }
        row('QF-TTFT', starts > 0 && bad.length === 0, `qwen legs started in exercised answers ${starts}; ${bad.length ? 'FAIL: ' + bad.join('; ') + '; ' : ''}first-token leg ms p50 ${median(legMs) ?? 'n/a'}, max ${legMs.length ? Math.max(...legMs) : 'n/a'} (n ${legMs.length}); promptMs ${promptMs.join(',') || 'none'}`);
    }

    // ---- QF-CHAIN
    if (!exercised.length) row('QF-CHAIN', false, noDrill('0 exercised drilled answers'));
    else {
        const bad = []; let hashes = 0; const parts = [];
        for (const a of exercised) {
            const anchor = qlegStarts.find((x) => x.i > a.first.i - 1 && x.t <= a.first.t + QF_WINDOW_MS) ?? a.first;
            const hi = a.first.t + QF_SCAN_MS;
            const cues = L.find((x) => x.i > anchor.i && x.t <= hi && /\[Answer\] cues: /.test(x.l));
            const full = L.find((x) => x.i > anchor.i && x.t <= hi && /\[Answer\] full: "/.test(x.l));
            // A turn the Live router SHOWED writes [Answer] full from the Live text; the pipeline (Qwen) text goes only to [RouterAnswer] kind=shadow|appended
            // (final review finding 2). When the full line is Live's (a kind=live capture holds the same text) or is missing, the chain is read from that capture.
            const caps = L.filter((x) => x.i > anchor.i && x.t <= hi && /\[RouterAnswer\] \{/.test(x.l)).map((x) => { try { return { ...JSON.parse(x.l.slice(x.l.indexOf('[RouterAnswer] ') + 15)), line: x.l }; } catch { return null; } }).filter(Boolean);
            const fullTxt = full ? (() => { try { return JSON.parse(full.l.slice(full.l.indexOf('[Answer] full: ') + 15)); } catch { return null; } })() : null;
            const liveShown = !full || caps.some((c) => c.kind === 'live' && c.text === fullTxt);
            const pipeCap = liveShown ? caps.find((c) => c.kind === 'shadow' || c.kind === 'appended') : null;
            let cuesOk = false, nCues = -1, maxW = -1;
            if (cues) { try { const arr = JSON.parse(cues.l.slice(cues.l.indexOf('[Answer] cues: ') + '[Answer] cues: '.length)); nCues = Array.isArray(arr) ? arr.length : -1; maxW = Array.isArray(arr) ? Math.max(0, ...arr.map((s) => (typeof s === 'string' ? wordsOf(s) : 99))) : -1; cuesOk = Array.isArray(arr) && arr.length <= 3 && arr.every((s) => typeof s === 'string') && maxW <= 5; } catch { cuesOk = false; } }
            const src = liveShown ? (pipeCap ? 'router capture (Live shown)' : null) : 'full line';
            const ft = liveShown ? (pipeCap ? JSON.stringify(pipeCap.text) : '') : full.l.slice(full.l.indexOf('[Answer] full: ') + '[Answer] full: '.length);
            const nCuesMark = (ft.match(/__CUES__/g) ?? []).length, nMore = (ft.match(/__MORE__/g) ?? []).length, nFence = (ft.match(/```/g) ?? []).length;
            hashes += (ft.match(/#/g) ?? []).length;
            if (!cues) bad.push(`answer ${a.n}: no cues line`); else if (!cuesOk) bad.push(`answer ${a.n}: cues not a JSON array of <= 3 strings of <= 5 words`);
            if (!src) bad.push(`answer ${a.n}: ${full ? 'Live shown and no pipeline [RouterAnswer] capture' : 'no full line and no pipeline [RouterAnswer] capture'}`);
            else if (nCuesMark || nMore || nFence) bad.push(`answer ${a.n}: ${src} carries __CUES__ ${nCuesMark}, __MORE__ ${nMore}, fences ${nFence}`);
            parts.push(`answer ${a.n}: cues ${cues ? `${nCues} line(s), max ${maxW} words` : 'MISSING'}, chain read from ${src ?? 'NOTHING'}`);
        }
        row('QF-CHAIN', bad.length === 0, `${bad.length ? bad.join('; ') + '; ' : ''}${parts.join('; ')}; # characters in the full lines (observation) ${hashes}`);
    }

    // ---- QF-WARM
    {
        const firstDrill = [...drillLines, ...drillFails].sort((a, b) => a.i - b.i)[0];
        const warm = of(/\[LLMHelper\] qwen warm: ok /)[0];
        if (!firstDrill) row('QF-WARM', false, noDrill(`no drill line to be before${warm ? ' (qwen warm: ok is present)' : ''}`));
        else row('QF-WARM', !!warm && warm.i < firstDrill.i, `qwen warm: ok ${warm ? `at ${hms(warm.t)}` : 'ABSENT'}; first drill line at ${hms(firstDrill.t)}${warm && warm.i > firstDrill.i ? ' (the warm-up came AFTER the first drilled answer)' : ''}`);
    }
    // ---- b1 rows the drill can move (final review finding 10). Reported as INFO; S-H excludes the drilled dispatches (analyze, ctx.drilledDispatchT).
    const drillFirsts = [...answers.map((a) => a.first), ...drillFails];
    const drilledDispatchT = [...new Set(drillFirsts.map((x) => [...dispatches].reverse().find((d) => d.i < x.i)?.t).filter((t) => t != null))];
    const tDrop = of(/\[Drill\] router-drop$/)[0]?.t, tMute = of(/\[Drill\] ear-mute model=/)[0]?.t;
    const overlap = drillFirsts.filter((x) => (tDrop != null && x.t >= tDrop && x.t <= tDrop + 120_000) || (tMute != null && x.t >= tMute && x.t <= tMute + 180_000));
    info.push(`b1 rows the drill can move: S-H (unanswered: drilled dispatches excluded, listed above), S-CUE (check-smoke-cues counts every answer, drilled Qwen ones included: if S-CUE fails read QF-CHAIN for the drilled cue blocks), D1/D2 (only when a drilled answer falls in the router-drop or ear-mute window: ${overlap.length ? 'YES, ' + overlap.length + ' drill line(s) overlap at ' + overlap.map((x) => hms(x.t)).join(', ') : 'none overlap'}); S-SL, S-FLAG, OBS, S-R1/S-R2 are not moved`);
    return { rows, info, drilledDispatchT };
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------
function cueSmokeFor(label, runsDir) {
    const r = spawnSync(process.execPath, [path.join(B1, 'check-smoke-cues.mjs'), label, '--runs', runsDir], { encoding: 'utf8', timeout: 120000 });
    const out = (r.stdout ?? '').split(/\r?\n/);
    const summary = out.find((l) => /answers \d+ \(real \d+, failed \d+\)/.test(l)) ?? '';
    const m = /answers (\d+) \(real (\d+), failed (\d+)\), superseded (\d+), (?:router-appended \d+, )?cue lines (\d+) .*?malformed (\d+), block-only (\d+), trimmed (\d+), cue rule skipped (\d+) \(expected-empty cues (\d+)\)/.exec(summary);
    const verdict = out.find((l) => /^CUE SMOKE (NOT )?CLEAN/.test(l)) ?? `no verdict (exit ${r.status})`;
    const hedge = out.find((l) => /^\s+hedge won by/.test(l))?.trim() ?? '';
    // over 3 lines x 5 words, counted from the `malformed:` lines of v5 (the cue text itself is never copied out)
    let over = 0;
    for (const l of out) { const mm = /^\s+malformed: (.*)$/.exec(l); if (!mm) continue; try { const a = JSON.parse(mm[1]); if (Array.isArray(a) && (a.length > 3 || a.some((s) => typeof s === 'string' && s.trim().split(/\s+/).length > 5))) over++; } catch { /* unparsable counts as malformed, not over */ } }
    const cueLines = m ? +m[5] : 0, malformed = m ? +m[6] : 0, expectedEmpty = m ? +m[10] : 0;
    const bearing = Math.max(0, cueLines - expectedEmpty);
    const wellFormedPct = bearing === 0 ? 0 : (100 * (bearing - malformed)) / bearing;
    const redacted = out.filter((l) => /^\s+(malformed|unparsable|failed answer|block-only|trimmed|e\.g\.)/.test(l)).length;
    return { status: r.status, verdict, hedge, failedAnswers: m ? +m[3] : 0, wellFormedPct, over,
        summary: summary ? summary.replace(/^[^:]*: /, '') : 'no summary line', redacted };
}

function render(a, header) {
    const out = [header, ''];
    for (const r of a.rows) out.push(`ROW ${r.id.padEnd(5)} ${r.ok ? 'PASS' : 'FAIL'}  ${r.reading}`);
    for (const i of a.info) out.push(`ROW INFO  ${i}`);
    out.push('');
    out.push(`drill armed: ${a.drill.armed.join(' | ') || 'NO [Drill] armed line'}; refused lines ${a.drill.refused}`);
    out.push(...a.evidence);
    const bad = a.rows.filter((r) => !r.ok).map((r) => r.id);
    out.push('');
    out.push(`SMOKE READ: ${a.rows.length - bad.length} PASS, ${bad.length} FAIL${bad.length ? ' (' + bad.join(', ') + ')' : ''}`);
    return { text: out.join('\r\n') + '\r\n', bad };
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------
// calibration: a synthetic smoke that passes, then each bar broken once
function selfTestB1() {
    const base = Date.parse('2026-10-09T22:00:00.000Z');
    const at = (s) => new Date(base + s * 1000).toISOString();
    const mk = (opt = {}) => {
        const L = [];
        const P = (s, t) => L.push(`${at(s)} [LOG] ${t}`);
        P(0, `[Init] NATIVELY_AUTOSTART_MEETING=1 — starting a meeting automatically`);   // as main.ts:3729 prints it (review: the self-test lacked it)
        P(0, `[Drill] armed router-drop@600,ear-mute@750`);
        if (opt.revive) P(0, `[Main] turn revive: ${opt.revive}`);
        if (opt.revivedN) for (let k = 0; k < opt.revivedN; k++) P(1, '[Main] turn: revived source=deepgram score=0.80 finals=2 turn=1');
        if (opt.declinedN) for (let k = 0; k < opt.declinedN; k++) P(1, '[Main] turn: declined finals=1 turn=1');
        let turn = 0;
        let slot = -1;
        const disp = (s, routerState = 'up', shown = 'pipeline') => { slot++; if (opt.skipSlot === slot) return; turn++; P(s, `[Router] dispatch turn=${turn} at=1 q_at=${Date.parse(at(s))} q_src=vad router=${routerState} ear=3.1`); if (!(opt.dropAnswer && turn === opt.dropAnswer)) P(s + 4, `[Router] turn=${turn} route=hard reason=- live_first_ms=1 live_words=1 shown=${shown} shadow=1 ear=3.1 router=${routerState} q_src=vad q_at=1 sent=1 superseded=no`); if (opt.lateDup === turn) P(s + 5, `[Router] turn=${turn} route=hard reason=dup live_first_ms=- live_words=1 shown=- shadow=- ear=3.1 router=${routerState} q_src=vad q_at=1`); };
        for (let s = 100; s < 600; s += 25) { disp(s, 'up', 'live'); P(s + 6, '[Main] turn: deepgram utterance-end vad=false'); }
        P(600, '[Drill] router-drop'); P(600.3, '[Router] session close gen=1 code=1000 reason=closed stale=no quota=no');
        P(opt.upLate ? 612 : 601.4, '[Router] session up setup_ms=600');
        for (let s = 610; s < 750; s += 25) { disp(s, 'up', 'live'); P(s + 6, '[Main] turn: deepgram utterance-end vad=false'); }
        P(750, '[Drill] ear-mute model=gemini-3.1-flash-live-preview');
        if (opt.silentBefore) P(700, '[Router] ear failover from=3.1 to=2.5 reason=silent-listener dispatches_before=1');
        let s = 760; for (let k = 0; k < 5; k++, s += 25) { disp(s, 'up', 'pipeline'); P(s + 6, '[Main] turn: deepgram utterance-end vad=false'); }
        if (!opt.noFailover) { P(s - 25 + 6 + 10.3, '[Router] ear failover from=3.1 to=2.5 reason=silent-listener dispatches_before=5'); P(s - 25 + 6 + 10.4, '[Router] ear model=gemini-2.5-flash-native-audio-latest'); }
        if (!opt.noCaption) P(s + 12, '[LiveCaption] fragment "x"');
        if (opt.silentLate) P(s + 400, '[Router] ear failover from=3.1 to=2.5 reason=silent-listener dispatches_before=9');
        for (let k = 0; k < 5; k++, s += 25) { disp(s, 'up', 'live'); P(s + 6, '[Main] turn: deepgram utterance-end vad=false'); }
        P(s + 100, opt.overlay === false ? '[WindowHelper] Switching to LAUNCHER (inactive: false)' : '[WindowHelper] Switching to OVERLAY (inactive: false)');
        return L;
    };
    const okCtx = { rosterItems: 12, launcherText: 'B1 PROOFS: ALL PASSED\nB1 PROOFS: ALL PASSED', observeLines: ['2026-10-09T22:00:00.000Z observe-start pid=1', '2026-10-09T22:00:20.000Z console=1 self=1 electron=10:1,11:1 windows=10:158x26'],
        cueSmoke: { status: 0, verdict: 'CUE SMOKE CLEAN', summary: 'x', wellFormedPct: 100, over: 0, failedAnswers: 0 } };
    // roster 12 + 2 probe = 14 expected dispatches; the synthetic run dispatches 20+6+5+5... adjust below
    const probeLines = mk();
    const nDisp = probeLines.filter((l) => l.includes('[Router] dispatch')).length;
    okCtx.rosterItems = nDisp - PROBE_QUESTIONS;
    // roster windows from the base run: dispatch slots 0,1 are the probe; slot k >= 2 is roster item R(k-1), window = its dispatch time +- 1 s
    const baseQ = probeLines.filter((l) => l.includes('[Router] dispatch')).map((l) => +/q_at=(\d+)/.exec(l)[1]);
    okCtx.rosterWindows = baseQ.slice(PROBE_QUESTIONS).map((q, i) => ({ id: 'R' + String(i + 1).padStart(2, '0'), s: q - 1000, e: q + 1000 }));
    const cases = [
        ['pass', mk(), okCtx, null],
        ['router-drop late up', mk({ upLate: true }), okCtx, 'D1'],
        ['dropped answer', mk({ dropAnswer: 3 }), okCtx, 'S-H'],
        ['no failover', mk({ noFailover: true }), okCtx, 'D2'],
        ['silent before T', mk({ silentBefore: true }), okCtx, 'S-SL,D2'],
        ['no caption on 2.5', mk({ noCaption: true }), okCtx, 'D2'],
        ['silent-listener late (outside window)', mk({ silentLate: true }), okCtx, 'S-SL'],
        ['overlay never shown', mk({ overlay: false }), okCtx, 'OBS'],
        ['app in another session', mk(), { ...okCtx, observeLines: ['2026-10-09T22:00:20.000Z console=1 self=1 electron=10:0 windows=none'] }, 'OBS'],
        ['cue smoke not clean', mk(), { ...okCtx, cueSmoke: { ...okCtx.cueSmoke, status: 1, verdict: 'CUE SMOKE NOT CLEAN' } }, 'S-CUE'],
        ['late dup line after the answer', mk({ lateDup: 3 }), okCtx, null],   // 2026-10-26 smoke turn 21: a dup router turn's line came after the decision line
        ['dist proofs once', mk(), { ...okCtx, launcherText: 'B1 PROOFS: ALL PASSED' }, 'S-H'],
    ];
    cases.push(['dispatch lost (slot 7) -> S-H names its id', mk({ skipSlot: 7 }), okCtx, 'S-H', 'R06']);
    cases.push(['dispatches below expected, no windows', mk({ skipSlot: 7 }), { ...okCtx, rosterWindows: undefined }, 'S-H']);
    cases.push(['revive set 1, app says on', mk({ revive: 'on' }), { ...okCtx, turnReviveSet: '1' }, null]);
    cases.push(['revive set 1, app says off', mk({ revive: 'off' }), { ...okCtx, turnReviveSet: '1' }, 'S-FLAG']);
    cases.push(['revive set 1, no app line', mk(), { ...okCtx, turnReviveSet: '1' }, 'S-FLAG']);
    cases.push(['revive set 0, app says on', mk({ revive: 'on' }), { ...okCtx, turnReviveSet: '0' }, 'S-FLAG']);
    cases.push(['revive set 0, app says off', mk({ revive: 'off' }), { ...okCtx, turnReviveSet: '0' }, null]);
    cases.push(['revive set unknown, app on', mk({ revive: 'on' }), okCtx, null]);
    let bad = 0;
    // the INFO row names the value and counts the revived / declined lines
    { const a = analyze(mk({ revive: 'on', revivedN: 3, declinedN: 2 }), { ...okCtx, turnReviveSet: '1' });
      const i = a.info.find((x) => x.startsWith('S-FLAG INFO')) ?? '';
      const good = i.includes('turn revive: on') && i.includes('revived 3') && i.includes('declined 2');
      if (!good) bad++; console.log(`${good ? 'ok  ' : 'BAD '} info row names value and counts (${i || 'no row'})`); }
    for (const [name, lines, ctx, wantFail, mustInclude] of cases) {
        const a = analyze(lines, ctx);
        const failing = a.rows.filter((r) => !r.ok).map((r) => r.id);
        const good = wantFail === null ? failing.length === 0 : failing.slice().sort().join(',') === wantFail.split(',').sort().join(',');
        const named = !mustInclude || (a.rows.find((r) => r.id === 'S-H')?.reading ?? '').includes(`no dispatch for roster id(s) ${mustInclude}`);
        if (!good || !named) bad++;
        console.log(`${good && named ? 'ok  ' : 'BAD '} ${name.padEnd(40)} failing rows: ${failing.join(',') || 'none'} (want ${wantFail ?? 'none'})`);
        if (!good || !named) for (const r of a.rows) console.log(`      ${r.id} ${r.ok ? 'PASS' : 'FAIL'} ${r.reading}`);
    }
    // void cases: the launcher run being read must have produced the folder
    const L0 = '=== LAUNCHER b1-smoke start Wed 10/28/2026  8:40:01.55 commit abc T 2026-10-28 08:40 ===\r\nB1 PROOFS: ALL PASSED\r\n';
    const vc = [
        ['void: stale folder (previous run)', L0 + '=== RUN EXIT 1 Wed 10/28/2026  8:46:00.00 ===\r\n', '2026-10-27T04-22-59-b1-smoke', true],
        ['void: app never started, RUN EXIT 1', L0 + 'APP START  attempt 2 of 2 failed\r\n=== RUN EXIT 1 Wed 10/28/2026  8:46:00.00 ===\r\n', '2026-10-28T05-41-00-b1-smoke', true],
        ['void: no launcher log to prove freshness', null, '2026-10-28T05-41-00-b1-smoke', true],
        ['not void: fresh folder, gate-fail exit 1', L0 + 'APP START  keeper ok\r\n=== RUN EXIT 1 Wed 10/28/2026  9:03:00.00 ===\r\n', '2026-10-28T06-03-05-b1-smoke', false],
    ];
    for (const [name, text, dirName, wantVoid] of vc) {
        const r = typeof voidReason === 'function' ? voidReason(text, dirName) : null;
        const good = wantVoid ? !!r : r === null;
        if (!good) bad++;
        console.log(`${good ? 'ok  ' : 'BAD '} ${name.padEnd(40)} void: ${r ?? 'no'} (want ${wantVoid ? 'void' : 'no'})`);
    }
    return bad;
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------
// QF calibration: a synthetic drill smoke built from the real line formats (LLMHelper / Main / Drill as the app prints them; no real text), then each QF row
// broken once (must flip exactly that row), both window-line forms, and the known real log of the 2026-11-24 smoke (no fallback, no drill: every QF row must FAIL).
function selfTestQf() {
    const base = Date.parse('2026-11-25T10:00:00.000Z');
    const at = (s) => new Date(base + s * 1000).toISOString();
    const MODEL = 'qwen3.8-27b:ud-q3_k_xl';
    const mk = (o = {}) => {
        const E = [];   // [seconds, text]; sorted at the end (stable), so a builder may emit out of order
        const P = (s, t) => E.push([s, t]);
        const normal = (s, back = 'gemini-3.1-flash-lite') => {
            P(s, '[Main] dispatch: answer source=whisper anchor="q" verdict=match question="q"');
            P(s + 0.1, `[LLMHelper] verbal hedge: front=gemini-3.5-flash-lite back=${back} trigger=2500ms`);
            P(s + 2.9, '[LLMHelper] verbal hedge: won by gemini-3.5-flash-lite at 2800ms; other=aborted');
            P(s + 2.95, '[Main] answer source: gemini-3.5-flash-lite (hedge)');
            P(s + 3, '[Answer] cues: []');
            P(s + 6, '[Answer] full: "plain spoken answer"');
        };
        const qwenAnswer = (s, reason, round, o2 = {}) => {
            // s = the drill line time. The leg starts at s (both-failed) or s + 10 (stall); first token 3.1 s later.
            const st = reason === 'stall' ? s + 10 : s + 0.05;
            if (!o2.noStart) P(st, `[LLMHelper] qwen leg: start reason=${reason} round=${round} model=${MODEL} at ${reason === 'stall' ? 10000 : 20}ms`);
            if (o2.failedAfter) P(st + 4, '[LLMHelper] qwen leg: failed: ECONNRESET');
            if (o2.deadlineAlso) P(st + 8.3, '[LLMHelper] qwen leg: aborted reason=deadline 8333ms');
            if (o2.deadline) P(st + 8.3, '[LLMHelper] qwen leg: aborted reason=deadline 8333ms');
            else P(st + 3.1, '[LLMHelper] qwen leg: first token at 3300ms (leg 3100ms)');
            P(st + 3.2, '[LLMHelper] qwen leg: done promptTok=4700 promptMs=900 evalTok=70 evalMs=1500 doneReason=stop');
            P(st + 3.15, `[LLMHelper] verbal hedge: won by ${o2.wonBy ?? 'qwen-local'} at ${reason === 'stall' ? 13200 : 3400}ms; other=failed`);
            if (!o2.noSource) P(st + 3.2, '[Main] answer source: qwen-local (hedge)');
            P(st + 3.25, `[Answer] cues: ${o2.cues ?? '["hash map first","then heap"]'}`);
            if (o2.live) {   // the Live router showed this turn: [Answer] full is the Live text, the pipeline text only reaches [RouterAnswer] kind=shadow
                const cap = (kind, text) => `[RouterAnswer] ${JSON.stringify({ turn: 9, kind, text, words: 4, firstMs: 1, endMs: 2, q_src: 'vad', superseded: false })}`;
                if (o2.live !== 'nofull') { P(st + 7, '[Answer] full: "the live router text"'); P(st + 7.002, cap('live', 'the live router text')); }
                P(st + 7.003, cap('shadow', o2.live === 'more' ? 'pipeline text __MORE__ leftover' : 'a clean pipeline text'));
            } else P(st + 7, `[Answer] full: "${o2.full ?? 'a clean spoken answer'}"`);
        };
        P(0, `[Main] qwen fallback: on model=${MODEL} stall=10000 first-token=8333 breaker=3/3min`);
        if (!o.noShadowLine) P(0, '[Main] qwen shadow: disabled (NATIVELY_QWEN_FALLBACK=1)');
        P(0, '[Drill] armed gemini-fail both@4,both@8,stall@6,stall@10,b31@32-34');
        P(1, '[LLMHelper] qwen breaker: reset (meeting start)');
        if (!o.warmLate) P(5, '[LLMHelper] qwen warm: ok 1200ms vram=13477'); else P(150, '[LLMHelper] qwen warm: ok 1200ms vram=13477');
        normal(20); normal(50);
        // answer 4: both@4, rescued by E in the redirect round
        P(100, '[Main] dispatch: answer source=whisper anchor="q" verdict=match question="q"');
        P(100.05, '[LLMHelper] verbal hedge: front=gemini-3.5-flash-lite back=gemini-3.1-flash-lite trigger=2500ms');
        P(100.1, '[Drill] gemini-fail answer=4 kind=both round=first');
        P(100.2, '[LLMHelper] verbal hedge: front=gemini-3.1-flash-lite back=gemini-3.5-flash-lite trigger=2500ms');
        P(100.3, '[Drill] gemini-fail answer=4 kind=both round=redirect');
        qwenAnswer(100.3, 'both-failed', 'redirect', { noStart: o.noEStart, deadline: o.deadline, failedAfter: o.failedAfter, live: o.liveShown, deadlineAlso: o.deadlineAlso, cues: o.badCues, full: o.badFull });
        // answer 6: stall@6, queued (wait, then start turn=9), then rescued by S at 10 s
        P(195, '[Main] dispatch: answer source=whisper anchor="q" verdict=match question="q"');
        P(195.1, '[Main] answer queue: wait turn=9 behind=8');
        P(199, '[Main] answer queue: start turn=9 waitedMs=3900');
        P(199.9, '[LLMHelper] verbal hedge: front=gemini-3.5-flash-lite back=gemini-3.1-flash-lite trigger=2500ms');
        P(200, '[Drill] gemini-fail answer=6 kind=stall round=first');
        P(202.5, '[LLMHelper] verbal hedge: back started at 2505ms reason=trigger');
        P(205, '[Main] dispatch: answer source=whisper anchor="next q" verdict=match question="next q"');   // a queued next question: does not un-exercise
        P(205.1, '[Main] answer queue: wait turn=10 behind=9');
        if (o.supersede) P(206, '[Main] dispatch: supersede source=whisper anchor="q more" verdict=match replaces="q" question="q more"');
        qwenAnswer(200, 'stall', 'first', { noSource: o.noSSource });
        if (o.failedTurn) P(214, '[Main] answer failed turn=9 kind=failed: x');
        if (o.extraStart) P(270, `[LLMHelper] qwen leg: start reason=both-failed round=redirect model=${MODEL} at 20ms`);
        // b31 answers 32-34: one counted drill failure each; the 3rd opens the breaker and its own back is qwen-local
        for (const [k, s] of [[1, 300], [2, 330]]) { P(s, '[Main] dispatch: answer source=whisper anchor="q" verdict=match question="q"'); P(s + 0.05, `[LLMHelper] qwen breaker: 3.1-lite failure ${k}/3 (drill)`); P(s + 0.1, '[LLMHelper] verbal hedge: front=gemini-3.5-flash-lite back=gemini-3.1-flash-lite trigger=2500ms'); P(s + 2.9, '[LLMHelper] verbal hedge: won by gemini-3.5-flash-lite at 2800ms; other=aborted'); P(s + 2.95, '[Main] answer source: gemini-3.5-flash-lite (hedge)'); P(s + 6, '[Answer] full: "plain"'); }
        P(360, '[Main] dispatch: answer source=whisper anchor="q" verdict=match question="q"');
        if (!o.noFail3) P(360.05, '[LLMHelper] qwen breaker: 3.1-lite failure 3/3 (drill)');
        P(360.06, '[LLMHelper] qwen breaker: OPEN 3min');
        P(360.1, '[LLMHelper] verbal hedge: front=gemini-3.5-flash-lite back=qwen-local trigger=2500ms');
        P(361.9, '[LLMHelper] verbal hedge: won by gemini-3.5-flash-lite at 1900ms; other=not-started');
        P(361.95, '[Main] answer source: gemini-3.5-flash-lite (hedge)');
        P(366, '[Answer] full: "plain"');
        // in the OPEN window: the Qwen back starts at the 2.5 s trigger and loses
        P(390, '[Main] dispatch: answer source=whisper anchor="q" verdict=match question="q"');
        P(390.1, `[LLMHelper] verbal hedge: front=gemini-3.5-flash-lite back=${o.windowBackGemini ? 'gemini-3.1-flash-lite' : 'qwen-local'} trigger=2500ms`);
        P(392.6, `[LLMHelper] qwen leg: start reason=breaker-back round=first model=${MODEL} at 2500ms`);
        P(393.3, '[LLMHelper] qwen leg: aborted reason=lost');
        P(393.3, '[LLMHelper] verbal hedge: won by gemini-3.5-flash-lite at 3200ms; other=aborted');
        P(393.35, '[Main] answer source: gemini-3.5-flash-lite (hedge)');
        P(397, '[Answer] full: "plain"');
        // in the OPEN window: a gate declined the Qwen back (images): listed, not failed
        P(420, '[Main] dispatch: answer source=whisper anchor="q" verdict=match question="q"');
        P(420.05, '[LLMHelper] qwen leg: skipped reason=images want=breaker-back');
        P(420.1, '[LLMHelper] verbal hedge: front=gemini-3.5-flash-lite back=gemini-3.1-flash-lite trigger=2500ms');
        P(423, '[LLMHelper] verbal hedge: won by gemini-3.5-flash-lite at 2800ms; other=aborted');
        P(427, '[Answer] full: "plain"');
        // M expires: the first hedge entry at or after OPEN + 3 min goes HALF-OPEN and uses 3.1 as its back
        const tHalf = o.halfEarly ? 500 : 545;
        if (!o.endInOpen) {
            P(tHalf, '[Main] dispatch: answer source=whisper anchor="q" verdict=match question="q"');
            P(tHalf + 0.04, '[LLMHelper] qwen breaker: HALF-OPEN');
            if (!o.noWindowA) P(tHalf + 0.041, '[LLMHelper] qwen breaker: window 2026-11-25T10:06:00.050Z -> 2026-11-25T10:09:05.040Z answers=3 qwen-local=0 gemini=3');
            P(tHalf + 0.1, '[LLMHelper] verbal hedge: front=gemini-3.5-flash-lite back=gemini-3.1-flash-lite trigger=2500ms');
            P(tHalf + 2.9, '[LLMHelper] verbal hedge: won by gemini-3.5-flash-lite at 2800ms; other=aborted');
            P(tHalf + 6, '[Answer] full: "plain"');
            if (o.lateQwenBack) { P(560, '[Main] dispatch: answer source=whisper anchor="q" verdict=match question="q"'); P(560.1, '[LLMHelper] verbal hedge: front=gemini-3.5-flash-lite back=qwen-local trigger=2500ms'); P(562.9, '[LLMHelper] verbal hedge: won by gemini-3.5-flash-lite at 2800ms; other=not-started'); }
            // HALF-OPEN: a counted failure re-opens at the next entry
            P(570, '[LLMHelper] qwen breaker: 3.1-lite failure 1/3 (overload)');
            P(580, '[Main] dispatch: answer source=whisper anchor="q" verdict=match question="q"');
            P(580.05, '[LLMHelper] qwen breaker: re-OPEN 3min');
            P(580.1, '[LLMHelper] verbal hedge: front=gemini-3.5-flash-lite back=qwen-local trigger=2500ms');
            P(582.9, '[LLMHelper] verbal hedge: won by gemini-3.5-flash-lite at 2800ms; other=not-started');
            if (!o.noWindowB) P(600, '[LLMHelper] qwen breaker: window 2026-11-25T10:09:40.050Z -> 2026-11-25T10:10:00.000Z (meeting end) answers=1 qwen-local=0 gemini=1');
        } else if (!o.noWindowB) {
            // the run ends inside the OPEN window, before OPEN + 3 min: no HALF-OPEN is due; only the meeting-end form of the window line exists
            P(430, '[LLMHelper] qwen breaker: window 2026-11-25T10:06:00.050Z -> 2026-11-25T10:07:10.000Z (meeting end) answers=3 qwen-local=0 gemini=3');
        }
        return E.map((x, i) => [x[0], i, x[1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => `${at(x[0])} [LOG] ${x[2]}`);
    };
    const drop = (lines, re) => lines.filter((l) => !re.test(l));
    const cases = [
        ['pass (both window-line forms, a skipped hedge, a queued next question)', mk(), null],
        ['pass: run ends inside OPEN, only the "(meeting end)" window form', mk({ endInOpen: true }), null],
        ['pass: only the HALF-OPEN window form (no meeting-end line)', mk({ noWindowB: true }), null],
        ['pass: only the meeting-end window form (HALF-OPEN form dropped)', mk({ noWindowA: true }), null],
        ['QF-FLAG: shadow-disabled line missing', mk({ noShadowLine: true }), 'QF-FLAG'],
        ['QF-E: no both-failed start line', mk({ noEStart: true }), 'QF-E'],
        ['QF-S: no "answer source: qwen-local (hedge)"', mk({ noSSource: true }), 'QF-S'],
        ['QF-S: answer failed turn=9 after the rescue', mk({ failedTurn: true }), 'QF-S'],
        ['QF-S: superseded mid-answer (not exercised)', mk({ supersede: true }), 'QF-S'],
        ['QF-B (i): the failure 3/3 line is missing before OPEN', mk({ noFail3: true }), 'QF-B'],
        ['QF-B (ii): an OPEN-window hedge keeps back=3.1', mk({ windowBackGemini: true }), 'QF-B'],
        ['QF-B (iii): HALF-OPEN before OPEN + 3 min', mk({ halfEarly: true }), 'QF-B'],
        ['QF-B (iv): a hedge after OPEN + 3 min logs back=qwen-local', mk({ lateQwenBack: true }), 'QF-B'],
        ['QF-B (v): no window line at all', mk({ noWindowA: true, noWindowB: true }), 'QF-B'],
        ['QF-B: HALF-OPEN due but never logged, no meeting-end line', drop(mk(), /qwen breaker: (HALF-OPEN|window)/), 'QF-B'],
        ['QF-ONLY: a qwen leg start outside any drilled answer or OPEN window', mk({ extraStart: true }), 'QF-ONLY'],
        ['QF-TTFT: the qwen leg hit its first-token deadline', mk({ deadline: true }), 'QF-TTFT'],
        ['QF-TTFT: a deadline abort line beside a first token', mk({ deadlineAlso: true }), 'QF-TTFT'],
        ['QF-TTFT: qwen leg failed after its first token', mk({ failedAfter: true }), 'QF-TTFT'],
        ['pass: Live router showed the drilled answer, clean pipeline capture', mk({ liveShown: 'clean' }), null],
        ['pass: Live shown, no full line, clean pipeline capture', mk({ liveShown: 'nofull' }), null],
        ['QF-CHAIN: Live shown, pipeline capture carries __MORE__', mk({ liveShown: 'more' }), 'QF-CHAIN'],
        ['QF-CHAIN: Live shown and no pipeline capture at all', drop(mk({ liveShown: 'clean' }), /RouterAnswer\] .*"kind":"shadow"/), 'QF-CHAIN'],
        ['QF-CHAIN: a cue block of 4 lines', mk({ badCues: '["a","b","c","d"]' }), 'QF-CHAIN'],
        ['QF-CHAIN: a cue of 6 words', mk({ badCues: '["one two three four five six"]' }), 'QF-CHAIN'],
        ['QF-CHAIN: __MORE__ left in the full line', mk({ badFull: 'spoken __MORE__ leftover' }), 'QF-CHAIN'],
        ['QF-CHAIN: a code fence left in the full line', mk({ badFull: 'spoken ``` fence' }), 'QF-CHAIN'],
        ['QF-WARM: the warm-up came after the first drilled answer', mk({ warmLate: true }), 'QF-WARM'],
    ];
    let bad = 0;
    for (const [name, lines, want] of cases) {
        const a = analyzeQf(lines);
        const failing = a.rows.filter((r) => !r.ok).map((r) => r.id);
        const good = want === null ? failing.length === 0 : failing.join(',') === want;
        if (!good) bad++;
        console.log(`${good ? 'ok  ' : 'BAD '} ${name.padEnd(70)} failing rows: ${failing.join(',') || 'none'} (want ${want ?? 'none'})`);
        if (!good) for (const r of a.rows) console.log(`      ${r.id} ${r.ok ? 'PASS' : 'FAIL'} ${r.reading}`);
    }
    // the pass fixture reports what the spec asks it to
    { const a = analyzeQf(mk());
      const b = a.rows.find((r) => r.id === 'QF-B')?.reading ?? '', t = a.rows.find((r) => r.id === 'QF-TTFT')?.reading ?? '';
      const good = /HALF-OPEN form qwen-local=0/.test(b) && /meeting-end form qwen-local=0/.test(b) && /listed not failed \(skipped or an earlier qwen leg\) 1/.test(b) && /promptMs 900,900/.test(t) && /p50 3100, max 3100/.test(t);
      if (!good) bad++; console.log(`${good ? 'ok  ' : 'BAD '} the pass fixture reports both window forms, the skipped hedge, promptMs and first-token ms`); if (!good) console.log(b + '\n' + t); }
    // finding 10: an unanswered router dispatch of a DRILLED answer is INFO, an unanswered one elsewhere still counts
    {
        const lines = [...mk(), `${at(195)} [LOG] [Router] dispatch turn=7 at=1 q_at=1 q_src=vad router=up ear=3.1`, `${at(20)} [LOG] [Router] dispatch turn=8 at=1 q_at=1 q_src=vad router=up ear=3.1`];
        const qf = analyzeQf(lines);
        const withDrill = analyze(lines, { rosterItems: 1, drilledDispatchT: qf.drilledDispatchT });
        const without = analyze(lines, { rosterItems: 1 });
        const sh = (a) => a.rows.find((r) => r.id === 'S-H').reading, inf = withDrill.info.join('\n');
        const good = / unanswered 1 \[turn 8\]/.test(sh(withDrill)) && / unanswered 2 /.test(sh(without)) && /unanswered among them 1 \[turn 7\]/.test(inf) && /b1 rows the drill can move/.test(qf.info.join('\n'));
        if (!good) bad++; console.log(`${good ? 'ok  ' : 'BAD '} S-H: the drilled answer's unanswered dispatch is INFO, the other one still counts`); if (!good) console.log(sh(withDrill) + '\n' + sh(without) + '\n' + inf);
    }
    // the known real log: the 11-24 smoke ran with no fallback and no drill. The reader must not pass it.
    const real = process.argv.includes('--real-log') ? process.argv[process.argv.indexOf('--real-log') + 1] : null;
    if (real) {
        const a = analyzeQf(fs.readFileSync(real, 'utf8').split(/\r?\n/));
        const ids = a.rows.map((r) => r.id);
        const flag = a.rows.find((r) => r.id === 'QF-FLAG');
        const others = a.rows.filter((r) => r.id !== 'QF-FLAG');
        const good = ids.length === 8 && !flag.ok && /not on/.test(flag.reading) && others.every((r) => !r.ok && /no drill/.test(r.reading));
        if (!good) bad++;
        console.log(`${good ? 'ok  ' : 'BAD '} real 11-24 smoke log: QF-FLAG FAIL (not on), the other ${others.length} QF rows FAIL "no drill" (${a.rows.map((r) => `${r.id} ${r.ok ? 'PASS' : 'FAIL'}`).join(', ')})`);
        if (!good) for (const r of a.rows) console.log(`      ${r.id} ${r.ok ? 'PASS' : 'FAIL'} ${r.reading}`);
    } else { bad++; console.log('BAD  no --real-log <natively_debug.log of the 11-24 smoke> given: the un-drilled-run check was not run'); }
    return bad;
}

function selfTest() {
    console.log('--- b1 rows (the original calibration, unchanged)');
    const b = selfTestB1();
    console.log('--- QF rows');
    const q = selfTestQf();
    const bad = b + q;
    console.log(bad ? `SELF-TEST FAILED (${bad})` : 'SELF-TEST PASSED');
    process.exit(bad ? 1 : 0);
}

if (process.argv.includes('--self-test')) selfTest();
else if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
    const label = arg('--label', 'b1-smoke');
    const runsDir = path.resolve(arg('--runs', path.join(process.cwd(), 'electron', 'test', 'golden', 'interview60.runs')));
    const outFile = path.resolve(arg('--out', path.join(HERE, 'SMOKE-READ.txt')));
    const dirs = fs.existsSync(runsDir) ? fs.readdirSync(runsDir).filter((d) => d.endsWith(`-${label}`)).sort() : [];
    if (!dirs.length) { console.log(`no run folder ending in -${label} under ${runsDir}`); process.exit(2); }
    const dir = path.join(runsDir, dirs.at(-1));
    const logPath = path.join(dir, 'natively_debug.log');
    if (!fs.existsSync(logPath)) { console.log(`${dir}: no natively_debug.log`); process.exit(2); }
    const lines = fs.readFileSync(logPath, 'utf8').split(/\r?\n/);
    let rosterItems = 47; let rosterWindows;
    try {
        const tl = JSON.parse(fs.readFileSync(path.join(dir, 'interview60.timeline.json'), 'utf8'));
        rosterItems = tl.items.length;
        // play window of item i: [its playedAt - 1.5 s (the timeline runs ~1.15 s early), the next item's playedAt - 1.5 s); the last one ends at the run end
        rosterWindows = tl.items.map((it, i) => ({ id: it.id, s: it.playedAt - 1500, e: i + 1 < tl.items.length ? tl.items[i + 1].playedAt - 1500 : tl.endedMs }));
    } catch { /* the roster size stays 47 and S-H cannot name a missing id */ }
    const obsFile = arg('--observe', null);
    const observeLines = obsFile && fs.existsSync(obsFile) ? fs.readFileSync(obsFile, 'utf8').split(/\r?\n/).filter(Boolean) : null;
    const launcherLog = arg('--launcher-log', path.join(runsDir, `${label}.launcher.log`));
    let launcherText = null;
    if (fs.existsSync(launcherLog)) { const t = fs.readFileSync(launcherLog, 'latin1'); const i = t.lastIndexOf('=== LAUNCHER b1-smoke start'); launcherText = i >= 0 ? t.slice(i) : t; }
    const reread = process.argv.includes('--reread');   // deliberate re-read of an OLDER run: skips the freshness check only
    const why = reread ? null : voidReason(launcherText, dirs.at(-1));
    if (why) {
        const text = `SMOKE-READ b1-smoke  VOID  read ${new Date().toISOString()}\r\nVOID: ${why}\r\nNo rows were read: a previous run's PASS must not stand for this one.\r\n`;
        fs.writeFileSync(outFile, text, 'utf8'); process.stdout.write(text); process.exit(14);
    }
    const cueSmoke = cueSmokeFor(label, runsDir);
    // the launcher echoes `=== TURN REVIVE <0|1> ===` into its own log (gen-launchers-b1.mjs --turn-revive); an older launcher has none: unknown, no S-FLAG row
    const turnReviveSet = launcherText ? /=== TURN REVIVE ([01]) ===/.exec(launcherText)?.[1] ?? null : null;
    const qf = analyzeQf(lines);
    const a = analyze(lines, { rosterItems, rosterWindows, observeLines, launcherText, cueSmoke, turnReviveSet, drilledDispatchT: qf.drilledDispatchT });
    a.rows.push(...qf.rows); a.info.push(...qf.info);
    if (cueSmoke.hedge) a.info.push(cueSmoke.hedge);
    if (cueSmoke.redacted) a.info.push(`check-smoke-cues printed ${cueSmoke.redacted} detail line(s) that quote cue or answer text: withheld from this file`);
    const { text, bad } = render(a, `SMOKE-READ b1-smoke  run folder ${path.basename(dir)}  read ${new Date().toISOString()}  (ids, counts and log-line names only)`);
    fs.writeFileSync(outFile, text, 'utf8');
    process.stdout.write(text);
    process.exit(bad.length ? 1 : 0);
}
