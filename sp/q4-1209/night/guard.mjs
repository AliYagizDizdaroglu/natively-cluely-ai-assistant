// q4-1209 night: block loop with the empty-answer guard (PREREG S3), identical for every arm. It is replay.mjs runBlock plus one rule:
// a record whose status is 'empty' (HTTP ok but no first token, or the app chain left the spoken text empty) is re-asked once, at once
// (same prompt, a fresh draw: no seed is ever sent). The retry is the graded record; the first attempt is kept in record.guard.first.
// Everything else (void rules, request-error void at 3, thermal wait before each question) is as replay.mjs.
import { GUARD_RETRIES } from './config.mjs';
import { countOf } from './common.mjs';

const firstOf = (r) => ({ status: r.status, ttft: r.ttft ?? null, words: r.words ?? 0, offers: countOf(r.offers), cues: countOf(r.cues) });

export async function runItemsGuarded({ replayer, items, ctx, clock, afterMs = 500 }) {
  const records = []; let bad = 0, guardFires = 0;
  for (const item of items) {
    if (ctx.timeUp()) return { records, voided: null, partial: true, guardFires };
    const cool = await ctx.beforeQuestion();
    const v = ctx.guard(); if (v) return { records, voided: v, partial: false, guardFires };
    const cpu = ctx.cpu(); const t0 = clock.now();
    let rec = await replayer.runQuestion(item);
    if (rec.status === 'empty' && GUARD_RETRIES >= 1) {
      const first = firstOf(rec);
      rec = await replayer.runQuestion(item);
      rec.guard = { fired: true, first }; guardFires++;
    }
    Object.assign(rec, { startTempC: cool.startTemp, coolWaitMs: cool.waitedMs, cpuPct: cpu });
    records.push(rec);
    if (rec.status === 'error' || rec.status === 'hang') { bad++; if (bad >= 3) return { records, voided: { kind: 'request', cause: 'request-errors' }, partial: false, guardFires }; }
    await clock.sleep(Math.max(0, afterMs));
  }
  const last = ctx.guard(); if (last) return { records, voided: last, partial: false, guardFires };   // a second model loaded during the LAST question (review 13)
  return { records, voided: null, partial: false, guardFires };
}
