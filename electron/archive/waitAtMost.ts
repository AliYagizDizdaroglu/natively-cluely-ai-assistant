/**
 * Resolves when `p` settles (either way) or after `ms`, whichever comes first; `onTimeout` runs only in the second case.
 * The startup sweep uses it so a hung recovery cannot keep a crashed meeting's log from being archived (the next start
 * rotates that log away).
 */
export function waitAtMost(p: Promise<unknown>, ms: number, onTimeout: () => void): Promise<void> {
    return new Promise<void>((resolve) => {
        const timer = setTimeout(() => { onTimeout(); resolve(); }, ms);
        timer.unref?.();
        const done =() => { clearTimeout(timer); resolve(); };
        p.then(done, done);
    });
}
