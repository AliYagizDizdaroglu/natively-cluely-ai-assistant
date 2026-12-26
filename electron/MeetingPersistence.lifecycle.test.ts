import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const saveMeeting = vi.hoisted(() => vi.fn());

vi.mock('./db/DatabaseManager', () => ({
    DatabaseManager: { getInstance: () => ({ saveMeeting }) },
}));
vi.mock('electron', () => ({
    app: { isPackaged: false, getPath: vi.fn(() => 'C:/tmp'), getName: vi.fn(() => 'test'), on: vi.fn() },
    safeStorage: { isEncryptionAvailable: () => false, encryptString: (s: string) => Buffer.from(s), decryptString: (b: Buffer) => b.toString() },
    ipcMain: { handle: vi.fn(), on: vi.fn() },
    BrowserWindow: { getAllWindows: (): any[] => [] },
}));

import { IntelligenceManager } from './IntelligenceManager';
import { SessionTracker } from './SessionTracker';
import { MeetingPersistence, MeetingLifecycleListener } from './MeetingPersistence';

const llm = { generateMeetingSummary: vi.fn(async () => null) } as any;

type Ev = [string, ...any[]];
function recorder(): { events: Ev[]; listener: MeetingLifecycleListener } {
    const events: Ev[] = [];
    const listener: MeetingLifecycleListener = {
        started: (...a) => { events.push(['started', ...a]); },
        rotated: (...a) => { events.push(['rotated', ...a]); },
        stopped: (...a) => { events.push(['stopped', ...a]); },
        discarded: (...a) => { events.push(['discarded', ...a]); },
        saved: (...a) => { events.push(['saved', ...a]); },
        quitting: (...a) => { events.push(['quitting', ...a]); },
    };
    return { events, listener };
}
function thrower(): MeetingLifecycleListener {
    const boom = () => { throw new Error('listener down'); };
    return { started: boom, rotated: boom, stopped: boom, discarded: boom, saved: boom, quitting: boom };
}

function setup() {
    const session = new SessionTracker();
    const persistence = new MeetingPersistence(session, llm);
    return { session, persistence };
}
const say = (s: SessionTracker, text: string) =>
    s.handleTranscript({ speaker: 'interviewer', text, timestamp: Date.now(), final: true });

function makeManager(): IntelligenceManager {
    const m: any = Object.create(IntelligenceManager.prototype);
    m.session = new SessionTracker();
    m.engine = { reset: vi.fn() };
    m.persistence = new MeetingPersistence(m.session, llm);
    return m;
}

beforeEach(() => {
    vi.useFakeTimers();
    saveMeeting.mockReset();
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
});

describe('MeetingPersistence lifecycle events (R6)', () => {
    it('start -> started(id, startMs)', () => {
        const { session, persistence } = setup();
        const { events, listener } = recorder();
        persistence.setLifecycleListener(listener);
        persistence.startAutosave();
        expect(events).toEqual([['started', persistence.getActiveMeetingId(), session.getSessionStartTime()]]);
        persistence.startAutosave(); // idempotent: no second event
        expect(events).toHaveLength(1);
        persistence.stopAutosave();
    });

    it('Ctrl+R mid-meeting -> rotated(old, new, newStartMs) with the new active id', () => {
        const m = makeManager();
        const { events, listener } = recorder();
        m.setMeetingLifecycleListener(listener);
        m.startMeetingAutosave();
        const id1 = (m as any).persistence.getActiveMeetingId();
        say((m as any).session, 'before');
        vi.advanceTimersByTime(5_000);
        m.reset();
        const id2 = (m as any).persistence.getActiveMeetingId();
        expect(id2).not.toBe(id1);
        const t1 = (m as any).session.getSessionStartTime();
        expect(events[1]).toEqual(['rotated', id1, id2, t1]);
        expect(t1).toBeGreaterThan(events[0][2]);
        (m as any).persistence.stopAutosave();
    });

    it('reset outside a meeting -> no event', () => {
        const m = makeManager();
        const { events, listener } = recorder();
        m.setMeetingLifecycleListener(listener);
        m.reset();
        expect(events).toEqual([]);
    });

    it('stop after 5 s -> stopped(id, 5000), then saved(id) once the background save settles', async () => {
        const { session, persistence } = setup();
        const { events, listener } = recorder();
        persistence.setLifecycleListener(listener);
        persistence.startAutosave();
        const id = persistence.getActiveMeetingId();
        say(session, 'Tell me about Docker.');
        vi.advanceTimersByTime(5_000);
        const returned = await persistence.stopMeeting();
        expect(returned).toBe(id);
        expect(events.map((e) => e[0])).toContain('stopped');
        expect(events.find((e) => e[0] === 'stopped')).toEqual(['stopped', id, 5000]);
        await vi.advanceTimersByTimeAsync(0);
        expect(events.map((e) => e[0])).toEqual(['started', 'stopped', 'saved']);
        expect(events[2]).toEqual(['saved', id]);
    });

    it('stop under 1 s -> discarded(id), no stopped', async () => {
        const { persistence } = setup();
        const { events, listener } = recorder();
        persistence.setLifecycleListener(listener);
        persistence.startAutosave();
        const id = persistence.getActiveMeetingId();
        vi.advanceTimersByTime(500);
        expect(await persistence.stopMeeting()).toBeNull();
        await vi.advanceTimersByTimeAsync(0);
        expect(events).toEqual([['started', id, expect.any(Number)], ['discarded', id]]);
    });

    it('quit with an active meeting -> quitting(id)', () => {
        const { session, persistence } = setup();
        const { events, listener } = recorder();
        persistence.setLifecycleListener(listener);
        persistence.startAutosave();
        const id = persistence.getActiveMeetingId();
        say(session, 'x');
        vi.advanceTimersByTime(2_000);
        persistence.saveActiveMeetingOnQuit();
        expect(events.at(-1)).toEqual(['quitting', id]);
    });

    it('quit with no active meeting -> no event', () => {
        const { persistence } = setup();
        const { events, listener } = recorder();
        persistence.setLifecycleListener(listener);
        persistence.saveActiveMeetingOnQuit();
        expect(events).toEqual([]);
    });

    it('a listener that throws on every event: autosave saves, stop returns the id, each throw is logged once', async () => {
        const { session, persistence } = setup();
        persistence.setLifecycleListener(thrower());
        expect(() => persistence.startAutosave()).not.toThrow();
        const id = persistence.getActiveMeetingId();
        say(session, 'Tell me about Docker.');
        vi.advanceTimersByTime(60_000);
        expect(saveMeeting).toHaveBeenCalledTimes(1);
        const returned = await persistence.stopMeeting();
        expect(returned).toBe(id);
        await vi.advanceTimersByTimeAsync(0);
        expect(saveMeeting.mock.calls.length).toBeGreaterThan(1);
        const lines = (console.error as any).mock.calls.map((c: any[]) => String(c[0])).filter((l: string) => l.includes('[Archive] FAILED'));
        for (const ev of ['started', 'stopped', 'saved']) {
            expect(lines.filter((l: string) => l.includes(`step=listener:${ev} `))).toHaveLength(1);
        }
        expect(lines[0]).toContain('meeting=- step=listener:started reason=listener down (meeting unaffected; staging kept)');
    });

    it('throwing discarded / rotated / quitting do not break their paths', async () => {
        const { persistence } = setup();
        persistence.setLifecycleListener(thrower());
        persistence.startAutosave();
        vi.advanceTimersByTime(300);
        expect(await persistence.stopMeeting()).toBeNull();
        const m = makeManager();
        m.setMeetingLifecycleListener(thrower());
        m.startMeetingAutosave();
        expect(() => m.reset()).not.toThrow();
        expect(() => m.saveActiveMeetingOnQuit()).not.toThrow();
        const lines = (console.error as any).mock.calls.map((c: any[]) => String(c[0]));
        for (const ev of ['discarded', 'rotated', 'quitting']) {
            expect(lines.filter((l: string) => l.includes(`step=listener:${ev} `))).toHaveLength(1);
        }
    });
});

describe('autosave moment (call timings)', () => {
    it('tells the listener at every autosave and at quit, with the meeting id', () => {
        const session = new SessionTracker();
        const persistence = new MeetingPersistence(session, llm);
        const seen: string[] = [];
        persistence.setLifecycleListener({ ...recorder().listener, autosaved: (id) => { seen.push(id); } });
        persistence.autosaveNow();
        expect(seen).toEqual([]);
        persistence.startAutosave();
        persistence.autosaveNow();
        persistence.saveActiveMeetingOnQuit();
        expect(seen).toHaveLength(2);
        expect(seen[0]).toMatch(/^[0-9a-f-]{36}$/);
        persistence.stopAutosave();
    });
});
