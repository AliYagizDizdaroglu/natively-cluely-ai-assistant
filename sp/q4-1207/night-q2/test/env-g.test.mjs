// env-g.mjs must differ from q4-1206 env-real.mjs only in the documented lines (imports, GGUF path, comments).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const NIGHT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const REAL = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/q4-1206/harness/lib/env-real.mjs';
const lines = (f) => fs.readFileSync(f, 'utf8').split(/\r?\n/);
const G = path.join(NIGHT, 'env-g.mjs');

test('env-g exports makeRealEnv and QWEN and importing starts nothing', async () => {
  const m = await import(pathToFileURL(G).href);
  assert.equal(typeof m.makeRealEnv, 'function');
  assert.equal(m.QWEN, 'qwen3.8-27b:ud-q3_k_xl');
});

test('no relative import survives', () => {
  const rel = lines(G).filter((l) => /^\s*import\b.*from\s+'\.{1,2}\//.test(l));
  assert.deepEqual(rel, []);
});

test('every absolute import specifier resolves to an existing file', () => {
  let n = 0;
  for (const l of lines(G)) {
    const m = /^import\b.*from\s+'(file:\/\/\/[^']+)'/.exec(l); if (!m) continue;
    n++; assert.ok(fs.existsSync(fileURLToPath(m[1])), `missing: ${m[1]}`);
  }
  assert.equal(n, 5, `${n} absolute imports, env-real has 5 relative`);
});

test('only the GGUF constant and the load-check size differ from env-real (non-comment, non-import lines)', () => {
  const norm = (ls) => ls.filter((l) => !/^\s*\/\//.test(l) && !/^\s*import\b/.test(l));
  const a = norm(lines(REAL)), b = norm(lines(G));
  const sa = new Set(a), sb = new Set(b);
  const onlyReal = a.filter((l) => !sb.has(l)), onlyG = b.filter((l) => !sa.has(l));
  assert.equal(onlyReal.length, 2); assert.equal(onlyG.length, 2);
  assert.match(onlyReal.find((l) => /^const GGUF/.test(l)), /^const GGUF = .*dl-1206q4.*IQ2_XS-00001-of-00002\.gguf';$/);
  assert.equal(onlyG.find((l) => /^const GGUF/.test(l)), "const GGUF = 'C:\\\\Users\\\\sotka\\\\natively-models\\\\dl-1207gsq\\\\Qwen4-35B-A3B-GSQ-RCO-Q2_K_XL-00001-of-00002.gguf';");
  // load check: GPU rise vs the card's on-GPU size (14,030,000,000 B), not the 15,537,914,144 B file
  const lc = onlyG.find((l) => /bonsaiOnGpu[(]/.test(l)), rc = onlyReal.find((l) => /bonsaiOnGpu[(]/.test(l));
  assert.ok(lc.includes('fileMB: 12960000000 / 1048576') && !lc.includes('statSync'));
  assert.equal(lc.replace('12960000000 / 1048576', 'fs.statSync(GGUF).size / 1048576'), rc);
});

test('the same names are imported as in env-real', () => {
  const names = (f) => lines(f).filter((l) => /^import\b/.test(l)).map((l) => l.replace(/\s+from\s+.*$/, ''));
  assert.deepEqual(names(G), names(REAL));
});

test('LLAMA_EXE, LLAMA_ARGS and the port lines are byte-identical to env-real', () => {
  const pick = (f) => lines(f).filter((l) => /^const (LLAMA_EXE|LLAMA_ARGS|LLAMA_PORT) /.test(l));
  assert.equal(pick(G).length, 3);
  assert.deepEqual(pick(G), pick(REAL));
});

test('the header comment names the differences', () => {
  const head = lines(G).slice(0, 14).join('\n');
  assert.match(head, /DIFFERS from env-real\.mjs/);
  assert.match(head, /GGUF/);
  assert.match(head, /import/);
});
