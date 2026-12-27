import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { type LogEvents } from './interviewerTurn.logReplay';
import { replayRun } from './interviewerTurn.bundle2Replay';

/**
 * RS1 (SPEC-bundle-2.md 2.4): Q1's RH19 (2026-11-10T15-58-43-b1-smoke), replayed from its committed window. The transcript lost the question's
 * `?` (the text ends with a comma), the classifier said no, and the detector's only positives were worded as the previous answer (stale-mark).
 */
const f = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../test/golden/fixtures/turn-rescue-RH19.json'), 'utf8')) as { item: string; predecessor: string; items: { id: string; playedAt: number; clipSecs: number }[]; events: LogEvents };
const items = f.items;   // RE09 (answered, and the text the detector re-emitted) then RH19
const rh19From = f.items[1].playedAt - 2000;
const staleDrops = (f.events.raws ?? []).filter((r) => r.kind === 'drop' && r.reason === 'stale-mark' && r.source === 'whisper' && r.at >= rh19From);

describe.each([['revive on', true], ['revive off', false]])('RS1 RH19, %s', (_label, revive) => {
    const run = (rescue: boolean, standIn: 'logged' | 'flap' = 'logged') => replayRun(f.events, items, { revive, seal: true, rescue, vadStandIn: standIn });

    it('the fixture holds what the log showed: 2 finals, 1 classify (no), 2 whisper stale-mark drops', () => {
        expect(f.events.finals.filter((x) => x.at >= rh19From).map((x) => x.text)).toEqual(['Real time,', 'serverless or batch transform for a model called 2,000 times a day with a two second slot,']);
        expect(f.events.classifies.filter((c) => c.at >= rh19From).map((c) => c.verdict)).toEqual(['not-a-question']);
        expect(staleDrops).toHaveLength(2);
    });

    it('rescue on: exactly 1 dispatch, from the turn\'s own 2 finals, outcome sequence revived (the first stale drop precedes the verdict, so the early path revives it; revive off: the backward path), within 3.0 s of the second stale drop', () => {
        const r = run(true);
        const d = r.decisions.filter((x) => x.kind === 'dispatch' && x.at >= rh19From);
        expect(d).toHaveLength(1);
        expect(d[0].text).toBe(f.events.finals.filter((x) => x.at >= rh19From).map((x) => x.text).join(' '));
        expect(d[0].finalAts).toHaveLength(2);
        expect(r.outcomes.filter((o) => o.at >= rh19From).map((o) => o.o.outcome)).toEqual(['revived']);
        expect(d[0].at - staleDrops[1].at).toBeLessThanOrEqual(3000);
        expect(d[0].at - staleDrops[1].at).toBeGreaterThanOrEqual(0);
    });

    it('rescue off: 0 dispatches (the item is lost, as in the recorded run)', () => {
        const r = run(false);
        expect(r.decisions.filter((x) => x.kind === 'dispatch' && x.at >= rh19From)).toHaveLength(0);
        expect(r.decisions.filter((x) => x.kind === 'dispatch' && x.at < rh19From)).toHaveLength(1);   // the predecessor RE09 is answered either way
    });
});
