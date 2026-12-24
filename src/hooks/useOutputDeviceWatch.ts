/**
 * Tells main when the default output device, or the set of outputs, really changed. The system-audio capture stays on
 * the device it was opened on: after a switch it delivers nothing and raises no error. 'devicechange' also fires for
 * mics and webcams, so the outputs are compared. The ids here are Chromium's own and are only compared with each other.
 */
export type OutputChange = 'default' | 'outputs';

type Media = Pick<MediaDevices, 'enumerateDevices' | 'addEventListener' | 'removeEventListener'>;

async function snapshot(media: Media) {
    const outs = (await media.enumerateDevices()).filter((d) => d.kind === 'audiooutput');
    const def = outs.find((d) => d.deviceId === 'default');
    return {
        // The label too: two outputs of one container share a groupId.
        default: JSON.stringify([def?.groupId, def?.label]),
        outputs: JSON.stringify(outs.map((d) => d.deviceId).filter((id) => id !== 'default' && id !== 'communications').sort()),
    };
}

export function watchOutputDevices(media: Media, report: (reason: OutputChange) => void, debounceMs = 1000): () => void {
    let last = snapshot(media);
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const onChange = () => {
        clearTimeout(timer);
        timer = setTimeout(async () => {
            const before = last;
            last = snapshot(media);
            const [a, b] = await Promise.all([before, last]);
            if (stopped) return;
            if (a.default !== b.default) report('default');
            else if (a.outputs !== b.outputs) report('outputs');
        }, debounceMs);
    };
    media.addEventListener('devicechange', onChange);
    return () => {
        stopped = true;
        clearTimeout(timer);
        media.removeEventListener('devicechange', onChange);
    };
}
