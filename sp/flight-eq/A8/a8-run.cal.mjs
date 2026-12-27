// Known answers for a8-run.mjs: the quota start guard (rev2 A8r2.5 list), the hard stop (finding 2a), the mid-sitting re-reads,
// the back-leg start condition, 429 = hole + stop that model, the caps, the go string, and an end-to-end --dry sitting over all
// 18 entries x arms x reps with an injected stub model (NO network: the stub fetch is the only fetch). Counts only; no text.
//   node a8-run.cal.mjs > a8-run.cal.txt
import fs from 'node:fs';
import path from 'node:path';
import { makeChecker } from './a8-cal-util.mjs';
import { A8, LEGS, ARMS, entriesFor, permFor, sha } from './a8-common.mjs';
const R = await import(process.env.A8_RUN ?? './a8-run.mjs');
const c = makeChecker('a8-run known answers');

// ---- stub ledger texts (the exact line shapes quota-ledger-today.mjs prints) ----
const RESET = Date.parse('2026-12-01T07:00:00.000Z');
const T0 = RESET + 3 * 3600000 + 15 * 60000;                       // 10:15 local = 10:15Z+... any time after the reset
const led = ({ used35 = 0, used31 = 0, extra = '0', complete = 'yes', files = [] } = {}) => [
    `reset ${new Date(RESET).toISOString()} (10:00 local); now ${new Date(T0).toISOString()}`,
    '\n2. files written since the reset that could hold model calls (calls made by SCRIPTS are NOT counted)',
    ...files.map((f) => `  2026-12-01T09:00:00.000Z       1234  ${f}`),
    `  ${files.length} file(s)`,
    `LEDGER-SUMMARY reset=${new Date(RESET).toISOString()} now=${new Date(T0).toISOString()} cap=500 used35=${used35} used31=${used31} extra=${extra} headroom35=${500 - used35} headroom31=${500 - used31} complete=${complete} oldest=${new Date(RESET - 3600000).toISOString()}`,
].join('\n');
const G = (text, own = []) => R.checkQuotaStart(text, { ownFiles: own });

// ---- guard calibrations (rev2 + the brief) ----
c.ok('clean day: OK', G(led()).ok === true, G(led()).reasons.join(';'));
c.ok('used35=1: FAILED', G(led({ used35: 1 })).ok === false && /used35/.test(G(led({ used35: 1 })).reasons.join()));
c.ok('extra=unset: FAILED', G(led({ extra: 'unset' })).ok === false && /extra/.test(G(led({ extra: 'unset' })).reasons.join()));
c.ok('extra=3 (non-zero): FAILED', G(led({ extra: '3' })).ok === false);
c.ok('complete=no: FAILED', G(led({ complete: 'no' })).ok === false && /complete/.test(G(led({ complete: 'no' })).reasons.join()));
c.ok('used31=371: FAILED', G(led({ used31: 371 })).ok === false && /used31/.test(G(led({ used31: 371 })).reasons.join()));
c.ok('used31=370: OK (boundary; the ledger value already includes extra, extra is not added twice)', G(led({ used31: 370 })).ok === true);
c.ok('a foreign pass file since the reset: FAILED', G(led({ files: ['SP/some-replay.answers.json'] })).ok === false);
c.ok('only this sitting\'s own files in section 2: OK, and they are named', (() => { const g = G(led({ files: ['SP/flight-eq/A8/run.log'] }), [A8.replace(/\\/g, '/') + '/run.log']); return g.ok && g.own.length === 1 && /run\.log$/.test(g.own[0]); })());
c.ok('no LEDGER-SUMMARY line: FAILED', G('nothing here').ok === false);

// ---- hard stop (finding 2a) ----
const stopMs = R.hardStopFor(RESET);
c.ok('hard stop = next reset - 120 s = 06:58:00Z', new Date(stopMs).toISOString() === '2026-12-02T06:58:00.000Z');
c.ok('now 06:57:30Z: a call is refused', R.mayStartCall(Date.parse('2026-12-02T06:57:30.000Z'), stopMs) === false);
c.ok('now 06:56:00Z: refused (a 120 s call started then could not finish before 06:58:00)', R.mayStartCall(Date.parse('2026-12-02T06:56:00.000Z'), stopMs) === false);
c.ok('now 06:55:59Z: allowed (the last start that can finish before 06:58:00)', R.mayStartCall(Date.parse('2026-12-02T06:55:59.000Z'), stopMs) === true);
c.ok('mid-day: allowed', R.mayStartCall(T0, stopMs) === true);

// ---- a full dry sitting ----
const tmp = path.join(A8, 'cal-tmp-run');
const fresh = (n) => { const d = path.join(tmp, n); fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d, { recursive: true }); return d; };
const common = (d, over = {}) => ({ go: 'cal go string', dry: true, outDir: d, log: () => {}, pauseMs: 0, extraRequests: 0, ledgerFn: async () => led(), nowFn: () => T0, sleepFn: async () => {}, ...over });

await c.run('no --go: refused before anything is built or called', async () => { const r = await R.runSitting(common(fresh('nogo'), { go: '' })); return /go/i.test(r.refused ?? '') && !fs.existsSync(path.join(A8, 'cal-tmp-run', 'nogo', 'a8.records.front.json')); });
await c.run('--go recorded with its time in the run log', async () => {
    const d = fresh('golog');
    const r = await R.runSitting(common(d, { legs: ['front'] }));
    const log = fs.readFileSync(path.join(d, 'run.log'), 'utf8');
    return /GO "cal go string"/.test(log) && /launched/.test(log) ? 'GO line present' : false;
});

let full;
await c.run('dry sitting end to end: 432 front + 108 back records, 540 calls, no network', async () => {
    const d = fresh('full');
    const fetchLog = [];
    const calls = [];
    const r = await R.runSitting(common(d, { onCall: (m) => calls.push(m) }));
    full = { r, d, calls };
    const f = JSON.parse(fs.readFileSync(path.join(d, 'a8.records.front.json'), 'utf8'));
    const b = JSON.parse(fs.readFileSync(path.join(d, 'a8.records.back.json'), 'utf8'));
    const nf = Object.keys(f).length, nb = Object.keys(b).length;
    const holes = [...Object.values(f), ...Object.values(b)].filter((x) => x.transientError).length;
    return nf === 432 && nb === 108 && holes === 0 && r.calls.front === 432 && r.calls.back === 108 ? `front ${nf}, back ${nb}, holes ${holes}, attempts ${r.calls.front}/${r.calls.back}` : false;
});
const seedFront = (d) => fs.copyFileSync(path.join(full.d, 'a8.records.front.json'), path.join(d, 'a8.records.front.json'));
c.ok('ledger read 3 times: start, after the front leg, before the back leg', full.r.ledgerReads === 3, `reads ${full.r.ledgerReads}`);
{
    const f = JSON.parse(fs.readFileSync(path.join(full.d, 'a8.records.front.json'), 'utf8'));
    const recs = Object.values(f);
    const need = ['source', 'id', 'leg', 'arm', 'rep', 'model', 'thinking', 'ttft', 'words', 'thoughts', 'builderRun', 'filterSha12'];
    c.ok('every record carries source, entry, leg, arm, rep, model, thinking, TTFT, words, thoughts + builder run + filter sha', recs.every((x) => need.every((k) => k in x)));
    c.ok('one builder run id and one filter sha on all records', new Set(recs.map((x) => x.builderRun)).size === 1 && new Set(recs.map((x) => x.filterSha12)).size === 1);
    c.ok('front records are 3.5-lite HIGH', recs.every((x) => x.model === 'gemini-3.5-flash-lite' && x.thinking === 'HIGH' && x.leg === 'front'));
    c.ok('no record stores a raw stream or a prompt (spoken only)', recs.every((x) => !('raw' in x) && !('user' in x) && !('system' in x)));
    // permutation rotation by (entryIndex + rep) mod 6
    const ents = entriesFor('front');
    let rotOk = true;
    for (const [i, e] of ents.entries()) for (let rep = 1; rep <= 8; rep++) {
        const want = permFor(i, rep).join('');
        const got = ARMS.map((a) => f[`${e.entry}|${a}|r${rep}`]).sort((p, q) => p.position - q.position).map((x) => x.arm).join('');
        if (want !== got) rotOk = false;
    }
    c.ok('arm order of every (entry, rep) follows PERMS[(entryIndex + rep) mod 6]', rotOk);
    const orders = new Map();
    for (const [i] of ents.entries()) { const m = {}; for (let rep = 1; rep <= 8; rep++) { const k = permFor(i, rep).join(''); m[k] = (m[k] ?? 0) + 1; } orders.set(i, m); }
    c.ok('with 8 reps each entry sees 6 orders once... two orders twice', [...orders.values()].every((m) => Object.keys(m).length === 6 && Object.values(m).filter((v) => v === 2).length === 2));
    const firsts = { N: 0, B: 0, F: 0 };
    for (const [i] of ents.entries()) for (let rep = 1; rep <= 8; rep++) firsts[permFor(i, rep)[0]]++;
    c.ok('first position balanced across arms (144 groups, 48 each)', firsts.N === 48 && firsts.B === 48 && firsts.F === 48, JSON.stringify(firsts));
    c.out(`# permutation coverage (front): first position ${JSON.stringify(firsts)}; per-entry orders: ${[...new Set([...orders.values()].map((m) => Object.values(m).sort().join('')))].join('|')}`);
    const b = JSON.parse(fs.readFileSync(path.join(full.d, 'a8.records.back.json'), 'utf8'));
    c.ok('back records are 3.1-lite LOW, roster entries only (12 entries x 3 arms x 3 reps)', Object.values(b).every((x) => x.model === 'gemini-3.1-flash-lite' && x.thinking === 'LOW' && x.leg === 'back') && new Set(Object.values(b).map((x) => x.entry)).size === 12);
}
c.ok('equal pauses: the same pause after every call, none other (pauseMs=1500 fake clock)', await (async () => {
    const d = fresh('pause');
    const sleeps = [];
    seedFront(d);
    await R.runSitting(common(d, { pauseMs: 1500, sleepFn: async (ms) => { sleeps.push(ms); }, legs: ['back'] }));
    return sleeps.length === 108 && sleeps.every((x) => x === 1500);
})());

// ---- guard refusal reaches the runner and makes no call ----
await c.run('GUARD FAILED: quota (used35=1) -> refused before the first call', async () => {
    const d = fresh('g1'); let made = 0;
    const r = await R.runSitting(common(d, { ledgerFn: async () => led({ used35: 1 }), onCall: () => made++ }));
    return /^GUARD FAILED: quota/.test(r.refused ?? '') && made === 0 && !fs.existsSync(path.join(d, 'a8.records.front.json'));
});
await c.run('hard stop at 06:57:30Z: the runner makes no call, every slot is a hole, marker written', async () => {
    const d = fresh('hs'); let made = 0;
    const late = Date.parse('2026-12-02T06:57:30.000Z');
    const r = await R.runSitting(common(d, { nowFn: () => late, ledgerFn: async () => led(), onCall: () => made++ }));
    const f = JSON.parse(fs.readFileSync(path.join(d, 'a8.records.front.json'), 'utf8'));
    return made === 0 && r.stopped === true && Object.keys(f).length === 432 && Object.values(f).every((x) => /hard stop/.test(x.transientError)) && fs.existsSync(path.join(d, 'STOPPED-sitting.txt')) ? 'made 0, 432 holes' : false;
});

// ---- 429 ----
await c.run('stubbed 429 on 3.5-lite at call 100: the rest of the front leg are holes, no further 3.5-lite call, back leg still runs', async () => {
    const d = fresh('r429'); const per = { 'gemini-3.5-flash-lite': 0, 'gemini-3.1-flash-lite': 0 }; let at429 = null;
    const r = await R.runSitting(common(d, { onCall: (m) => { per[m]++; if (m === 'gemini-3.5-flash-lite' && per[m] === 100) at429 = per[m]; }, stub: { status429: { model: 'gemini-3.5-flash-lite', fromCall: 100 } } }));
    const f = JSON.parse(fs.readFileSync(path.join(d, 'a8.records.front.json'), 'utf8'));
    const b = JSON.parse(fs.readFileSync(path.join(d, 'a8.records.back.json'), 'utf8'));
    const holes = Object.values(f).filter((x) => x.transientError);
    return per['gemini-3.5-flash-lite'] === 100 && holes.length === 432 - 99 && Object.keys(b).length === 108 && Object.values(b).every((x) => !x.transientError) && r.exhausted.includes('gemini-3.5-flash-lite') ? `3.5 calls ${per['gemini-3.5-flash-lite']}, holes ${holes.length}, back clean` : false;
});
await c.run('stubbed 429 on 3.1-lite from its first call: the whole back leg is holes', async () => {
    const d = fresh('r429b');
    const r = await R.runSitting(common(d, { stub: { status429: { model: 'gemini-3.1-flash-lite', fromCall: 1 } } }));
    const b = JSON.parse(fs.readFileSync(path.join(d, 'a8.records.back.json'), 'utf8'));
    return Object.keys(b).length === 108 && Object.values(b).every((x) => x.transientError) && r.exhausted.includes('gemini-3.1-flash-lite');
});

// ---- caps ----
await c.run('every attempt counts toward the cap: always-503 stops at exactly 480 attempts on 3.5-lite and 130 on 3.1-lite', async () => {
    const d = fresh('cap'); const per = { 'gemini-3.5-flash-lite': 0, 'gemini-3.1-flash-lite': 0 };
    const r = await R.runSitting(common(d, { onCall: (m) => { per[m]++; }, stub: { status503all: true } }));
    return per['gemini-3.5-flash-lite'] === 480 && per['gemini-3.1-flash-lite'] === 130 ? `attempts ${per['gemini-3.5-flash-lite']}/${per['gemini-3.1-flash-lite']}` : false;
});

// ---- same-day fill ----
await c.run('two incomplete triples in one (leg, rep) are re-called back to back (3 calls each), fresh tag', async () => {
    const d = fresh('fill'); let n35 = 0;
    // attempts 1-5 and 29-33 on 3.5-lite fail: the first slot of entry 0 rep 1 and of entry 1 rep 1 exhaust their 5 attempts
    const r = await R.runSitting(common(d, { onCall: (m) => { if (m === 'gemini-3.5-flash-lite') n35++; }, stub: { transientRuns: [[1, 5], [29, 33]] }, legs: ['front'] }));
    const f = JSON.parse(fs.readFileSync(path.join(d, 'a8.records.front.json'), 'utf8'));
    const holes = Object.values(f).filter((x) => x.transientError).length;
    const filled = Object.values(f).filter((x) => x.fill).length;
    return holes === 0 && filled >= 2 && r.fillCalls >= 6 ? `holes ${holes}, filled records ${filled}, fill calls ${r.fillCalls}` : false;
});
await c.run('after a 429 on the model the fill does not run (holes stay holes)', async () => {
    const d = fresh('fill429');
    const r = await R.runSitting(common(d, { stub: { status429: { model: 'gemini-3.5-flash-lite', fromCall: 40 } }, legs: ['front'] }));
    return r.fillCalls === 0;
});

// ---- mid-sitting re-reads and the back-leg start condition ----
await c.run('a rise on a mid re-read is printed and named, does not void; the back leg still runs', async () => {
    const d = fresh('rise'); const lines = []; let k = 0;
    const r = await R.runSitting(common(d, { log: (s) => lines.push(s), ledgerFn: async () => (++k === 2 ? led({ used35: 3 }) : led()) }));
    return lines.some((s) => /RISE/.test(s)) && r.refused === undefined && Object.keys(JSON.parse(fs.readFileSync(path.join(d, 'a8.records.back.json'), 'utf8'))).length === 108;
});
await c.run('back-leg start condition: re-read used31=371 -> the back leg does not start (INCOMPLETE), front is kept', async () => {
    const d = fresh('backcond'); let k = 0;
    const r = await R.runSitting(common(d, { ledgerFn: async () => (++k >= 2 ? led({ used31: 371 }) : led()) }));
    const backFile = path.join(d, 'a8.records.back.json');
    const nb = fs.existsSync(backFile) ? Object.keys(JSON.parse(fs.readFileSync(backFile, 'utf8'))).length : 0;
    return r.backNotStarted === true && /INCOMPLETE/.test(r.incomplete ?? '') && nb === 108 && Object.values(JSON.parse(fs.readFileSync(backFile, 'utf8'))).every((x) => /back leg/.test(x.transientError)) ? 'back 108 holes' : false;
});
await c.run('back-leg start condition at the edge: re-read used31=370 -> the back leg runs', async () => {
    const d = fresh('backedge'); let k = 0;
    const r = await R.runSitting(common(d, { ledgerFn: async () => (++k >= 2 ? led({ used31: 370 }) : led()) }));
    return r.backNotStarted !== true;
});

// ---- no network, no key in dry mode ----
await c.run('dry mode never reads a key and never calls the real fetch', async () => {
    const d = fresh('nonet'); const realFetch = globalThis.fetch; let hit = 0;
    globalThis.fetch = async () => { hit++; throw new Error('network is forbidden in dry mode'); };
    seedFront(d);
    try { await R.runSitting(common(d, { legs: ['back'], getKey: () => { throw new Error('key read'); } })); } finally { globalThis.fetch = realFetch; }
    return hit === 0;
});
await c.run('a second invocation with records present re-calls nothing (refuses) unless --crash-resume', async () => {
    const d = fresh('again');
    seedFront(d);
    await R.runSitting(common(d, { legs: ['back'] }));
    const r2 = await R.runSitting(common(d, { legs: ['back'] }));
    return /already exist/.test(r2.refused ?? '');
});

// ================= fix round 1 =================
const P = (x) => x.replace(/\\/g, '/');
const snap = path.join(A8, 'dist-snapshot');
const tampered = (n, file) => { const d = fresh(n); for (const f of ['verbalStreamFilter.js', 'earlierQuestion.js']) fs.copyFileSync(path.join(snap, f), path.join(d, f)); fs.appendFileSync(path.join(d, file), ' '); return d; };
// I1 persisted attempts
await c.run('I1 crash after 101 attempts then --crash-resume: attempts.json says 101 and the cap leaves exactly 480 - 101', async () => {
    const d = fresh('i1'); let n = 0;
    try { await R.runSitting(common(d, { legs: ['front'], onCall: () => { if (++n === 101) throw new Error('simulated crash'); } })); } catch { /* the crash */ }
    const persisted = JSON.parse(fs.readFileSync(path.join(d, 'attempts.json'), 'utf8'));
    let n2 = 0;
    await R.runSitting(common(d, { legs: ['front'], crashResume: true, onCall: () => { n2++; }, stub: { status503all: true } }));
    return persisted['gemini-3.5-flash-lite'] === 101 && n2 === 480 - 101 ? 'resumed attempts ' + n2 : false;
});
await c.run('I1 the back-leg condition uses the persisted 3.1 count (371 persisted -> 500 - 0 - 371 = 129 < 130: not started)', async () => {
    const d = fresh('i1b'); seedFront(d);
    fs.writeFileSync(path.join(d, 'attempts.json'), JSON.stringify({ 'gemini-3.5-flash-lite': 432, 'gemini-3.1-flash-lite': 371 }));
    const r = await R.runSitting(common(d, { legs: ['back'], crashResume: true }));
    return r.backNotStarted === true;
});
await c.run('I1 a fresh sitting starts its counts at 0 and writes attempts.json = 432 / 108', async () => {
    const a = JSON.parse(fs.readFileSync(path.join(full.d, 'attempts.json'), 'utf8'));
    return a['gemini-3.5-flash-lite'] === 432 && a['gemini-3.1-flash-lite'] === 108;
});
// I2 snapshot
await c.run('I2 dist-snapshot holds both files and their sha256 equal the pins in a8-common', async () => { const C = await import('./a8-common.mjs'); return fs.existsSync(path.join(snap, 'verbalStreamFilter.js')) && sha(fs.readFileSync(path.join(snap, 'verbalStreamFilter.js'))) === C.FILTER_SHA && sha(fs.readFileSync(path.join(snap, 'earlierQuestion.js'))) === C.EQ_DIST_SHA; });
await c.run('I2 the runner refuses a verbalStreamFilter.js whose sha differs from the pin', async () => { const r = await R.runSitting(common(fresh('i2a'), { snapshotDir: tampered('i2a-snap', 'verbalStreamFilter.js') })); return /snapshot|pin/i.test(r.refused ?? ''); });
await c.run('I2 the runner logs the snapshot files\' sha256 and mtime', async () => /dist snapshot: verbalStreamFilter\.js sha256 [0-9a-f]{64} mtime \S+/.test(fs.readFileSync(path.join(full.d, 'run.log'), 'utf8')));
// I4 documents
const DOCS = ['AMENDMENT-A8.md', 'A8-RECHECK.md', 'AMENDMENT-A8.rev1.md', 'A8-REV1-RECHECK.md', 'AMENDMENT-A8.rev2.md', 'A8-REV2-CHECK.md', 'AMENDMENT-A8.rev3.md', 'USER-RULING-A8.txt'];
await c.run('I4 the log has a DOCUMENT line (name + sha256) for each of the 8 A8 documents, all before the quota read', async () => {
    const lines = fs.readFileSync(path.join(full.d, 'run.log'), 'utf8').split('\n');
    const idx = DOCS.map((n) => lines.findIndex((l) => l.startsWith('A8 DOCUMENT ' + n + ' sha256 ') && /sha256 [0-9a-f]{64}$/.test(l)));
    const q = lines.findIndex((l) => l.startsWith('quota start read'));
    return idx.every((i) => i >= 0 && i < q) ? '8 documents hashed before the quota read' : false;
});
await c.run('I4 a missing document refuses the sitting before the quota read', async () => { const d = fresh('i4'); const docs = fresh('i4-docs'); for (const n of DOCS.slice(1)) fs.writeFileSync(path.join(docs, n), 'x'); let read = 0; const r = await R.runSitting(common(d, { docsDir: docs, ledgerFn: async () => { read++; return led(); } })); return /document/i.test(r.refused ?? '') && read === 0; });
// M3
await c.run('M3 the first non-429 4xx (HTTP 400 on 3.5-lite) stops the leg: one attempt, every slot a hole, back leg unaffected', async () => {
    const d = fresh('m3'); const per = { 'gemini-3.5-flash-lite': 0, 'gemini-3.1-flash-lite': 0 };
    await R.runSitting(common(d, { onCall: (m) => { per[m]++; }, stub: { status400: { model: 'gemini-3.5-flash-lite', fromCall: 1 } } }));
    const f = JSON.parse(fs.readFileSync(path.join(d, 'a8.records.front.json'), 'utf8')), b = JSON.parse(fs.readFileSync(path.join(d, 'a8.records.back.json'), 'utf8'));
    return per['gemini-3.5-flash-lite'] === 1 && Object.keys(f).length === 432 && Object.values(f).every((x) => x.transientError) && Object.values(b).every((x) => !x.transientError) ? 'attempts 1' : false;
});
// M4
// N1: a non-dry cal case must never be able to reach a key or the network, even when the clause under test is broken (the M4 mutant once did)
const boom = (what) => () => { throw new Error('CAL MUST NOT ' + what); };
await c.run('M4 a non-dry run without --go-at is refused (getKey and fetchImpl THROW: a broken clause cannot reach a key or the network)', async () => { const r = await R.runSitting({ go: 'x', dry: false, outDir: fresh('m4'), log: () => {}, extraRequests: 0, ledgerFn: async () => led(), getKey: boom('READ A KEY'), fetchImpl: boom('CALL FETCH') }); return /go-at/.test(r.refused ?? ''); });
await c.run('N1 the no-network preload is active in this process: A8_CAL=1, fetch throws NETWORK BLOCKED IN CAL, A8_ENV_FILE does not exist', async () => { const msg = await (await import('./cal-mut/nonet.mjs')).probeBlocked(); return process.env.A8_CAL === '1' && /NETWORK BLOCKED IN CAL/.test(msg) && !fs.existsSync(process.env.A8_ENV_FILE ?? '') && !!process.env.A8_ENV_FILE; });
await c.run('N1c a real (non-dry) sitting inside a calibration process (A8_CAL=1) refuses the real key read before anything is called', async () => { const r = await R.runSitting({ go: 'x', goAt: 'cal', dry: false, outDir: fresh('n1c'), log: () => {}, extraRequests: 0, ledgerFn: async () => led() }); return /A8_CAL/.test(r.refused ?? ''); });
await c.run('N1c an injected getKey is still honoured under A8_CAL (stubbed cal sittings stay possible)', async () => { const r = await R.runSitting({ go: 'x', goAt: 'cal', dry: false, legs: ['front'], outDir: fresh('n1c2'), log: () => {}, pauseMs: 0, extraRequests: 0, ledgerFn: async () => led(), nowFn: () => T0, sleepFn: async () => {}, getKey: () => 'STUB-NOT-A-KEY', fetchImpl: R.makeStubFetch({}) }); return !r.refused && r.calls.front === 432; });
await c.run('M4 a dry run does not need --go-at', async () => { const r = await R.runSitting(common(fresh('m4b'), { legs: ['front'] })); return !r.refused; });
// M5
await c.run('M5 --leg back with no front store is refused; with an incomplete front store (431) is refused; with the complete one it runs', async () => {
    const a = await R.runSitting(common(fresh('m5a'), { legs: ['back'] }));
    const d = fresh('m5b'); const f = JSON.parse(fs.readFileSync(path.join(full.d, 'a8.records.front.json'), 'utf8')); delete f[Object.keys(f)[0]]; fs.writeFileSync(path.join(d, 'a8.records.front.json'), JSON.stringify(f));
    const b = await R.runSitting(common(d, { legs: ['back'] }));
    const e = fresh('m5c'); seedFront(e); const g = await R.runSitting(common(e, { legs: ['back'] }));
    return /front/.test(a.refused ?? '') && /front/.test(b.refused ?? '') && !g.refused;
});
// M8 full-path own files
c.ok('M8 an own file is matched by full path: a same-named file in another folder is foreign', (() => { const own = [P(A8) + '/run.log']; return !G(led({ files: ['SP/flight-eq/elsewhere/run.log'] }), own).ok && G(led({ files: ['SP/flight-eq/A8/run.log'] }), own).ok; })());

// ---- the REAL quota-ledger-today.mjs on stub trees (--main, --now exist for exactly this): the guard reads its true output ----
{
    const NOWISO = '2026-12-01T10:15:00.000Z';                    // a future quota day: no real file in the lab has a later mtime
    const mkTree = (name, lines) => { const d = path.join(tmp, 'ledger', name); fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'natively_debug.log'), lines.join('\n') + '\n'); return d; };
    const OLD = '2026-12-01T05:00:00.000Z [Main] an app line older than the reset';
    const FRONT35 = '2026-12-01T09:00:00.000Z [LLMHelper] verbal hedge: front=gemini-3.5-flash-lite back=gemini-3.1-flash-lite trigger=5000';
    const BACK = '2026-12-01T09:00:01.000Z [LLMHelper] verbal hedge: back started at 5000ms reason=trigger';
    const real = (tree, extra = 0) => R.checkQuotaStart(R.defaultLedgerFn(extra, ['--main', tree, '--now', NOWISO]), { ownFiles: [] });
    const clean = real(mkTree('clean', [OLD]));
    c.ok('REAL ledger on a clean stub tree: guard OK, used35=0 used31=0 extra=0 complete=yes', clean.ok && clean.ledger.used35 === 0 && clean.ledger.used31 === 0 && clean.ledger.complete === 'yes', clean.reasons.join(';'));
    const u1 = real(mkTree('u35', [OLD, FRONT35]));
    c.ok('REAL ledger, stub tree with one 3.5-lite request logged (used35=1): GUARD FAILED', !u1.ok && u1.ledger.used35 === 1 && /used35/.test(u1.reasons.join()));
    const ex = real(mkTree('extra', [OLD]), null);
    c.ok('REAL ledger run without --extra-requests (extra=unset): GUARD FAILED', !ex.ok && ex.ledger.extra === 'unset' && /extra/.test(ex.reasons.join()));
    const cm = real(mkTree('complete', ['2026-12-01T08:00:00.000Z [Main] first line is AFTER the reset']));
    c.ok('REAL ledger, a log whose oldest line is after the reset (start of day may be rotated away): complete=no -> GUARD FAILED', !cm.ok && cm.ledger.complete === 'no' && /complete/.test(cm.reasons.join()));
    const b371 = real(mkTree('u31_371', [OLD, ...Array.from({ length: 371 }, () => BACK)]));
    c.ok('REAL ledger, 371 back-leg requests (used31=371): GUARD FAILED', !b371.ok && b371.ledger.used31 === 371 && /used31/.test(b371.reasons.join()));
    const b370 = real(mkTree('u31_370', [OLD, ...Array.from({ length: 370 }, () => BACK)]));
    c.ok('REAL ledger, 370 back-leg requests (used31=370): OK (extra is not added twice)', b370.ok && b370.ledger.used31 === 370, b370.reasons.join(';'));
    c.ok('REAL ledger, extra=5 passed: used31 already includes it (clean tree -> used31=5), still OK on used31 but extra != 0 -> FAILED', (() => { const g = real(mkTree('extra5', [OLD]), 5); return !g.ok && g.ledger.used31 === 5 && /extra=5/.test(g.reasons.join()); })());
}
const r = c.done();
process.exit(r.fail ? 1 : 0);
