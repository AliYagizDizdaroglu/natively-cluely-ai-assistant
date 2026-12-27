// build-blind-rm.mjs: the ONE blind batch of the rematch (REGISTER-rematch.md rev 3a). Calls NO model.
// Batch = ans-r1 (47) + ans-r2 (47) + A' follow-ups (14) + A mains as anchors (31) = 139 answers, 5 files of <= 28, seed blind:rematch:et-relcheck:v1, random keys none reused from the 4s / 6p keys.
// The key map goes to keyhold\ and its sha256 to build-record-rm.json BEFORE any grader runs. Prints ids/counts only, never question or answer text.
//   node build-blind-rm.mjs                      the real export: records + pins the app prompt (answerprompt\ every file), run-app.mjs, both app run files; refuses if the app runs are absent / fresh / incomplete
//   node build-blind-rm.mjs --dry-without-app    TEST ONLY: bare-r1 / bare-r2 stand in for ans-r1 / ans-r2; writes only into grade-rm\dry\; app-artefact checks are REPORTED ("would refuse"), not enforced
//   node build-blind-rm.mjs --round 2            the ONE allowed re-grade (new seed v2) into grade-rm\round2\; only if round 1's compose result says INCONCLUSIVE
//   seams for calibration: --out-dir --key-dir --runs-dir --summary-file --app-dir --run-app-file --round1-dir --allow-fresh
import fs from 'node:fs';
import path from 'node:path';
import { GRM, SEEDS, N_FILES_RM, MAX_PER_FILE_RM, APP_RUNS, APP_DIR, RUN_APP_FILE, RUN_HARNESS_FILE, baseDir, verifyPinsRm, loadItems6, loadA, loadAprime, loadGradeSet, G6, G4DIR, A_JUDGE_PAIRS, DIAG_LOG,
    liveRowsRm, sessionsProblem, markerStrings, batchEntries, harnessDiffProblem, promptSource, cueStripRecord, appPinsNow, appPinsProblem, realChecked, normalise, rng, shuffle, cutSizes, sha256, shaFile, sha12, refuse, ET } from './librm.mjs';

const argv = process.argv.slice(2);
const argOf = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
const KNOWN = ['--dry-without-app', '--round', '--out-dir', '--key-dir', '--runs-dir', '--summary-file', '--app-dir', '--run-app-file', '--round1-dir', '--allow-fresh'];
for (const a of argv) if (a.startsWith('--') && !KNOWN.includes(a)) refuse(`unknown option ${a}`);
const DRY = argv.includes('--dry-without-app'), ROUND = Number(argOf('--round') ?? 1), FRESH_OK = argv.includes('--allow-fresh');
if (![1, 2].includes(ROUND)) refuse('--round is 1 or 2');
const BASE = baseDir({ round: ROUND, dry: DRY });
const OUT = path.resolve(argOf('--out-dir') ?? path.join(BASE, 'blind')), KEYDIR = path.resolve(argOf('--key-dir') ?? path.join(BASE, 'keyhold'));
const RUNS = argOf('--runs-dir') ?? `${ET}/runs`, SUMMARY = argOf('--summary-file') ?? `${ET}/summary.json`, APPDIR = argOf('--app-dir') ?? APP_DIR, RUNAPP = argOf('--run-app-file') ?? RUN_APP_FILE;
const R1DIR = path.resolve(argOf('--round1-dir') ?? baseDir({ round: 1, dry: DRY }));
const inGRM = (p) => !path.relative(GRM, p).startsWith('..');
if (FRESH_OK && (!argOf('--out-dir') || !argOf('--key-dir') || inGRM(OUT) || inGRM(KEYDIR))) refuse('--allow-fresh is a calibration seam: only with --out-dir and --key-dir outside grade-rm');
{ const rel = path.relative(OUT, KEYDIR); if (rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))) refuse('the key dir is inside the packet dir; the key is never shown to a grader'); }
const keyFile = path.join(KEYDIR, 'key-rm.json'), recFile = path.join(KEYDIR, 'build-record-rm.json');
if (fs.existsSync(keyFile) || fs.existsSync(recFile)) refuse('the key or the build record already exists; refusing to overwrite');
if (fs.existsSync(OUT) && fs.readdirSync(OUT).some((f) => /^pairs\.rm-\d+\.json$/.test(f))) refuse('pairs files already exist in the out dir; refusing to overwrite');

const wouldRefuse = [];                       // dry: app-artefact checks that a real build would REFUSE on
const guardApp = (what, fn) => { try { return fn(); } catch (e) { if (!DRY) throw e; wouldRefuse.push(`${what}: ${e.message}`); return null; } };

try {
    const pins = verifyPinsRm();
    const items = await loadItems6();
    console.log(`items: ${items.mains.length} mains (EASY ${items.mains.filter((m) => m.route === 'EASY').length}, HARD ${items.mains.filter((m) => m.route === 'HARD').length}), ${items.followups.length} follow-ups; registration rev 3a sha256 ${pins.RematchRegister.slice(0, 8)}...${pins.RematchRegister.slice(-6)}`);

    // ---- what the older batches graded: they must exist and be clean (they are the anchors and the P3 reference); their keys are never reused
    const O = loadGradeSet({ dir: G4DIR, kind: '4s' }), N6 = loadGradeSet({ dir: G6, kind: '6p' });
    if (O.rec.dry || N6.rec.dry) throw new Error('the grade4s / grade6p build record is a dry export');
    console.log(`older sets: grade4s ${Object.values(O.grades).reduce((n, g) => n + Object.keys(g).length, 0)} and grade6p ${Object.values(N6.grades).reduce((n, g) => n + Object.keys(g).length, 0)} verdicts valid (launch audits ${O.audited && N6.audited ? 'clean' : 'skipped'})`);
    const oldKeys = new Set([...Object.keys(O.key), ...Object.keys(N6.key)]);
    const A = loadA(items.mains), AP = loadAprime(items);
    console.log(`A answers sha256 ${A.sha} (prefix/suffix MATCH); A' sha256 ${AP.sha} (registered); HIGH gate ${AP.gate.level} on ${AP.gate.model} (flight commit ${AP.commit.slice(0, 8)}); ${Object.keys(AP.byId).length} follow-ups, n/a [${AP.missing}]`);
    const { rr, counts: rc } = realChecked(items.ids); // refuses unless 18/16/13 and every in-window invalid line is shown=pipeline
    console.log(`REAL routes: Router lines in the log ${rc.routerLinesInLog}; with q_at in the flight window (raw) ${rc.withQatInWindow}; with a timestamp in the window ${rc.timestampInWindow}; last-line-per-turn (superseded dropped) = ${rc.turns} turns, one per item; easy-answer ${rr.counts['easy-answer']}, hard ${rr.counts.hard}, invalid ${rr.counts.invalid} (as registered)`);
    console.log(`REAL invalid: ${rc.invalidLines} in-window invalid line(s), all shown=pipeline; reasons by line ${JSON.stringify(rc.invalidReasonsByLine)}`);

    // ---- the app artefacts: prompt source, harness diff, pins, run gates
    const ps = guardApp('prompt source', () => promptSource({ appDir: APPDIR, questions: Object.fromEntries(items.all.map((i) => [i.id, i.text])), ids: items.ids }));
    const { text: sysText, ...psRec } = ps ?? { text: fs.existsSync(path.join(APPDIR, 'answer-system.txt')) ? fs.readFileSync(path.join(APPDIR, 'answer-system.txt'), 'utf8') : '' };
    if (ps) { const v = psRec.variants; console.log(`answer prompt: ${psRec.extractedFrom}; ${psRec.answerPromptSource.file}:${psRec.answerPromptSource.symbols[0]} at MAIN ${psRec.mainHead.slice(0, 8)} (last commit touching it ${psRec.answerPromptLastCommit.slice(0, 8)}); system sha12 ${psRec.systemSha12}, ${psRec.systemChars} chars / ${psRec.systemBytes} bytes; router instruction sha12 ${psRec.routerInstructionSha12Flight} ${psRec.equalsRouterInstruction ? '==' : '!='} (recorded, not expected equal); word numbers [${psRec.wordNumbers}]; knowledge block ${psRec.hasKnowledgeBlock ? 'present' : 'ABSENT'}; Context toggle state: controller states it`);
        console.log(`G1: ${v.captured} captured, long ${v.longSha12} x${v.longIds.length} (chosen), short ${v.shortSha12} x${v.shortIds.length} = long minus lines ${v.removedBlockLines.join('-')} (${v.removedBlockKind}); no capture [${v.noCaptureIds}]; short ids [${v.shortIds}]`);
        console.log(`G2: (i) ${v.g2.i}; (ii) ${v.g2.ii.questions} roster questions: hits full ${v.g2.ii.hitsFull}, prefix40 ${v.g2.ii.hitsPrefix40}, squashed full ${v.g2.ii.hitsFullSquashed}, squashed prefix40 ${v.g2.ii.hitsPrefix40Squashed}; positive control: ${v.g2.ii.positiveControl}`); }
    const cueStrip = guardApp('cue strip source', () => cueStripRecord());
    if (cueStrip) console.log(`cue strip: ${cueStrip.file} ${cueStrip.functions.join(' / ')} source sha12 ${cueStrip.sourceSha12}, MAIN ${cueStrip.mainHead.slice(0, 8)}, last commit touching the file ${cueStrip.lastCommit.slice(0, 8)}`);
    const M = markerStrings(sysText);
    console.log(`marker strings from the prompt: ${M.dunder.length} __X__ block(s), words [${M.words}]`);
    const hd = guardApp('harness diff', () => {
        const r = harnessDiffProblem(fs.readFileSync(RUN_HARNESS_FILE, 'utf8'), fs.readFileSync(RUNAPP, 'utf8'), fs.existsSync(path.join(APPDIR, 'harness-diff.txt')) ? fs.readFileSync(path.join(APPDIR, 'harness-diff.txt'), 'utf8') : null);
        if (r.problem) throw new Error(r.problem);
        return r.d;
    });
    if (hd) console.log(`run-app.mjs vs run.mjs: ${hd.removed.length} line(s) removed (run.mjs ${hd.removed.map((x) => x.n)}), ${hd.added.length} added (run-app.mjs ${hd.added.map((x) => x.n)}): all inside the system-instruction block; ${fs.existsSync(path.join(APPDIR, 'harness-diff.txt')) ? 'harness-diff.txt agrees' : 'no harness-diff.txt in answerprompt (the tool computes the diff itself)'}`);

    // ---- the app runs (or, dry, the bare stand-ins)
    const fileBaseOf = (n) => (DRY ? n.replace('ans-', 'bare-') : n);
    if (!DRY) for (const n of APP_RUNS) for (const x of [`${RUNS}/${n}.json`, `${RUNS}/${n}.answers.json`]) if (!fs.existsSync(x)) throw new Error(`${n} is absent: ${x} does not exist. It is produced by another agent in et-relcheck\\runs\\; run this again when it is complete (or --dry-without-app to test)`);
    const appRows = {}, meta = {}, counts = {}, noAnswer = {}, markerPresent = {}, cuePresent = {};
    for (const n of APP_RUNS) {
        const L = liveRowsRm(n, items, { runsDir: RUNS, skipFresh: FRESH_OK, fileBase: fileBaseOf(n) });
        appRows[n] = L.rows; meta[n] = L.meta;
        const sp = sessionsProblem(L.raw);
        if (sp) guardApp(`${n} sessions`, () => { throw new Error(sp); });
        const c = { answered: 0, apology: 0, nonanswer: 0 }; for (const r of Object.values(L.rows)) c[r.outcome]++; counts[n] = c;
        console.log(`run ${n}${DRY ? ` [STAND-IN ${fileBaseOf(n)}]` : ''}: answered ${c.answered}, apology ${c.apology}, non-answer/silent ${c.nonanswer}; sessions ${L.meta.sessions}, retries ${L.meta.retries}, abnormal closes ${L.meta.abnormalCloses}${sp ? ` -- SESSIONS: ${sp}` : '; every chain ends in a complete, normal session'}; systemSha12 ${L.meta.systemSha12}`);
    }
    guardApp('system prompt', () => {
        if (meta['ans-r1'].systemSha12 !== meta['ans-r2'].systemSha12) throw new Error(`ans-r1/ans-r2 system prompt differs (systemSha12 ${meta['ans-r1'].systemSha12} vs ${meta['ans-r2'].systemSha12})`);
        if (!ps) throw new Error('no verified app prompt');
        if (meta['ans-r1'].systemSha12 !== psRec.systemSha12) throw new Error(`the runs' systemSha12 ${meta['ans-r1'].systemSha12} is not the sha12 of answerprompt\\answer-system.txt (${psRec.systemSha12})`);
    });
    guardApp('prompt fixed before the first app run (R1)', () => {
        const start = Math.min(...APP_RUNS.map((n) => Date.parse(meta[n].t0Iso)));
        if (!Number.isFinite(start)) throw new Error('an app run file has no t0Iso');
        const late = fs.readdirSync(APPDIR).filter((f) => fs.statSync(path.join(APPDIR, f)).mtimeMs > start && f === 'answer-system.txt');
        if (late.length) throw new Error('answerprompt\\answer-system.txt is newer than the first app run: a prompt choice made after app output exists = VOID (R1)');
    });
    guardApp('analyze.mjs summary', () => {
        const sm = fs.existsSync(SUMMARY) ? JSON.parse(fs.readFileSync(SUMMARY, 'utf8')) : null;
        for (const n of APP_RUNS) {
            if (!sm || !sm[n]) throw new Error(`${SUMMARY} has no ${n} entry: the controller runs analyze.mjs on ${n} and records its summary line BEFORE the real build`);
            const e = sm[n]; console.log(`summary.json ${n}: sessions ${e.sessions}, retries ${e.retries}, abnormal closes ${e.abnormalCloses}, apiErrors ${e.apiErrors}, notPlayed [${e.notPlayed ?? ''}]`);
        }
    });
    const appPins = guardApp('app pins', () => appPinsNow({ appDir: APPDIR, runAppFile: RUNAPP, runsDir: RUNS, runFileNames: APP_RUNS.flatMap((n) => [`${fileBaseOf(n)}.json`, `${fileBaseOf(n)}.answers.json`]) }));
    if (appPins) console.log(`pinned: ${Object.keys(appPins.answerprompt).length} answerprompt\\ file(s), run-app.mjs ${appPins.runApp.slice(0, 12)}, ${Object.keys(appPins.runFiles).length} app run files; harness run.mjs pinned ${pins.Harness.slice(0, 12)}`);

    // ---- the batch, with F5/F6 mapping
    const entriesAll = batchEntries({ items, appRows, A, AP, M });
    for (const n of APP_RUNS) {
        noAnswer[n] = Object.fromEntries(['error', 'nonanswer', 'silent', 'marker-only'].map((w) => [w, entriesAll.filter((e) => e.source === n && e.why === w).map((e) => e.id)]));
        markerPresent[n] = entriesAll.filter((e) => e.source === n && e.marker).map((e) => `${e.id}:${e.marker}`);
        cuePresent[n] = entriesAll.filter((e) => e.source === n && e.cued).map((e) => e.id);
        const routeOnly = entriesAll.filter((e) => e.source === n && e.route).map((e) => e.id);
        console.log(`${n}: ${cuePresent[n].length} of 47 answers carry a cue block (stripped before grading, as the app strips it); route-token-only turns ${routeOnly.length}`);
        if (routeOnly.length * 2 > 47) throw new Error(`STOP (rev 3): ${routeOnly.length} of 47 ${n} turns are route tokens: the swap did not take; no grading`);
        const tot = Object.values(noAnswer[n]).reduce((s, a) => s + a.length, 0);
        console.log(`${n}: graded as "(no answer)" ${tot} of 47 (error ${noAnswer[n].error.length}, nonanswer ${noAnswer[n].nonanswer.length}, silent ${noAnswer[n].silent.length}, marker-only ${noAnswer[n]['marker-only'].length}) ids [${Object.values(noAnswer[n]).flat().sort()}]; answers carrying a marker string (kept as written) ${markerPresent[n].length} [${markerPresent[n]}]`);
    }
    const perSource = {}; for (const b of entriesAll) perSource[b.source] = (perSource[b.source] ?? 0) + 1;
    if (entriesAll.length !== 139) throw new Error(`batch has ${entriesAll.length} answers, expected 139`);

    // ---- round 2: only after round 1 came out INCONCLUSIVE, on the same artefacts
    let round1 = null;
    if (ROUND === 2) {
        const res = ['compose-rm.result.json', 'compose-rm.dry.result.json'].map((f) => path.join(R1DIR, f)).find((f) => fs.existsSync(f));
        const r1rec = path.join(R1DIR, 'keyhold', 'build-record-rm.json');
        if (!res || !fs.existsSync(r1rec)) throw new Error(`round 2 needs round 1's compose result and build record in ${R1DIR}`);
        const gate = JSON.parse(fs.readFileSync(res, 'utf8')).gate;
        if (gate?.status !== 'INCONCLUSIVE') throw new Error(`round 2 (the one re-grade) is allowed only after round 1 came out INCONCLUSIVE; round 1 gate is ${gate?.status}`);
        round1 = JSON.parse(fs.readFileSync(r1rec, 'utf8'));
        if (round1.dry !== DRY) throw new Error('round 1 and round 2 must both be real (or both dry)');
        if (!DRY && JSON.stringify(round1.appPins) !== JSON.stringify(appPins)) throw new Error('the app artefacts differ from round 1\'s pins: the re-grade grades the same answers');
        for (const k of Object.keys(JSON.parse(fs.readFileSync(path.join(R1DIR, 'keyhold', 'key-rm.json'), 'utf8')).map)) oldKeys.add(k);
        console.log(`round 2: round 1 gate INCONCLUSIVE (${gate.changes} of ${gate.n} joint-class changes); same artefacts; new seed ${SEEDS[2]}`);
    }
    const SEED = SEEDS[ROUND];

    const judge = JSON.parse(fs.readFileSync(A_JUDGE_PAIRS, 'utf8'));
    if (typeof judge.rubric !== 'string' || !judge.rubric.length || typeof judge.model !== 'string') throw new Error('A judge pairs file: no rubric/model');
    const flat = entriesAll.map((b) => { const answer = normalise(b.text); if (!answer) throw new Error(`${b.source} ${b.id}: empty after normalising`); return { source: b.source, id: b.id, route: items.group[b.id], question: items.question[b.id], answer }; });
    shuffle(flat, rng(SEED));
    const kr = rng(`${SEED}:keys`), used = new Set(), keyOf = () => { for (;;) { const k = `k${Math.floor(kr() * 0xffffff).toString(16).padStart(6, '0')}`; if (!used.has(k) && !oldKeys.has(k)) { used.add(k); return k; } } };
    const entries = flat.map((x) => ({ key: keyOf(), ...x }));
    const sizes = cutSizes(entries.length, MAX_PER_FILE_RM);
    if (sizes.length !== N_FILES_RM || Math.max(...sizes) > MAX_PER_FILE_RM) throw new Error(`file cut ${sizes} is not the registered ${N_FILES_RM} files of <= ${MAX_PER_FILE_RM}`);
    let at = 0;
    fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(KEYDIR, { recursive: true });
    const map = {}, packets = {};
    sizes.forEach((sz, i) => {
        const slice = entries.slice(at, at + sz); at += sz;
        const pitems = slice.map((x) => ({ key: x.key, id: x.key, kind: 'spoken', level: null, topic: null, question: x.question, heard: x.question, source: 'answers-pass', answer: x.answer }));
        if (pitems.some((p) => Object.keys(p).sort().join(',') !== 'answer,heard,id,key,kind,level,question,source,topic')) throw new Error('packet item shape');
        const f = path.join(OUT, `pairs.rm-${i + 1}.json`);
        fs.writeFileSync(f, JSON.stringify({ model: judge.model, rubric: judge.rubric, items: pitems }, null, 1));
        packets[`rm-${i + 1}`] = { items: pitems.length, sha256: shaFile(f) };
        for (const x of slice) map[x.key] = { source: x.source, id: x.id, group: x.route, file: `rm-${i + 1}` };
    });
    if (Object.keys(map).length !== entries.length) throw new Error('key collision');
    fs.writeFileSync(keyFile, JSON.stringify({ seed: SEED, map }, null, 1));
    const realMapSha = sha256(Buffer.from(JSON.stringify(Object.fromEntries(items.ids.map((id) => [id, rr.real[id].raw])))));
    fs.writeFileSync(recFile, JSON.stringify({ seed: SEED, round: ROUND, dry: DRY, standIn: DRY ? Object.fromEntries(APP_RUNS.map((n) => [n, fileBaseOf(n)])) : null, dryWouldRefuse: DRY ? wouldRefuse : null, items: entries.length, perSource,
        pins, appPins, appSource: psRec, markers: M, harnessDiff: hd ? { removed: hd.removed.map((x) => x.n), added: hd.added.map((x) => x.n) } : null,
        appRuns: APP_RUNS, noAnswer, markerPresent, cuePresent, cueStrip, aAnswersSha256: A.sha, aprimeSha256: AP.sha, aprimeCommit: AP.commit, aprimeNa: AP.missing, excludedFromCommonSet: AP.missing,
        realMapSha256: realMapSha, realCounts: rc, diagLogSha256: shaFile(DIAG_LOG), grade4sKeySha256: O.rec.keySha256, grade6pKeySha256: N6.rec.keySha256, round1KeySha256: round1?.keySha256 ?? null,
        rubricFromJudgePairsSha256: sha256(Buffer.from(judge.rubric, 'utf8')), packets, keySha256: shaFile(keyFile), liveMeta: meta, liveCounts: counts }, null, 1));
    if (DRY && wouldRefuse.length) console.log(`DRY: a REAL build would REFUSE on ${wouldRefuse.length} thing(s): ${wouldRefuse.map((w) => w.slice(0, 160)).join(' || ')}`);
    console.log(`batch per source: ${Object.entries(perSource).map(([s, n]) => `${s} ${n}`).join(', ')}`);
    console.log(`built ${sizes.length} pairs files (${sizes.join('+')} = ${entries.length} answers)${DRY ? ' [DRY: bare stand-ins for the app runs; written to ' + path.relative(GRM, OUT) + ']' : ''}; round ${ROUND}; seed "${SEED}"; key sha256 ${shaFile(keyFile)}; items with a source/id field in a packet: 0`);
    console.log(`P3app/P6 common set: ${47 - AP.missing.length} items (excluded from BOTH sides: [${AP.missing}])`);
} catch (e) { refuse(e.message); }
