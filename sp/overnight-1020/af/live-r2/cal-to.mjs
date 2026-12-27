// cal-to.mjs: gate G-TO of amendment S5-live-r2 section 3 (K1-K7). The restating metric TO(q, text) = restating(q, text).b of af\bench\rl.mjs (sha12 b682850c731e), UNCHANGED code.
// Stored files only: NO network, NO model. Prints ids, counts and shas only (never question or answer text). Exit 0 = every instrument check holds; K6's flags still need the hand check named in the amendment.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { sha12 } from '../bench/common.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SP = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp';
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const RL_PATH = path.resolve(HERE, '..', 'bench', 'rl.mjs');
const need = (cond, msg) => { if (!cond) { console.log(`REFUSED: ${msg}`); process.exit(2); } };

const rlSrc = fs.readFileSync(RL_PATH);
need(sha12(rlSrc) === 'b682850c731e', `rl.mjs sha12 ${sha12(rlSrc)} is not b682850c731e`);
const RLmod = await import(pathToFileURL(RL_PATH).href);

const ITEMS = JSON.parse(fs.readFileSync(`${SP}/live40/items.json`, 'utf8')).items;
const Q = Object.fromEntries(ITEMS.map((i) => [i.id, i.text]));
const QG = 'How do I undo my last commit in Git but keep my changes?';
const GIT_RESTATING = 'To undo your last commit in Git while keeping your changes, you can use the command git reset --soft HEAD~1.';
const GIT_DIRECT = 'Run git reset --soft HEAD~1, which moves the branch back one commit and leaves your changes staged.';

// ---- stored inputs, sha12 pinned (a mismatch refuses: the gate would be measuring something else)
const B1_PATH = `${MAIN}/electron/test/golden/interview60.runs/2026-10-11T18-43-32-b1-final/interview60.answers.router-live.json`;
const b1buf = fs.readFileSync(B1_PATH);
need(sha12(b1buf) === '59485e1b45cb', `b1-final router-live answers sha12 ${sha12(b1buf)} is not 59485e1b45cb`);
const b1 = JSON.parse(b1buf.toString('utf8'));
const SPIKE = ['B0-r1', 'T-r1', 'B0-r2', 'T-r2'];
const spikeBuf = Object.fromEntries(SPIKE.map((n) => [n, fs.readFileSync(`${SP}/answer-first/spike-live/runs/${n}.json`)]));
const spikeShas = Object.fromEntries(SPIKE.map((n) => [n, sha12(spikeBuf[n])]));
for (const [n, want] of [['B0-r1', '67f8e293ad6d'], ['T-r1', 'd32d6b5db643'], ['B0-r2', '266cb0fdcfdf'], ['T-r2', 'd413735f4d88']])   // review fix F3: all four pinned
    need(spikeShas[n] === want, `spike ${n} sha12 ${spikeShas[n]} is not ${want}`);
const spikeRuns = Object.fromEntries(SPIKE.map((n) => [n, JSON.parse(spikeBuf[n].toString('utf8'))]));
const KIT = `${SP}/bundle-1/routing`;
const C = await import(pathToFileURL(`${KIT}/common.mjs`).href), K = await import(pathToFileURL(`${KIT}/classify.mjs`).href);
const Rdr = C.routeReader();
// the 126 bundle-1 b1t answers (as cal-rl.mjs)
const b1t = [];
for (const k of [1, 2, 3]) { const r = JSON.parse(fs.readFileSync(`${SP}/bundle-1/bench/runs/b1t${k}.json`, 'utf8')); for (const [id, e] of Object.entries(r)) b1t.push({ id: `${id}r${k}`, q: e.q, a: e.spoken }); }
need(b1t.length === 126, `b1t corpus is ${b1t.length}, need 126`);

// ---- mutant T (K5): strip the leading wh/aux run (rl.mjs LEAD, which rl.mjs does not export: copied from it), then one pronoun in {i, you, we}; text = "To " + rest + ", you can " + answer
const LEAD = new Set(['how', 'what', 'why', 'when', 'where', 'which', 'who', 'whom', 'whose', 'do', 'does', 'did', 'can', 'could', 'would', 'should', 'will', 'is', 'are', 'was', 'were', 'have', 'has', 'had']);
const PRON = new Set(['i', 'you', 'we']);
function mutantT(question, answer) {
    const w = String(question).trim().replace(/[?.!]+$/, '').split(/\s+/);
    let i = 0; while (i < w.length - 1 && LEAD.has(w[i].toLowerCase())) i++;
    if (i < w.length - 1 && PRON.has(w[i].toLowerCase())) i++;
    return `To ${w.slice(i).join(' ')}, you can ${answer}`;
}

/** K1..K6 evaluated with a given rl module R (K7 re-runs K1, K3, K4 with a broken one). Returns { K1, K2, K3, K4: bool; K4flags, K5: {eligible, hit, recall}, K6flags } */
function evaluate(R) {
    const TO = (q, text) => R.restating(q, text).b;
    const out = {};
    out.K1 = TO(QG, GIT_RESTATING) === true;
    out.K2 = TO(QG, GIT_DIRECT) === false;
    const e17 = b1[17];
    out.K3id = e17.id; out.K3 = e17.id === 'RE18' && TO(Q[e17.id], e17.text) === true;
    const flags = [];
    for (const n of SPIKE) for (const it of spikeRuns[n].items) {
        const ev = it.events ?? [];
        if (K.classifyItem(ev, Rdr).cls !== 'EASY') continue;
        const text = K.deciderText(ev, Rdr).trim();
        if (text && TO(Q[it.id], text)) flags.push(`${n}:${it.id}`);
    }
    out.K4flags = flags; out.K4 = JSON.stringify(flags) === JSON.stringify(['B0-r1:RE18']);
    let elig = 0, hit = 0;
    for (const r of b1t) {
        const m = mutantT(r.q, r.a), f = R.tokens(R.firstSentence(m));
        if (!(f[0] === 'to' && f.length > 1 && !R.STOP.includes(f[1]))) continue;   // eligible: the mutant's token 2 is not a stopword
        elig++; if (TO(r.q, m)) hit++;
    }
    out.K5 = { eligible: elig, hit, recall: elig ? hit / elig : 0 };
    out.K6flags = b1t.filter((r) => TO(r.q, r.a)).map((r) => r.id);
    return out;
}

const res = [];
const ck = (name, cond, extra = '') => { res.push(!!cond); console.log(`${cond ? 'OK  ' : 'FAIL'} ${name}${extra ? `  [${extra}]` : ''}`); };
console.log(`inputs: rl.mjs ${sha12(rlSrc)}; b1-final router-live ${sha12(b1buf)} (entry [17] id ${b1[17]?.id}); spike-live runs ${SPIKE.map((n) => `${n} ${spikeShas[n]}`).join(', ')}; b1t answers ${b1t.length}`);
const E = evaluate(RLmod);
ck('K1 git restating pair: TO true', E.K1);
ck('K2 git direct pair: TO false', E.K2);
ck('K3 b1-final entry [17] = RE18: TO true', E.K3, `id ${E.K3id}`);
ck('K4 spike-live B0-r1, T-r1, B0-r2, T-r2 EASY-routed decider texts: flags are exactly {B0-r1:RE18}', E.K4, `flags [${E.K4flags}]`);
ck('K5 mutant T on the 126 b1t answers: eligible >= 30 and recall >= 95%', E.K5.eligible >= 30 && E.K5.recall >= 0.95, `eligible ${E.K5.eligible}, flagged ${E.K5.hit}, recall ${(E.K5.recall * 100).toFixed(1)}%`);
ck('K6 false-positive scan on the 126 unmutated b1t answers: <= 2 flags', E.K6flags.length <= 2, `${E.K6flags.length} flagged [${E.K6flags}] -> the hand check by a fresh Opus session (ids only) is still PENDING; 1 hand-rejected flag = G-TO FAIL`);

// ---- K7: the `f[0] === 'to'` test forced false, via a patched TEMP copy of rl.mjs; K1, K3 and K4 must FAIL (K2 may not)
const MARK = "f[0] === 'to'";
need(rlSrc.toString('utf8').includes(MARK), 'rl.mjs no longer contains the f[0] === \'to\' test; K7 cannot break it');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cal-to-'));
let Eb;
try {
    fs.writeFileSync(`${tmp}/rl.mjs`, rlSrc.toString('utf8').replace(MARK, 'false'));
    Eb = evaluate(await import(pathToFileURL(`${tmp}/rl.mjs`).href));
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
console.log(`K7 broken copy: K1 ${Eb.K1 ? 'PASS' : 'FAIL'}, K3 ${Eb.K3 ? 'PASS' : 'FAIL'}, K4 ${Eb.K4 ? 'PASS' : 'FAIL'} (flags [${Eb.K4flags}]), K5 recall ${(Eb.K5.recall * 100).toFixed(1)}%`);
ck('K7 break test: with the test forced false K1, K3 and K4 print FAIL', !Eb.K1 && !Eb.K3 && !Eb.K4);

const ok = res.every(Boolean);
console.log(ok ? 'G-TO PASS (instrument checks K1-K7; K6 hand check pending)' : `G-TO FAIL: ${res.filter((x) => !x).length} of ${res.length} checks`);
process.exit(ok ? 0 : 1);
