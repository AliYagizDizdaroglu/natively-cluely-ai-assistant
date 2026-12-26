import { describe, it, expect } from 'vitest';
import { createInterviewerTurn, DEFAULT_TURN_CONSTANTS, type TurnDecision } from './interviewerTurn';

// The Deepgram backup merges 4 Live's words after Deepgram's last ones: that tail can arrive about 3.25 s after
// the voice stopped, after the head was already answered. It belongs to the same question.
const head = 'How would you design a rate limiter for a public API?';
const tail = 'and how would you handle bursts from one customer?';

function play(split: boolean, continues: boolean) {
    const turn = createInterviewerTurn(DEFAULT_TURN_CONSTANTS, undefined, { seal: true, rescue: true, revive: true, split: () => split });
    let t = 1000;
    const out: Extract<TurnDecision, { kind: 'dispatch' }>[] = [];
    const run = (to: number) => {
        for (; t < to; t += 50) {
            const d = turn.tick(t);
            if (d.kind === 'dispatch') { out.push(d); turn.answered(turn.snapshot().id!, t); }
            if (d.kind === 'classify') turn.detected('whisper', t, 'question', d.turn, d.finals, d.live);
        }
    };
    turn.speech(true, 1000); run(4000); turn.final(head, t); run(7000); turn.speech(false, 7000);
    run(8100); turn.liveClaim(`${head} ${tail}`, t); turn.detected('live', t); run(10250);
    turn.final(tail, t, undefined, continues); run(22000);
    return out.map((d) => d.text);
}

describe('a late tail from the backup', () => {
    it('is answered together with its head (the follower mechanism), not alone', () => {
        expect(play(true, true)).toEqual([head, `${head} ${tail}`]);
    });
    it('an ordinary Deepgram final of the same shape is unchanged', () => {
        expect(play(true, false)).toEqual([head, tail]);
    });
    it('Version 1 (no follower rule) answers it with its head too', () => {
        expect(play(false, true)).toEqual([head, `${head} ${tail}`]);
    });
    it('Version 1, an ordinary Deepgram final of the same shape is unchanged', () => {
        expect(play(false, false)).toEqual([head, tail]);
    });
});
