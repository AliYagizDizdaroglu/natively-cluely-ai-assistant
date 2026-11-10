import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const saveMeeting = vi.hoisted(() => vi.fn());
const send = vi.hoisted(() => vi.fn());

vi.mock('./db/DatabaseManager', () => ({
    DatabaseManager: { getInstance: () => ({ saveMeeting }) },
}));
vi.mock('electron', () => ({
    app: { getPath: vi.fn(() => 'C:/tmp'), getName: vi.fn(() => 'test'), on: vi.fn() },
    BrowserWindow: { getAllWindows: () => [{ webContents: { send } }] },
}));

import { MeetingPersistence, MEETING_AUTOSAVE_INTERVAL_MS } from './MeetingPersistence';
import { SessionTracker } from './SessionTracker';

const llm = { generateMeetingSummary: vi.fn(async () => null) } as any;

function setup() {
    const session = new SessionTracker();
    const persistence = new MeetingPersistence(session, llm);
    return { session, persistence };
}
const say = (s: SessionTracker, text: string) =>
    s.handleTranscript({ speaker: 'interviewer', text, timestamp: Date.now(), final: true });

beforeEach(() => {
    vi.useFakeTimers();
    saveMeeting.mockReset();
    send.mockReset();
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
});

describe('MeetingPersistence autosave (R1)', () => {
    it('interval is 60 s', () => {
        expect(MEETING_AUTOSAVE_INTERVAL_MS).toBe(60_000);
    });

    it('saves an unprocessed placeholder every 60 s under one id, without notifying windows', () => {
        const { session, persistence } = setup();
        persistence.startAutosave();
        say(session, 'Tell me about Docker.');
        vi.advanceTimersByTime(60_000);
        say(session, 'And Kubernetes?');
        vi.advanceTimersByTime(60_000);

        expect(saveMeeting).toHaveBeenCalledTimes(2);
        const [m1, start1, dur1] = saveMeeting.mock.calls[0];
        const [m2] = saveMeeting.mock.calls[1];
        expect(m1.isProcessed).toBe(false);
        expect(m1.title).toBe('Processing...');
        expect(m1.summary).toBe('Generating summary...');
        expect(m1.transcript).toHaveLength(1);
        expect(m2.transcript).toHaveLength(2);
        expect(m2.id).toBe(m1.id);
        expect(start1).toBe(session.getSessionStartTime());
        expect(dur1).toBe(60_000);
        expect(send).not.toHaveBeenCalled();
        persistence.stopAutosave();
    });

    it('stopMeeting reuses the autosave id for the final save', async () => {
        const { session, persistence } = setup();
        persistence.startAutosave();
        say(session, 'Tell me about Docker.');
        vi.advanceTimersByTime(60_000);
        const autosaveId = saveMeeting.mock.calls[0][0].id;

        const finalId = await persistence.stopMeeting();
        expect(finalId).toBe(autosaveId);
        const lastCall = saveMeeting.mock.calls.at(-1)!;
        expect(lastCall[0].id).toBe(autosaveId);
        expect(vi.getTimerCount()).toBe(0);
    });

    it('a second meeting gets a new id', async () => {
        const { session, persistence } = setup();
        persistence.startAutosave();
        say(session, 'one');
        vi.advanceTimersByTime(60_000);
        const first = await persistence.stopMeeting();
        persistence.startAutosave();
        say(session, 'two');
        vi.advanceTimersByTime(60_000);
        expect(saveMeeting.mock.calls.at(-1)![0].id).not.toBe(first);
        persistence.stopAutosave();
    });

    it('skips a session with no transcript and no usage', () => {
        const { persistence } = setup();
        persistence.startAutosave();
        vi.advanceTimersByTime(60_000);
        expect(saveMeeting).not.toHaveBeenCalled();
        persistence.stopAutosave();
    });

    it('skips a session shorter than 1 s', () => {
        const { session, persistence } = setup();
        say(session, 'hi');
        expect(persistence.autosaveNow()).toBeNull();
        expect(saveMeeting).not.toHaveBeenCalled();
    });

    it('saves usage-only sessions', () => {
        const { session, persistence } = setup();
        persistence.startAutosave();
        session.pushUsage({ type: 'assist', timestamp: Date.now(), question: 'q', answer: 'a' });
        vi.advanceTimersByTime(60_000);
        expect(saveMeeting.mock.calls[0][0].usage).toHaveLength(1);
        persistence.stopAutosave();
    });

    it('includes a pending interim line without mutating the session', () => {
        const { session, persistence } = setup();
        persistence.startAutosave();
        say(session, 'final line');
        session.handleTranscript({ speaker: 'interviewer', text: 'half a sent', timestamp: Date.now(), final: false });
        vi.advanceTimersByTime(60_000);
        const saved = saveMeeting.mock.calls[0][0].transcript;
        expect(saved.map((t: any) => t.text)).toEqual(['final line', 'half a sent']);
        expect(session.getFullTranscript()).toHaveLength(1);
        expect(session.getLastInterimInterviewer()?.text).toBe('half a sent');
        persistence.stopAutosave();
    });

    it('logs a failed autosave and keeps going', () => {
        const { session, persistence } = setup();
        persistence.startAutosave();
        say(session, 'line');
        saveMeeting.mockImplementationOnce(() => { throw new Error('disk full'); });
        vi.advanceTimersByTime(60_000);
        expect((console.error as any).mock.calls.some((c: any[]) => c[0] === '[MeetingPersistence] autosave failed' && c[1] instanceof Error)).toBe(true);
        vi.advanceTimersByTime(60_000);
        expect(saveMeeting).toHaveBeenCalledTimes(2);
        persistence.stopAutosave();
    });

    it('startAutosave twice keeps one timer and one id; stopAutosave leaves no timer', () => {
        const { persistence } = setup();
        persistence.startAutosave();
        persistence.startAutosave();
        expect(vi.getTimerCount()).toBe(1);
        persistence.stopAutosave();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('stopMeeting on a too-short session still clears the timer', async () => {
        const { persistence } = setup();
        persistence.startAutosave();
        expect(await persistence.stopMeeting()).toBeNull();
        expect(vi.getTimerCount()).toBe(0);
    });
});

describe('MeetingPersistence save on quit (R2)', () => {
    it('persists the active meeting and logs the line count', () => {
        const { session, persistence } = setup();
        persistence.startAutosave();
        say(session, 'one');
        say(session, 'two');
        vi.advanceTimersByTime(5_000);
        persistence.saveActiveMeetingOnQuit();
        expect(saveMeeting).toHaveBeenCalledTimes(1);
        expect(saveMeeting.mock.calls[0][0].isProcessed).toBe(false);
        expect((console.log as any).mock.calls.some((c: any[]) => c[0] === '[MeetingPersistence] saved active meeting on quit (2 transcript lines)')).toBe(true);
        expect(vi.getTimerCount()).toBe(0);
    });

    it('does nothing when no meeting is active', () => {
        const { session, persistence } = setup();
        say(session, 'one');
        vi.advanceTimersByTime(5_000);
        persistence.saveActiveMeetingOnQuit();
        expect(saveMeeting).not.toHaveBeenCalled();
    });
});
