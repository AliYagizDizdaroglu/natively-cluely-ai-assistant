// Compares the NEW pairAnswers answers (worktree judge.mjs) for every id with the hand-corrected pairs file of the 11-19 run, by sha8.
// Prints the corrected file's shape (keys only) and per-id match. Never prints texts.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const WT = process.argv[2] ?? `${MAIN}/.claude/worktrees/agent-a7244e9818907755d`;
const { pairAnswers, keepClaimed } = await import(pathToFileURL(`${WT}/electron/test/golden/interview60.judge.mjs`).href);
const dir = `${MAIN}/electron/test/golden/interview60.runs/2026-11-19T13-08-08-b1-final`;
const sha = (t) => (t == null ? 'null' : crypto.createHash('sha256').update(t).digest('hex').slice(0, 8));
const raw0 = JSON.parse(fs.readFileSync(`${dir}/interview60.judge.pairs.inapp-corrected.json`, 'utf8')); const raw = raw0.items ?? raw0;
console.log('corrected file: type', Array.isArray(raw) ? `array[${raw.length}]` : `object keys=${Object.keys(raw).slice(0, 8).join(',')}`);
const first = Array.isArray(raw) ? raw[0] : Object.values(raw)[0];
console.log('first entry keys:', first && typeof first === 'object' ? Object.keys(first).join(',') : typeof first);
const corr = Array.isArray(raw) ? Object.fromEntries(raw.map((p) => [p.id, p.answer])) : Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, typeof v === 'string' ? v : v?.answer]));
const dbg = fs.readFileSync(`${dir}/natively_debug.log`, 'utf8');
const tl = JSON.parse(fs.readFileSync(`${dir}/interview60.timeline.json`, 'utf8'));
const pairs = keepClaimed(pairAnswers(dbg, tl), () => {});
let same = 0, diff = [];
for (const p of pairs) { if (sha(p.answer) === sha(corr[p.id])) same++; else diff.push(`${p.id}: new ${sha(p.answer)} corrected ${sha(corr[p.id])}`); }
console.log(`claimed pairs ${pairs.length}; corrected ids ${Object.keys(corr).length}; equal ${same}; different ${diff.length}`);
for (const d of diff) console.log('  ', d);
for (const id of ['RH20', 'RE19']) console.log(id, 'new', sha(pairs.find((p) => p.id === id)?.answer), 'corrected', sha(corr[id]));
