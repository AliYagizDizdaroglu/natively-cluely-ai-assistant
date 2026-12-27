import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { ChipDeduper } from './ChipDeduper';

/**
 * G1 (SPEC-live-echo-double section 6): replay every Live claim of the recorded runs through two ChipDeduper instances fed identically
 * (flag on / off), the claim's anchor taken from the dispatch mark/drop line that follows it. Port of live-echo/replay2.cjs.
 * Skipped where the untracked run folders are absent; NATIVELY_RUNS_DIR overrides the default (as bundle2Replay.test.ts).
 * PASS iff (a) flag off agrees with the recorded drops on >= 611 of the 615 claims from 2026-10-13 to 2026-11-11 (baseline calibration), and
 * (b) the claims dropped only with the flag on are exactly the 2 pinned (EF06 11-11T10 L4321, h40c L4295): none of the 12 Live-only saves.
 */
const RUNS = process.env.NATIVELY_RUNS_DIR ?? path.resolve(__dirname, '../test/golden/interview60.runs');
const present = fs.existsSync(RUNS);
const PINNED = ['2026-09-29T11-42-00-h40c L4295', '2026-11-11T10-01-46-b1-smoke L4321'];
// fix-1119 G1: the counts below were calibrated on the runs through 2026-11-11T10-01-46-b1-smoke (615 claims from 2026-10-13 on). A
// later run grows the totals, not the proof — 11-15 and 11-17 made it 704 and failed the pin on data alone. Re-pinning on newer runs is
// a deliberate step: move this date and the three numbers together.
const REPLAY_BEFORE = '2026-11-12';

// A folder that holds only other recordings (the flight worktree's) cannot prove anything here; one that holds some of the
// calibrated window and not all of it fails the counts loudly.
const calibrated = present && fs.readdirSync(RUNS).some((n) => n >= '2026-10-13' && n < REPLAY_BEFORE);

describe.skipIf(!calibrated)('G1 paraphrase replay over the recorded runs', () => {
  it('flag off reproduces the recorded drops; flag on adds exactly the 2 pinned echoes', () => {
    let claims = 0, since = 0, agree = 0;
    const onlyOn: string[] = [];
    for (const run of fs.readdirSync(RUNS).sort()) {
      if (run >= REPLAY_BEFORE) continue;
      const f = path.join(RUNS, run, 'natively_debug.log');
      if (!fs.existsSync(f)) continue;
      const lines = fs.readFileSync(f, 'utf8').split(/\r?\n/);
      let clock = 0;
      const off = new ChipDeduper({ now: () => clock, paraphraseEcho: false });
      const on = new ChipDeduper({ now: () => clock, paraphraseEcho: true });
      let lastIds: [number | undefined, number | undefined] = [undefined, undefined];
      lines.forEach((l, i) => {
        if (l.includes('[RouterAnswer]')) return;
        const ts = Date.parse(l.slice(0, 24)); if (!Number.isNaN(ts)) clock = ts;
        let m = l.match(/dispatch: answer source=(\S+) anchor=(".*?") verdict=\S+ question="(.*)"$/);
        if (m) {
          const c = { question: m[3], source: m[1] as 'live' | 'whisper', anchor: JSON.parse(m[2]) as string };
          const a = off.admit(c), b = on.admit(c);
          off.markAnswered(a.id); on.markAnswered(b.id); lastIds = [a.id, b.id];
          return;
        }
        m = l.match(/dispatch: supersede .* question="(.*)"$/);
        if (m) { off.extend(lastIds[0], m[1]); on.extend(lastIds[1], m[1]); return; }
        m = l.match(/Live question \([^)]*\): "(.*)"$/);
        if (!m) return;
        claims++;
        let anchor: string | undefined, rec = '?';
        for (let j = i + 1; j < Math.min(lines.length, i + 6); j++) {
          const d = lines[j].match(/dispatch: (mark|drop|answer|hold) source=live anchor=(".*?") verdict=(\S+)(?: reason=(\S+))?/);
          if (d) { try { anchor = JSON.parse(d[2]); } catch { /* truncated anchor */ } rec = `${d[1]}/${d[3]}${d[4] ? '/' + d[4] : ''}`; break; }
        }
        const c = { question: m[1], source: 'live' as const, anchor };
        const a = off.answeredDuplicate(c), b = on.answeredDuplicate(c);
        if (run >= '2026-10-13') { since++; if (!!a === /stale-mark|late-echo/.test(rec)) agree++; }
        if (b && !a) onlyOn.push(`${run} L${i + 1}`);
      });
    }
    console.log(`G1 claims=${claims} since-10-13=${since} flag-off agrees with recorded=${agree} only-with-flag=${JSON.stringify(onlyOn)}`);
    expect(since).toBe(615);
    expect(agree).toBeGreaterThanOrEqual(611);
    expect(onlyOn.sort()).toEqual([...PINNED].sort());
  });
});
