// cal-4s.mjs: calibration of the 4-source tooling (rule 8): cases whose answer is known; the decision must flip as expected. Calls NO model; prints ids/numbers only.
//   node cal-4s.mjs        exit 0 = every case behaved as expected
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { G4, ET, PREREG, PINS, A_FILE, normalise, liveRows, loadItems, detector, pct, verifyPins, checkAFile } from './lib4s.mjs';
import { scoreCore, launchProblem } from './score-4s.mjs';

let bad = 0, total = 0;
const check = (name, got, want) => { total++; const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'BAD '} ${name}: got ${JSON.stringify(got)}${ok ? '' : ` want ${JSON.stringify(want)}`}`); };

// ---------------------------------------------------------------- synthetic scorer cases
const EASY = Array.from({ length: 20 }, (_, i) => `E${String(i + 1).padStart(2, '0')}`), HARD = Array.from({ length: 11 }, (_, i) => `H${String(i + 1).padStart(2, '0')}`);
const ids = [...EASY, ...HARD], routeOf = Object.fromEntries(ids.map((i) => [i, i[0] === 'E' ? 'EASY' : 'HARD']));
const ACC = { correctness: 2, on_topic: 2 }, NEI = { correctness: 1, on_topic: 2 }, WRG = { correctness: 0, on_topic: 2 };
const both = (v) => ({ g1: v, g2: v });
// build grades for a source: every id acceptable, then override per id
const mk = (over = {}) => Object.fromEntries(ids.map((id) => [id, over[id] ?? both(ACC)]));
const mkLive = (over = {}) => Object.fromEntries(ids.map((id) => [id, { outcome: 'answered', detMs: null, startMs: 1000, endMs: 5000, ...(over[id] ?? {}) }]));
const aLat = Object.fromEntries(ids.map((id) => [id, { ttft: 2000, total: 4000 }]));
// A: 9 acceptable + 2 wrong on HARD (H10, H11)
const Agr = mk({ H10: both(WRG), H11: both(WRG) });
const run = (X, live) => scoreCore({ ids, routeOf, grades: { A: Agr, X }, live: { X: live }, aLat });
const dec = (r) => r.decisions.X.decision, fails = (r) => Object.entries(r.decisions.X.clauses).filter(([, c]) => !c.ok).map(([k]) => k);

{ const r = run(mk(), mkLive()); check('X all acceptable vs A with 2 wrong', [dec(r), fails(r)], ['CANDIDATE', []]); check('  tallies HARD A', [r.tables.A.HARD.noFallback.acc, r.tables.A.HARD.noFallback.wrong], [9, 2]); check('  tallies HARD X', [r.tables.X.HARD.fallback.acc, r.tables.X.HARD.fallback.wrong], [11, 0]); }
{ const X = mk({ H05: both(NEI), H06: both(NEI), H07: both(NEI), H08: both(NEI) }); const r = run(X, mkLive()); check('X acceptable 7 = A(9)-2 (boundary)', [dec(r), r.tables.X.HARD.fallback.acc], ['CANDIDATE', 7]); }
{ const X = mk({ H04: both(NEI), H05: both(NEI), H06: both(NEI), H07: both(NEI), H08: both(NEI) }); const r = run(X, mkLive()); check('X acceptable 6 (one below the margin)', [dec(r), fails(r)], ['NOT A CANDIDATE', ['acceptable']]); }
{ const X = mk({ H09: both(WRG), H10: both(WRG), H11: both(WRG) }); const r = run(X, mkLive()); check('X 8 acceptable but 3 wrong vs A 2', [dec(r), fails(r)], ['NOT A CANDIDATE', ['wrong']]); }
{ const X = mk({ H01: { g1: ACC, g2: WRG } }); const r = run(X, mkLive()); const t = r.tables.X.HARD.fallback; check('one grader wrong, other acceptable: joint wrong 1, joint acc 10, g1 acc 11 g2 acc 10, g2 wrong 1', [t.wrong, t.acc, t.g1acc, t.g2acc, t.g2wrong], [1, 10, 11, 10, 1]); }
{ const X = mk({ H01: { g1: ACC, g2: NEI } }); const r = run(X, mkLive()); const t = r.tables.X.HARD.fallback; check('graders disagree acceptable/1: neither (acc 10, wrong 0)', [t.acc, t.wrong], [10, 0]); }
{ const X = mk({ H01: { g1: ACC, g2: { correctness: 2, on_topic: 1 } } }); const r = run(X, mkLive()); check('on_topic 1 breaks acceptable', r.tables.X.HARD.fallback.acc, 10); }
{ // 4 HARD apologies at 1.0 s, graded wrong as apologies; A's grade for the same ids is acceptable -> fallback fixes grades, substituted clause fails
  const hs = ['H01', 'H02', 'H03', 'H04'], X = mk(Object.fromEntries(hs.map((h) => [h, both(WRG)]))), live = mkLive(Object.fromEntries(hs.map((h) => [h, { outcome: 'apology', detMs: 1000 }])));
  const r = run(X, live); check('4 apologies at 1 s, fallback grades fine: NOT A CANDIDATE on substituted only', [dec(r), fails(r)], ['NOT A CANDIDATE', ['substituted']]);
  check('  no-fallback shown beside: wrong 4 + A-like, fallback wrong 0', [r.tables.X.HARD.noFallback.wrong, r.tables.X.HARD.fallback.wrong, r.tables.X.HARD.fallback.subst], [4, 0, 4]); }
{ const hs = ['H01', 'H02', 'H03'], X = mk(Object.fromEntries(hs.map((h) => [h, both(WRG)]))), live = mkLive(Object.fromEntries(hs.map((h) => [h, { outcome: 'apology', detMs: 1000 }])));
  const r = run(X, live); check('3 apologies at 1 s (substituted 3 = allowed): CANDIDATE; no-fallback wrong 3 would have failed', [dec(r), r.tables.X.HARD.noFallback.wrong], ['CANDIDATE', 3]); }
{ // latency alone
  const live = mkLive({ H01: { outcome: 'apology', detMs: 4000 } }); const r = run(mk(), live);
  check('LATENCY ALONE: 1 HARD apology at 4.0 s, answers all fine -> NOT A CANDIDATE on detectability only', [dec(r), fails(r)], ['NOT A CANDIDATE', ['detectability']]);
  const r2 = run(mk(), mkLive({ H01: { outcome: 'apology', detMs: 2000 } })); check('  same with the apology at 2.0 s -> CANDIDATE', [dec(r2), fails(r2)], ['CANDIDATE', []]);
  const r3 = run(mk(), mkLive({ H01: { outcome: 'apology', detMs: 3000 } })); check('  at exactly 3.0 s -> CANDIDATE (<=)', dec(r3), 'CANDIDATE');
  const r4 = run(mk(), mkLive({ H01: { outcome: 'apology', detMs: 3001 } })); check('  at 3.001 s -> NOT', dec(r4), 'NOT A CANDIDATE');
  const r5 = run(mk(), mkLive({ H01: { outcome: 'nonanswer', detMs: 31500 } })); check('  one HARD non-answer (always > 3 s) -> NOT on detectability only', [dec(r5), fails(r5)], ['NOT A CANDIDATE', ['detectability']]);
  const r6 = run(mk(), mkLive({ H01: { outcome: 'apology', detMs: 2000 }, H02: { outcome: 'apology', detMs: 2000 }, H03: { outcome: 'apology', detMs: 2000 }, H04: { outcome: 'apology', detMs: 9000 } }));
  check('  p90 over 4 apologies (2,2,2,9 s) interpolates above 3 s', [r6.detect.X.HARD.p90 > 3000, dec(r6)], [true, 'NOT A CANDIDATE']);
  const r7 = run(mk(), mkLive({ E01: { outcome: 'apology', detMs: 20000 } })); check('  an EASY apology at 20 s does not enter the HARD decision', [dec(r7), r7.detect.X.ALL.n, r7.detect.X.HARD.n], ['CANDIDATE', 1, 0]); }
{ // review F1: a non-answer must fail the clause even when p90 over many fast apologies is <= 3 s
  const ap = Object.fromEntries(HARD.slice(0, 10).map((h) => [h, { outcome: 'apology', detMs: 1000 }]));
  const r = run(mk(), mkLive({ ...ap, H11: { outcome: 'nonanswer', detMs: 31500 } }));
  check('F1: 10 HARD apologies at 1 s + 1 non-answer: p90 <= 3 s yet detectability FAILS', [r.detect.X.HARD.p90 <= 3000, fails(r).includes('detectability')], [true, true]); }
{ // EASY grades do not leak into the HARD decision
  const X = mk(Object.fromEntries(EASY.map((e) => [e, both(WRG)]))); const r = run(X, mkLive()); check('all EASY wrong, HARD perfect -> CANDIDATE; EASY row shows 20 wrong', [dec(r), r.tables.X.EASY.fallback.wrong], ['CANDIDATE', 20]); }
{ // latency table values
  const live = mkLive({ H01: { startMs: 3000, endMs: 9000 }, H02: { outcome: 'apology', detMs: 1200, startMs: 1200, endMs: 1500 } });
  const r = run(mk(), live); check('apology rows are excluded from the Live start/end latency', r.latency.X.HARD.start.n, 10); check('A latency p50 from ttft/total', [r.latency.A.ALL.start.p50, r.latency.A.ALL.end.p50], [2000, 4000]); }
// refusals
{ const X = mk(); delete X.H03; let m = null; try { run(X, mkLive()); } catch (e) { m = e.message; } check('missing graded item -> throws naming it', /H03/.test(m ?? ''), true); }
{ const X = mk({ H03: { g1: ACC } }); let m = null; try { run(X, mkLive()); } catch (e) { m = e.message; } check('one grader missing for an item -> throws', /H03/.test(m ?? ''), true); }
{ const live = mkLive(); delete live.H05; let m = null; try { run(mk(), live); } catch (e) { m = e.message; } check('missing Live row -> throws', /H05/.test(m ?? ''), true); }

// ---------------------------------------------------------------- normaliser
{ const t = '## Heading\n- bullet **bold** and *em* and _under_ `code`\n1. numbered\n```js\nx\n```\nplain snake_case_word stays.'; const n = normalise(t);
  check('normaliser strips headings/bullets/emphasis/fences, keeps snake_case', [/[#*`]/.test(n), /^- /.test(n), n.includes('snake_case_word'), n.includes('bold and em and under code')], [false, false, true, true]);
  check('normaliser leaves a plain sentence and (no answer) unchanged', [normalise('I would use a hash map.'), normalise('(no answer)')], ['I would use a hash map.', '(no answer)']); }

// ---------------------------------------------------------------- the pinned detector reproduces analyze.mjs on the real runs (summary.json was written by analyze.mjs)
const items = await loadItems();
{ const sum = JSON.parse(fs.readFileSync(`${ET}/summary.json`, 'utf8'));
  for (const [src, run] of [['C', 'low-r1'], ['D', 'medium-r1']]) {
      const L = liveRows(src, items, { skipFresh: true }), S = Object.fromEntries(sum[run].rows.map((r) => [r.id, r]));
      let mism = 0, n = 0;
      for (const m of items.mains) { n++; const a = L.rows[m.id], b = S[m.id]; const mapped = b.outcome === 'error' ? 'apology' : b.outcome === 'answered' ? 'answered' : 'nonanswer'; if (a.outcome !== mapped || (a.outcome === 'answered' && a.startMs !== b.startMs) || a.endMs !== b.endMs) mism++; }
      const c = { answered: 0, apology: 0, nonanswer: 0 }; for (const r of Object.values(L.rows)) c[r.outcome]++;
      check(`${run}: ${n} mains, our outcome/startMs/endMs vs analyze.mjs's summary rows: mismatches`, mism, 0);
      console.log(`     ${run} outcomes ${JSON.stringify(c)}; apology ids [${Object.values(L.rows).filter((r) => r.outcome === 'apology').map((r) => r.id)}] detMs [${Object.values(L.rows).filter((r) => r.outcome === 'apology').map((r) => r.detMs)}]`);
  } }
// negative control for the detector path: an answered row must never carry detMs; an apology must
{ const L = liveRows('D', items, { skipFresh: true }); check('answered rows carry no detMs, apology rows carry one', Object.values(L.rows).every((r) => (r.outcome === 'answered') === (r.detMs === null)), true); }

// ---------------------------------------------------------------- review F2: the launch audit and the pre-grade refusals, each shown to fail
{ const T = path.join(G4, 'cal-tmp'); fs.rmSync(T, { recursive: true, force: true }); fs.mkdirSync(T, { recursive: true });
  const pairs = `${T}/p.json`, verd = `${T}/v.json`; fs.writeFileSync(pairs, '{"items":[]}'); fs.writeFileSync(verd, '{"a":1}');
  const s12 = (f) => createHash('sha256').update(fs.readFileSync(f)).digest('hex').slice(0, 12), LS = 'abc123abc123';
  const rec = () => ({ slot: '4s-1.g1', attempt: 1, exit: 0, memory: 'ABSENT', slugJsonl: 1, memoryDir: 'empty', pinned: true, tools: { Read: 2, Write: 1 }, launcher: LS, pairsSha12: s12(pairs), verdictsSha12: s12(verd) });
  const lp = (recs, files = { pairs, verdicts: verd }, ls = LS) => launchProblem('4s-1.g1', recs, files, ls);
  check('launch audit: clean record -> null', lp([rec()]), null);
  check('launch audit: memory LOADED -> refused', /memory LOADED/.test(lp([{ ...rec(), memory: 'LOADED' }]) ?? ''), true);
  check('launch audit: model not the pin -> refused', /not the pin/.test(lp([{ ...rec(), pinned: false }]) ?? ''), true);
  check('launch audit: 3 attempts -> VOID', /VOID/.test(lp([rec(), rec(), rec()]) ?? ''), true);
  check('launch audit: exit 1 -> refused', /exit 1/.test(lp([{ ...rec(), exit: 1 }]) ?? ''), true);
  check('launch audit: tool outside Read/Write/Edit -> refused', /tool outside/.test(lp([{ ...rec(), tools: { Bash: 1 } }]) ?? ''), true);
  check('launch audit: another launcher sha -> refused', /another launcher/.test(lp([rec()], undefined, 'zzz') ?? ''), true);
  check('launch audit: no record -> refused', /no launch record/.test(lp([]) ?? ''), true);
  const r0 = rec(); fs.writeFileSync(verd, '{"a":2}'); check('launch audit: verdicts edited after the launch -> refused', /verdicts file changed/.test(lp([r0]) ?? ''), true);
  fs.writeFileSync(verd, '{"a":1}'); fs.writeFileSync(pairs, '{"items":[1]}'); check('launch audit: pairs edited after the launch -> refused', /pairs file changed/.test(lp([r0]) ?? ''), true);
  // pins / A sha / Q.level
  const prereg2 = `${T}/prereg.md`; fs.writeFileSync(prereg2, fs.readFileSync(PREREG)); check('pins: untouched copy of the prereg -> ok', typeof verifyPins({ prereg: prereg2 }).Prereg, 'string');
  fs.appendFileSync(prereg2, ' '); let m = null; try { verifyPins({ prereg: prereg2 }); } catch (e) { m = e.message; } check('pins: prereg with one byte added -> refused', /sealed prereg changed/.test(m ?? ''), true);
  const an2 = `${T}/analyze.mjs`; fs.writeFileSync(an2, fs.readFileSync(PINS.Detector[0])); fs.appendFileSync(an2, '\n'); m = null; try { verifyPins({ files: { Detector: an2 } }); } catch (e) { m = e.message; } check('pins: analyze.mjs with one byte added -> refused naming Detector', /pinned file Detector changed/.test(m ?? ''), true);
  const a2 = `${T}/a.json`; const ab = fs.readFileSync(A_FILE); fs.writeFileSync(a2, ab.subarray(0, ab.length - 1)); m = null; try { checkAFile(a2); } catch (e) { m = e.message; } check('A sha: file one byte shorter -> refused', /does not start/.test(m ?? ''), true);
  const q2 = `${T}/q.mjs`; fs.writeFileSync(q2, fs.readFileSync(PINS.Q[0], 'utf8').replace('"level": "EASY"', '"level": "HARD"')); m = null; try { await loadItems({ qFile: q2 }); } catch (e) { m = e.message; } check('Q.level != I.route -> refused naming the id', /Q\.level HARD != I\.route EASY/.test(m ?? ''), true);
  fs.rmSync(T, { recursive: true, force: true }); }
// review F3: --b-run only bare-r1/bare-r2
{ const r = spawnSync('node', [`${G4}/build-blind-4s.mjs`, '--b-run', 'bare-r9', '--out-dir', `${G4}/dry/x-b`, '--key-dir', `${G4}/dry/x-k`], { encoding: 'utf8' }); check('--b-run bare-r9 -> REFUSED', [r.status, /only bare-r1 or bare-r2/.test(r.stdout)], [2, true]); }
{ const r = spawnSync('node', [`${G4}/build-blind-4s.mjs`, '--b-run', 'bare-r2', '--runs-dir', `${G4}/nonexistent`, '--out-dir', `${G4}/dry/x-b`, '--key-dir', `${G4}/dry/x-k`], { encoding: 'utf8' }); check('--b-run bare-r2 is read from bare-r2.json (absent -> REFUSED naming bare-r2)', /bare-r2\.json does not exist/.test(r.stdout), true); }

// ---------------------------------------------------------------- end to end through the real files: dry export (A, C, D) + synthetic verdicts
const DRY = path.join(G4, 'dry'), KEY = JSON.parse(fs.readFileSync(`${DRY}/keyhold/key-4s.json`, 'utf8')).map, REC = JSON.parse(fs.readFileSync(`${DRY}/keyhold/build-record-4s.json`, 'utf8'));
const files = Object.keys(REC.packets);
const pairKeys = Object.fromEntries(files.map((f) => [f, JSON.parse(fs.readFileSync(`${DRY}/blind/pairs.${f}.json`, 'utf8')).items.map((i) => i.key)]));
const verdDir = `${DRY}/verdicts`;
const writeVerdicts = (over = {}, skip = null) => {
    fs.rmSync(verdDir, { recursive: true, force: true }); fs.mkdirSync(verdDir, { recursive: true });
    for (const f of files) for (const g of ['g1', 'g2']) {
        if (skip === `${f}.${g}`) continue;
        const v = {}; for (const k of pairKeys[f]) { const km = KEY[k]; v[k] = over[`${km.source}:${km.id}:${g}`] ?? { correctness: 2, on_topic: 2, delivery: 2, reason: 'synthetic' }; }
        fs.writeFileSync(`${verdDir}/verdicts.${f}.${g}.json`, JSON.stringify(v));
    }
};
// reads one DECISION block: [decision text, names of the FAILed clauses]
const failed = (out, src) => { const i = out.indexOf('\n' + src + ': '); const blk = out.slice(i + 1).split('\n'); const f = []; for (const l of blk.slice(1)) { const m = /^\s+\[(pass|FAIL)\] (\w+)/.exec(l); if (!m) break; if (m[1] === 'FAIL') f.push(m[2]); } return [blk[0].slice(src.length + 2), f]; };
const score = () => { const r = spawnSync('node', [`${G4}/score-4s.mjs`, '--dir', DRY], { encoding: 'utf8' }); return { code: r.status, out: r.stdout + r.stderr }; };
const line = (out, re) => (out.split('\n').find((l) => re.test(l)) ?? '');
const hardAnsweredC = items.mains.filter((m) => m.route === 'HARD' && liveRows('C', items, { skipFresh: true }).rows[m.id].outcome === 'answered').map((m) => m.id);
{ // all 2/2/2 everywhere
  writeVerdicts(); const r = score();
  check('e2e all-acceptable: exit 0; C and D (real apologies > 3 s on HARD) fail on detectability ONLY', [r.code, failed(r.out, 'C'), failed(r.out, 'D')], [0, ['NOT A CANDIDATE', ['detectability']], ['NOT A CANDIDATE', ['detectability']]]);
  check('  e2e output marked NOT A RESULT (dry)', /NOT A RESULT/.test(r.out), true);
  check('  e2e output carries no question/answer text field names', /"answer"|"question"/.test(r.out), false);
}
{ // C: three HARD answered items wrong on both graders -> wrong 3 > A's 0 -> NOT A CANDIDATE on wrong (and acceptable 8 >= 11-2 =9? 8 < 9 also fails)
  const over = {}; for (const id of hardAnsweredC.slice(0, 3)) for (const g of ['g1', 'g2']) over[`C:${id}:${g}`] = { correctness: 0, on_topic: 2, delivery: 2, reason: 's' };
  writeVerdicts(over); const r = score();
  check('e2e C with 3 answered HARD items wrong: C also fails acceptable+wrong; D unchanged (detectability only)', [failed(r.out, 'C')[1], failed(r.out, 'D')[1]], [['acceptable', 'wrong', 'detectability'], ['detectability']]);
  check('  e2e un-keying put the damage on the right source (C HARD no-fallback wrong 3, A 0, D 0)', [/^C {2}no fallback.*\bwrong  3\b/m.test(r.out.split('== HARD')[1] ?? ''), /^A {2}no fallback.*wrong  0/m.test(r.out.split('== HARD')[1] ?? '')], [true, true]);
}
{ // D: its apology graded wrong by both graders; the fallback must replace it with A's grade (all-acceptable)
  const Lr = liveRows('D', items, { skipFresh: true }).rows, ap = items.mains.filter((m) => Lr[m.id].outcome === 'apology' && m.route === 'HARD').map((m) => m.id);
  const over = {}; for (const id of ap) for (const g of ['g1', 'g2']) over[`D:${id}:${g}`] = { correctness: 0, on_topic: 0, delivery: 0, reason: 's' };
  writeVerdicts(over); const r = score(); const hardPart = r.out.split('== HARD')[1] ?? '';
  const noFb = line(hardPart, /^D {2}no fallback/), fb = line(hardPart, /^D {2}fallback/);
  check(`e2e D apologies on HARD [${ap}] graded wrong: no-fallback wrong ${ap.length}, fallback wrong 0`, [new RegExp(`wrong\\s+${ap.length}\\b`).test(noFb), /wrong\s+0\b/.test(fb), new RegExp(`substituted ${ap.length}`).test(fb)], [true, true, true]); }
// refusals through the real files
{ writeVerdicts({}, files[0] + '.g2'); const r = score(); check('e2e a missing verdict file -> REFUSED, key not opened', [r.code, /REFUSED: verdict files missing: 4s-1\.g2/.test(r.out)], [2, true]); }
{ writeVerdicts(); const f = `${verdDir}/verdicts.${files[0]}.g1.json`, v = JSON.parse(fs.readFileSync(f, 'utf8')); v[pairKeys[files[0]][0]].correctness = 3; fs.writeFileSync(f, JSON.stringify(v)); const r = score(); check('e2e an out-of-range score -> REFUSED', [r.code, /out-of-range|no valid verdict/.test(r.out)], [2, true]); }
{ writeVerdicts(); const f = `${verdDir}/verdicts.${files[0]}.g1.json`, v = JSON.parse(fs.readFileSync(f, 'utf8')); delete v[pairKeys[files[0]][0]]; fs.writeFileSync(f, JSON.stringify(v)); const r = score(); check('e2e a missing key in a verdict file -> REFUSED', [r.code, /no valid verdict/.test(r.out)], [2, true]); }
{ writeVerdicts(); const f = `${verdDir}/verdicts.${files[0]}.g1.json`; fs.writeFileSync(f, '{"k":'); const r = score(); check('e2e malformed JSON -> REFUSED', [r.code, /not valid JSON/.test(r.out)], [2, true]); }
{ writeVerdicts(); const f = `${verdDir}/verdicts.${files[0]}.g1.json`, v = JSON.parse(fs.readFileSync(f, 'utf8')); v.kzzzzzz = v[pairKeys[files[0]][0]]; fs.writeFileSync(f, JSON.stringify(v)); const r = score(); check('e2e an extra key -> REFUSED', [r.code, /not in its pairs file/.test(r.out)], [2, true]); }
{ // real (non-dry) refusals: B absent/fresh, nothing built
  const r = spawnSync('node', [`${G4}/build-blind-4s.mjs`, '--runs-dir', `${G4}/nonexistent`, '--out-dir', `${DRY}/x-blind`, '--key-dir', `${DRY}/x-key`], { encoding: 'utf8' });
  check('real build without B files -> REFUSED naming B, nothing written', [r.status, /REFUSED: source B is absent/.test(r.stdout), fs.existsSync(`${DRY}/x-blind`)], [2, true, false]); }
fs.rmSync(verdDir, { recursive: true, force: true });
console.log(`\n${bad === 0 ? 'CAL PASS' : 'CAL FAIL'}: ${total - bad}/${total} cases as expected`);
process.exit(bad === 0 ? 0 : 1);
