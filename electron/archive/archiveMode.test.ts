import { describe, it, expect } from 'vitest';
import { resolveArchiveMode, describeArchiveAtStartup } from './archiveMode';

describe('resolveArchiveMode', () => {
    const rows: Array<[string, NodeJS.ProcessEnv, boolean, boolean, string]> = [
        ['unset', {}, false, true, 'default'],
        ['empty', { NATIVELY_ARCHIVE: '' }, false, true, 'default'],
        ['harness', { NATIVELY_AUTOSTART_MEETING: '1' }, false, false, 'harness (NATIVELY_AUTOSTART_MEETING=1)'],
        ['harness forced on', { NATIVELY_AUTOSTART_MEETING: '1', NATIVELY_ARCHIVE: '1' }, false, true, 'NATIVELY_ARCHIVE=1'],
        ['off', { NATIVELY_ARCHIVE: '0' }, false, false, 'NATIVELY_ARCHIVE=0'],
        ['packaged ignores harness flag', { NATIVELY_AUTOSTART_MEETING: '1' }, true, true, 'default'],
    ];
    for (const [name, env, packaged, on, reason] of rows) {
        it(name, () => {
            expect(resolveArchiveMode(env, packaged)).toEqual({ on, reason });
        });
    }
    it('refuses any other value, naming it', () => {
        expect(() => resolveArchiveMode({ NATIVELY_ARCHIVE: 'true' }, false)).toThrow('NATIVELY_ARCHIVE="true" is not 0 or 1');
        expect(() => resolveArchiveMode({ NATIVELY_ARCHIVE: ' 1' }, false)).toThrow('NATIVELY_ARCHIVE=" 1" is not 0 or 1');
    });
});

describe('describeArchiveAtStartup', () => {
    it('formats the mode line with the root', () => {
        expect(describeArchiveAtStartup({}, false, 'C:\\r')).toBe('[Archive] mode=on reason=default root=C:\\r');
        expect(describeArchiveAtStartup({ NATIVELY_ARCHIVE: '1' }, false, 'C:\\r')).toBe('[Archive] mode=on reason=NATIVELY_ARCHIVE=1 root=C:\\r');
        expect(describeArchiveAtStartup({ NATIVELY_AUTOSTART_MEETING: '1' }, false, 'C:\\r'))
            .toBe('[Archive] mode=off reason=harness (NATIVELY_AUTOSTART_MEETING=1) root=C:\\r');
        expect(describeArchiveAtStartup({ NATIVELY_ARCHIVE: '0' }, false, 'C:\\r')).toBe('[Archive] mode=off reason=NATIVELY_ARCHIVE=0 root=C:\\r');
    });
    it('root null -> off, LOCALAPPDATA unset', () => {
        expect(describeArchiveAtStartup({}, false, null)).toBe('[Archive] mode=off reason=LOCALAPPDATA unset');
    });
    it('throws on a bad value even with a root', () => {
        expect(() => describeArchiveAtStartup({ NATIVELY_ARCHIVE: 'yes' }, false, 'C:\\r')).toThrow('NATIVELY_ARCHIVE="yes"');
    });
});
