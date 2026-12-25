import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('electron', () => ({
    app: { isPackaged: false, getPath: vi.fn(() => 'C:/tmp'), getName: vi.fn(() => 'test'), on: vi.fn() },
    safeStorage: { isEncryptionAvailable: () => false, encryptString: (s: string) => Buffer.from(s), decryptString: (b: Buffer) => b.toString() },
    ipcMain: { handle: vi.fn(), on: vi.fn() },
    BrowserWindow: { getAllWindows: (): any[] => [] },
}));

import { IntelligenceManager } from './IntelligenceManager';
import { QuestionDetector } from './services/QuestionDetector';
import { CredentialsManager } from './services/CredentialsManager';

const client = { detect: vi.fn(async () => ({ detected: false, question: '', intent: 'verbal' as const, confidence: 0.9 })) };
// The real constructor cannot run under vitest (see IntelligenceManager.resetAutosave.test.ts): only the members used.
function makeManager(enabled = true) {
    const m: any = Object.create(IntelligenceManager.prototype);
    m.detectionClient = client;
    m.questionDetector = new QuestionDetector({ client, snapshotProvider: { getRecentInterviewerTranscript: () => '', getContextSnapshot: () => '' }, onChip: () => {} });
    m.questionDetector.setEnabled(enabled);
    m.getFormattedContext = vi.fn((s: number) => `CONTEXT-${s}`);
    return m as IntelligenceManager & Record<string, any>;
}
const current = (m: any) => m.questionDetector.opts.client;

const bodies: any[] = [];
let hang = false;
beforeEach(() => {
    bodies.length = 0; hang = false; client.detect.mockClear();
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(CredentialsManager, 'getInstance').mockReturnValue({ getGroqSttApiKey: () => 'test-key' } as any);
    vi.stubGlobal('fetch', vi.fn((_u: string, init: any) => {
        bodies.push(JSON.parse(init.body));
        if (hang) return new Promise((_r, reject) => init.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
        return Promise.resolve({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ detected: true, question: 'why use kafka', intent: 'verbal', confidence: 0.8 }) } }] }) });
    }));
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('setDetectorGroq', () => {
    it('V1 to V2 to V1: Version 1 gets today\'s client object itself, Version 2 one that says unavailable', async () => {
        const m = makeManager();
        expect(current(m)).toBe(client);
        m.setDetectorGroq(false);
        expect(current(m)).not.toBe(client);
        await expect(current(m).detect({})).resolves.toBeNull();
        expect(client.detect).not.toHaveBeenCalled();
        m.setDetectorGroq(true);
        expect(current(m)).toBe(client);
    });
    it('the constructor keeps the client it built the detector with (source pin)', () => {
        const src = fs.readFileSync(path.resolve(__dirname, 'IntelligenceManager.ts'), 'utf8');
        expect(src).toContain('this.detectionClient = detectionClient;');
        expect(src).toContain('client: detectionClient,');
    });
});

describe('askGroqOnce', () => {
    it('sends the text with the last 60 s of context, also while the detector client is replaced', async () => {
        const m = makeManager();
        m.setDetectorGroq(false);
        await expect(m.askGroqOnce('why use kafka')).resolves.toMatchObject({ detected: true, question: 'why use kafka' });
        expect(bodies).toHaveLength(1);
        const user = bodies[0].messages[1].content as string;
        expect(user).toContain('why use kafka');
        expect(user).toContain('CONTEXT-60');
        expect(client.detect).not.toHaveBeenCalled();
    });
    it('gives up after 3 s with null', async () => {
        vi.useFakeTimers();
        hang = true;
        let out: unknown = 'pending';
        void makeManager().askGroqOnce('why use kafka').then((r) => { out = r; });
        await vi.advanceTimersByTimeAsync(2999);
        expect(out).toBe('pending');
        await vi.advanceTimersByTimeAsync(1);
        expect(out).toBeNull();
    });
    it('muted detection: null and no request', async () => {
        await expect(makeManager(false).askGroqOnce('why use kafka')).resolves.toBeNull();
        expect(bodies).toEqual([]);
    });
});
