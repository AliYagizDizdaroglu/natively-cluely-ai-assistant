import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { parseRunLog, replayLogEvents, type ReplayResult } from './interviewerTurn.logReplay';

/**
 * Version 2 step 2 on the recorded flights of 23-25 Dec 2026: with the split on there is no replacement, each of Version 1's is one new
 * answer at the same moment, and no other dispatch is missing or moved. Output: counts only, never text.
 * NATIVELY_RUNS_DIR names the run folders; without their logs a run is skipped and says so.
 */
const RUNS = process.env.NATIVELY_RUNS_DIR ?? path.resolve(__dirname, '../test/golden/interview60.runs');
const FLIGHTS = ['2026-12-23T00-45-40-stress-38', '2026-12-23T01-42-02-stress-4l', '2026-12-24T03-16-21-n24a-vad', '2026-12-24T04-56-59-n24b-turn',
    '2026-12-24T13-11-37-n24c-all', '2026-12-25T01-41-33-g1-v1', '2026-12-25T04-06-33-v2f2-v2'];
const APP = { revive: true, seal: true, rescue: true, textRule: true, gateOffs: true };
const sent = (r: ReplayResult) => r.decisions.flatMap((x) => (x.d.kind === 'dispatch' || x.d.kind === 'supersede' ? [{ at: x.at, d: x.d }] : []));

describe('replay: Version 2 never replaces', () => {
    for (const run of FLIGHTS) {
        const log = path.join(RUNS, run, 'natively_debug.log');
        const here = fs.existsSync(log);
        if (!here) process.stdout.write(`[replay] skipped ${run}: no natively_debug.log under NATIVELY_RUNS_DIR (${RUNS})\n`);
        it.skipIf(!here)(run, () => {
            const ev = parseRunLog(fs.readFileSync(log, 'utf8'));
            const r1 = replayLogEvents(ev, APP);
            const r2 = replayLogEvents(ev, { ...APP, split: true });
            const v1 = sent(r1), v2 = sent(r2);
            const replaced = v1.filter((x) => x.d.kind === 'supersede');
            const followers = v2.flatMap((x) => (x.d.kind === 'dispatch' && x.d.follows ? [{ at: x.at, f: x.d.follows }] : []));
            process.stdout.write(`[replay] follow ${run}: v1-sent=${v1.length} v1-replacements=${replaced.length} v2-sent=${v2.length} v2-replacements=${v2.filter((x) => x.d.kind === 'supersede').length} followers=${followers.length} joined=${followers.filter((x) => x.f.joined).length} silent=${r2.silent} drops=${r1.drops}/${r2.drops}\n`);
            expect(v2.filter((x) => x.d.kind === 'supersede')).toHaveLength(0);
            expect(v2.map((x) => x.at)).toEqual(v1.map((x) => x.at));   // nothing missing, extra or moved
            for (const x of replaced) expect(followers.filter((y) => y.at === x.at)).toHaveLength(1);
            expect(followers).toHaveLength(replaced.length);
        });
    }
});
