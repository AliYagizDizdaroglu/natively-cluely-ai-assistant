// S8: PREREG section 9: "before each launch, read the 5-hour usage; above 85 % launch nothing". A script cannot call the session's get_usage tool, so the CONTROLLER writes
// <file> = { pct, at } (ISO) before each batch and whenever it re-reads usage; this gate FAILS CLOSED on a missing, unreadable or stale (> maxAgeMs) file.
import fs from 'node:fs';
import path from 'node:path';

export function usageGate({ file, now = Date.now, maxAgeMs = 15 * 60000, limit = 85 }) {
  let j; try { j = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return { ok: false, why: 'usage file missing or unreadable (the controller writes it from get_usage)' }; }
  const at = Date.parse(j.at); if (!Number.isFinite(j.pct) || !Number.isFinite(at)) return { ok: false, why: 'usage file has no pct/at' };
  if (now() - at > maxAgeMs) return { ok: false, why: `usage reading is ${Math.round((now() - at) / 60000)} min old` };
  return j.pct > limit ? { ok: false, why: `5-hour usage ${j.pct} % > ${limit} %` } : { ok: true, pct: j.pct };
}
// ~/.claude/supervisor/ACTIVE-WORK.json {cwd, ledger}: written while grading is open, deleted when nothing is
export function markActive(file, { cwd, ledger }) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify({ cwd, ledger })); }
export function clearActive(file) { fs.rmSync(file, { force: true }); }
