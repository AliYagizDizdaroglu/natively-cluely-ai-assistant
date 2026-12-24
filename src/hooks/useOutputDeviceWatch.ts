/**
 * Tells main when the default output device, or the set of outputs, really changed. The system-audio capture stays on
 * the device it was opened on: after a switch it delivers nothing and raises no error. 'devicechange' also fires for
 * mics and webcams, so the outputs are compared. The ids here are Chromium's own and are only compared with each other.
 */
export type OutputChange = 'replug' | 'default' | 'outputs';

type Media = Pick<MediaDevices, 'enumerateDevices' | 'addEventListener' | 'removeEventListener'>;
type Outputs = { default: string | null; outputs: string[] };

async function snapshot(media: Media): Promise<Outputs> {
    const outs = (await media.enumerateDevices()).filter((d) => d.kind === 'audiooutput');
    const def = outs.find((d) => d.deviceId === 'default');
    return {
        // The label too: two outputs of one container share a groupId.
        default: def ? JSON.stringify([def.groupId, def.label]) : null,
        outputs: outs.map((d) => d.deviceId).filter((id) => id !== 'default' && id !== 'communications').sort(),
    };
}

/** `before` to `after`, given every state seen on the way. Something that left and came back has a dead stream. */
function compare(before: Outputs, seen: Outputs[], after: Outputs): OutputChange | null {
    const defaultBack = after.default === before.default && seen.some((s) => s.default !== before.default);
    const outputBack = before.outputs.some((id) => after.outputs.includes(id) && seen.some((s) => !s.outputs.includes(id)));
    if (defaultBack || outputBack) return 'replug';
    if (after.default !== before.default) return 'default';
    return after.outputs.join() === before.outputs.join() ? null : 'outputs';
}

export function watchOutputDevices(media: Media, report: (reason: OutputChange) => void, debounceMs = 1000): () => void {
    let last = snapshot(media);
    let burst: Promise<Outputs>[] = [];
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const onChange = () => {
        burst.push(snapshot(media));   // on every event: a device that is back within the debounce must still be seen
        clearTimeout(timer);
        timer = setTimeout(async () => {
            const before = last;
            const seen = burst;
            burst = [];
            last = snapshot(media);
            const [from, to, ...between] = await Promise.all([before, last, ...seen]);
            const reason = compare(from, between, to);
            if (reason && !stopped) report(reason);
        }, debounceMs);
    };
    media.addEventListener('devicechange', onChange);
    return () => {
        stopped = true;
        clearTimeout(timer);
        media.removeEventListener('devicechange', onChange);
    };
}
