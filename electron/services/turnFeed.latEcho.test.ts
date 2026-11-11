import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { lateEchoParaphraseEnabled, describeLateEchoParaphraseAtStartup } from './turnFeed';

describe('T5 late-echo paraphrase flag', () => {
    it('NATIVELY_LATE_ECHO_PARAPHRASE: unset/empty/"1" on, "0" off, anything else throws; startup line both ways', () => {
        const name = 'NATIVELY_LATE_ECHO_PARAPHRASE';
        expect(lateEchoParaphraseEnabled({})).toBe(true);
        expect(lateEchoParaphraseEnabled({ [name]: '' })).toBe(true);
        expect(lateEchoParaphraseEnabled({ [name]: '1' })).toBe(true);
        expect(lateEchoParaphraseEnabled({ [name]: '0' })).toBe(false);
        for (const junk of ['2', 'true', 'off']) expect(() => lateEchoParaphraseEnabled({ [name]: junk })).toThrow(new RegExp(name));
        expect(describeLateEchoParaphraseAtStartup({})).toBe('[Main] late-echo paraphrase: on');
        expect(describeLateEchoParaphraseAtStartup({ [name]: '0' })).toBe('[Main] late-echo paraphrase: off');
        expect(() => describeLateEchoParaphraseAtStartup({ [name]: 'x' })).toThrow();
    });
});

describe('main.ts wiring pins (source)', () => {
    it('the flag reaches the ChipDeduper, the startup line is logged, and staleDrop stays stale-mark-only (T6 by construction)', () => {
        const src = fs.readFileSync(path.resolve(__dirname, '../main.ts'), 'utf8');
        expect(src).toContain('new ChipDeduper({ paraphraseEcho: lateEchoParaphraseEnabled() })');
        expect(src).toContain('console.log(describeLateEchoParaphraseAtStartup())');
        expect(src).toContain("dup.reason === 'stale-mark' && staleDrop(");
    });
});
