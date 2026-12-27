// node run-probe.mjs [--out <dir>] [--replacement <prompts.json> <sha256>]   Phase 0 (PREREG section 5). Starts llama-server on 8091 and writes PROBE-RESULT.json/.md. NOT run by the builder.
import path from 'node:path';
import { runProbe } from './probe.mjs';
import { wire, replacementArg } from './wire.mjs';

const i = process.argv.indexOf('--out'), w = await wire({ ...(i > 0 ? { outDir: process.argv[i + 1] } : {}), replacement: replacementArg(process.argv) });
try {
  const R = await runProbe({ client: w.client, env: w.env, chain: w.chain, prompts: w.prompts, sleep: w.sleep, outDir: path.join(w.outDir, 'probe'), log: w.log, loadServer: w.loadServer, preflight: w.gates.start, frozen: w.frozen });
  console.log(`probe ${R.status}; stops: ${R.decisions.stops.join('; ') || 'none'}; kept arms: ${R.decisions.keptArms.join(',')}`);
} finally { await w.stopServer(); }
