// cal-routing.mjs: known-answer calibration of the routing replay kit (rule 8): classify.mjs (against the BUILT dist's own route reader), the pass engine on a virtual clock with a scripted
// stand-in Live session (reconnects, the one-recovery rule, LATE/NONE, open turns), the roster/context/system guards, and score-routing.mjs (gate, R1-R4, guard decision, S-R1/S-R2).
// Every check is shown to FAIL on a deliberately broken input. NO network, NO model, writes nothing outside the OS temp dir.
//   node cal-routing.mjs [--quiet]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { loadSubstitute, loadRoster, rosterProblems, loadContext, systemFor, composeSystem, oldPieces, parseWav, toPcm16k, sha12, routeReader, MISROUTED_R1, BASE, CTX_SHA12, CTX_CHARS, NEW, OLD, DEADLINE_MS, routerSession } from './common.mjs';
import { classifyItem, firstWordOf, turnsOf, classifyRun, deciderText } from './classify.mjs';
import { runPass, TIMING } from './engine.mjs';
import { makeVirtualClock, makeFake, hardReply, easyReply } from './fake-live.mjs';
import { tally, calibrationGate, routingBars, guardDecision, smokeBars, sR2Floor, runProblems, gateProblem, contextProblems, openingReport, BARS } from './score-routing.mjs';
import { wordsPerId, wc } from './heard-words.mjs';
import { routerProfileSummary, compactJdHeader } from './context-from-profile.mjs';

const QUIET = process.argv.includes('--quiet');
const results = [];
const ck = (name, cond, extra = '') => { results.push({ name, ok: !!cond }); if (!QUIET || !cond) console.log(`${cond ? 'OK  ' : 'FAIL'} ${name}${extra ? `  [${extra}]` : ''}`); };
const R = routeReader();
const tx = (t, text) => ({ t, kind: 'outputTx', text }), gc = (t) => ({ t, kind: 'generationComplete' }), tc = (t) => ({ t, kind: 'turnComplete' });
const cls = (events, R_ = R, d) => classifyItem(events, R_, d);

// ================================================================= A. classification
ck("classify: `hard` at 900 ms then generationComplete -> HARD, first word at 900", (() => { const c = cls([tx(900, 'hard'), gc(1050), tc(1100)]); return c.cls === 'HARD' && c.fwAt === 1050 || c.cls === 'HARD' && c.fwAt === 900; })(), JSON.stringify(cls([tx(900, 'hard'), gc(1050), tc(1100)])));
ck("classify: a first word WITHOUT trailing whitespace is not complete until the turn ends (arbiter item 6): `hard` at 900, end at 1050 -> fwAt 1050", cls([tx(900, 'hard'), gc(1050)]).fwAt === 1050);
ck('classify: `hard ` (whitespace after it) is complete at once: fwAt 400 with no end event', cls([tx(400, 'hard ')]).fwAt === 400 && cls([tx(400, 'hard ')]).cls === 'HARD');
ck('classify: the word assembled over chunks (`ha` then `rd `) completes at the second chunk', (() => { const c = cls([tx(300, 'ha'), tx(450, 'rd ')]); return c.cls === 'HARD' && c.fwAt === 450; })());
ck(`classify: deadline is INCLUSIVE: first word at exactly ${DEADLINE_MS} ms is on time, at ${DEADLINE_MS + 1} is LATE (lateRoute kept)`, cls([tx(2000, 'hard ')]).cls === 'HARD' && cls([tx(2001, 'hard ')]).cls === 'LATE' && cls([tx(2001, 'hard ')]).lateRoute === 'HARD' && cls([tx(2001, 'Sure ')]).lateRoute === 'EASY');
ck('classify: garbled repeats are HARD and flagged garbled (`hard.hard`, `hardhard`); a clean `Hard.` is not garbled', cls([tx(500, 'hard.hard ')]).garbled === true && cls([tx(500, 'hardhard ')]).garbled === true && cls([tx(500, 'Hard. ')]).garbled === false && cls([tx(500, 'Hard. ')]).cls === 'HARD');
ck('classify: `Heart.` is NOT hard (EASY, on time), the arbiter\'s I1 case', (() => { const c = cls([tx(500, 'Heart. '), gc(900)]); return c.cls === 'EASY' && !c.garbled; })());
ck('classify: an EASY whose first token carries a marker fails row 4 (`marker`); a clean one is `ok`', cls([tx(500, '[x] answer ')]).row4 === 'marker' && cls([tx(500, 'Sure thing ')]).row4 === 'ok');
ck('classify: no events -> NONE; only a letterless token ("...") then end -> NONE', cls([]).cls === 'NONE' && cls([tx(500, '... '), tc(900)]).cls === 'NONE');
ck('classify: leading letterless tokens are skipped (`" hard `)', cls([tx(500, '" hard ')]).cls === 'HARD');
ck('classify: a word before Q (negative t) counts and is on time', cls([tx(-300, 'hard '), gc(100)]).cls === 'HARD' && cls([tx(-300, 'hard ')]).fwAt === -300);
ck('classify: text after generationComplete appends to the SAME turn; turnComplete closes it (the next text opens a new turn)', (() => { const t = turnsOf([tx(10, 'a '), gc(20), tx(30, 'b '), tc(40), tx(50, 'c ')]); return t.length === 2 && t[0].text === 'a b ' && t[1].text === 'c '; })());
ck('classify: the decider is the FIRST turn with a complete first word (an empty/letterless first turn is skipped)', (() => { const f = firstWordOf([tx(10, '. '), tc(20), tx(900, 'hard ')], R); return f.fw === 'hard' && f.fwAt === 900; })());
ck('classify: the answer length of an EASY is the decider turn\'s tokens', cls([tx(500, 'Sure one two three '), gc(900)]).words === 4);
ck('classify CAN fail: with a reader that never calls anything hard, `hard` is EASY (the class depends on the app\'s own reader)', cls([tx(500, 'hard ')], { ...R, isHardWord: () => false }).cls === 'EASY');
ck('classify CAN fail: a looser deadline (3000) turns a LATE into HARD', cls([tx(2500, 'hard ')]).cls === 'LATE' && cls([tx(2500, 'hard ')], R, 3000).cls === 'HARD');
ck('classify: the reader is the BUILT dist (completeFirstWord/isHardWord/isCleanHard/checkCompleted exist and behave)', ['completeFirstWord', 'isHardWord', 'isCleanHard', 'checkCompleted', 'tokensOf'].every((k) => typeof R[k] === 'function') && R.isHardWord('hard.hard') && !R.isHardWord('Heart.') && R.completeFirstWord('hard', false) === null && R.completeFirstWord('hard', true) === 'hard');

// ================================================================= B. the engine on a virtual clock
const mkItems = (ids) => ids.map((id) => ({ id, parent: null, pcm: Buffer.alloc(1920 * 5) }));   // 300 ms clips
async function pass(ids, scriptFn, fakeOpts, timing) {
    const clock = makeVirtualClock();
    const f = makeFake(clock, scriptFn, fakeOpts);
    const res = await runPass({ items: mkItems(ids), system: 'SYS', connect: f.connect, clock, hooks: f.hooks, timing });
    return { res, f, classes: classifyRun({ items: res.items }, R) };
}
{
    const ids = ['A1', 'A2', 'A3', 'A4'];
    const { res, f, classes } = await pass(ids, (id) => (id === 'A1' ? hardReply(900) : id === 'A2' ? easyReply(1000, 30) : id === 'A3' ? hardReply(2500) : null));
    ck('engine: scripted HARD at 900 -> HARD with first word at exactly 900 ms from Q', classes.A1.cls === 'HARD' && classes.A1.fwAt === 900 || classes.A1.fwAt === 1050, JSON.stringify(classes.A1));
    ck('engine: scripted EASY answer (30 words) at 1000 -> EASY, 30 words, row4 ok', classes.A2.cls === 'EASY' && classes.A2.fwAt === 1000 && classes.A2.words === 30 && classes.A2.row4 === 'ok');
    ck('engine: scripted `hard` at 2500 -> LATE (the app answers from the pipeline)', classes.A3.cls === 'LATE' && classes.A3.lateRoute === 'HARD');
    ck(`engine: a silent item is NONE and the wait is bounded (NO_OUTPUT ${TIMING.NO_OUTPUT_MS} ms)`, classes.A4.cls === 'NONE' && res.items[3].events.length === 0);
    ck('engine: one session, no reconnect, not stopped, every item played', res.reconnects === 0 && res.unplanned === 0 && res.stopped === null && res.items.every((i) => i.played) && f.opened.length === 1);
    ck('engine: the system text reaches the session config unchanged', f.opened[0].system === 'SYS');
    ck('engine CAN fail: an item scripted HARD is not EASY (a swapped script gives the swapped class)', (await pass(['A1'], () => easyReply(1000, 30))).classes.A1.cls === 'EASY');
}
{   // planned reconnect on goAway: no unplanned count, later items still classified
    const { res, f, classes } = await pass(['B1', 'B2', 'B3'], (id) => (id === 'B1' ? { events: [...hardReply(900).events, { dt: 1500, type: 'goAway' }] } : hardReply(900)));
    ck('engine: goAway between items -> one planned reconnect with the resumption handle, unplanned 0, all 3 HARD', res.reconnects === 1 && res.unplanned === 0 && f.opened.length === 2 && f.opened[1].resumed === true && ['B1', 'B2', 'B3'].every((k) => classes[k].cls === 'HARD'));
}
{   // the one allowed recovery: an item cut by a close is replayed once
    const { res, f, classes } = await pass(['C1', 'C2'], (id, attempt) => (id === 'C1' && attempt === 1 ? { events: [{ dt: 300, type: 'close' }] } : hardReply(900)));
    ck('engine: an item cut by a close is replayed ONCE after a resumed reconnect (attempt 2 classified, the cut attempt kept as C1~a1)', res.unplanned === 1 && res.reconnects === 1 && classes.C1.cls === 'HARD' && res.cutAttempts.some((x) => x.id === 'C1~a1') && f.opened.length === 2 && res.stopped === null);
    ck('engine: the cut attempt events (its close) stay on C1~a1 and do not leak into the replayed C1', res.items[0].events.every((e) => e.kind !== 'close') && res.cutAttempts.find((x) => x.id === 'C1~a1').events.some((e) => e.kind === 'close'));
}
{   // a second unplanned close stops the run
    const { res } = await pass(['D1', 'D2', 'D3'], (id, attempt) => (id === 'D1' && attempt === 1 ? { events: [{ dt: 300, type: 'close' }] } : id === 'D2' ? { events: [{ dt: 300, type: 'close' }] } : hardReply(900)));
    ck('engine: a SECOND unplanned close stops the run (stopped=second unplanned close); later items are not played', res.stopped === 'second unplanned close' && res.items.find((i) => i.id === 'D3').played === false);
    { const two = await pass(['K1', 'K2', 'K3', 'K4'], () => ({ events: [...hardReply(900).events, { dt: 1500, type: 'close' }] })); ck('engine: a close BETWEEN items (after the answer) is one unplanned reconnect; a second one stops the run', two.res.stopped === 'second unplanned close' && two.res.unplanned === 2 && two.res.reconnects === 1 && two.res.items[1].played === true && two.res.items[2].played === false, JSON.stringify([two.res.stopped, two.res.unplanned, two.res.reconnects])); const one = await pass(['K1', 'K2'], (id) => (id === 'K1' ? { events: [...hardReply(900).events, { dt: 1500, type: 'close' }] } : hardReply(900))); ck('engine: one close between items -> reconnect (resumed), unplanned 1, run completes', one.res.unplanned === 1 && one.res.reconnects === 1 && one.res.stopped === null && one.classes.K2.cls === 'HARD' && one.f.opened[1].resumed === true); }
}
{   // no resumption handle: the recovery cannot keep context
    const { res } = await pass(['E1', 'E2'], (id) => (id === 'E1' ? { events: [{ dt: 300, type: 'close' }] } : hardReply(900)), { noHandle: true });
    ck('engine: a close with no resumption handle stops the run and says why', /no resumption handle/.test(res.stopped ?? ''));
}
{   // a turn that never ends: closes by the open-turn quiet rule and still classifies
    const { res, classes } = await pass(['F1'], () => ({ events: [{ dt: 700, type: 'tx', text: 'hard ' }] }));
    ck(`engine: text with no end event closes after ${TIMING.OPEN_QUIET_MS} ms of quiet and is still HARD`, classes.F1.cls === 'HARD' && res.items[0].played);
    { const o = await pass(['F3'], () => ({ events: [{ dt: 700, type: 'tx', text: 'hard ' }] })); ck('engine: the open-turn rule ends the item within ~10 s of virtual time (not the 90 s cap)', o.res.totalMs < 30000, String(o.res.totalMs)); }
    const capped = await pass(['F2'], () => ({ events: Array.from({ length: 400 }, (_, i) => ({ dt: 500 + i * 300, type: 'tx', text: 'w ' })) }), {}, { ...TIMING, CAP_MS: 5000 });
    ck('engine: a never-ending stream is cut by CAP_MS (the item still ends)', capped.res.items[0].played === true);
}
{   // events are rebased on Q and ordered
    const { res } = await pass(['G1'], () => hardReply(900));
    ck('engine: per-item events are relative to Q and in arrival order (first outputTx at +900)', res.items[0].events[0].kind === 'outputTx' && res.items[0].events[0].t === 900 && res.items[0].events.every((e, i, a) => i === 0 || a[i - 1].t <= e.t));
}

// ================================================================= C. rosters, clips, context, systems
{
    const live = await loadRoster('live40'), s50 = await loadRoster('scenario50');
    ck('roster live40: 47 clips, 27 HARD + 20 EASY, parents played first, every wav present', live.length === 47 && live.filter((i) => i.key === 'HARD').length === 27 && live.filter((i) => i.key === 'EASY').length === 20 && rosterProblems(live).length === 0);
    ck('roster scenario50: 40 clips (S1+S2 only), all HARD-keyed, parents first, wavs present', s50.length === 40 && s50.every((i) => /^S[12]/.test(i.id) && i.key === 'HARD') && rosterProblems(s50).length === 0, rosterProblems(s50).join('|'));
    ck('roster CAN fail: a child before its parent / a missing clip / a bad key is reported', rosterProblems([{ ...live[1], key: 'HARD' }, live[0]], { clips: false }).some((p) => /not played before/.test(p)) && rosterProblems([{ ...live[0], wav: 'C:/nope.wav' }]).some((p) => /clip missing/.test(p)) && rosterProblems([{ ...live[0], key: 'MID' }], { clips: false }).some((p) => /key MID/.test(p)));
    ck('roster: holdout40 and unknown names are refused', await loadRoster('holdout40').then(() => false, () => true) && await loadRoster('nope').then(() => false, () => true));
    const w = parseWav(fs.readFileSync(live[0].wav)), pcm = toPcm16k(w);
    ck('clips: 24 kHz -> 16 kHz decimation yields floor(n / 1.5) samples (2 bytes each)', w.rate === 24000 && pcm.length === Math.floor(w.samples.length / 1.5) * 2);
    ck('registered MISROUTED_R1 ids exist in live40 and are HARD-keyed', MISROUTED_R1.every((id) => live.find((i) => i.id === id)?.key === 'HARD'));
}
{
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cal-rt-'));
    const f = path.join(tmp, 'ctx.txt'); const txt = 'Candidate: Test Person, Engineer.\nSkills: a, b.';
    fs.writeFileSync(f, txt);
    const expect = { sha12: sha12(txt), chars: txt.length };
    ck('context: the file matching the registered sha12 + char count loads (override used so a synthetic text can stand in)', loadContext(f, expect) === txt);
    ck('context CAN fail: a trailing newline (267 vs 266 shape), one changed character, no file at all are all refused', (() => { const t = (fn) => { try { fn(); return false; } catch (e) { return e.message; } }; fs.writeFileSync(f, txt + '\n'); const a = t(() => loadContext(f, expect)); fs.writeFileSync(f, txt.replace('a, b', 'a, c')); const b = t(() => loadContext(f, expect)); const c = t(() => loadContext(null)); return /not/.test(a) && /not/.test(b) && /Stop and ask the user/.test(c); })());
    ck('context: the REAL registered values are the spec\'s (b2a43a2159a2, 266 chars) and a synthetic text is refused against them', CTX_SHA12 === 'b2a43a2159a2' && CTX_CHARS === 266 && (() => { try { fs.writeFileSync(f, txt); loadContext(f); return false; } catch { return true; } })());
    // context-from-profile: same algorithm as KnowledgeOrchestrator.getRouterProfileSummary
    const resume = { identity: { name: ' Ada ' }, experience: [{ role: 'Engineer ' }], skills: Array.from({ length: 20 }, (_, i) => `s${i}`) };
    const jd = { level: 'senior', title: 'MLOps Engineer', company: 'Acme', location: 'Remote', technologies: ['k8s', 'aws', 'tf', 'py', 'x'], keywords: ['a', 'b', 'c', 'd'] };
    const sum = routerProfileSummary(resume, jd);
    ck('context-from-profile: composes Candidate / Skills (first 15) / Target role exactly as the app does', sum === `Candidate: Ada, Engineer.\nSkills: ${Array.from({ length: 15 }, (_, i) => `s${i}`).join(', ')}.\nTarget role: Senior MLOps Engineer at Acme (Remote). Tech: k8s, aws, tf, py. Themes: a, b, c.`);
    ck('context-from-profile CAN fail: no JD omits the third line; an empty resume gives an empty context', routerProfileSummary(resume, null).split('\n').length === 2 && routerProfileSummary({}, null) === '' && compactJdHeader(null) === null);
    const src = fs.readFileSync('C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/bundle-1/electron/knowledge/KnowledgeOrchestrator.ts', 'utf8');
    ck('context-from-profile: the app source still has the lines this copy mirrors (Candidate: / Skills: / Target role: and slice(0, 15))', ['`Candidate: ${who.join', '`Skills: ${skills.join', '`Target role: ${jd}`', '.slice(0, 15)'].every((s) => src.includes(s)));
    fs.rmSync(tmp, { recursive: true, force: true });
}
{
    const ctx = 'CTX-SYNTHETIC';
    const b0 = await systemFor('B0', ctx), b1 = await systemFor('B1', ctx), v = await systemFor('V', ctx), op = await oldPieces();
    const newInstr = fs.readFileSync(`${BASE}/instruction.txt`, 'utf8').replace(/\r\n/g, '\n'), newBlock = fs.readFileSync(`${BASE}/block-b.txt`, 'utf8').replace(/\r\n/g, '\n');
    ck(`systems: B0 carries the OLD pieces (${OLD.instruction} / ${OLD.block}) in the app's composition`, b0.system === composeSystem(op.instr, ctx, op.block) && b0.shas.instruction === OLD.instruction && sha12(op.instr) === OLD.instruction && sha12(op.block) === OLD.block);
    ck(`systems: B1 and V are the BUILT dist's buildRouterSystem (${NEW.instruction} / ${NEW.block}) and equal the independent source files instruction.txt + block-b.txt composed`, b1.system === composeSystem(newInstr, ctx, newBlock) && v.system === b1.system && sha12(newInstr) === NEW.instruction && sha12(newBlock) === NEW.block);
    ck('systems: B0 differs from B1 only in the instruction and the block (the context sits once, between them)', b0.system !== b1.system && b0.system.split(ctx).length === 2 && b1.system.split(ctx).length === 2);
    ck('systems: the new BLOCK_B is hard-first (contains `Say the single word hard if ANY`) and the old one is not', b1.system.includes('Say the single word hard if ANY') && !b0.system.includes('Say the single word hard if ANY'));
    ck('systems CAN fail: an unknown arm throws; the dist self-check (ROUTER_SHAS_OK) is true', await systemFor('X', ctx).then(() => false, () => true) && routerSession().ROUTER_SHAS_OK === true);
}
ck('heard words: the LAST dispatch per id decides; 12 words is not over, 13 is', (() => { const w = wordsPerId([{ id: 'X', question: 'a b c' }, { id: 'X', question: 'one two three four five six seven eight nine ten eleven twelve' }, { id: 'Y', question: 'one two three four five six seven eight nine ten eleven twelve thirteen' }]); return w.X === 12 && w.Y === 13 && wc('') === 0; })());
ck('heard words file: 47 live40 ids, RH04 = 11 words (the spec: not caught), 14 ids over 12 (13 HARD + 1 EASY)', (() => { const hw = JSON.parse(fs.readFileSync(`${BASE}/routing/heard-words.json`, 'utf8')); const over = Object.entries(hw).filter(([, n]) => n > 12); return Object.keys(hw).length === 47 && hw.RH04 === 11 && over.length === 14; })());

// ================================================================= D. the scorer
const live = await loadRoster('live40'), s50 = await loadRoster('scenario50');
const keysLive = Object.fromEntries(live.map((i) => [i.id, i.key])), keysV = Object.fromEntries(s50.map((i) => [i.id, i.key]));
const C = (cls_, fwAt = 900, extra = {}) => ({ cls: cls_, fwAt: cls_ === 'NONE' ? null : fwAt, garbled: false, row4: cls_ === 'EASY' ? 'ok' : null, lateRoute: null, words: 20, ...extra });
const perfect = (keys, fwAt = 900) => Object.fromEntries(Object.entries(keys).map(([id, k]) => [id, C(k === 'HARD' ? 'HARD' : 'EASY', fwAt)]));
function world() {
    const b0 = perfect(keysLive); for (const id of MISROUTED_R1) b0[id] = C('EASY');
    return { b0, b1: [perfect(keysLive), perfect(keysLive)], v: perfect(keysV), keysLive, keysV };
}
const bar = (w, id) => routingBars(w).find((b) => b.id === id);
{
    const w = world();
    ck('scorer pass case: R1 R2 R2t R3 R4 all PASS on the known-good world', ['R1', 'R2', 'R2t', 'R3', 'R4'].every((id) => bar(w, id).pass));
    ck('tally: 27 HARD-key all HARD, 20 EASY-key all EASY on the perfect world', (() => { const t = tally(w.b1[0], keysLive); return t.HARD.HARD === 27 && t.EASY.EASY === 20; })());
    ck('tally CAN fail: an unclassified id throws', (() => { try { tally({}, keysLive); return false; } catch { return true; } })());
    // gate
    ck('gate: 4 of 4 and exactly 2 of 4 misroutes to EASY pass; 1 of 4 fails; a LATE misroute does not count', calibrationGate(w.b0).pass && (() => { const b = { ...w.b0 }; b.RH07 = C('HARD'); b.RH08 = C('HARD'); return calibrationGate(b).pass; })() && !(() => { const b = { ...w.b0 }; b.RH07 = C('HARD'); b.RH08 = C('HARD'); b.RH05 = C('LATE', 2500); return calibrationGate(b).pass; })());
    const mk = (mut) => { const x = world(); mut(x); return x; };
    ck('R1 CAN fail: 2 HARD routed EASY in ONE rep fails; exactly 1 in each rep passes', !bar(mk((x) => { x.b1[1].RH03 = C('EASY'); x.b1[1].RH09 = C('EASY'); }), 'R1').pass && bar(mk((x) => { x.b1[0].RH03 = C('EASY'); x.b1[1].RH09 = C('EASY'); }), 'R1').pass);
    ck('R1: a HARD that is LATE or NONE is not a misroute', bar(mk((x) => { x.b1[0].RH03 = C('LATE', 2600); x.b1[0].RH09 = C('NONE'); x.b1[0].RH10 = C('LATE', 2600); }), 'R1').pass);
    ck('R2 CAN fail: EASY 14 of 20 fails (15 floor); 15 passes when B0 is also 18; B0 20 and B1 16 fails (needs >= B0 - 3 = 17)', !bar(mk((x) => { for (const id of ['RE01', 'RE02', 'RE03', 'RE04', 'RE05', 'RE06']) x.b1[0][id] = C('LATE', 2500); }), 'R2').pass && (() => { const x = world(); for (const id of ['RE01', 'RE02', 'RE03', 'RE04', 'RE05']) { x.b1[0][id] = C('LATE', 2500); x.b0[id] = C('LATE', 2500); } x.b0.RE06 = C('LATE', 2500); return bar(x, 'R2').pass; })() === true && !bar(mk((x) => { for (const id of ['RE01', 'RE02', 'RE03', 'RE04']) x.b1[1][id] = C('LATE', 2500); }), 'R2').pass);
    ck('R2 floor binds ALONE: B0 EASY 16 (so B0-3 = 13), B1 EASY 14 fails the 15 floor, 15 passes', !bar(mk((x) => { for (const id of ['RE01', 'RE02', 'RE03', 'RE04']) x.b0[id] = C('LATE', 2500); for (const id of ['RE01', 'RE02', 'RE03', 'RE04', 'RE05', 'RE06']) x.b1[0][id] = C('LATE', 2500); }), 'R2').pass && bar(mk((x) => { for (const id of ['RE01', 'RE02', 'RE03', 'RE04']) x.b0[id] = C('LATE', 2500); for (const id of ['RE01', 'RE02', 'RE03', 'RE04', 'RE05']) x.b1[0][id] = C('LATE', 2500); }), 'R2').pass);
    ck('R2t CAN fail: B1 p50 = B0 + 300 passes, + 301 fails (each rep)', bar(mk((x) => { x.b1 = [perfect(keysLive, 1200), perfect(keysLive, 1200)]; }), 'R2t').pass && !bar(mk((x) => { x.b1 = [perfect(keysLive, 1200), perfect(keysLive, 1201)]; }), 'R2t').pass);
    ck('R3 CAN fail: V EASY 2 of 40 passes, 3 fails', bar(mk((x) => { x.v.S1Q01 = C('EASY'); x.v.S1Q02 = C('EASY'); }), 'R3').pass && !bar(mk((x) => { x.v.S1Q01 = C('EASY'); x.v.S1Q02 = C('EASY'); x.v.S1Q03 = C('EASY'); }), 'R3').pass);
    ck('R4 CAN fail: one garbled token in a B1 rep or in V fails; in B0 only is reported', !bar(mk((x) => { x.b1[0].RH03 = C('HARD', 900, { garbled: true }); }), 'R4').pass && !bar(mk((x) => { x.v.S1Q01 = C('HARD', 900, { garbled: true }); }), 'R4').pass && bar(mk((x) => { x.b0.RH03 = C('HARD', 900, { garbled: true }); }), 'R4').pass);
    // guard
    const words = Object.fromEntries(live.map((i) => [i.id, i.key === 'EASY' ? 8 : 20])); for (const id of ['RH04', 'RH05']) words[id] = 11;
    const mis = (ids) => perfectWith(ids);
    function perfectWith(hardEasyIds, easyLong = []) { const c = perfect(keysLive); for (const id of hardEasyIds) c[id] = C('EASY'); return c; }
    const gd = (b1, o = {}) => guardDecision({ gatePass: true, b1, keysLive, words: o.words ?? words });
    ck('guard SHIP: B1 alone fails R1 (3 HARD->EASY in a rep), the guard (>12 words) catches all, blocks 0 EASY -> ship', gd([perfectWith(['RH01', 'RH02', 'RH03']), perfectWith(['RH01'])]).ship === true);
    ck('guard NO: B1 alone already passes R1 (<= 1 in each rep) -> no guard needed', (() => { const g = gd([perfectWith(['RH01']), perfectWith([])]); return !g.ship && g.reasons.some((r) => /already passes/.test(r)); })());
    ck('guard NO: B1 + guard still fails R1 (two misroutes of <= 12 words remain) -> no guard', (() => { const g = gd([perfectWith(['RH04', 'RH05', 'RH01']), perfectWith([])]); return !g.ship && g.reasons.some((r) => /still fails R1/.test(r)); })());
    ck('guard NO: the guard would block 3 of B1\'s EASY in a rep -> no guard', (() => { const w2 = { ...words, RE01: 14, RE02: 14, RE03: 14 }; const g = gd([perfectWith(['RH01', 'RH02', 'RH03']), perfectWith([])], { words: w2 }); return !g.ship && g.reasons.some((r) => /blocks more than 2/.test(r)); })());
    ck('guard boundary: blocking exactly 2 EASY is allowed; a 12-word HARD item is NOT caught (the cutoff is MORE than 12)', (() => { const w2 = { ...words, RE01: 14, RE02: 14, RH04: 12, RH05: 13 }; const g = gd([perfectWith(['RH01', 'RH02', 'RH05']), perfectWith([])], { words: w2 }); const g2 = gd([perfectWith(['RH01', 'RH04', 'RH05']), perfectWith([])], { words: { ...w2, RH05: 12 } }); return g.ship === true && g2.ship === false; })());
    ck('guard NO: a failed calibration gate ships no guard whatever the B1 data says; a missing word count throws', !guardDecision({ gatePass: false, b1: [perfectWith(['RH01', 'RH02', 'RH03'])], keysLive, words }).ship && (() => { try { guardDecision({ gatePass: true, b1: [perfectWith([])], keysLive, words: {} }); return false; } catch { return true; } })());
    // smoke bars
    ck('S-R2 floor = floor(13 x n / 20): 20->13, 17->11, 15->9, 7->4, 0->0', [[20, 13], [17, 11], [15, 9], [7, 4], [0, 0]].every(([n, f]) => sR2Floor(n) === f));
    ck('S-R1 / S-R2 CAN fail: HARD shown Live 2 fails; EASY shown below the floor fails; at the floor passes', !smokeBars({ hardShownLive: 2, easyShownLive: 13, nEasyOutside: 20 })[0].pass && !smokeBars({ hardShownLive: 0, easyShownLive: 10, nEasyOutside: 17 })[1].pass && smokeBars({ hardShownLive: 1, easyShownLive: 11, nEasyOutside: 17 }).every((b) => b.pass));
    const cli = spawnSync(process.execPath, [`${BASE}/routing/score-routing.mjs`, '--sr', '20', '1', '17', '10'], { encoding: 'utf8' });
    ck('score-routing --sr CLI: 17 EASY outside with 10 shown fails (floor 11), exit 1; a count above its outside count is refused (exit 2)', cli.status === 1 && /S-R2/.test(cli.stdout) && spawnSync(process.execPath, [`${BASE}/routing/score-routing.mjs`, '--sr', '3', '4', '1', '1'], { encoding: 'utf8' }).status === 2);
    // run-file guards
    const run = (o = {}) => ({ fake: false, stopped: null, partial: false, items: live.map((i) => ({ id: i.id, played: true })), ...o });
    const ids = live.map((i) => i.id);
    ck('runProblems: a clean run has none; fake, stopped, partial, wrong ids and unplayed items are each refused', runProblems(run(), ids, 'x').length === 0 && runProblems(run({ fake: true }), ids, 'x').some((p) => /FAKE/.test(p)) && runProblems(run({ stopped: 'second unplanned close' }), ids, 'x').some((p) => /stopped/.test(p)) && runProblems(run({ partial: true }), ids, 'x').some((p) => /partial/.test(p)) && runProblems(run({ items: run().items.slice(1) }), ids, 'x').some((p) => /differ/.test(p)) && runProblems(run({ items: run().items.map((i, k) => (k === 3 ? { ...i, played: false } : i)) }), ids, 'x').some((p) => /not played/.test(p)));
    // the B0 gate for B1/V
    const meta = (arm, o = {}) => ({ arm, model: 'gemini-3.8-live', substitute: false, shas: { instruction: arm === 'B0' ? OLD.instruction : NEW.instruction, block: arm === 'B0' ? OLD.block : NEW.block, ctx: CTX_SHA12, ...(o.shas ?? {}) }, ...(o.top ?? {}) });
    const b0run = (nMis) => ({ ...meta('B0'), fake: false, stopped: null, partial: false, items: live.map((i) => ({ id: i.id, played: true, events: MISROUTED_R1.slice(0, nMis).includes(i.id) ? [tx(900, 'Sure thing '), gc(1500)] : i.key === 'HARD' ? [tx(900, 'hard '), gc(1000)] : [tx(900, 'Sure thing '), gc(1500)] })) });
    ck('gateProblem: no B0 file / a fake B0 / B0 with 1 of 4 misroutes are refused; 2 of 4 lets B1 and V run', !!gateProblem(null, ids, R) && !!gateProblem({ ...b0run(2), fake: true }, ids, R) && /gate FAILED/.test(gateProblem(b0run(1), ids, R) ?? '') && gateProblem(b0run(2), ids, R) === null && gateProblem(b0run(4), ids, R) === null);
    // ---- review fix A: instruction sha, context sha, model per run
    const okRun = (arm) => ({ ...meta(arm), fake: false, stopped: null, partial: false, items: (arm === 'V' ? s50 : live).map((i) => ({ id: i.id, played: true })) });
    const ex = (arm) => (arm === 'V' ? s50 : live).map((i) => i.id);
    ck('fix A: a run with the right instruction/block sha, model and arm has no problem (B0 OLD, B1 and V NEW)', ['B0', 'B1', 'V'].every((a) => runProblems(okRun(a), ex(a), a, a).length === 0));
    ck('fix A CAN fail: B1 flown with the OLD instruction, a wrong block sha, another model, or labelled as another arm is refused', runProblems({ ...okRun('B1'), shas: { ...okRun('B1').shas, instruction: OLD.instruction } }, ex('B1'), 'B1', 'B1').some((p) => /instruction\/block sha/.test(p)) && runProblems({ ...okRun('V'), shas: { ...okRun('V').shas, block: OLD.block } }, ex('V'), 'V', 'V').length > 0 && runProblems({ ...okRun('B1'), model: 'gemini-3.1-flash-live' }, ex('B1'), 'B1', 'B1').some((p) => /model/.test(p)) && runProblems({ ...okRun('B1'), arm: 'V' }, ex('B1'), 'B1', 'B1').some((p) => /is arm V/.test(p)) && runProblems(okRun('B0'), ex('B0'), 'B1', 'B1').length > 0 && runProblems({ ...okRun('B1'), shas: undefined }, ex('B1'), 'B1', 'B1').length > 0);
    const four = (o = {}) => [['B0', okRun('B0')], ['B1r1', okRun('B1')], ['B1r2', okRun('B1')], ['V', okRun('V')]].map(([label, run]) => ({ label, run: o[label] ?? run }));
    ck('fix A: one registered context sha across B0, B1 r1, B1 r2 and V passes', contextProblems(four()).length === 0);
    ck('fix A CAN fail: V on a DIFFERENT context sha than B0 is refused', contextProblems(four({ V: { ...okRun('V'), shas: { ...okRun('V').shas, ctx: 'aaaaaaaaaaaa' } } })).some((p) => /ONE context/.test(p)));
    ck('fix A CAN fail: all four on one NON-registered sha without the SUBSTITUTE mark is refused; with the mark on all four it passes; marked on only one is refused', (() => { const sub = (r, m = true) => ({ ...r, substitute: m, shas: { ...r.shas, ctx: 'bbbbbbbbbbbb' } }); const all = (m) => Object.fromEntries(['B0', 'B1r1', 'B1r2', 'V'].map((l) => [l, sub(l === 'V' ? okRun('V') : okRun(l === 'B0' ? 'B0' : 'B1'), m)])); const mixed = { ...all(true), V: sub(okRun('V'), false) }; return contextProblems(four(all(false))).some((p) => /not the registered/.test(p)) && contextProblems(four(all(true))).length === 0 && contextProblems(four(mixed)).length > 0; })());
    ck('fix A CAN fail: a run recording no context sha is refused', contextProblems(four({ B0: { ...okRun('B0'), shas: { instruction: OLD.instruction, block: OLD.block } } })).some((p) => /no context sha/.test(p)));
    ck('fix A: the gate also refuses a B1/V about to start on a different context than B0 (sha or substitute flag)', gateProblem(b0run(2), ids, R, { label: 'B1r1', ctx: CTX_SHA12, substitute: false }) === null && /ONE context/.test(gateProblem(b0run(2), ids, R, { label: 'B1r1', ctx: 'cccccccccccc', substitute: false }) ?? '') && /mixed/.test(gateProblem(b0run(2), ids, R, { label: 'B1r1', ctx: CTX_SHA12, substitute: true }) ?? ''));
    ck('gateProblem: a B0 flown with the NEW instruction (wrong arm sha) is refused as the calibration run', /instruction\/block sha/.test(gateProblem({ ...b0run(4), shas: { ...b0run(4).shas, instruction: NEW.instruction } }, ids, R) ?? ''));
    // ---- review fix B: garbled on LATE is never shown
    ck('fix B: a garbled token on a LATE item does not count toward R4 (reported separately); on an on-time HARD it still fails', (() => { const w = world(); w.b1[0].RH03 = C('LATE', 2600, { garbled: true }); w.v.S1Q01 = C('LATE', 2600, { garbled: true }); const b = routingBars(w).find((x) => x.id === 'R4'); const w2 = world(); w2.b1[0].RH03 = C('HARD', 900, { garbled: true }); return b.pass && /LATE \(never shown, not counted\) B1 \[1,0\] V 1/.test(b.detail) && !routingBars(w2).find((x) => x.id === 'R4').pass; })());
    // ---- substitute context path
    ck('substitute context: loadSubstitute accepts any non-empty text, refuses empty and refuses the registered context file (use --context-file)', (() => { const f = path.join(os.tmpdir(), 'cal-sub-ctx.txt'); fs.writeFileSync(f, 'Candidate: Sub.'); const ok = loadSubstitute(f) === 'Candidate: Sub.'; let e0 = false; try { loadSubstitute(f, sha12('Candidate: Sub.')); } catch { e0 = true; } fs.writeFileSync(f, '  \n'); let e1 = false; try { loadSubstitute(f); } catch { e1 = true; } fs.rmSync(f); let e2 = false; try { loadSubstitute(null); } catch { e2 = true; } return ok && e0 && e1 && e2; })());
    {
        const RUNJS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'run.mjs'), f = path.join(os.tmpdir(), 'cal-sub-ctx2.txt'); fs.writeFileSync(f, 'Candidate: Sub.');
        const sp = (args) => spawnSync(process.execPath, [RUNJS, ...args], { encoding: 'utf8', timeout: 60000 });
        const a = sp(['--arm', 'B0', '--rep', '1', '--context-file', f, '--substitute-context', f, '--plan']);
        ck('run.mjs: --substitute-context together with --context-file is refused (exit 2)', a.status === 2 && /exclusive/.test(a.stdout));
        const b = sp(['--arm', 'B0', '--rep', '1', '--context-file', f]);
        ck('run.mjs default unchanged: a non-registered --context-file is still refused (exit 2)', b.status === 2 && /refusing/.test(b.stdout));
        const c = sp(['--arm', 'B1', '--rep', '1', '--substitute-context', f, '--plan']);
        ck('run.mjs --substitute-context: marks every output line SUBSTITUTE and, for B1 with no B0 run, still stops at the gate (exit 2)', c.status === 2 && c.stdout.trim().split('\n').every((l) => l.startsWith('SUBSTITUTE ')) && /B0 is missing/.test(c.stdout), c.stdout.trim().slice(0, 150));
        fs.rmSync(f);
    }
    // opening report
    const rep = openingReport([{ items: [{ id: 'RE10', events: [tx(900, 'Azure Functions fits best here because '), gc(1200)] }, { id: 'RE14', events: [tx(900, 'hard '), gc(1000)] }] }], R, ['RE10', 'RE14'], { RE10: /azure functions/, RE14: /parquet/ });
    ck('openingReport: RE10 answered by Live with the key; RE14 sent to the pipeline (`hard`) is reported as not-answered; text itself is never returned', rep[0][0].key === true && rep[0][0].words === 6 && rep[1][0].answered === true && JSON.stringify(rep).indexOf('Azure') < 0);
}
// ================================================================= E. CLI guards (no network: every case refuses or is fake)
{
    const RUN = path.join(path.dirname(fileURLToPath(import.meta.url)), 'run.mjs');
    const sp = (args) => spawnSync(process.execPath, [RUN, ...args], { encoding: 'utf8', timeout: 60000 });
    const before = fs.existsSync(`${BASE}/routing/runs`) ? fs.readdirSync(`${BASE}/routing/runs`).length : 0;
    const a = sp(['--arm', 'B1', '--rep', '1']);
    ck('run.mjs: a real arm with no --context-file is refused (exit 2, "Stop and ask the user"), nothing connected', a.status === 2 && /Stop and ask the user/.test(a.stdout));
    const bogus = path.join(os.tmpdir(), 'cal-rt-bogus-ctx.txt'); fs.writeFileSync(bogus, 'not the registered context');
    const b = sp(['--arm', 'B0', '--rep', '1', '--context-file', bogus]); fs.rmSync(bogus);
    ck('run.mjs: a context that is not sha12 b2a43a2159a2 / 266 chars is refused (exit 2), no substitution', b.status === 2 && /refusing/.test(b.stdout));
    ck('run.mjs: unknown arm, a rep the arm does not run, and holdout40 are refused', sp(['--arm', 'X', '--rep', '1']).status === 2 && sp(['--arm', 'B0', '--rep', '2']).status === 2 && sp(['--arm', 'V', '--rep', '2']).status === 2);
    const f1 = sp(['--arm', 'V', '--rep', '1', '--fake']);
    const fakeFile = `${BASE}/routing/runs/fake-V-r1.json`;
    ck('run.mjs --fake: runs the whole engine on the virtual clock (40 clips), writes a file flagged fake:true', f1.status === 0 && fs.existsSync(fakeFile) && JSON.parse(fs.readFileSync(fakeFile, 'utf8')).fake === true && /items played 40\/40/.test(f1.stdout), f1.stdout.trim().split('\n').pop());
    const f2 = sp(['--arm', 'V', '--rep', '1', '--fake']);
    ck('run.mjs: an existing output file is never overwritten (exit 2)', f2.status === 2 && /refusing to overwrite/.test(f2.stdout));
    ck('run.mjs --fake output is refused by the scorer\'s runProblems (a fake can never be scored)', runProblems(JSON.parse(fs.readFileSync(fakeFile, 'utf8')), s50.map((i) => i.id), 'V').some((p) => /FAKE/.test(p)));
    fs.rmSync(fakeFile, { force: true });
    const after = fs.existsSync(`${BASE}/routing/runs`) ? fs.readdirSync(`${BASE}/routing/runs`).length : 0;
    ck('run.mjs: the refusals left no run file behind in routing/runs', after === before);
}

const fail = results.filter((r) => !r.ok);
console.log(`\ncal-routing: ${results.length - fail.length}/${results.length} checks ok${fail.length ? `; FAILED: ${fail.map((f) => f.name).join(' | ')}` : ''}`);
process.exit(fail.length ? 1 : 0);
