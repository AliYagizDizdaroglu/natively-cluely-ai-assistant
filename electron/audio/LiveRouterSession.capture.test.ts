// R1 L5: the router's system instruction, candidate context included, reaches the prompt archive once per session.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { LiveRouterSession } from './LiveRouterSession';
import { setPromptArchiveSink } from '../llm/promptCapture';

afterEach(() => setPromptArchiveSink(null));

describe('router system instruction capture', () => {
    it('once, with the context, even across reconnects', async () => {
        vi.useFakeTimers();
        try {
            const lines: any[] = [];
            setPromptArchiveSink((l) => lines.push(l));
            let cb: any; let sent: any; let n = 0;
            const s = new LiveRouterSession({
                getApiKey: () => 'fake-key-xyz', getContext: () => 'SYNTHETIC CONTEXT', log: () => {},
                connectFn: (async (p: any) => { n++; cb = p.callbacks; sent = p.config; return { sendRealtimeInput: () => {}, close: () => {} }; }) as any,
            });
            await s.start();
            cb.onclose({ reason: 'x' });
            await vi.advanceTimersByTimeAsync(2000);
            expect(n).toBeGreaterThan(1);
            expect(lines).toHaveLength(1);
            expect(lines[0]).toMatchObject({ leg: 'router-system', user: '', system: sent.systemInstruction.parts[0].text });
            expect(lines[0].system).toContain('SYNTHETIC CONTEXT');
            expect(JSON.stringify(lines)).not.toContain('fake-key-xyz');
            s.stop();
        } finally { vi.useRealTimers(); }
    });
});
