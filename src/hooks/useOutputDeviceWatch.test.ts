import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { watchOutputDevices } from './useOutputDeviceWatch';

type Dev = { kind: string; deviceId: string; groupId: string; label: string };
const out = (deviceId: string, groupId = deviceId, label = deviceId): Dev => ({ kind: 'audiooutput', deviceId, groupId, label });

function fakeMedia(initial: Dev[]) {
    let devices = initial;
    const listeners = new Set<() => void>();
    return {
        enumerateDevices: async () => devices as any,
        addEventListener: (_: string, l: () => void) => { listeners.add(l); },
        removeEventListener: (_: string, l: () => void) => { listeners.delete(l); },
        change(next: Dev[]) { devices = next; listeners.forEach((l) => l()); },
        listeners,
    };
}

const base = [out('default', 'g1', 'Default - A'), out('communications', 'g1'), out('a', 'g1'), out('b', 'g2')];

describe('watchOutputDevices', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    async function setup() {
        const media = fakeMedia(base);
        const report = vi.fn();
        const stop = watchOutputDevices(media as any, report);
        await vi.advanceTimersByTimeAsync(0);
        return { media, report, stop };
    }

    it('reports a default change once for a burst, after ~1 s', async () => {
        const { media, report } = await setup();
        const next = [out('default', 'g2', 'Default - B'), ...base.slice(1)];
        media.change(next);
        await vi.advanceTimersByTimeAsync(500);
        media.change(next);
        await vi.advanceTimersByTimeAsync(900);
        expect(report).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(200);
        expect(report.mock.calls).toEqual([['default']]);
    });

    it('sees a default change between two outputs of one container (same groupId, new label)', async () => {
        const { media, report } = await setup();
        media.change([out('default', 'g1', 'Default - A2'), ...base.slice(1)]);
        await vi.advanceTimersByTimeAsync(1100);
        expect(report.mock.calls).toEqual([['default']]);
    });

    it('reports a changed set of outputs with an unchanged default as "outputs"', async () => {
        const { media, report } = await setup();
        media.change([...base, out('c', 'g3')]);
        await vi.advanceTimersByTimeAsync(1100);
        expect(report.mock.calls).toEqual([['outputs']]);
    });

    it('reports nothing for a webcam or mic, or a change of the communications default only', async () => {
        const { media, report } = await setup();
        media.change([...base, { kind: 'audioinput', deviceId: 'mic', groupId: 'g9', label: 'Mic' }, { kind: 'videoinput', deviceId: 'cam', groupId: 'g9', label: 'Cam' }]);
        await vi.advanceTimersByTimeAsync(1100);
        media.change([base[0], out('communications', 'g2'), base[2], base[3]]);
        await vi.advanceTimersByTimeAsync(1100);
        expect(report).not.toHaveBeenCalled();
    });

    it.each([
        ['the default switches away and back', [out('default', 'g2', 'Default - B'), ...base.slice(1)]],
        ['an output drops and returns', [base[0], base[1], base[2]]],
    ])('reports "replug" when %s inside the debounce', async (_, during) => {
        const { media, report } = await setup();
        media.change(during);
        await vi.advanceTimersByTimeAsync(600);
        media.change(base);
        await vi.advanceTimersByTimeAsync(1100);
        expect(report.mock.calls).toEqual([['replug']]);
        media.change(base);
        await vi.advanceTimersByTimeAsync(1100);
        expect(report).toHaveBeenCalledTimes(1);
    });

    it('a default change that passes through a state without a default is still "default"', async () => {
        const { media, report } = await setup();
        media.change(base.slice(1));
        await vi.advanceTimersByTimeAsync(300);
        media.change([out('default', 'g2', 'Default - B'), ...base.slice(1)]);
        await vi.advanceTimersByTimeAsync(1100);
        expect(report.mock.calls).toEqual([['default']]);
    });

    it('stops listening and cancels a pending report on cleanup', async () => {
        const { media, report, stop } = await setup();
        media.change([...base, out('c')]);
        stop();
        await vi.advanceTimersByTimeAsync(2000);
        expect(report).not.toHaveBeenCalled();
        expect(media.listeners.size).toBe(0);
    });
});
