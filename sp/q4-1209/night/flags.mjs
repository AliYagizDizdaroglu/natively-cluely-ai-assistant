// q4-1209 night: llama-server arguments from a flags object (PREREG 0 / S1 / S2). R0 reproduces night-q2's LLAMA_ARGS exactly.
import fs from 'node:fs';
import path from 'node:path';
import { S1_CONFIGS, LLAMA_PORT, ARMS_G } from './config.mjs';

export function buildArgs({ gguf, flags, port = LLAMA_PORT }) {
  const f = flags, a = ['-m', gguf, '-ngl', String(f.ngl), '-c', String(f.c), '-fa', f.fa, '-b', String(f.b), '-ub', String(f.ub), '-np', String(f.np), '--cache-ram', String(f.cacheRam)];
  if (f.jinja) a.push('--jinja');
  if (f.lm) a.push('-lm', f.lm);
  a.push('--port', String(port));
  return a;
}

// G2 = F* with the table's -ub (1024); G3 = F* with -ub 512 (PREREG S2/S3)
export const flagsForArm = (arm, star) => ({ ...star, ub: ARMS_G[arm].ub });

// F* is decided ONCE and persisted (out/fstar.json); gates and S3 reuse it verbatim, a resume never re-decides it (review 6).
const starFile = (outDir) => path.join(outDir, 'fstar.json');
export function loadStar(outDir) { try { return JSON.parse(fs.readFileSync(starFile(outDir), 'utf8')); } catch { return null; } }
export function persistStar(outDir, { chosen, reason }) {
  const old = loadStar(outDir); if (old) return old;   // first decision wins
  if (!S1_CONFIGS[chosen]) throw new Error(`unknown S1 config "${chosen}" for F*`);
  const s = { chosen, flags: { ...S1_CONFIGS[chosen] }, reason, at: new Date().toISOString() };
  fs.mkdirSync(outDir, { recursive: true }); fs.writeFileSync(starFile(outDir), JSON.stringify(s, null, 1)); return s;
}
// persisted F* if any; else the decision of an existing s1.json; else R0 with the given reason (S1 never ran or failed twice)
export function starFromS1(outDir, { reason }) {
  const old = loadStar(outDir); if (old) return old;
  let s1 = null; try { s1 = JSON.parse(fs.readFileSync(path.join(outDir, 's1.json'), 'utf8')); } catch { /* none */ }
  return s1?.chosen ? persistStar(outDir, { chosen: s1.chosen, reason: 'S1 decision (s1.json)' }) : persistStar(outDir, { chosen: 'R0', reason });
}

// out/s1.json -> F*; no S1 result (S1 never ran or crashed) = R0 flags
export function flagsFromS1(s1) {
  if (!s1) return { ...S1_CONFIGS.R0 };
  if (!S1_CONFIGS[s1.chosen]) throw new Error(`unknown S1 config "${s1.chosen}" in s1.json`);
  return { ...S1_CONFIGS[s1.chosen] };
}
