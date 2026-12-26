import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/** main.ts has no unit harness, so the Deepgram repair and backup wiring is pinned on the source text (like main.bundle1Wiring.test.ts). */
const src = fs.readFileSync(path.join(__dirname, 'main.ts'), 'utf8');
const between = (from: string, to: string) => {
    const a = src.indexOf(from);
    expect(a, from).toBeGreaterThan(0);
    const b = src.indexOf(to, a + from.length);
    expect(b, to).toBeGreaterThan(a);
    return src.slice(a, b);
};

describe('main.ts: Deepgram repairs', () => {
    it('a refusal is fatal at once, like an auth error', () => {
        expect(between("stt.on('error'", 'const isQuotaError')).toMatch(/\|\| \(err as any\)\.refused === true/);
    });
    it('a close reports reconnecting, never over a failed state', () => {
        const h = between(".on('reconnecting', () => {", '});');
        expect(h).toContain("if (_lastState === 'failed') return;");
        expect(h).toContain("state: 'reconnecting'");
    });
    it('leaving Auto mode ends the voice segment the detector will never close', () => {
        expect(between('public setLiveMode', 'if (next === \'off\')')).toContain("if (next !== 'auto') this.googleSTT?.notifyVoice?.(false);");
    });
});
