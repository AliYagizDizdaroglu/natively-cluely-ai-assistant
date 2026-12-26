import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { parseRunLog, replayLogEvents, type ReplayOptions, type ReplayResult } from './interviewerTurn.logReplay';

/**
 * The follower rule on the recorded flights of 23-25 Dec 2026 (7 Version 1, 2 Version 2): with the split on there is no replacement, each
 * of today's is one new answer at the same moment, and no other dispatch is missing or moved. Run twice: with the recorded marks, and with
 * ALL recorded detections through the duplicate check (`rawFeed`), the only way to see a dropped chip coming back. Output: counts only.
 * NATIVELY_RUNS_DIR names the run folders: with it set, a missing log FAILS. Without it, a run with no log is skipped and says so.
 */
const NAMED = process.env.NATIVELY_RUNS_DIR;
const RUNS = NAMED ?? path.resolve(__dirname, '../test/golden/interview60.runs');
const FLIGHTS = ['2026-12-23T00-45-40-stress-38', '2026-12-23T01-42-02-stress-4l', '2026-12-24T03-16-21-n24a-vad', '2026-12-24T04-56-59-n24b-turn',
    '2026-12-24T13-11-37-n24c-all', '2026-12-25T01-41-33-g1-v1', '2026-12-25T04-06-33-v2f2-v2', '2026-12-25T14-51-45-v2p1-v2',
    '2026-12-25T15-48-31-g1p1-v1'];
const APP: ReplayOptions = { revive: true, seal: true, rescue: true, textRule: true, gateOffs: true };
const sent = (r: ReplayResult) => r.decisions.flatMap((x) => (x.d.kind === 'dispatch' || x.d.kind === 'supersede' ? [{ at: x.at, d: x.d }] : []));

describe('replay: a follow-up never replaces', () => {
    for (const run of FLIGHTS) {
        const log = path.join(RUNS, run, 'natively_debug.log');
        const here = fs.existsSync(log);
        if (!here && !NAMED) process.stdout.write(`[replay] skipped ${run}: no natively_debug.log (set NATIVELY_RUNS_DIR)\n`);
        for (const full of [false, true]) {
            const mode = full ? 'all-detections' : 'recorded-marks';
            it.skipIf(!here && !NAMED)(`${run} ${mode}`, () => {
                const ev = parseRunLog(fs.readFileSync(log, 'utf8'));
                const go = (split: boolean) => {
                    const rawFeed = full ? { extraMarks: [] as { at: number; source: string; was?: string }[], extraDrops: [] as unknown[], late: 0 } : undefined;
                    return { rawFeed, r: replayLogEvents(ev, { ...APP, split, rawFeed }) };
                };
                const a = go(false), b = go(true);
                const v1 = sent(a.r), v2 = sent(b.r);
                const replaced = v1.filter((x) => x.d.kind === 'supersede');
                const followers = v2.flatMap((x) => (x.d.kind === 'dispatch' && x.d.follows ? [{ at: x.at, f: x.d.follows }] : []));
                const key = (m: { at: number; source: string; was?: string }) => `${m.at}:${m.source}:${m.was}`;
                const before = new Set(a.rawFeed?.extraMarks.map(key));
                const newMarks = (b.rawFeed?.extraMarks ?? []).filter((m) => !before.has(key(m)));
                process.stdout.write(`[replay] follow ${run} ${mode}: today-sent=${v1.length} today-replacements=${replaced.length} new-sent=${v2.length} new-replacements=${v2.filter((x) => x.d.kind === 'supersede').length} followers=${followers.length} joined=${followers.filter((x) => x.f.joined).length} silent=${b.r.silent} drops=${a.r.drops}/${b.r.drops} new-marks=${newMarks.length}\n`);
                expect(v2.filter((x) => x.d.kind === 'supersede')).toHaveLength(0);
                expect(v2.map((x) => x.at)).toEqual(v1.map((x) => x.at));   // nothing missing, extra or moved
                for (const x of replaced) expect(followers.filter((y) => y.at === x.at)).toHaveLength(1);
                expect(followers).toHaveLength(replaced.length);
                expect(newMarks).toEqual([]);   // no detection the run dropped comes back as a mark
            });
        }
    }
});
