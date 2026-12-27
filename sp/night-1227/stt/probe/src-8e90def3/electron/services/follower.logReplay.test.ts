import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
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

/**
 * NATIVELY_TURN_FOLLOW=0 is main's `split: () => false`: on every flight its decisions are those of the turn machine of 58ac656b. Pinned
 * as a hash of them (no text in the file), computed with that commit's machine through this replay; a change to the replay needs new pins.
 */
const PINS: Record<string, [recordedMarks: string, allDetections: string]> = {
    '2026-12-23T00-45-40-stress-38': ['d24706efd2cc1702', 'e15f1a76c6c011f6'],
    '2026-12-23T01-42-02-stress-4l': ['826b185e3e808244', 'f35ee1202d7f16bf'],
    '2026-12-24T03-16-21-n24a-vad': ['1445ea2b9fd7425b', '3648ddeafa3141fe'],
    '2026-12-24T04-56-59-n24b-turn': ['eee0377d9316057c', 'bcba84f9dfbd60e4'],
    '2026-12-24T13-11-37-n24c-all': ['d4dcfd5f2b6ac1a9', '78e0856be0c7d6e2'],
    '2026-12-25T01-41-33-g1-v1': ['1cff727d26964782', '88fe1f89742816e1'],
    '2026-12-25T04-06-33-v2f2-v2': ['83908cd2793d4eaf', '8aa53f09baf97c64'],
    '2026-12-25T14-51-45-v2p1-v2': ['c09da251d228adce', 'cba76599b96b9ba9'],
    '2026-12-25T15-48-31-g1p1-v1': ['a0182ab6aa2a10f6', '47919c0eeee9f3d6'],
};
const hash = (r: ReplayResult) => createHash('sha256').update(JSON.stringify(r.decisions)).digest('hex').slice(0, 16);

describe('replay: the switch off decides as 58ac656b did', () => {
    for (const run of FLIGHTS) {
        const log = path.join(RUNS, run, 'natively_debug.log');
        const here = fs.existsSync(log);
        it.skipIf(!here && !NAMED)(run, () => {
            const ev = parseRunLog(fs.readFileSync(log, 'utf8'));
            const go = (full: boolean, split: boolean) => hash(replayLogEvents(ev, { ...APP, split, rawFeed: full ? { extraMarks: [], extraDrops: [], late: 0 } : undefined }));
            expect([go(false, false), go(true, false)]).toEqual(PINS[run]);
            expect(go(false, true)).not.toBe(PINS[run][0]);   // the hash does see a change
        });
    }
});
