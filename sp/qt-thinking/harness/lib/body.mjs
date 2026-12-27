// Arm table -> request bodies (PREREG section 4, C1). Pure. The body of an arm is built here and nowhere else.
import { ARMS, SAMPLING, THINK_KWARGS, MAX_TOKENS_OFF, M_RULE, CAP_TAIL, QCLOSE, TIMEOUTS } from '../config.mjs';

// canonical JSON: keys sorted at every level (the byte compare of C1 must not depend on insertion order)
export const canon = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((q) => [q, x[q]])) : x));

export function deriveM(pMax) {
  if (!Number.isFinite(pMax) || pMax <= 0) throw new Error('REFUSED: M needs the largest prompt token count seen in Phase 0');
  return Math.min(M_RULE.cap, M_RULE.ctx - pMax - M_RULE.margin);
}

// method: 'S' | 'C' | 'A' | 'none' (the P4 mutant: the cap arm with its cap fields removed). Ecap: 'low' | 'high' (resolved from Phase 0).
export function resolveArm(name, { Ecap = null, method = 'S', effort = null } = {}) {
  const a = ARMS[name]; if (!a) throw new Error(`REFUSED: unknown arm ${name}`);
  let eff = effort ?? a.effort;
  if (eff === 'E_cap') { if (Ecap !== 'low' && Ecap !== 'high') throw new Error(`REFUSED: ${name} needs E_cap (low|high) from Phase 0`); eff = Ecap; }
  if (!THINK_KWARGS[eff]) throw new Error(`REFUSED: effort ${eff}`);
  return { name, kind: a.kind, sampling: a.sampling, effort: eff, mt: a.mt, cap: a.cap, method: a.cap ? method : null, timeouts: { ...TIMEOUTS[a.kind], silenceMs: TIMEOUTS.silenceMs } };
}

export function maxTokensOf(spec, M) {
  if (spec.mt === 'off') return MAX_TOKENS_OFF;
  if (spec.mt === 'cap') return spec.cap + CAP_TAIL;
  if (!Number.isFinite(M)) throw new Error(`REFUSED: ${spec.name} needs M`);
  return M;
}

export function buildBody(spec, { system, user, M = null, seed = null }) {
  const b = {
    stream: true, ...SAMPLING[spec.sampling], max_tokens: maxTokensOf(spec, M), cache_prompt: true, timings_per_token: false,
    chat_template_kwargs: { ...THINK_KWARGS[spec.effort] }, messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
  };
  if (spec.cap && spec.method === 'S') { b.reasoning_budget_tokens = spec.cap; b.reasoning_budget_message = QCLOSE; }
  if (spec.cap && spec.method === 'C') b.reasoning_control = true;
  if (seed != null) b.seed = seed;
  return b;
}

// field-level compare of two bodies (C1): which keys only one has, which differ
export function armBodyDiff(mine, app) {
  const k = new Set([...Object.keys(mine), ...Object.keys(app)]);
  const r = { onlyMine: [], onlyApp: [], differ: [] };
  for (const x of [...k].sort()) { if (!(x in app)) r.onlyMine.push(x); else if (!(x in mine)) r.onlyApp.push(x); else if (canon(mine[x]) !== canon(app[x])) r.differ.push(x); }
  return r;
}
