// Version 2 beside the timing rows: assumed voice stops, followers and a queued follower merged into the next one.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createInterviewerTurn } from './interviewerTurn';
import { createCallTimings, decisionTimes, readCallTimings } from './callTimings';

/** A turn that was dispatched as a leader, on the real machine with Version 2's split on. */
function dispatched() {
    const turn = createInterviewerTurn(undefined, () => true, { split: () => true });
    turn.speech(true, 0);
    turn.speech(false, 1000);
    turn.final('How would you shard this database?', 1100);
    turn.detected('whisper', 1200);
    expect(turn.tick(2300).kind).toBe('dispatch');
    return { turn, leader: turn.snapshot().id! };
}

describe('the times of a decision', () => {
    it('a follower has its own voice stop and final, not its leader\'s', () => {
        const { turn, leader } = dispatched();
        expect(decisionTimes(turn, leader, null)).toEqual({ voiceStoppedAt: 1000, finalAt: 1100 });
        turn.speech(true, 4000);
        turn.speech(false, 5000);
        turn.final('And how would you rebalance it later?', 5100);
        const next = turn.snapshot().id!;
        expect(next).not.toBe(leader);
        expect(turn.snapshot().follows).toBe(true);
        expect(decisionTimes(turn, next, null)).toEqual({ voiceStoppedAt: 5000, finalAt: 5100 });
    });

    it('a stop the spotter assumed was never measured: empty', () => {
        const turn = createInterviewerTurn(undefined, () => true, { split: () => true });
        turn.speech(true, 0);
        turn.final('Why is this slow?', 900);
        turn.speech(false, 1400);   // main's onAssumedStop(1400)
        const id = turn.snapshot().id!;
        expect(decisionTimes(turn, id, 1400)).toEqual({ voiceStoppedAt: null, finalAt: 900 });
    });

    it('a real stop after an assumed one counts', () => {
        const turn = createInterviewerTurn(undefined, () => true, { split: () => true });
        turn.speech(true, 0);
        turn.speech(false, 1400);   // assumed
        turn.speech(true, 2000);    // new words: main's onSpotterResume
        turn.speech(false, 3000);
        turn.final('Why is this slow?', 3100);
        expect(decisionTimes(turn, turn.snapshot().id!, 1400).voiceStoppedAt).toBe(3000);
    });

    it('a follower that only inherited the assumed stop stays empty', () => {
        const { turn } = dispatched();   // the leader's stop, 1000, stands for an assumed one
        turn.final('And the indexes?', 2500);
        expect(decisionTimes(turn, turn.snapshot().id!, 1000)).toEqual({ voiceStoppedAt: null, finalAt: 2500 });
    });

    it('the voice on, or a turn that is no longer open: empty', () => {
        const { turn, leader } = dispatched();
        turn.speech(true, 3000);
        expect(decisionTimes(turn, leader, null).voiceStoppedAt).toBeNull();
        expect(decisionTimes(turn, leader + 7, null)).toEqual({ voiceStoppedAt: null, finalAt: null });
    });

    it('a stop taken from a final (no VAD) is not a voice stop', () => {
        const turn = createInterviewerTurn();
        turn.final('Why is this slow?', 900);
        expect(decisionTimes(turn, turn.snapshot().id!, null)).toEqual({ voiceStoppedAt: null, finalAt: 900 });
    });
});

describe('a queued follower merged into the next one', () => {
    function record(steps: (t: ReturnType<typeof createCallTimings>) => void) {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-v2-'));
        let at = 0;
        const timings = createCallTimings({ dir, now: () => (at += 100) });
        timings.started('ab', 0);
        steps(timings);
        timings.stopped('ab', 1);
        const file = JSON.parse(fs.readFileSync(path.join(dir, 'ab.json'), 'utf8'));
        const summary = readCallTimings(dir, 'ab')!;
        fs.rmSync(dir, { recursive: true, force: true });
        return { rows: file.rows, summary };
    }

    it('its row names the row that answered it, and counts in nothing', () => {
        const { rows, summary } = record((t) => {
            t.decided(1, { voiceStoppedAt: 10, finalAt: 20 });
            t.decided(2, { voiceStoppedAt: 30, finalAt: 40 });
            t.mergedInto(1, 2);
            t.answerStarted(2);
            t.shown(2, 'pipeline', 'gemini-4-live', true);
        });
        expect(rows.map((r: any) => [r.id, r.into])).toEqual([[1, 2], [2, undefined]]);
        expect(summary.answers).toBe(1);
        expect(summary.steps.deciding.count).toBe(1);
        expect(summary.steps.wordsFinal.count).toBe(1);
    });

    it('a row whose answer had started is never folded away', () => {
        const { rows, summary } = record((t) => {
            t.decided(1, { voiceStoppedAt: 10, finalAt: 20 });
            t.answerStarted(1);
            t.decided(2, { voiceStoppedAt: 30, finalAt: 40 });
            t.mergedInto(1, 2);
        });
        expect(rows[0].into).toBeUndefined();
        expect(summary.answers).toBe(2);
    });
});

describe('a follower whose speech the voice detector missed', () => {
    const turn = (follows: boolean, stop: number, final: number) => ({ snapshot: () => ({ id: 7, speaking: false, follows }), speechEnd: () => ({ at: stop, src: 'vad' as const }), finalAt: () => final }) as any;
    it('does not count from its leader\'s old stop', () => expect(decisionTimes(turn(true, 1_000, 9_700), 7, null)).toEqual({ voiceStoppedAt: null, finalAt: 9_700 }));
    it('a late tail of the same speech keeps its time', () => expect(decisionTimes(turn(true, 1_000, 2_500), 7, null).voiceStoppedAt).toBe(1_000));
    it('an ordinary question with a slow final keeps its time', () => expect(decisionTimes(turn(false, 1_000, 9_700), 7, null).voiceStoppedAt).toBe(1_000));
});
