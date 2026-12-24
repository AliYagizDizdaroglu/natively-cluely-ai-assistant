import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/** The native capture: one object, a new stream per start(), the rate published by the stream's own thread. */
const native = vi.hoisted(() => ({ rate: 48000, instances: [] as any[] }));
vi.mock('./nativeModuleLoader', () => ({
    loadNativeModule: () => ({
        SystemAudioCapture: class {
            rate = 48000; running = false; stops = 0; onData: any;
            constructor() { native.instances.push(this); }
            getSampleRate() { return this.rate; }
            start(cb: any) { if (this.running) throw new Error('Capture already running'); this.running = true; this.onData = cb; }
            stop() { this.stops++; this.running = false; }
            deliver() { this.rate = native.rate; this.onData(null, Buffer.alloc(4, 1)); }
        },
    }),
}));

import { SystemAudioCapture } from './SystemAudioCapture';

function setup() {
    const capture = new SystemAudioCapture();
    const events: string[] = [];
    capture.on('sample_rate_changed', (r: number) => events.push(`rate ${r}`));
    // main.ts's tees read the rate on every chunk; that read must not swallow the change.
    capture.on('data', () => events.push(`data at ${capture.getSampleRate()}`));
    const errors: Error[] = [];
    capture.on('error', (e: Error) => errors.push(e));
    return { capture, events, errors, native: () => native.instances[native.instances.length - 1] };
}

describe('SystemAudioCapture.restart', () => {
    beforeEach(() => { vi.useFakeTimers(); native.rate = 48000; native.instances.length = 0; });
    afterEach(() => vi.useRealTimers());

    it('announces the new device\'s rate before its first chunk, even though the chunk handlers read the rate first', () => {
        const s = setup();
        s.capture.start();
        s.native().deliver();
        native.rate = 44100;
        s.capture.restart();
        s.events.length = 0;
        s.native().deliver();
        s.native().deliver();
        vi.advanceTimersByTime(9000);
        expect(s.events).toEqual(['rate 44100', 'data at 44100', 'data at 44100']);
    });

    it('announces it from the rate poll when the new device is silent', () => {
        const s = setup();
        s.capture.start();
        s.native().deliver();
        s.capture.restart();
        s.events.length = 0;
        s.native().rate = 96000;
        vi.advanceTimersByTime(1000);
        expect(s.events).toEqual(['rate 96000']);
    });

    it('drops what the old stream still had queued', () => {
        const s = setup();
        s.capture.start();
        const oldCallback = s.native().onData;
        s.capture.restart();
        s.events.length = 0;
        oldCallback(null, Buffer.alloc(4, 1));
        oldCallback(new Error('old stream'), null);
        expect(s.events).toEqual([]);
        expect(s.errors).toEqual([]);
    });

    it('revives a capture that died with an error, without raising another error', () => {
        const s = setup();
        s.capture.start();
        s.native().onData(new Error('device lost'), null);
        s.errors.length = 0;
        s.capture.restart();
        s.native().deliver();
        expect(s.errors).toEqual([]);
        expect(s.events).toContain('data at 48000');
    });
});
