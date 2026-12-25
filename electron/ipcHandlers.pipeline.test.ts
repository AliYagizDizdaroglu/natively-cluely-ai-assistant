import { describe, it, expect, vi, beforeEach } from 'vitest';

const handlers = vi.hoisted(() => new Map<string, (event: unknown, ...args: unknown[]) => unknown>());
vi.mock('electron', () => ({
    app: { getPath: vi.fn(() => 'C:/tmp'), getName: vi.fn(() => 'test'), on: vi.fn() },
    safeStorage: { isEncryptionAvailable: () => false, encryptString: (s: string) => Buffer.from(s), decryptString: (b: Buffer) => b.toString() },
    ipcMain: { handle: (channel: string, listener: (event: unknown, ...args: unknown[]) => unknown) => { handlers.set(channel, listener); }, removeHandler: vi.fn(), on: vi.fn() },
}));

import { initializeIpcHandlers } from './ipcHandlers';

const getPipelineStatus = vi.fn(() => ({ version: 1, source: 'default' }));
const setPipelineVersion = vi.fn((v: 1 | 2) => ({ version: v, source: 'setting' }));

describe('pipeline:get / pipeline:set', () => {
    beforeEach(() => {
        handlers.clear();
        setPipelineVersion.mockClear();
        initializeIpcHandlers({ getPipelineStatus, setPipelineVersion, getFadeManager: () => ({ onStateChange: () => {} }) } as any);
    });
    it('get returns what AppState says', async () => {
        expect(await handlers.get('pipeline:get')!({})).toEqual({ version: 1, source: 'default' });
    });
    it('set passes 1 or 2 on and returns what AppState resolved', async () => {
        expect(await handlers.get('pipeline:set')!({}, 2)).toEqual({ version: 2, source: 'setting' });
        expect(setPipelineVersion).toHaveBeenCalledWith(2);
    });
    it.each([0, 3, '2', undefined, null])('refuses %j loudly and changes nothing', async (bad) => {
        await expect(async () => handlers.get('pipeline:set')!({}, bad)).rejects.toThrow(/version must be 1 or 2/);
        expect(setPipelineVersion).not.toHaveBeenCalled();
    });
});

describe('reset-intelligence', () => {
    it('empties the session and tells AppState that nothing is on screen', async () => {
        handlers.clear();
        const reset = vi.fn(), forgetShownAnswers = vi.fn();
        initializeIpcHandlers({ getIntelligenceManager: () => ({ reset }), forgetShownAnswers, getFadeManager: () => ({ onStateChange: () => {} }) } as any);
        expect(await handlers.get('reset-intelligence')!({})).toEqual({ success: true });
        expect(reset).toHaveBeenCalledOnce();
        expect(forgetShownAnswers).toHaveBeenCalledOnce();
    });
});
