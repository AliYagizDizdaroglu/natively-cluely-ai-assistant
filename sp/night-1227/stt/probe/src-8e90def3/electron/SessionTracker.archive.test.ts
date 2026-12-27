import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { SessionTracker } from './SessionTracker';

beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
});

const say = (s: SessionTracker, i: number) =>
    s.handleTranscript({ speaker: 'interviewer', text: `line ${i}`, timestamp: 1000 + i, final: true });

describe('SessionTracker persistence archive (I3)', () => {
    it('keeps every transcript segment after the LLM-context window was compacted', async () => {
        const s = new SessionTracker();
        for (let i = 0; i < 1900; i++) say(s, i);
        await new Promise((r) => setTimeout(r, 20)); // let the fire-and-forget compaction finish
        expect(s.getFullTranscript().length).toBeLessThan(1900); // precondition: compaction really evicted
        expect(s.getArchiveTranscript()).toHaveLength(1900);
        expect(s.getArchiveTranscript()[0].text).toBe('line 0');
    });

    it('keeps every usage entry after the 500 cap', () => {
        const s = new SessionTracker();
        for (let i = 0; i < 600; i++) s.pushUsage({ type: 'assist', timestamp: i, question: `q${i}`, answer: `a${i}` });
        expect(s.getFullUsage()).toHaveLength(500); // precondition: cap evicted
        expect(s.getArchiveUsage()).toHaveLength(600);
    });

    it('archives assistant messages and logUsage entries too, and reset clears it', () => {
        const s = new SessionTracker();
        s.addAssistantMessage('An answer.');
        s.logUsage('chat', 'q', 'a');
        expect(s.getArchiveTranscript().map((t) => t.speaker)).toEqual(['assistant']);
        expect(s.getArchiveUsage()).toHaveLength(1);
        s.reset();
        expect(s.getArchiveTranscript()).toHaveLength(0);
        expect(s.getArchiveUsage()).toHaveLength(0);
    });
});

describe('SessionTracker.markMeetingStart (I1)', () => {
    it('moves the session start to now', () => {
        vi.useFakeTimers();
        const s = new SessionTracker();
        const constructed = s.getSessionStartTime();
        vi.advanceTimersByTime(600_000);
        s.markMeetingStart();
        expect(s.getSessionStartTime()).toBe(constructed + 600_000);
    });
});
