// q4-1210 night: the memory stop (PREREG 0, N3 ruling 4), every step-1 unit and every q2g run: % committed >= 95 OR Available < 1,024 MB in 2 CONSECUTIVE
// 2-s samples = llama-server stopped at once (and the hog freed). A sample that is missing (a silent counter) breaks the streak: "consecutive" means two
// real readings. The state machine is pure; the caller stops llama-server and decides the meaning (WoW present vs absent, see verdict1.mjs / runs3.mjs).
import { MEM_STOP } from '../config.mjs';

export const breached = (s, cfg = MEM_STOP) => !!s && ((typeof s.commitPct === 'number' && s.commitPct >= cfg.commitPct) || (typeof s.availMB === 'number' && s.availMB < cfg.availMB));

export function makeMemStop(cfg = MEM_STOP) {
  let streak = 0, fired = null;
  return {
    feed(sample, t = Date.now()) {
      if (fired) return fired;
      streak = breached(sample, cfg) ? streak + 1 : 0;
      if (streak >= cfg.consecutive) fired = { t, availMB: sample.availMB ?? null, commitPct: sample.commitPct ?? null, why: (typeof sample.commitPct === 'number' && sample.commitPct >= cfg.commitPct ? `commit ${sample.commitPct}% >= ${cfg.commitPct}` : `Available ${sample.availMB} MB < ${cfg.availMB}`) };
      return fired;
    },
    get fired() { return fired; },
  };
}
