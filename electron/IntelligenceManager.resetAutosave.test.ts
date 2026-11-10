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
import { MeetingPersistence } from './MeetingPersistence';

// The real constructor reads electron.app through a CJS require that vi.mock cannot intercept, and wires the
// engine and the Groq detector; reset() only needs these three members.
function makeManager(): IntelligenceManager {
    const m: any = Object.create(IntelligenceManager.prototype);
    m.session = new SessionTracker();
    m.engine = { reset: vi.fn() };
    m.persistence = new MeetingPersistence(m.session, {} as any);
    return m;
}

const say = (m: IntelligenceManager, text: string) =>
    (m as any).session.handleTranscript({ speaker: 'interviewer', text, timestamp: Date.now(), final: true });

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

describe('IntelligenceManager.reset during an active meeting (I2)', () => {
    it('saves the pre-reset content under the old id, then keeps autosaving under a new id', () => {
        const m = makeManager();
        m.startMeetingAutosave();
        say(m, 'before the reset');
        vi.advanceTimersByTime(5_000);

        m.reset();

        // half 1: nothing lost, saved at the moment of the reset
        expect(saveMeeting).toHaveBeenCalledTimes(1);
        const before = saveMeeting.mock.calls[0][0];
        expect(before.isProcessed).toBe(false);
        expect(before.transcript.map((t: any) => t.text)).toEqual(['before the reset']);

        const line = (console.log as any).mock.calls.map((c: any[]) => String(c[0])).find((l: string) => l.startsWith('[MeetingPersistence] reset mid-meeting'));
        const newId = (m as any).persistence.activeMeetingId;
        expect(line).toBe(`[MeetingPersistence] reset mid-meeting: saved ${before.id} (1 lines), continuing as ${newId}`);

        // half 2: autosave continues with the post-reset content under a new id
        say(m, 'after the reset');
        vi.advanceTimersByTime(60_000);
        const after = saveMeeting.mock.calls.at(-1)![0];
        expect(after.id).not.toBe(before.id);
        expect(after.transcript.map((t: any) => t.text)).toEqual(['after the reset']);
        expect(saveMeeting.mock.calls.filter((c) => c[0].id === before.id)).toHaveLength(1);

        (m as any).persistence.stopAutosave();
    });

    it('a reset with no active meeting saves nothing and starts no timer', () => {
        const m = makeManager();
        say(m, 'typed outside a meeting');
        vi.advanceTimersByTime(5_000);
        m.reset();
        expect(saveMeeting).not.toHaveBeenCalled();
        expect(vi.getTimerCount()).toBe(0);
    });
});
