import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { parseDrillOut, armDrillOut, clearDrillOut, drillOutFired, drillGoogleClient, drillDebugPort } from './drillOut';

// SPEC testset-v3 S3: NATIVELY_DRILL_OUT (parts out from meeting start to end) and NATIVELY_DEBUG_PORT, both harness only.
const ok = { packaged: false, harness: true };
let lines: string[] = [];
beforeEach(() => {
    lines = [];
    for (const l of ['log', 'error'] as const) vi.spyOn(console, l).mockImplementation((...a: unknown[]) => { lines.push(a.join(' ')); });
});
afterEach(() => { clearDrillOut(); delete process.env.NATIVELY_DRILL_OUT; vi.restoreAllMocks(); });

describe('parseDrillOut', () => {
    it('takes each part, a comma list, and google = everything except groq', () => {
        for (const p of ['router', 'ear', 'groq', 'writers', 'shots', 'embed']) expect(parseDrillOut(p, ok)).toEqual({ ok: true, parts: [p] });
        expect(parseDrillOut('router,groq', ok)).toEqual({ ok: true, parts: ['router', 'groq'] });
        expect(parseDrillOut('google', ok)).toEqual({ ok: true, parts: ['router', 'ear', 'writers', 'shots', 'embed'] });
        expect(parseDrillOut('google,writers,groq', ok)).toEqual({ ok: true, parts: ['router', 'ear', 'writers', 'shots', 'embed', 'groq'] });
    });
    it('refuses packaged, then not-harness, then a misspelt, empty, spaced or repeated name, and arms nothing', () => {
        expect(parseDrillOut('nonsense', { packaged: true, harness: false })).toEqual({ ok: false, reason: 'packaged' });
        expect(parseDrillOut('nonsense', { packaged: false, harness: false })).toEqual({ ok: false, reason: 'not-harness' });
        for (const [spec, token] of [['writer', 'writer'], ['router,gooogle', 'gooogle'], ['Router', 'Router'], ['router, ear', ' ear'], ['router,', ''], ['ear,ear', 'ear']]) {
            expect(parseDrillOut(spec, ok)).toEqual({ ok: false, reason: 'parse', token });
        }
    });
});

describe('armDrillOut / drillOutFired / clearDrillOut', () => {
    it('unarmed: nothing fires and nothing is logged, at a hit or at the end', () => {
        for (const p of ['router', 'ear', 'groq', 'writers', 'shots', 'embed'] as const) expect(drillOutFired(p)).toBe(false);
        clearDrillOut();
        expect(lines).toEqual([]);
    });
    it('a refusal says why on console.error, arms nothing, and drops what an earlier meeting armed', () => {
        expect(armDrillOut('router', ok)).toBe(true);
        lines.length = 0;
        expect(armDrillOut('routr', ok)).toBe(false);
        expect(lines).toContain('[Drill] refused reason=parse routr');
        expect(console.error).toHaveBeenCalledWith('[Drill] refused reason=parse routr');
        expect(drillOutFired('router')).toBe(false);
        expect(armDrillOut('router', { packaged: true, harness: true })).toBe(false);
        expect(lines).toContain('[Drill] refused reason=packaged');
    });
    it('logs armed with the spec as given, then fired n for the first five and every tenth, then totals once', () => {
        armDrillOut('writers,groq', ok);
        expect(lines).toEqual(['[Drill] out armed writers,groq']);
        lines.length = 0;
        expect(drillOutFired('ear')).toBe(false);
        for (let i = 0; i < 23; i++) expect(drillOutFired('writers')).toBe(true);
        expect(lines).toEqual([1, 2, 3, 4, 5, 10, 20].map((n) => `[Drill] out fired part=writers n=${n}`));
        lines.length = 0;
        clearDrillOut(); clearDrillOut();
        expect(lines).toEqual(['[Drill] out total part=writers n=23', '[Drill] out total part=groq n=0']);
        expect(drillOutFired('writers')).toBe(false);
    });
    it('arming again restarts the counts', () => {
        armDrillOut('ear', ok); drillOutFired('ear');
        armDrillOut('ear', ok); lines.length = 0;
        drillOutFired('ear');
        expect(lines).toEqual(['[Drill] out fired part=ear n=1']);
    });
});

const image = { inlineData: { mimeType: 'image/png', data: 'x' } };
const fakeClient = () => {
    const generateContent = vi.fn(async (_args?: unknown) => 'full');
    const generateContentStream = vi.fn(async (_args?: unknown) => 'stream');
    return { client: { models: { generateContent, generateContentStream } }, generateContent, generateContentStream };
};

describe('drillGoogleClient', () => {
    it('unset variable: the same object with the same methods', () => {
        const f = fakeClient();
        const models = f.client.models;
        expect(drillGoogleClient(f.client)).toBe(f.client);
        expect(f.client.models).toBe(models);
        expect(f.client.models.generateContent).toBe(f.generateContent);
        expect(f.client.models.generateContentStream).toBe(f.generateContentStream);
    });
    it('set but not armed (before the meeting): requests go through with their arguments', async () => {
        process.env.NATIVELY_DRILL_OUT = 'writers';
        const f = fakeClient();
        const args = { model: 'm', contents: [{ text: 't' }] };
        await expect(drillGoogleClient(f.client).models.generateContent(args as never)).resolves.toBe('full');
        await expect(f.client.models.generateContentStream(args as never)).resolves.toBe('stream');
        expect(f.generateContent).toHaveBeenCalledWith(args);
        expect(f.generateContentStream).toHaveBeenCalledWith(args);
        expect(lines).toEqual([]);
    });
    it('writers: a request without an image fails with 503 on both methods and never reaches the SDK; with an image it goes through', async () => {
        process.env.NATIVELY_DRILL_OUT = 'writers';
        const f = fakeClient();
        const c = drillGoogleClient(f.client);
        armDrillOut('writers', ok);
        await expect(c.models.generateContent({ contents: 'plain' } as never)).rejects.toMatchObject({ status: 503, message: expect.stringContaining('503') });
        await expect(c.models.generateContentStream({ contents: [{ role: 'user', parts: [{ text: 't' }] }] } as never)).rejects.toMatchObject({ status: 503 });
        expect(f.generateContent).not.toHaveBeenCalled();
        expect(f.generateContentStream).not.toHaveBeenCalled();
        await expect(c.models.generateContentStream({ contents: [{ text: 't' }, image] } as never)).resolves.toBe('stream');
        expect(lines.filter((l) => l.includes('fired'))).toEqual(['[Drill] out fired part=writers n=1', '[Drill] out fired part=writers n=2']);
    });
    it('shots: only requests with an image fail, in every shape an image arrives in', async () => {
        process.env.NATIVELY_DRILL_OUT = 'shots';
        const f = fakeClient();
        const c = drillGoogleClient(f.client);
        armDrillOut('shots', ok);
        for (const contents of [[{ text: 't' }, image], [image], [{ role: 'user', parts: [{ text: 't' }, image] }], { parts: [image] }, [{ fileData: { fileUri: 'u' } }]]) {
            await expect(c.models.generateContent({ model: 'gemma-x', contents } as never)).rejects.toMatchObject({ status: 503 });
        }
        expect(f.generateContent).not.toHaveBeenCalled();
        await expect(c.models.generateContent({ contents: [{ text: 't' }] } as never)).resolves.toBe('full');
        expect(lines.filter((l) => l.includes('fired')).length).toBe(5);
        expect(lines).toContain('[Drill] out fired part=shots n=5');
    });
    it('a client with only one of the methods (a test stub) is left usable', () => {
        process.env.NATIVELY_DRILL_OUT = 'writers';
        const c = drillGoogleClient({ models: { generateContentStream: async () => 'stream' } }) as { models: { generateContent?: unknown } };
        expect(c.models.generateContent).toBeUndefined();
    });
});

describe('drillDebugPort', () => {
    it('unset or empty: null and silent', () => {
        expect(drillDebugPort(undefined, ok)).toBeNull();
        expect(drillDebugPort('', ok)).toBeNull();
        expect(lines).toEqual([]);
    });
    it('opens only unpackaged with a harness start, for a whole port number', () => {
        expect(drillDebugPort('9333', ok)).toBe('9333');
        expect(lines).toEqual(['[Drill] debug port 9333']);
        expect(drillDebugPort('9333', { packaged: true, harness: true })).toBeNull();
        expect(drillDebugPort('9333', { packaged: false, harness: false })).toBeNull();
        for (const bad of ['abc', '0', '70000', '93.3', ' 9333']) expect(drillDebugPort(bad, ok)).toBeNull();
        expect(lines).toContain('[Drill] refused reason=packaged');
        expect(lines).toContain('[Drill] refused reason=not-harness');
        expect(lines).toContain('[Drill] refused reason=parse abc');
    });
});
