import { describe, it, expect, vi, beforeEach } from 'vitest';

/** The native capture: the test drives its callbacks by hand. */
const native = vi.hoisted(() => ({ instances: [] as any[] }));
vi.mock('./nativeModuleLoader', () => ({
    loadNativeModule: () => ({
        MicrophoneCapture: class {
            stops = 0; onData: any; onEnded: any;
            constructor() { native.instances.push(this); }
            getSampleRate() { return 48000; }
            start(cb: any, ended: any) { this.onData = cb; this.onEnded = ended; }
            stop() { this.stops++; }
            deliver() { this.onData(null, Buffer.alloc(4, 1)); }
            fail() { this.onData(new Error('cpal error'), null); }
        },
    }),
}));

import { MicrophoneCapture } from './MicrophoneCapture';

function setup() {
    const capture = new MicrophoneCapture();
    const events: string[] = [];
    capture.on('data', () => events.push('data'));
    capture.on('error', (e: Error) => events.push(e.message));
    capture.start();
    return { capture, events, native: native.instances[native.instances.length - 1] };
}

beforeEach(() => { native.instances.length = 0; });

describe('MicrophoneCapture.drillStall (NATIVELY_FAULT_DRILL mic-stall)', () => {
    it('drops every later chunk of this instance without an error', () => {
        const s = setup();
        s.native.deliver();
        s.capture.drillStall();
        s.native.deliver();
        s.native.deliver();
        expect(s.events).toEqual(['data']);
    });
    it('leaves a new instance alone', () => {
        setup().capture.drillStall();
        const s = setup();
        s.native.deliver();
        expect(s.events).toEqual(['data']);
    });
});
