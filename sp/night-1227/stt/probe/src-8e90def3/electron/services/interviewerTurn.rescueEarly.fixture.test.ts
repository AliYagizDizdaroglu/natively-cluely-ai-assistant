import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { type LogEvents } from './interviewerTurn.logReplay';
import { replayRun } from './interviewerTurn.bundle2Replay';

/**
 * RS3: RH19 from the 2026-11-23T11-05-11-b1-smoke run (natively_debug.log, 10:55:35-51Z; Live ear muted by a fault drill), replayed from its
 * committed window. Here the stale-mark whisper positive (the PREVIOUS answered question, RE09) arrives 3.9 s BEFORE the not-a-question verdict,
 * so the R10 rescue (which only looked backward from a stale positive to a declined turn) forgot it and the question was never answered.
 * Fixture built with: parseRunLog + windowEvents (interviewerTurn.logReplay.ts) over that run's natively_debug.log, window
 * [RE09.playedAt - 2000, RH19.playedAt + 25600), items from interview60.timeline.json (same recipe as turn-rescue-RH19.json).
 */
const f = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../test/golden/fixtures/turn-rescue-RH19-early.json'), 'utf8')) as { item: string; predecessor: string; items: { id: string; playedAt: number; clipSecs: number }[]; events: LogEvents };
const rh19From = f.items[1].playedAt - 2000;
const staleDrops = (f.events.raws ?? []).filter((r) => r.kind === 'drop' && r.reason === 'stale-mark' && r.source === 'whisper' && r.at >= rh19From);
const classifies = f.events.classifies.filter((c) => c.at >= rh19From);

describe('RS3 RH19 (stale positive before the verdict), revive on', () => {
    const run = (rescue: boolean) => replayRun(f.events, f.items, { revive: true, seal: true, rescue, vadStandIn: 'logged' });

    it('the fixture holds what the log showed: 2 finals, 1 classify (no) AFTER 1 whisper stale-mark drop', () => {
        expect(f.events.finals.filter((x) => x.at >= rh19From).map((x) => x.text)).toEqual(['Real time,', 'serverless or batch transform for a model called 2,000 times a day with a two second SLA,']);
        expect(classifies.map((c) => c.verdict)).toEqual(['not-a-question']);
        expect(staleDrops).toHaveLength(1);
        expect(staleDrops[0].at).toBeLessThan(classifies[0].at);
    });

    it('rescue on: exactly 1 dispatch from the turn\'s own 2 finals; outcomes revived, never declined', () => {
        const r = run(true);
        const d = r.decisions.filter((x) => x.kind === 'dispatch' && x.at >= rh19From);
        expect(d).toHaveLength(1);
        expect(d[0].text).toBe(f.events.finals.filter((x) => x.at >= rh19From).map((x) => x.text).join(' '));
        expect(d[0].finalAts).toHaveLength(2);
        expect(r.outcomes.filter((o) => o.at >= rh19From).map((o) => o.o.outcome)).toEqual(['revived']);
        expect(r.closes.filter((c) => c.at >= rh19From).map((c) => c.reason)).not.toContain('not-a-question');
    });

    it('rescue off: 0 dispatches (the recorded loss)', () => {
        const r = run(false);
        expect(r.decisions.filter((x) => x.kind === 'dispatch' && x.at >= rh19From)).toHaveLength(0);
        expect(r.decisions.filter((x) => x.kind === 'dispatch' && x.at < rh19From)).toHaveLength(1);
    });
});
