import { describe, it, expect, vi, beforeEach, afterEach, afterAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** The native capture: the test drives its callbacks by hand. Each instance opens at `native.rate`. */
const native = vi.hoisted(() => ({ rate: 48000, instances: [] as any[] }));
vi.mock('./nativeModuleLoader', () => ({
    loadNativeModule: () => ({
        MicrophoneCapture: class {
            rate = native.rate; onData: any;
            constructor() { native.instances.push(this); }
            getSampleRate() { return this.rate; }
            start(cb: any) { this.onData = cb; }
            stop() {}
            deliver(value: number, samples: number) {
                const b = Buffer.alloc(samples * 2);
                for (let i = 0; i < samples; i++) b.writeInt16LE(value, i * 2);
                this.onData(null, b);
            }
        },
    }),
}));

import { MicRecovery } from './micRecovery';
import { MicrophoneCapture } from './MicrophoneCapture';
import { AudioTrackWriter } from '../archive/AudioTrackWriter';

let blocked = false;
let openError: Error | null = null;
let errorOnStart: string | null = null;
let opens: number[] = [];   // seconds after arm
let lines: string[] = [];
let t0 = 0;
let recovery: MicRecovery;

function make() {
    recovery = new MicRecovery({
        blocked: () => blocked,
        reopen: () => {
            opens.push((Date.now() - t0) / 1000);
            if (openError) throw openError;
            if (errorOnStart) recovery.failed(errorOnStart);   // MicrophoneCapture.start() reports by emitting 'error', synchronously
        },
        log: (line) => lines.push(line),
    });
    return recovery;
}
const run = (sec: number) => vi.advanceTimersByTime(sec * 1000);
/** A healthy mic: a chunk every 100 ms. */
const talk = (sec: number) => { for (let i = 0; i < sec * 10; i++) { recovery.chunk(); vi.advanceTimersByTime(100); } };
const stallLines = () => lines.filter((l) => l.includes('no microphone audio'));

beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 24, 12, 0, 0));
    t0 = Date.now();
    blocked = false; openError = null; errorOnStart = null; opens = []; lines = [];
    native.rate = 48000; native.instances.length = 0;
    make().arm();
});
afterEach(() => { recovery.disarm(); vi.useRealTimers(); });

describe('MicRecovery: a microphone that goes quiet without an error', () => {
    it('a mic that keeps sending is left alone', () => {
        talk(120);
        expect(opens).toEqual([]);
        expect(lines).toEqual([]);
    });
    it('15 s without a chunk: one log line, then the reopen 1.5 s later', () => {
        talk(10);
        run(14);
        expect(stallLines()).toEqual([]);
        run(2);
        expect(stallLines()).toEqual(['[MicRecovery] no microphone audio for 15 s -> restarting']);
        expect(opens).toEqual([]);   // the 1.5 s wait
        run(2);
        expect(opens).toHaveLength(1);
        expect(lines[lines.length - 1]).toMatch(/^\[MicRecovery\] MicrophoneCapture restarted successfully/);
    });
    it('before the first chunk it waits 30 s', () => {
        run(30);
        expect(stallLines()).toEqual([]);
        run(3);
        expect(opens).toHaveLength(1);
    });
    it('a reopen that keeps throwing: three tries at the fast pace, then one per 2 min, with no give-up', () => {
        openError = new Error('No input device found');
        run(3600);
        const gaps = opens.slice(1).map((t, i) => t - opens[i]);
        expect(gaps.slice(0, 2).every((g) => g >= 30 && g <= 35)).toBe(true);
        expect(Math.min(...gaps.slice(2))).toBeGreaterThanOrEqual(120);
        expect(Math.max(...gaps.slice(2))).toBeLessThanOrEqual(125);
        expect(opens.length).toBeGreaterThanOrEqual(30);
        expect(opens.length).toBeLessThanOrEqual(32);
        expect(lines.filter((l) => l.includes('failed')).length).toBe(opens.length);
    });
    it('a chunk brings the fast pace back', () => {
        openError = new Error('No input device found');
        run(600);
        talk(5);
        const before = opens.length;
        run(20);
        expect(opens.length).toBe(before + 1);
    });
    it('a mic that is back during the 1.5 s wait is not torn down', () => {
        talk(10);
        run(16);
        expect(stallLines()).toHaveLength(1);
        talk(30);
        expect(opens).toEqual([]);
    });
    it('a chunk during the wait after an error does not cancel that restart', () => {
        talk(10);
        recovery.failed('cpal error');
        talk(5);
        expect(opens).toHaveLength(1);
    });
});

describe('MicRecovery: an error from the capture', () => {
    it('reopens after 1.5 s, at once', () => {
        talk(10);
        recovery.failed('cpal error');
        expect(lines).toEqual(['[MicRecovery] MicrophoneCapture error — attempting recovery #1: cpal error']);
        run(2);
        expect(opens).toEqual([11.5]);
    });
    it('a second error during the wait starts nothing', () => {
        talk(10);
        recovery.failed('cpal error');
        recovery.failed('cpal error');
        run(5);
        expect(opens).toHaveLength(1);
    });
    it('an error right after a reopen is not retried in a tight loop, and is not forgotten', () => {
        talk(10);
        recovery.failed('cpal error');
        run(2);
        recovery.chunk();            // the new one spoke once
        recovery.failed('cpal error');
        run(12);
        expect(opens).toHaveLength(1);
        run(6);
        expect(opens).toHaveLength(2);
    });
    it('a start that reports an error counts as a failed attempt and is retried slowly', () => {
        errorOnStart = 'start failed';
        talk(10);
        recovery.failed('cpal error');
        run(3600);
        const gaps = opens.slice(1).map((t, i) => t - opens[i]);
        expect(gaps.length).toBeGreaterThanOrEqual(28);
        expect(opens.length).toBeLessThanOrEqual(33);
        expect(Math.min(...gaps)).toBeGreaterThanOrEqual(15);
        expect(lines.some((l) => l.includes('restarted successfully'))).toBe(false);
        expect(lines.some((l) => l.includes('failed: start failed'))).toBe(true);
    });
});

describe('MicRecovery: when it must not act', () => {
    it('never after disarm, neither a stall nor an error', () => {
        talk(5);
        recovery.disarm();
        recovery.failed('late');
        run(300);
        expect(opens).toEqual([]);
        expect(lines).toEqual([]);
    });
    it('a disarm during the 1.5 s wait cancels the reopen', () => {
        talk(5);
        recovery.failed('cpal error');
        run(1);
        recovery.disarm();
        run(10);
        expect(opens).toEqual([]);
    });
    it('a re-arm (next meeting) during the wait does not run the old reopen', () => {
        recovery.failed('cpal error');
        recovery.arm();
        run(5);
        expect(opens).toEqual([]);
    });
    it('not while blocked (audio test), and then once', () => {
        talk(5);
        blocked = true;
        run(120);
        recovery.failed('cpal error');
        expect(opens).toEqual([]);
        blocked = false;
        run(5);
        expect(opens).toHaveLength(1);
    });
    it('blocked during the wait: the reopen waits until it is free', () => {
        talk(5);
        recovery.failed('cpal error');
        blocked = true;
        run(30);
        expect(opens).toEqual([]);
        blocked = false;
        run(5);
        expect(opens).toHaveLength(1);
    });
    it('after a PC sleep a healthy mic is not restarted', () => {
        talk(10);
        vi.setSystemTime(Date.now() + 3_600_000);
        run(1);
        talk(30);
        expect(opens).toEqual([]);
    });
    it('after a PC sleep a dead mic is restarted once, 15 s after waking', () => {
        talk(10);
        vi.setSystemTime(Date.now() + 3_600_000);
        run(14);
        expect(stallLines()).toEqual([]);
        run(8);
        expect(opens).toHaveLength(1);
    });
});

describe('a reopened mic at another sample rate, on the archive track', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mic-rate-'));
    afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

    it('the old instance delivers nothing after the swap, the hole is padded, and each chunk is read at its own rate', () => {
        const written: Buffer[] = [];
        const writer = new AudioTrackWriter(path.join(dir, 'me.wav'), t0, () => ({
            write: (c: Buffer) => { written.push(Buffer.from(c)); return true; },
            end: () => {}, on: () => {}, once: () => {}, removeListener: () => {}, writableLength: 0,
        }), { meetingId: 'm', track: 'me' });
        const rates: number[] = [];
        let mic: MicrophoneCapture;
        const open = () => {
            mic = new MicrophoneCapture();
            mic.on('data', (chunk: Buffer) => { rates.push(mic.getSampleRate()); writer.write(chunk, mic.getSampleRate(), Date.now()); });
            mic.start();
        };
        open();
        const old = native.instances[0];
        vi.advanceTimersByTime(20);
        old.deliver(1000, 960);                 // 20 ms at 48 kHz

        // what main.reopenMicrophone does: destroy, new instance, markGap
        native.rate = 16000;
        mic!.destroy();
        open();
        writer.markGap();
        vi.advanceTimersByTime(1500);
        old.deliver(1000, 960);                 // queued by the old native thread: must not reach the track
        native.instances[1].deliver(2000, 320); // 20 ms at 16 kHz

        expect(rates).toEqual([48000, 16000]);
        const s = writer.stats();
        expect(s.realSamples).toBe(640);                    // 20 ms + 20 ms, neither stretched nor shrunk
        expect(s.writtenSamples).toBe(1520 * 16);           // the timeline: 1.52 s
        expect(s.paddedSamples).toBe(1520 * 16 - 640);      // the hole is silence, though under 2 s
    });
});
