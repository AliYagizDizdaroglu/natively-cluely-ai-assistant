/**
 * Brings the meeting's microphone back. A capture that reports an error, or that sends no chunk for as long as the archive's
 * dot calls it stalled (cpal waits forever on a device that dies without signalling), is reopened after a short wait. No
 * give-up: an attempt that fails looks like a silent mic and is tried again at that pace for as long as the meeting lasts.
 * Armed only while a meeting's mic is on.
 */
import { MIC_START_MS, MIC_STALL_MS } from '../archive/InterviewArchive';

const CHECK_MS = 1000;
const REOPEN_DELAY_MS = 1500;   // the OS releases the device before it is taken again
// A check this late means the process did not run (PC sleep): the silence says nothing about the mic yet.
const SUSPENDED_MS = 5000;

export interface MicRecoveryDeps {
    blocked(): boolean;   // the mic must not be touched now (audio test, no meeting)
    reopen(): void;       // destroy the capture, open and start a new one; throws, or reports through failed()
    log(line: string, err?: unknown): void;
}

export class MicRecovery {
    private timer: NodeJS.Timeout | null = null;   // non-null = armed
    private wait: NodeJS.Timeout | null = null;    // non-null = an attempt is in progress
    private since = 0;                             // the last chunk, or the start of the current capture
    private heard = false;
    private error: string | null = null;           // reported by the current capture
    private lastAttemptAt = -Infinity;
    private lastCheckAt = 0;
    private attempts = 0;                          // since the last chunk

    constructor(private readonly deps: MicRecoveryDeps) {}

    arm(): void {
        this.disarm();
        this.since = this.lastCheckAt = Date.now();
        this.heard = false;
        this.error = null;
        this.lastAttemptAt = -Infinity;
        this.attempts = 0;
        this.timer = setInterval(() => this.check(), CHECK_MS);
        this.timer.unref?.();
    }

    disarm(): void {
        if (this.timer) clearInterval(this.timer);
        if (this.wait) clearTimeout(this.wait);
        this.timer = this.wait = null;
    }

    chunk(): void {
        this.since = Date.now();
        this.heard = true;
        this.attempts = 0;
    }

    failed(message: string): void {
        if (!this.timer) return;
        this.error = message;
        this.check();
    }

    private check(): void {
        const now = Date.now();
        if (now - this.lastCheckAt > SUSPENDED_MS) this.since = now;
        this.lastCheckAt = now;
        if (this.wait || this.deps.blocked()) return;
        const silentMs = now - this.since;
        if (silentMs > (this.heard ? MIC_STALL_MS : MIC_START_MS)) {
            this.attempts++;
            this.deps.log(`[MicRecovery] no microphone audio for ${Math.round(silentMs / 1000)} s -> restarting`);
        } else if (this.error !== null && now - this.lastAttemptAt >= MIC_STALL_MS) {   // never a tight loop on a flapping device
            this.attempts++;
            this.deps.log(`[MicRecovery] MicrophoneCapture error — attempting recovery #${this.attempts}: ${this.error}`);
        } else {
            return;
        }
        this.wait = setTimeout(() => this.attempt(), REOPEN_DELAY_MS);
    }

    private attempt(): void {
        this.wait = null;
        if (this.deps.blocked()) return;   // the next free check decides again
        const t0 = Date.now();
        this.since = this.lastAttemptAt = t0;   // before reopen(), which can call failed() from inside
        this.heard = false;
        this.error = null;
        try {
            this.deps.reopen();
            if (this.error === null) this.deps.log(`[MicRecovery] MicrophoneCapture restarted successfully (${Date.now() - t0} ms).`);
            else this.deps.log(`[MicRecovery] Recovery attempt #${this.attempts} failed: ${this.error}`);
        } catch (err) {
            this.deps.log(`[MicRecovery] Recovery attempt #${this.attempts} failed:`, err);
        }
    }
}
