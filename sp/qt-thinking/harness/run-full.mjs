// node run-full.mjs [--out <dir>] [--replacement <prompts.json> <sha256>]   The full run (PREREG section 7), resumable: start it again with the same --out and it continues from ledger.jsonl.
// Reads <out>/probe/PROBE-RESULT.json "decisions" (written by run-probe.mjs). NOT run by the builder.
import fs from 'node:fs';
import path from 'node:path';
import { OUT_DIR } from './config.mjs';
import { runFull } from './run.mjs';
import { wire, replacementArg } from './wire.mjs';

const i = process.argv.indexOf('--out'), outDir = i > 0 ? process.argv[i + 1] : OUT_DIR;
const pr = JSON.parse(fs.readFileSync(path.join(outDir, 'probe', 'PROBE-RESULT.json'), 'utf8'));
if (pr.status === 'STOP') throw new Error('REFUSED: PROBE-RESULT says STOP; nothing in section 6 runs');
const decisions = pr.decisions;   // includes penalties {OFF, LOW} and commitR (S1: the per-block G2 uses it)
const w = await wire({ outDir, replacement: replacementArg(process.argv), R: decisions.commitR ?? null });
fs.writeFileSync(path.join(w.outDir, 'decisions.json'), JSON.stringify(decisions));
try {
  const sum = await runFull({ client: w.client, env: w.env, chain: w.chain, prompts: w.prompts, decisions, outDir: w.outDir, sleep: w.sleep, gates: w.gates, frozen: w.frozen, loadServer: w.loadServer, reloadServer: w.reloadServer, log: w.log });
  console.log(JSON.stringify({ stoppedAt: sum.stoppedAt, voided: sum.voided.length, inconclusive: sum.inconclusive }));
} finally { await w.stopServer(); }
