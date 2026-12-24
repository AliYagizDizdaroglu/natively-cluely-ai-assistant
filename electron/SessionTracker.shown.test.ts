// R1 H1: a usage row says whether its answer was on screen.
import { describe, it, expect } from 'vitest';
import { SessionTracker } from './SessionTracker';
import { answerMetadata, buildTimeline } from './archive/interviewFormat';

const row = (turn: number, answer: string) => ({ type: 'assist', timestamp: 1, question: 'q', answer, turn, shown: true });

describe('SessionTracker.markTurnShown', () => {
    it('marks rows already pushed and rows pushed later', () => {
        const s = new SessionTracker();
        s.pushUsage(row(1, 'a'));
        s.markTurnShown(1, false, true);
        s.pushUsage(row(1, 'b'));
        s.pushUsage(row(2, 'c'));
        expect(s.getArchiveUsage().map((r) => r.shown)).toEqual([false, false, true]);
    });
    it('past=false leaves earlier rows as they are', () => {
        const s = new SessionTracker();
        s.markTurnShown(1, false, true);
        s.pushUsage(row(1, 'a'));
        s.markTurnShown(1, true, false);
        s.pushUsage(row(1, 'b'));
        expect(s.getArchiveUsage().map((r) => r.shown)).toEqual([false, true]);
    });
    it('a row with no turn is never touched', () => {
        const s = new SessionTracker();
        s.markTurnShown(1, false, true);
        s.pushUsage({ type: 'assist', timestamp: 1, question: 'q', answer: 'live', shown: true });
        expect(s.getArchiveUsage()[0].shown).toBe(true);
    });
});

describe('interview export: shown / hidden', () => {
    const line = (metadata: string | null) => buildTimeline({ start_time: 0 }, [], [{ type: 'assist', timestamp: 0, user_query: null, ai_response: 'A', metadata_json: metadata }])[0];
    it('metadata keeps the writer, shown and turn', () => {
        expect(answerMetadata({ type: 'assist', answeredBy: 'm', shown: false, turn: 4 })).toBe('{"answeredBy":"m","shown":false,"turn":4}');
        expect(answerMetadata({ type: 'assist', answeredBy: null })).toBe('{"answeredBy":null}');
        expect(answerMetadata({ type: 'assist', shown: true })).toBe('{"shown":true}');
        expect(answerMetadata({ type: 'assist' })).toBeNull();
        expect(answerMetadata({ type: 'chat', shown: true })).toBeNull();
    });
    it('the markdown line names the writer and marks the answer', () => {
        expect(line('{"answeredBy":"m","shown":false}')).toBe('[00:00] ANSWER [assist] by m (hidden)\nA');
        expect(line('{"shown":true}')).toBe('[00:00] ANSWER [assist] (shown)\nA');
        expect(line('{"answeredBy":"m"}')).toBe('[00:00] ANSWER [assist] by m\nA');
    });
});
