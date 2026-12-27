// Qwen-local in-app timing per run (numbers only): first token total (from answer start) and the leg's own time,
// plus the winning first-token time per answer source from the hedge lines. Usage: node qwen-timing.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// derived from this file's location (a typed non-ASCII literal did not match the disk path)
const BASE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../natively-cluely-ai-assistant').replace(/\\/g, '/');
const W = `${BASE}/.claude/worktrees/whole-turn/.claude`, R = 'electron/test/golden/interview60.runs';
const runs = [];
for (const root of [BASE, `${W}/wt-guard`, `${W}/wt-llama`, `${W}/wt-integrate`]) {
  const d = `${root}/${R}`; if (!fs.existsSync(d)) continue;
  for (const n of fs.readdirSync(d)) if (/^2026-12-/.test(n)) { const f = ['natively_debug.log', 'natively_debug.log.1'].map((x) => `${d}/${n}/${x}`).filter((x) => fs.existsSync(x)); if (f.length) runs.push({ n, f }); }
}
const pct = (a, p) => { if (!a.length) return '-'; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)]; };
const q = (a) => (a.length ? `n=${a.length} p50 ${pct(a, 0.5)} p90 ${pct(a, 0.9)} max ${Math.max(...a)}` : 'n=0');
for (const r of runs.sort((a, b) => a.n.localeCompare(b.n))) {
  const txt = r.f.map((x) => fs.readFileSync(x, 'utf8')).join('\n');
  const tot = [], leg = [], won = {}, prompt = [], evalT = [];
  for (const m of txt.matchAll(/qwen leg: first token at (\d+) ?ms \(leg (\d+) ?ms\)/g)) { tot.push(+m[1]); leg.push(+m[2]); }
  for (const m of txt.matchAll(/verbal hedge: won by (\S+) at (\d+) ?ms/g)) (won[m[1]] ??= []).push(+m[2]);
  for (const m of txt.matchAll(/qwen leg: done promptTok=(\d+) promptMs=(\d+) evalTok=(\d+) evalMs=(\d+)/g)) { prompt.push(+m[2]); evalT.push(Math.round((+m[3]) / (+m[4]) * 1000)); }
  if (!tot.length && !Object.keys(won).length) continue;
  console.log(r.n);
  console.log(`  qwen first token from answer start: ${q(tot)}`);
  console.log(`  qwen leg alone (its own request):   ${q(leg)}`);
  console.log(`  qwen prompt processing ms: ${q(prompt)}   gen tok/s p50 ${pct(evalT, 0.5)}`);
  for (const [k, v] of Object.entries(won)) console.log(`  hedge won by ${k}: ${q(v)}`);
}
