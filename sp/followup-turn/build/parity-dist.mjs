// Build gate c1 (PREREGISTER §9): the BUILT dist module reproduces the replay reference on the 126 parity
// entries and on the reference's own invented CASES; and (review I5) the built interviewerLinesBefore
// reproduces the replay's prompt lines on the three hours' captured prompts. Prints keys, cues, lengths
// and hashes only. A missing fixture, reference or prompts file is a FAIL (exit 1), never a skip.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
const MAIN = 'C:\\Users\\sotka\\OneDrive\\Masaüstü\\natively-cluely-ai-assistant';
const RUNS = path.join(MAIN, 'electron', 'test', 'golden', 'interview60.runs');
const F = path.dirname(path.dirname(fileURLToPath(import.meta.url)));   // this file lives in F\build\ (L, not Temp)
const BREAK = process.env.EQ_DIST_BREAK === '1';                          // rule 8: corrupts every newest ledger text AND drops one prompt line; the run must then FAIL
const HOURS = { s50m: '2026-09-22T08-22-50-s50m', s50l: '2026-09-21T08-22-34-s50l', s50k: '2026-09-20T11-22-43-s50k' };
const needed = [path.join(F, 'earlierQuestion.ref.mjs'), path.join(F, 'earlierQuestion.ref.test.mjs'),
    ...Object.keys(HOURS).map((h) => path.join(F, 'R', `turn-parity-${h}.json`)),
    ...Object.values(HOURS).map((r) => path.join(RUNS, r, 'interview60.prompts.json'))];
const missing = needed.filter((p) => !fs.existsSync(p));
if (missing.length) { console.log(`PARITY DIST: FAIL — missing ${missing.map((p) => path.basename(p)).join(', ')}`); process.exit(1); }
const require = createRequire(path.join(MAIN, 'package.json'));
const dist = require(path.join(MAIN, 'dist-electron/electron/llm/earlierQuestion.js'));
const distGate = require(path.join(MAIN, 'dist-electron/electron/llm/earlierQuestionGate.js'));
const ref = await import(pathToFileURL(path.join(F, 'earlierQuestion.ref.mjs')).href);
process.env.EQ_QUIET = '1';
const { CASES } = await import(pathToFileURL(path.join(F, 'earlierQuestion.ref.test.mjs')).href);   // prints its one summary line
if (process.exitCode) { console.log('PARITY DIST: FAIL — the reference\'s own tests do not pass (m7: asserted in code, not by eye)'); process.exit(1); }
const sha = (s) => createHash('sha256').update(s).digest('hex');
const h12 = (a) => sha(JSON.stringify(a)).slice(0, 12);
const BEFORE_MARKER = 'INTERVIEWER JUST SAID:\n', AFTER_MARKERS = ['\n\nTHE LIVE LISTENER', '\n\nYOUR RESPONSE'];
const transcriptBlock = (user) => { const mi = user.indexOf(BEFORE_MARKER); const rest = user.slice(mi + BEFORE_MARKER.length); const hits = AFTER_MARKERS.map((m) => rest.indexOf(m)).filter((i) => i >= 0); if (mi < 0 || !hits.length) throw new Error('no marker'); return rest.slice(0, Math.min(...hits)); };
let bad = 0, n = 0, withBlock = 0, lines = 0;
for (const [hour, run] of Object.entries(HOURS)) {
    const fx = JSON.parse(fs.readFileSync(path.join(F, 'R', `turn-parity-${hour}.json`), 'utf8'));
    const prompts = JSON.parse(fs.readFileSync(path.join(RUNS, run, 'interview60.prompts.json'), 'utf8'));
    for (const [key, e] of Object.entries(fx)) {
        n++;
        const ledger = BREAK && e.ledger.length ? [...e.ledger.slice(0, -1), { ...e.ledger[e.ledger.length - 1], text: `${e.ledger[e.ledger.length - 1].text} extra` }] : e.ledger;
        const a = dist.buildEarlierQuestion({ question: e.question, turnId: e.turnId, supersede: e.supersede, ledger, promptLines: e.promptLines });
        const r = ref.buildEarlierQuestion({ question: e.question, turnId: e.turnId, supersede: e.supersede, ledger: e.ledger, promptLines: e.promptLines });
        if (a.block) withBlock++;
        if (a.block !== r.block || a.cue !== r.cue || a.why !== r.why || a.block !== e.expectedBlock || sha(a.block) !== e.expectedSha256) { bad++; console.log(`MISMATCH ${key}: dist cue=${a.cue} why=${a.why} chars=${a.block.length} sha=${sha(a.block).slice(0, 12)} ref cue=${r.cue} why=${r.why} chars=${r.block.length} expected ${e.expectedSha}`); }
        if (distGate.gate(e.question).cue !== ref.gate(e.question).cue) { bad++; console.log(`GATE MISMATCH ${key}`); }
        if (/^D\d$/.test(e.id)) continue;                                  // the D-cases' prompts are rebuilt by the replay, not captured
        const user = prompts[e.id]?.user;
        if (!user) { bad++; console.log(`LINES MISMATCH ${key}: no captured prompt`); continue; }
        lines++;
        const mine = dist.interviewerLinesBefore(transcriptBlock(user)).slice(0, BREAK ? -1 : undefined);
        if (JSON.stringify(mine) !== JSON.stringify(e.promptLines)) { bad++; console.log(`LINES MISMATCH ${key}: ${mine.length}/${e.promptLines.length} sha ${h12(mine)}/${h12(e.promptLines)}`); }
    }
}
for (const c of CASES) {
    const a = dist.buildEarlierQuestion(c.input), r = ref.buildEarlierQuestion(c.input);
    if (a.block !== r.block || a.cue !== r.cue || a.why !== r.why) { bad++; console.log(`CASE MISMATCH ${c.row}`); }
    if (c.ledgerWrite) { const w = c.ledgerWrite; if (JSON.stringify(dist.recordAsked(w.before, { text: w.text, turnId: w.turnId, seq: w.seq })) !== JSON.stringify(ref.recordAsked(w.before, { text: w.text, turnId: w.turnId, seq: w.seq }))) { bad++; console.log(`LEDGER MISMATCH ${c.row}`); } }
}
if (dist.LABEL !== ref.LABEL || dist.LEDGER_DEPTH !== ref.LEDGER_DEPTH || dist.clip('x'.repeat(451)) !== ref.clip('x'.repeat(451))) { bad++; console.log('CONSTANT MISMATCH'); }
console.log(`PARITY DIST: ${n} fixture entries (${withBlock} with a block) + ${CASES.length} invented cases + ${lines} captured prompt-line rows; mismatches ${bad}`);
process.exit(bad ? 1 : 0);
