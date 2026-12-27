/**
 * Decides whether a change of the output devices must restart the system-audio capture. Armed only while a meeting's
 * capture is on. An explicitly chosen output that is present holds the capture: a default change does not restart it.
 * Without one (or while it is unplugged) the capture follows the default. No delay here: the renderer debounces.
 */
/** 'replug': an output or the default left and returned, so the open stream may be dead although nothing differs. */
export type OutputChange = 'replug' | 'default' | 'outputs';

export interface OutputFollowDeps {
    chosenId(): string | undefined;   // the saved native device id, if the user picked one
    listOutputIds(): string[];
    recoveryPending(): boolean;       // an error recovery is waiting to restart the capture anyway
    resetRecoveryBudget(): void;      // a real device change: a new device that is slow to open must not find it used up
    restart(): void;
    log(line: string): void;
}

export class OutputFollow {
    private armed = false;
    private chosenPresent = false;

    constructor(private readonly deps: OutputFollowDeps) {}

    arm(): void {
        this.armed = true;
        const chosen = this.chosen();
        this.chosenPresent = !!chosen && this.deps.listOutputIds().includes(chosen);
    }

    disarm(): void { this.armed = false; }

    isArmed(): boolean { return this.armed; }

    changed(reason: OutputChange): void {
        if (!this.armed) return;
        const why = this.why(reason);
        if (!why) return;
        this.deps.resetRecoveryBudget();   // before the restart, whose start() can raise 'error' at once
        const pending = this.deps.recoveryPending();
        if (!pending) this.deps.restart();
        this.deps.log(`[AudioRecovery] output device changed (${why}) -> ${pending ? 'left to the pending recovery restart' : 'capture restarted'}`);
    }

    /** 'sck' is the macOS backend switch, not a device. */
    private chosen(): string | undefined {
        const id = this.deps.chosenId();
        return id && id !== 'default' && id !== 'sck' ? id : undefined;
    }

    private why(reason: OutputChange): string | null {
        const chosen = this.chosen();
        if (chosen) {
            const was = this.chosenPresent;
            this.chosenPresent = this.deps.listOutputIds().includes(chosen);
            if (this.chosenPresent !== was) return was ? 'chosen device gone' : 'chosen device back';
            if (was && reason !== 'replug') return null;
        }
        if (reason === 'replug') return 'device replugged';
        return reason === 'default' ? 'default changed' : null;
    }
}
