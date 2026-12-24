import { describe, it, expect, vi } from 'vitest';
import { OutputFollow } from './outputFollow';

function setup(opts: { chosen?: string; outputs?: string[] } = {}) {
    const state = { chosen: opts.chosen, outputs: opts.outputs ?? ['A', 'B'], recovery: false };
    const restart = vi.fn();
    const log = vi.fn();
    const f = new OutputFollow({
        chosenId: () => state.chosen,
        listOutputIds: () => state.outputs,
        recoveryPending: () => state.recovery,
        restart,
        log,
    });
    return { f, state, restart, log };
}

describe('OutputFollow', () => {
    it('restarts once per default change while armed, and logs one line', () => {
        const { f, restart, log } = setup();
        f.arm();
        f.changed('default');
        expect(restart).toHaveBeenCalledTimes(1);
        expect(log.mock.calls).toEqual([['[AudioRecovery] output device changed (default changed) -> capture restarted']]);
    });

    it('does nothing before arm (no meeting yet) and after disarm (Stop pressed, meeting ending)', () => {
        const { f, restart } = setup();
        f.changed('default');
        f.arm();
        f.disarm();
        f.changed('default');
        expect(restart).not.toHaveBeenCalled();
        expect(f.isArmed()).toBe(false);
    });

    it('following the default, a change of the set alone does not restart', () => {
        const { f, restart } = setup();
        f.arm();
        f.changed('outputs');
        expect(restart).not.toHaveBeenCalled();
    });

    it.each(['default', 'sck', ''])('treats the saved value %j as no explicit choice', (chosen) => {
        const { f, restart } = setup({ chosen });
        f.arm();
        f.changed('default');
        expect(restart).toHaveBeenCalledTimes(1);
    });

    it('a chosen device that is present ignores a default change', () => {
        const { f, restart } = setup({ chosen: 'B' });
        f.arm();
        f.changed('default');
        f.changed('outputs');
        expect(restart).not.toHaveBeenCalled();
    });

    it('restarts when the chosen device goes and again when it comes back', () => {
        const { f, state, restart, log } = setup({ chosen: 'B' });
        f.arm();
        state.outputs = ['A'];
        f.changed('outputs');
        f.changed('outputs');
        expect(restart).toHaveBeenCalledTimes(1);
        state.outputs = ['A', 'B'];
        f.changed('outputs');
        expect(restart).toHaveBeenCalledTimes(2);
        expect(log.mock.calls.map((c) => c[0])).toEqual([
            '[AudioRecovery] output device changed (chosen device gone) -> capture restarted',
            '[AudioRecovery] output device changed (chosen device back) -> capture restarted',
        ]);
    });

    it('with the chosen device absent from the start it follows the default, and returns to the choice', () => {
        const { f, state, restart } = setup({ chosen: 'C' });
        f.arm();
        f.changed('default');
        expect(restart).toHaveBeenCalledTimes(1);
        state.outputs = ['A', 'B', 'C'];
        f.changed('outputs');
        expect(restart).toHaveBeenCalledTimes(2);
    });

    it('leaves the restart to an error recovery that is still waiting', () => {
        const { f, state, restart, log } = setup();
        f.arm();
        state.recovery = true;
        f.changed('default');
        expect(restart).not.toHaveBeenCalled();
        expect(log.mock.calls).toEqual([['[AudioRecovery] output device changed (default changed) -> left to the pending recovery restart']]);
    });
});
