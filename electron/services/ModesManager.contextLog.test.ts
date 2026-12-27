import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../db/DatabaseManager', () => ({ DatabaseManager: { getInstance: () => ({}) } }));

import { ModesManager } from './ModesManager';

// The privacy rule (privateRoster.mjs cvMayBeLoaded) reads the app log: a mode's own context must leave a line there.
const manager = (customContext: string, files: { fileName: string; content: string }[]) =>
    Object.assign(Object.create(ModesManager.prototype), {
        getActiveMode: () => ({ id: 'm1', customContext }),
        getReferenceFiles: () => files,
    }) as ModesManager;

describe('mode context log line', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    afterEach(() => log.mockClear());
    const lines = () => log.mock.calls.map((c) => c.join(' '));

    it('says that custom text and files went in, never what they hold', () => {
        const block = manager('SECRET-CUSTOM', [{ fileName: 'SECRET-NAME.pdf', content: 'SECRET-BODY' }]).buildActiveModeContextBlock();
        expect(block).toContain('SECRET-BODY');
        expect(lines()).toEqual(['[ModesManager] mode context injected custom=yes files=1']);
    });

    it('names a custom text alone and files alone', () => {
        manager('x', []).buildActiveModeContextBlock();
        manager('  ', [{ fileName: 'a', content: 'b' }, { fileName: 'c', content: '  ' }]).buildActiveModeContextBlock();
        expect(lines()).toEqual(['[ModesManager] mode context injected custom=yes files=0', '[ModesManager] mode context injected custom=no files=1']);
    });

    it('writes nothing when nothing is injected', () => {
        manager('  ', [{ fileName: 'a', content: '' }]).buildActiveModeContextBlock();
        expect(lines()).toEqual([]);
    });
});
