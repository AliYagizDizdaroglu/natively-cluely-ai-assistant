// R1 H1: a usage row says whether its answer was on screen.
import { describe, it, expect, vi } from 'vitest';

vi.mock('electron', () => ({ app: { getPath: vi.fn(() => 'C:/tmp'), getName: vi.fn(() => 'test'), on: vi.fn() }, safeStorage: { isEncryptionAvailable: () => false }, ipcMain: { handle: vi.fn(), on: vi.fn() } }));

import { SessionTracker } from './SessionTracker';
import { IntelligenceManager } from './IntelligenceManager';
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
    it('rows from before a supersede are left alone by later marks', () => {
        const s = new SessionTracker();
        s.pushUsage(row(1, 'old, never seen'));
        s.markTurnShown(1, false, true);   // superseded while pending
        s.markTurnShown(1, true, false);
        s.markTurnShown(1, false, true);   // Live shown
        s.pushUsage(row(1, 'new'));
        s.markTurnShown(1, true, true);    // appended
        expect(s.getArchiveUsage().map((r) => r.shown)).toEqual([false, true]);
    });
    it('a Live row carries its turn and no mark of that turn touches it', () => {
        const session = new SessionTracker();
        session.markTurnShown(6, false, true);
        IntelligenceManager.prototype.logLiveAnswer.call({ session }, 6, 'q', 'live text', 'live-model');
        session.markTurnShown(6, false, true);
        const [live] = session.getArchiveUsage();
        expect(live).toMatchObject({ turn: 6, live: true, shown: true, answeredBy: 'live-model' });
        expect(JSON.parse(answerMetadata(live)!)).toEqual({ answeredBy: 'live-model', shown: true, turn: 6 });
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
