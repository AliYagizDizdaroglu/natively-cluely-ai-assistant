// Mutation check for the A8 tools: break ONE clause in place, run the tool's known-answer file, require it to FAIL, restore the file
// byte for byte (verified by sha256) in a finally. A mutant that does not make its cal fail means the cal could not see that clause.
//   node a8-mutate.mjs > a8-mutate.txt          (exit 1 if any mutant survived or any file was not restored)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { A8, sha } from './a8-common.mjs';
import { calEnv, preflight, totalAttempts } from './cal-mut/spawn-cal.mjs';
// N1: every cal this harness spawns runs under the no-network preload (fetch throws, A8_CAL=1, no .env); the preflight must pass before ANY mutant is applied
const NETLOG = path.join(A8, 'cal-tmp-nonet-mutate.log');
fs.rmSync(NETLOG, { force: true });
preflight(NETLOG);

const M = [
    // a8-decide.mjs  (cal: a8-decide.cal.mjs)
    ['decide', 'R3 PASS line made exclusive (>= -> >)', 'export const judgeR3 = (n, delta) => { const L = r3Lines(n); return delta >= L.pass', 'export const judgeR3 = (n, delta) => { const L = r3Lines(n); return delta > L.pass'],
    ['decide', 'R4 PASS line ceil(0.20n) -> ceil(n/6)', '{ pass: ceilDiv(n, 5), fail:', '{ pass: ceilDiv(n, 6), fail:'],
    ['decide', 'R2 FAIL line +4 -> +5', "(delta >= 4 ? 'FAIL' : 'PASS')", "(delta >= 5 ? 'FAIL' : 'PASS')"],
    ['decide', 'R1 tolerates one extra F wrong', 'breached: wF > wB,', 'breached: wF > wB + 1,'],
    ['decide', 'R1 nets the cells (no-netting clause removed)', "status: r1cells.some((x) => x.breached) ? 'FAIL' : 'PASS'", "status: r1cells.reduce((s, x) => s + x.wrongF - x.wrongB, 0) > 0 ? 'FAIL' : 'PASS'"],
    ['decide', 'ladder: VOID ranked above FAIL', "if (failed.length) { ladder = 'FAIL';", "if (failed.length && !voidConditions.length) { ladder = 'FAIL';"],
    ['decide', 'hole rule: > 1 -> > 2', 'const holeRule = holes.some((h) => h.incomplete > 1);', 'const holeRule = holes.some((h) => h.incomplete > 2);'],
    ['decide', 'consensus-acceptable by EITHER grader', 'acceptable: accV(v1) && accV(v2)', 'acceptable: accV(v1) || accV(v2)'],
    ['decide', 'precheck ignores a record on the wrong model', 'if (r.model !== L.model) void_.push', 'if (false) void_.push'],
    ['decide', 'slot validity ignores the grader model', 'if (s.model !== GRADER_MODEL)', 'if (false)'],
    ['decide', 'R3 scaling: ceil(n/13) -> fixed 8', 'pass: -ceilDiv(n, 13), fail: -ceilDiv(2 * n, 13)', 'pass: -8, fail: -16'],
    // a8-run.mjs  (cal: a8-run.cal.mjs)
    ['run', 'guard accepts used35 <= 5', 'if (!(L.used35 === 0))', 'if (!(L.used35 <= 5))'],
    ['run', 'guard ignores extra', "if (L.extra !== '0')", 'if (false)'],
    ['run', 'guard ignores complete', "if (L.complete !== 'yes')", 'if (false)'],
    ['run', 'guard used31 limit 370 -> 375', 'if (!(L.used31 <= USED31_MAX))', 'if (!(L.used31 <= USED31_MAX + 5))'],
    ['run', 'guard ignores foreign section-2 files', 'if (foreign.length) reasons.push', 'if (false) reasons.push'],
    ['run', 'hard stop ignores the 120 s call window', 'export const mayStartCall = (nowMs, stopMs) => nowMs + CALL_TIMEOUT_MS < stopMs;', 'export const mayStartCall = (nowMs, stopMs) => nowMs < stopMs;'],
    ['run', 'hard stop never fires inside the loop', 'if (stopNow()) { stopped = true; return hole(', 'if (false) { stopped = true; return hole('],
    ['run', '429 does not stop the model', 'exhausted.add(L.model); writeAttempts(); log(', 'writeAttempts(); log('],
    ['run', 'cap off by one', 'if (attempts[L.model] >= L.cap)', 'if (attempts[L.model] > L.cap)'],
    ['run', 'back-leg start condition ignored', 'if (!reread || left < BACK_NEEDS)', 'if (!reread || left < 0)'],
    ['run', 'a second invocation re-calls (no refusal)', 'if (existing > 0 && !crashResume)', 'if (false)'],
    ['run', 'no go string required', "if (typeof go !== 'string' || !go.trim())", 'if (false)'],
    ['run', 'same-day fill threshold > 1 -> > 5', 'if (inRep.length <= 1) continue;', 'if (inRep.length <= 5) continue;'],
    ['common', 'rotation by (entryIndex + rep) mod 3', 'export const permFor = (entryIndex, rep) => PERMS[(entryIndex + rep) % 6];', 'export const permFor = (entryIndex, rep) => PERMS[(entryIndex + rep) % 3];'],
    ['common', 'hard stop 120 s -> 0 s', 'export const STOP_BEFORE_RESET_MS = 120000;', 'export const STOP_BEFORE_RESET_MS = 0;'],
    // a8-build.mjs  (cal: a8-build.cal.mjs)
    ['build', 'FRAMING-twice check removed', 'if (count(e.F, framing) !== 1) throw', 'if (false) throw'],
    ['build', 'FRAMING pin check removed', 'if (sha(framing) !== FRAMING_SHA) throw', 'if (false) throw'],
    ['build', 'removal-gives-B check removed', 'if (e.F.replace(`\\n${framing}`, \'\') !== e.B) throw', 'if (false) throw', 'REDUNDANT: B === insertBlock(N, oldBlock) and F === insertBlock(N, oldBlock + FRAMING) already imply it; kept as the check A8.2 words'],
    ['build', 'F = insertBlock(N, oldBlock + FRAMING) check removed', 'if (ref.insertBlock(e.N, `${e.oldBlock}\\n${framing}`) !== e.F) throw', 'if (false) throw'],
    ['build', 'eq: split refusal removed', 'if (!sp) throw', 'if (false) throw'],
    // a8-blind.mjs  (cal: a8-blind.cal.mjs)
    ['blind', 'seed prefix changed', 'blind:a8:${source}:${id}', 'blind:zz:${source}:${id}'],
    ['blind', 'precheck status not required', "if (!precheck || precheck.status !== 'OK') throw", 'if (false) throw'],
    ['blind', 'precheck records sha not required', 'if (precheck.recordsSha !== sha(JSON.stringify(stores))) throw', 'if (false) throw'],
    ['blind', 'F14c chain check removed', 'if (o.chain && item.chain !== o.chain) throw', 'if (false) throw'],
    ['blind', 'D entries use their OWN id, not the true parent', "const itemId = o.kind === 'dropped' ? o.rosterId : o.id;", 'const itemId = o.id;'],
    ["decide","I3: the priorBad >= 1 clause dropped","if (priorBad >= 1) return","if (false) return"],
    ["decide","M8: precheck skips the quota-day check when no reset is supplied","if (!expect.resetIso) throw","if (false) throw"],
    ["decide","I5: an exhausted slot is not refused","if (slotsExhausted.length) return","if (false) return"],
    ["decide","I5: exhausted slots not named by checkSlots","if (s.exhausted) { out.push(","if (false) { out.push("],
    ["run","I1: attempt counts not restored on --crash-resume","for (const m of Object.keys(attempts)) attempts[m] = Number(prev[m] ?? 0);","/* mutated */"],
    ["run","I1: attempts.json written after the request instead of before (a crash under-counts)","            writeAttempts();                                         // persisted BEFORE the request goes out: a crash never under-counts\n            onCall?.(L.model);","            onCall?.(L.model);\n            writeAttempts();"],
    ["run","I2: the snapshot sha check removed from the runner","const snap = checkSnapshot(dir);","const snap = {};"],
    ["run","I4: a missing A8 document does not refuse","if (!fs.existsSync(p)) return { refused: `A8 document","if (false) return { refused: `A8 document"],
    ["run","M3: a non-429 4xx does not stop the leg","err.message !== 'HTTP 429') { stoppedLegs.add(leg)","false) { stoppedLegs.add(leg)"],
    ["run","M4: --go-at not required on a real run","if (!dry && !(typeof opts.goAt","if (false && !(typeof opts.goAt"],
    ["run","M5: a back-only run without a complete front store is allowed","if (n < need) return","if (false) return"],
    ["run","M8: own files matched by basename-less path (own file no longer recognised)","ownSet.has(expandHit(h))","ownSet.has(path.basename(h))"],
    ["build","M8: eq systems need not carry the cue rule","if (!system.includes(CUE_MARK)) throw","if (false) throw"],
    ["build","I2: the builder does not check the snapshot pins","    checkSnapshot(dir);\n    const m = /^const LABEL","    const m = /^const LABEL"],
    ["blind","M7: the pairs file carries the judge module's older model id","JSON.stringify({ model: GRADER_MODEL, rubric","JSON.stringify({ model: J.JUDGE_MODEL, rubric"],
    ["slots","I5: the audit dispatch=match requirement dropped","&& /dispatch=match/.test(l) && !/FLAGGED/.test(l)","&& !/FLAGGED/.test(l)"],
    ["slots","I5: exhausted after 4 attempts instead of 3","list.length >= 3,","list.length >= 4,"],
    ["slots","I5: the FIRST valid attempt instead of the latest","validOnes[validOnes.length - 1]","validOnes[0]"],
    ["slots","I5: a model that is not exactly claude-opus-5-5 passes","keys.length === 1 && keys[0] === GRADER_MODEL","keys.length >= 1"],
    ["decide","N2: a verdicts sha that differs from the bound one is accepted","else if (sv0.verdictsSha !== got) {","else if (false) {"],
    ["decide","N2: a slot with no bound sha is accepted","if (!sv0?.verdictsSha) { shaOk = false;","if (false) { shaOk = false;"],
    ["decide","N4: any --dir records into the real history","return path.resolve(dir) === path.resolve(OUT_DIR) ?","return true ?"],
    ["decide","N5: a verdict in blind/ does not count as opened","fs.readdirSync(bd).some((x) => /^verdicts\\./.test(x))","false"],
    ["run","N1c: the real key read is allowed inside a calibration process","if (!key && !opts.getKey && process.env.A8_CAL === '1') return","if (false) return"],
    ["slots","N3: an attempt in the launch log but not in the manifest goes unnoticed","for (const k of inLog) if (!inManifest.has(k))","for (const k of inLog) if (false)"],
    ["slots","N3: a manifest attempt with no launch goes unnoticed","for (const k of inManifest) if (!inLog.has(k))","for (const k of inManifest) if (false)"],
    ["slots","N3: the three tool outputs need not share one tag","if (tags.size !== 1)","if (false)"],
    ["slots","N3: a gap in attempt numbers goes unnoticed","if (ns.some((n, i) => n !== i + 1))","if (false)"],
    ["slots","N2: an attempt with no verdicts file is valid","if (!vp || !fs.existsSync(vp)) why.push","if (false) why.push"],
    ["slots","N2: the verdicts sha is not stored","verdictsSha: validOnes.length ? use.vsha : null,","verdictsSha: null,"],
    // falsefail-a8.mjs  (cal: falsefail-a8.cal.mjs)
    ['falsefail', 'D1/D3 not pooled (8 pairs each)', 'pairs: 2 * reps, N: clamp(a.N + b.N', 'pairs: reps, N: clamp(a.N + b.N'],
    ['falsefail', 'clamp removed', "export const clamp = (k, n) => (k === 0 ? 0.001 : k === n ? 0.999 : k / n);", 'export const clamp = (k, n) => k / n;'],
];
const FILES = { decide: 'a8-decide.mjs', run: 'a8-run.mjs', common: 'a8-common.mjs', build: 'a8-build.mjs', blind: 'a8-blind.mjs', slots: 'a8-slots.mjs', falsefail: 'falsefail-a8.mjs' };
const CAL = { decide: 'a8-decide.cal.mjs', run: 'a8-run.cal.mjs', common: 'a8-run.cal.mjs', build: 'a8-build.cal.mjs', blind: 'a8-blind.cal.mjs', slots: 'a8-slots.cal.mjs', falsefail: 'falsefail-a8.cal.mjs' };
let survived = 0, unrestored = 0, killed = 0;
console.log('# a8-mutate: each mutant breaks ONE clause in place, runs the tool\'s known-answer file, and the file is restored byte for byte');
let redundant = 0;
for (const [tool, name, find, repl, note] of M) {
    const file = path.join(A8, FILES[tool]);
    const orig = fs.readFileSync(file, 'utf8');
    const origSha = sha(orig);
    const n = orig.split(find).length - 1;
    if (n !== 1) { console.log(`ERROR ${tool}: "${name}": the find string occurs ${n} times, not once`); survived++; continue; }
    let res;
    try {
        fs.writeFileSync(file, orig.replace(find, () => repl));
        res = spawnSync(process.execPath, [path.join(A8, CAL[tool])], { encoding: 'utf8', timeout: 240000, maxBuffer: 64 * 1024 * 1024, env: calEnv(NETLOG) });
    } finally { fs.writeFileSync(file, orig); }
    if (sha(fs.readFileSync(file, 'utf8')) !== origSha) { unrestored++; console.log(`NOT RESTORED ${file}`); }
    const out = `${res.stdout}\n${res.stderr}`;
    const fails = out.split('\n').filter((l) => /^FAIL /.test(l));
    const crashed = res.status !== 0 && fails.length === 0;
    if (res.status !== 0) { killed++; console.log(`KILLED   ${tool.padEnd(9)} ${name}  -> ${fails.length ? `${fails.length} FAIL line(s); first: ${fails[0].slice(0, 130)}` : `cal crashed: ${(out.split('\n').find((l) => /Error/.test(l)) ?? '').slice(0, 130)}`}${crashed ? '' : ''}`); }
    else if (note && /^REDUNDANT/.test(note)) { redundant++; console.log(`REDUNDANT ${tool.padEnd(8)} ${name}  -> survives by design: ${note.slice(11)}`); }
    else { survived++; console.log(`SURVIVED ${tool.padEnd(9)} ${name}  -> the cal passed with the clause broken`); }
}
const net = totalAttempts(NETLOG);
console.log(`NO-NETWORK PRELOAD: ${net.processes} processes reported, fetch attempts outside stubs across the whole mutation run: ${net.attempts}`);
console.log(`SUMMARY ${killed} killed, ${redundant} redundant-by-design, ${survived} survived, ${unrestored} not restored, of ${M.length} mutants`);
process.exit(survived || unrestored || net.attempts ? 1 : 0);
