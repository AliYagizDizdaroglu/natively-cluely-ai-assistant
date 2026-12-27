import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';

// SPEC testset-v3 S3: every place LLMHelper builds a Google client goes through the drill wrapper.
vi.mock('electron', () => ({
    app: { getPath: vi.fn(() => 'C:/tmp'), getName: vi.fn(() => 'test'), on: vi.fn() },
    safeStorage: { isEncryptionAvailable: () => false, encryptString: (s: string) => Buffer.from(s), decryptString: (b: Buffer) => b.toString() },
    ipcMain: { handle: vi.fn(), on: vi.fn() },
}));
const sdk = vi.hoisted(() => ({ calls: [] as string[], built: [] as any[] }));
vi.mock('@google/genai', () => ({
    GoogleGenAI: vi.fn(function () {
        const generateContent = async () => { sdk.calls.push('full'); return { text: 'ok' }; };
        const generateContentStream = async () => { sdk.calls.push('stream'); return {}; };
        const c = { models: { generateContent, generateContentStream }, orig: { generateContent, generateContentStream } };
        sdk.built.push(c);
        return c;
    }),
}));

import { LLMHelper } from '../LLMHelper';
import { armDrillOut, clearDrillOut } from './drillOut';

const ok = { packaged: false, harness: true };
beforeEach(() => {
    sdk.calls.length = 0; sdk.built.length = 0;
    for (const l of ['log', 'warn', 'error'] as const) vi.spyOn(console, l).mockImplementation(() => {});
});
afterEach(() => { clearDrillOut(); delete process.env.NATIVELY_DRILL_OUT; vi.restoreAllMocks(); });

/** All five construction places: constructor (2), setApiKey (2), switchToGemini (1). */
async function buildAll() {
    const h = new LLMHelper('k');
    expect((h as any).client).toBe(sdk.built[0]);   // the helper holds the object checked below
    h.setApiKey('k2');
    await h.switchToGemini('k3');
    expect(sdk.built).toHaveLength(5);
    return h;
}

describe('LLMHelper Google clients', () => {
    it('unset: every client keeps the SDK methods it was built with', async () => {
        await buildAll();
        for (const c of sdk.built) {
            expect(c.models.generateContent).toBe(c.orig.generateContent);
            expect(c.models.generateContentStream).toBe(c.orig.generateContentStream);
        }
    });
    it('writers armed: every client refuses with 503, also the robust client handed to the knowledge code', async () => {
        process.env.NATIVELY_DRILL_OUT = 'writers';
        const h = await buildAll();
        armDrillOut('writers', ok);
        for (const c of sdk.built) {
            await expect(c.models.generateContent({ contents: 't' })).rejects.toMatchObject({ status: 503 });
            await expect(c.models.generateContentStream({ contents: 't' })).rejects.toMatchObject({ status: 503 });
        }
        await expect(h.getGeminiClient()!.models.generateContent({ model: 'm', contents: 't' } as never)).rejects.toThrow('503');
        expect(sdk.calls).toEqual([]);
    });
});
