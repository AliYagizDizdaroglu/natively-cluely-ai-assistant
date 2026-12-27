// Read-only gate report: the machine gates against the REAL machine, once. Takes READERS only (no kill, unload, start or restore is accepted, so none can run).
// Output = gate labels, pass/fail, counts and the NAMES of foreign watched processes; never command lines, paths or gate detail text.
import { commitGate, foreignWork } from './serverctl.mjs';
import { classifyLlamaLeftovers } from './gates.mjs';

const WATCHED = /^(node|tsc|vitest|esbuild|claude)(\.exe)?$/i;
const label = (t) => String(t ?? '').split(' - ')[0].trim();   // "WoW not running - detail" -> "WoW not running"

export async function dryGates({ machineGate, snapshot, sleep, counters, listeners, pidFile, ours = () => [] }) {
  const lines = []; let ok = true, lastA = null; const row = (name, pass, extra = '') => { lines.push(`${name}: ${pass ? 'PASS' : 'FAIL'}${extra ? ` (${extra})` : ''}`); if (!pass) ok = false; };   // lastA: the first process snapshot is reused as the foreign-work baseline
  try {
    const g = await machineGate(); row('machine-gate', g.ok, g.ok ? '' : `codes ${[...g.failing].sort((x, y) => x - y).join(', ')}`);
    for (const r of g.rows ?? []) if (r.verdict === 'FAIL') lines.push(`  ${r.code} ${label(r.text)}`);
  } catch { row('machine-gate', false, 'unreadable'); }
  try {
    const a = await snapshot(); if (!a) throw new Error('unreadable'); lastA = a;
    const nWatched = a.filter((p) => WATCHED.test(String(p.name ?? ''))).length, ls = await listeners(); if (!ls) throw new Error('unreadable');
    const lo = classifyLlamaLeftovers({ procs: a.map((p) => ({ name: p.name, pid: p.pid, path: p.path })), listeners: ls, pidFile: pidFile() });
    lines.push(`processes: ${a.length} total, ${nWatched} node/tsc/vitest/esbuild/claude, ${ls.length} listeners`);
    row('llama-leftovers', lo.action !== 'wait', lo.action === 'wait' ? `${(lo.foreign ?? []).length} foreign` : lo.action);
  } catch { row('llama-leftovers', false, 'unreadable'); }
  try {
    let base = lastA; const f = await foreignWork({ snapshot: async () => { if (base) { const b = base; base = null; return b; } return snapshot(); }, sleep, ours });
    if (f.ok) row('foreign-work', true, '10 s window'); else { const names = [...new Set([...String(f.why).matchAll(/(\S+\.exe|\b(?:node|tsc|vitest|esbuild|claude)\b) pid/gi)].map((m) => m[1]))]; row('foreign-work', false, names.length ? names.join(', ') : f.why.replace(/pid \d+/g, '').slice(0, 60)); }
  } catch { row('foreign-work', false, 'unreadable'); }
  try { const c = commitGate({ counters: await counters(), serverUp: false, privateOursMB: 0 }); row('commit', c.ok, c.ok ? '' : c.why); } catch { row('commit', false, 'unreadable'); }
  return { ok, lines };
}
