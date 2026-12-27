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

    it('skips a session shorter than 1 s (guard exercised: autosave is active)', () => {
        const { session, persistence } = setup();
        persistence.startAutosave();
        say(session, 'hi');
        vi.advanceTimersByTime(500);
        expect(persistence.autosaveNow()).toBeNull();
        expect(saveMeeting).not.toHaveBeenCalled();
        vi.advanceTimersByTime(600);
        expect(persistence.autosaveNow()).toBe(1);
        persistence.stopAutosave();
    });

    it('the meeting starts when autosave starts, not at construction (I1)', () => {
        const { session, persistence } = setup();
        vi.advanceTimersByTime(600_000); // ten idle minutes before Start
        persistence.startAutosave();
        const startedAt = Date.now();
        say(session, 'first question');
        vi.advanceTimersByTime(60_000);
        const [, start, dur] = saveMeeting.mock.calls[0];
        expect(start).toBe(startedAt);
        expect(dur).toBe(60_000);
        persistence.stopAutosave();
    });

    it('saves what compaction and the usage cap evicted from memory (I3)', async () => {
        const { session, persistence } = setup();
        persistence.startAutosave();
        for (let i = 0; i < 1900; i++) session.handleTranscript({ speaker: 'interviewer', text: `l${i}`, timestamp: i, final: true });
        for (let i = 0; i < 600; i++) session.pushUsage({ type: 'assist', timestamp: i, question: `q${i}`, answer: `a${i}` });
        await vi.advanceTimersByTimeAsync(60_000);
        expect(session.getFullTranscript().length).toBeLessThan(1900); // precondition: compaction ran
        expect(session.getFullUsage()).toHaveLength(500);
        const saved = saveMeeting.mock.calls.at(-1)![0];
        expect(saved.transcript).toHaveLength(1900);
        expect(saved.usage).toHaveLength(600);
        expect(saved.transcript[0].text).toBe('l0');
        persistence.stopAutosave();
    });

    it('stopMeeting saves what compaction and the usage cap evicted from memory (I3, final save)', async () => {
        const { session, persistence } = setup();
        persistence.startAutosave();
        for (let i = 0; i < 1900; i++) session.handleTranscript({ speaker: 'interviewer', text: `l${i}`, timestamp: i, final: true });
        for (let i = 0; i < 600; i++) session.pushUsage({ type: 'assist', timestamp: i, question: `q${i}`, answer: `a${i}` });
        vi.advanceTimersByTime(5_000); // far from the first autosave tick: only stopMeeting saves
        await Promise.resolve();
        expect(session.getFullTranscript().length).toBeLessThan(1900); // precondition: compaction ran
        expect(session.getFullUsage()).toHaveLength(500);
        await persistence.stopMeeting();
        const placeholder = saveMeeting.mock.calls[0][0];
        expect(placeholder.transcript).toHaveLength(1900);
        expect(placeholder.usage).toHaveLength(600);
        await vi.advanceTimersByTimeAsync(0);
        const processed = saveMeeting.mock.calls.at(-1)![0];
        expect(processed.transcript).toHaveLength(1900);
        expect(processed.usage).toHaveLength(600);
    });

    it('rotateAutosaveId keeps the timer and switches the id (I2)', () => {
        const { session, persistence } = setup();
        persistence.startAutosave();
        say(session, 'before');
        vi.advanceTimersByTime(60_000);
        const oldId = saveMeeting.mock.calls[0][0].id;
        session.reset();
        persistence.rotateAutosaveId();
        say(session, 'after');
        vi.advanceTimersByTime(60_000);
        const last = saveMeeting.mock.calls.at(-1)![0];
        expect(last.id).not.toBe(oldId);
        expect(last.transcript.map((t: any) => t.text)).toEqual(['after']);
        expect(vi.getTimerCount()).toBe(1);
        persistence.stopAutosave();
    });

    it('writes the unprocessed placeholder BEFORE background processing can write the processed row (M4)', async () => {
        const { session, persistence } = setup();
        session.setMeetingMetadata({ title: 'Calendar title', source: 'calendar' }); // no LLM title await
        persistence.startAutosave();
        say(session, 'one line');
        vi.advanceTimersByTime(5_000);
        await persistence.stopMeeting();
        await vi.advanceTimersByTimeAsync(0);
        const flags = saveMeeting.mock.calls.map((c) => c[0].isProcessed);
        expect(flags).toEqual([false, true]);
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
