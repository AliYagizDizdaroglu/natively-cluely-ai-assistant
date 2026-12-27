// Replay: OLD vs NEW stripSpokenNotation over every unique "raw" in answers*.json under MAIN's golden dir.
// OLD = 801442d9^ (the parent of the commit that landed the 2026-09-30 notation fix), NEW = the wt-d3 tree.
// Prose only (cue block and offers block removed first). Prints counts and changed-span lengths, never answer text.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const WT = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-d3';
const GOLDEN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden';
const req = createRequire(WT + '/package.json');
const esbuild = req('esbuild');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'd2notation-'));

async function load(name, src) {
  const out = esbuild.transformSync(src, { loader: 'ts', format: 'esm', target: 'node20' }).code;
  const f = path.join(tmp, name + '.mjs');
  fs.writeFileSync(f, out);
  return import(pathToFileURL(f).href);
}
const oldSrc = execFileSync('git', ['-C', WT, 'show', '801442d9^:electron/llm/verbalStreamFilter.ts'], { encoding: 'utf8', maxBuffer: 1 << 26 });
const newSrc = fs.readFileSync(WT + '/electron/llm/verbalStreamFilter.ts', 'utf8');
const O = await load('old', oldSrc), N = await load('new', newSrc);

const raws = new Set();
function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (e.name === 'node_modules') continue;
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else if (/answers.*\.json$/.test(e.name)) {
      let txt; try { txt = fs.readFileSync(p, 'utf8'); } catch { continue; }
      const rec = (v) => {
        if (Array.isArray(v)) v.forEach(rec);
        else if (v && typeof v === 'object') {
          for (const [k, x] of Object.entries(v)) {
            if (k === 'raw' && typeof x === 'string') raws.add(x);
            else rec(x);
          }
        }
      };
      try { rec(JSON.parse(txt)); } catch { console.log('unparsable:', p); }
    }
  }
}
walk(GOLDEN);

const run = async (M, text, size) => {
  async function* src() { for (let i = 0; i < text.length; i += size) yield text.slice(i, i + size); }
  let out = ''; for await (const c of M.stripSpokenNotation(src())) out += c; return out;
};
// length of the differing middle (after trimming the common prefix and suffix), as a span measure
const span = (a, b) => {
  let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++;
  let j = 0; while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  return Math.max(a.length - i - j, b.length - i - j);
};
const SIZES = [1, 2, 3, 7, 1 << 20];
let prose = 0, changed = 0, nonPunct = 0;
const spans = [];
const perSize = Object.fromEntries(SIZES.map((s) => [s, 0]));
let newChunkDependent = 0, oldChunkDependent = 0;
for (const raw of raws) {
  const p = N.extractSuggestions(N.extractCues(raw).prose).answer;
  if (!p.trim()) continue;
  prose++;
  const oldOuts = [], newOuts = [];
  for (const s of SIZES) { oldOuts.push(await run(O, p, s)); newOuts.push(await run(N, p, s)); }
  if (new Set(oldOuts).size > 1) oldChunkDependent++;
  if (new Set(newOuts).size > 1) newChunkDependent++;
  let any = false;
  SIZES.forEach((s, i) => { if (oldOuts[i] !== newOuts[i]) { perSize[s]++; any = true; spans.push(span(oldOuts[i], newOuts[i])); } });
  if (any) changed++;
}
console.log(`unique raws: ${raws.size}; with prose: ${prose}`);
console.log(`prose replies with OLD != NEW at any chunk size (1,2,3,7,whole): ${changed}`);
console.log('changed per chunk size:', JSON.stringify(perSize));
console.log(`chunk-dependent replies: old ${oldChunkDependent}, new ${newChunkDependent}`);
console.log('changed span lengths (chars):', JSON.stringify(spans.sort((a, b) => a - b)));
fs.rmSync(tmp, { recursive: true, force: true });
