// NATIVELY_ARCHIVE: "1" = record (forced), "0" = never, unset/"" = default. Default = record, except in a harness
// process (NATIVELY_AUTOSTART_MEETING=1 in an unpackaged app, the gate of the autostart in main.ts).
// Any other value throws, so a typo cannot silently record or silently not record.

export function resolveArchiveMode(env: NodeJS.ProcessEnv, packaged: boolean): { on: boolean; reason: string } {
    const v = env.NATIVELY_ARCHIVE;
    if (v === '1') return { on: true, reason: 'NATIVELY_ARCHIVE=1' };
    if (v === '0') return { on: false, reason: 'NATIVELY_ARCHIVE=0' };
    if (v !== undefined && v !== '') throw new Error(`NATIVELY_ARCHIVE="${v}" is not 0 or 1`);
    if (env.NATIVELY_AUTOSTART_MEETING === '1' && !packaged) return { on: false, reason: 'harness (NATIVELY_AUTOSTART_MEETING=1)' };
    return { on: true, reason: 'default' };
}

export function describeArchiveAtStartup(env: NodeJS.ProcessEnv, packaged: boolean, root: string | null): string {
    const mode = resolveArchiveMode(env, packaged);
    if (root === null) return '[Archive] mode=off reason=LOCALAPPDATA unset';
    return `[Archive] mode=${mode.on ? 'on' : 'off'} reason=${mode.reason} root=${root}`;
}
