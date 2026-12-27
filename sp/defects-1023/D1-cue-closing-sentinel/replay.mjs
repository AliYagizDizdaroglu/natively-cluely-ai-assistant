// Replay: OLD (ea9cfa60) vs NEW extractCues over every unique "raw" in answers*.json under MAIN's golden dir.
// Prints counts and file names only, never answer text.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const WT = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-d2';
const GOLDEN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden';
const req = createRequire(WT + '/package.json');
const esbuild = req('esbuild');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'd1replay-'));

async function load(name, src) {
  const out = esbuild.transformSync(src, { loader: 'ts', format: 'esm', target: 'node20' }).code;
  const f = path.join(tmp, name + '.mjs');
  fs.writeFileSync(f, out);
  return import(pathToFileURL(f).href);
}
const oldSrc = execFileSync('git', ['-C', WT, 'show', 'ea9cfa60:electron/llm/verbalStreamFilter.ts'], { encoding: 'utf8', maxBuffer: 1 << 26 });
const newSrc = fs.readFileSync(WT + '/electron/llm/verbalStreamFilter.ts', 'utf8');
const O = await load('old', oldSrc), N = await load('new', newSrc);

const raws = new Map(); // raw -> first file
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
            if (k === 'raw' && typeof x === 'string') { if (!raws.has(x)) raws.set(x, p); }
            else rec(x);
          }
        }
      };
      try { rec(JSON.parse(txt)); } catch { console.log('unparsable:', p); }
    }
  }
}
walk(GOLDEN);

let changed = 0, onlySentinel = 0, cuesEqual = 0, streamMismatch = 0;
const files = new Map();
// true only if every line removed from the OLD prose is a sentinel line AND lies in the cue-block
// region: before the first prose line of the OLD output (the first non-empty, non-sentinel line).
const sentinelLinesRemoved = (a, b) => {
  const al = a.split('\n'), bl = b.split('\n');
  const firstProse = al.findIndex((l) => l.trim() !== '' && l.trim() !== '__CUES__');
  const region = firstProse === -1 ? al.length : firstProse;
  let j = 0;
  for (let i = 0; i < al.length; i++) {
    if (j < bl.length && al[i] === bl[j]) { j++; continue; }
    if (al[i].trim() !== '__CUES__' || i >= region) return false;
  }
  return j === bl.length;
};
const streamOf = async (M, raw) => {
  const chunks = []; for (let i = 0; i < raw.length; i += 3) chunks.push(raw.slice(i, i + 3));
  let out = '', cues = null;
  for await (const p of M.stripCueBlock((async function* () { for (const c of chunks) yield c; })(), (x) => { cues = x; })) out += p;
  return { out, cues };
};
let oldStreamDiff = 0, oldStreamEqualsOldExtract = 0;
for (const [raw, file] of raws) {
  const o = O.extractCues(raw), n = N.extractCues(raw);
  if (o.prose !== n.prose || JSON.stringify(o.cues) !== JSON.stringify(n.cues)) {
    changed++;
    const only = sentinelLinesRemoved(o.prose, n.prose);
    const ce = JSON.stringify(o.cues) === JSON.stringify(n.cues);
    if (only) onlySentinel++;
    if (ce) cuesEqual++;
    const k = path.relative(GOLDEN, file);
    files.set(k, (files.get(k) || 0) + 1);
    const os_ = await streamOf(O, raw), ns_ = await streamOf(N, raw);
    const same = os_.out === ns_.out && JSON.stringify(os_.cues) === JSON.stringify(ns_.cues);
    if (!same) oldStreamDiff++;
    if (os_.out === o.prose) oldStreamEqualsOldExtract++;
    console.log(`changed: file=${k} onlySentinelRemovedFromProse(in cue region)=${only} cuesEqual=${ce} oldStreamEqualsNewStream=${same}`);
  }
  // streaming equals extractCues on the new code (chunk size 3)
  const chunks = []; for (let i = 0; i < raw.length; i += 3) chunks.push(raw.slice(i, i + 3));
  let out = ''; let cues = null;
  for await (const p of N.stripCueBlock((async function* () { for (const c of chunks) yield c; })(), (x) => { cues = x; })) out += p;
  if (out !== n.prose || JSON.stringify(cues) !== JSON.stringify(n.cues)) streamMismatch++;
}
console.log(`total unique raws: ${raws.size}`);
console.log(`changed: ${changed}; only-sentinel-removed: ${onlySentinel}; cues equal old/new: ${cuesEqual}; new stream!=extract (chunk 3): ${streamMismatch}`);
console.log(`changed raws: old stream (chunk 3) != new stream: ${oldStreamDiff} of ${changed}; old stream == old extract prose: ${oldStreamEqualsOldExtract} of ${changed}`);
console.log('changed by file:', JSON.stringify([...files]));
fs.rmSync(tmp, { recursive: true, force: true });
