// q4-1210 night: llama-server arguments from a flags object (PREREG 0). L0 = q4-1209 R0, L1 = L0 + -lm none; both verbatim q4-1209 flags.mjs buildArgs.
import { LLAMA_PORT } from './config.mjs';

export function buildArgs({ gguf, flags, port = LLAMA_PORT }) {
  const f = flags, a = ['-m', gguf, '-ngl', String(f.ngl), '-c', String(f.c), '-fa', f.fa, '-b', String(f.b), '-ub', String(f.ub), '-np', String(f.np), '--cache-ram', String(f.cacheRam)];
  if (f.jinja) a.push('--jinja');
  if (f.lm) a.push('-lm', f.lm);
  a.push('--port', String(port));
  return a;
}
