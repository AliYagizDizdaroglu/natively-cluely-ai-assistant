import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import Module from 'node:module';
import { armDrillOut, clearDrillOut } from './drillOut';
import { LiveRouterSession } from '../audio/LiveRouterSession';
import { GeminiLiveRouter } from '../audio/GeminiLiveRouter';
import { GroqDetectionClient } from './GroqDetectionClient';
import { GeminiEmbeddingProvider } from '../rag/providers/GeminiEmbeddingProvider';
import { SWITCH_NAMES } from '../archive/setupInfo';

// SPEC testset-v3 S3: each hook of NATIVELY_DRILL_OUT, unarmed (as before) and armed. main.ts has no unit harness: pinned on its source.
const ok = { packaged: false, harness: true };
const sdkConnect = vi.fn(async () => ({ sendRealtimeInput() {}, sendToolResponse() {}, close() {} }));
// The default connect functions `require` the SDK lazily; vi.mock does not reach a require.
const load = (Module as any)._load;
let lines: string[] = [];
beforeEach(() => {
    lines = [];
    sdkConnect.mockClear();
    (Module as any)._load = function (request: string, ...rest: unknown[]) {
        if (request === '@google/genai') return { GoogleGenAI: class { live = { connect: sdkConnect }; } };
        return load.call(this, request, ...rest);
    };
    for (const l of ['log', 'warn', 'error'] as const) vi.spyOn(console, l).mockImplementation((...a: unknown[]) => { lines.push(a.join(' ')); });
});
afterEach(() => { (Module as any)._load = load; clearDrillOut(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const fired = (part: string) => lines.filter((l) => l.startsWith(`[Drill] out fired part=${part} `));
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('router: 4 Live never connects', () => {
    const start = async () => {
        const s = new LiveRouterSession({ getApiKey: () => 'k', getContext: () => '', model: 'gemini-4-live', log: (l) => lines.push(l) });
        await s.start(); await tick();
        return s;
    };
    it('unarmed: the SDK is asked to connect, no drill line', async () => {
        const s = await start();
        expect(sdkConnect).toHaveBeenCalledTimes(1);
        expect(lines.some((l) => l.includes('[Drill]'))).toBe(false);
        s.stop();
    });
    it('armed: no SDK call, not up, one fired line', async () => {
        armDrillOut('router', ok);
        const s = await start();
        expect(sdkConnect).not.toHaveBeenCalled();
        expect(s.isUp()).toBe(false);
        expect(fired('router')).toEqual(['[Drill] out fired part=router n=1']);
        s.stop();
    });
});

describe('ear: the 3.1 listener never connects', () => {
    it('unarmed: the SDK is asked to connect, no drill line', async () => {
        const r = new GeminiLiveRouter(() => 'k');
        await r.start(); await tick();
        expect(sdkConnect).toHaveBeenCalledTimes(1);
        expect(lines.some((l) => l.includes('[Drill]'))).toBe(false);
        r.stop();
    });
    it('armed: no SDK call, never connected, one fired line', async () => {
        armDrillOut('ear', ok);
        const r = new GeminiLiveRouter(() => 'k');
        const states: string[] = [];
        r.on('status', (s) => states.push(s.state));
        await r.start(); await tick();
        expect(sdkConnect).not.toHaveBeenCalled();
        expect(states).not.toContain('connected');
        expect(fired('ear')).toEqual(['[Drill] out fired part=ear n=1']);
        r.stop();
    });
});

describe('groq: refused with 429, no network', () => {
    const input = { recentInterviewerTranscript: 'x', fullConversationContext: 'x' };
    const answer = JSON.stringify({ detected: true, question: 'q?', intent: 'verbal', confidence: 0.9 });
    const stubFetch = () => {
        const f = vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: answer } }] }), { status: 200 }));
        vi.stubGlobal('fetch', f);
        return f;
    };
    it('unarmed: one fetch and its answer, no drill line', async () => {
        const f = stubFetch();
        await expect(new GroqDetectionClient({ getApiKey: () => 'k' }).detect(input)).resolves.toMatchObject({ detected: true });
        expect(f).toHaveBeenCalledTimes(1);
        expect(lines.some((l) => l.includes('[Drill]'))).toBe(false);
    });
    it('armed: null through the real 429 path, fetch never called', async () => {
        const f = stubFetch();
        armDrillOut('groq', ok);
        await expect(new GroqDetectionClient({ getApiKey: () => 'k' }).detect(input)).resolves.toBeNull();
        expect(f).not.toHaveBeenCalled();
        expect(lines.some((l) => l.includes('HTTP 429'))).toBe(true);
        expect(lines.some((l) => l.includes('Rate limited (429'))).toBe(true);
        expect(fired('groq')).toEqual(['[Drill] out fired part=groq n=1']);
    });
});

describe('embed: the lookup request fails', () => {
    const stubFetch = () => {
        const f = vi.fn(async () => new Response(JSON.stringify({ embedding: { values: [1, 2] } }), { status: 200 }));
        vi.stubGlobal('fetch', f);
        return f;
    };
    it('unarmed: the request is sent and its vector returned', async () => {
        const f = stubFetch();
        await expect(new GeminiEmbeddingProvider('k').embedQuery('t')).resolves.toEqual([1, 2]);
        expect(f).toHaveBeenCalledTimes(1);
        expect(lines).toEqual([]);
    });
    it('armed: throws as a failed request does, fetch never called', async () => {
        const f = stubFetch();
        armDrillOut('embed', ok);
        await expect(new GeminiEmbeddingProvider('k').embedQuery('t')).rejects.toThrow('Gemini embedding failed: Service Unavailable');
        expect(f).not.toHaveBeenCalled();
        expect(fired('embed')).toEqual(['[Drill] out fired part=embed n=1']);
    });
});

describe('main.ts wiring and switch names', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'main.ts'), 'utf8');
    const lines_ = src.split('\n').map((l) => l.trim());
    const at = (l: string) => lines_.indexOf(l);
    it('armed only when the variable is set, at meeting start and before the first Google request (the warmth heartbeat)', () => {
        const a = at("if (process.env.NATIVELY_DRILL_OUT) armDrillOut(process.env.NATIVELY_DRILL_OUT, { packaged: app.isPackaged, harness: process.env.NATIVELY_AUTOSTART_MEETING === '1' });");
        expect(a).toBeGreaterThan(at('this.isMeetingActive = true;'));
        expect(a).toBeLessThan(at('this.processingHelper.getLLMHelper().startWarmthHeartbeat();'));
        expect(a).toBeGreaterThan(-1);
    });
    it('totals at meeting end, after the sessions are stopped, and at a quit with the meeting open', () => {
        expect(lines_.filter((x) => x.startsWith('clearDrillOut();')).length).toBe(2);
        expect(at('clearDrillOut();')).toBeGreaterThan(at('this.stopRouterSession();'));
        expect(lines_.findIndex((x) => x.startsWith('clearDrillOut();   //'))).toBeGreaterThan(at('appState.setQuitting(true);'));
    });
    it('the page port is set before whenReady, from the gated helper only', () => {
        const d = at("const debugPort = drillDebugPort(process.env.NATIVELY_DEBUG_PORT, { packaged: app.isPackaged, harness: process.env.NATIVELY_AUTOSTART_MEETING === '1' });");
        expect(d).toBeGreaterThan(-1);
        expect(lines_[d + 1]).toBe("if (debugPort) app.commandLine.appendSwitch('remote-debugging-port', debugPort);");
        expect(d).toBeLessThan(at('await app.whenReady()'));
        expect(src.match(/remote-debugging-port/g)?.length).toBe(1);
    });
    it('both names are recorded in the archive manifest', () => {
        expect(SWITCH_NAMES).toContain('NATIVELY_DRILL_OUT');
        expect(SWITCH_NAMES).toContain('NATIVELY_DEBUG_PORT');
    });
});
