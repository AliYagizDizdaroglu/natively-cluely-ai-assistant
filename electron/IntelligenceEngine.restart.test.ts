import { describe, it, expect, vi, afterEach } from 'vitest';

vi.mock('electron', () => ({
    app: { getPath: vi.fn(() => 'C:/tmp'), getName: vi.fn(() => 'test'), on: vi.fn() },
    safeStorage: { isEncryptionAvailable: () => false, encryptString: (s: string) => Buffer.from(s), decryptString: (b: Buffer) => b.toString() },
    ipcMain: { handle: vi.fn(), on: vi.fn() },
}));

import { IntelligenceEngine } from './IntelligenceEngine';
import { SessionTracker } from './SessionTracker';
import { WhatToAnswerLLM } from './llm/WhatToAnswerLLM';
import { ANSWER_RESTART } from './llm/streamTaps';

// fix-1119 A: generateStream stubbed the way WhatToAnswerLLM.restartable drives it: the dead stream's cues and words, the sentinel,
// the re-ask's cues (reported by the fresh chain, after the sentinel), its source label, its words.
describe('runWhatShouldISay: ANSWER_RESTART restarts the answer in place', () => {
    afterEach(() => vi.restoreAllMocks());

    it('E1: the next visible token carries restart=true (7th argument) and the new cues; history and the final hold the re-ask only', async () => {
        vi.spyOn(WhatToAnswerLLM.prototype, 'generateStream').mockImplementation(async function* (_t: any, _tc: any, _ir: any, _img: any, _f: any, _s: any, _l: any, onCues?: (c: string[]) => void) {
            onCues?.(['old cue']);
            yield 'Half an ';
            yield ANSWER_RESTART;
            onCues?.(['new cue']);
            yield '__model_source:gemini-3.1-flash-lite (fallback)__';
            yield 'Whole answer.';
        });
        const logs: string[] = [];
        vi.spyOn(console, 'log').mockImplementation((...a: any[]) => { logs.push(a.map(String).join(' ')); });
        const engine = new IntelligenceEngine({} as any, new SessionTracker());
        const tok: any[][] = []; const fin: any[][] = []; const src: string[] = [];
        engine.on('suggested_answer_token', (...a: any[]) => { tok.push(a); });
        engine.on('suggested_answer', (...a: any[]) => { fin.push(a); });
        engine.on('suggested_answer_source', (label: string) => { src.push(label); });
        await engine.runWhatShouldISay('What is a container?', 1.0, undefined, { intentOverride: 'verbal', bypassCooldown: true, turnId: 4 });
        expect(tok.map((a) => a[0])).toEqual(['Half an ', 'Whole answer.']);
        expect(tok[0]).toHaveLength(6);
        expect(tok[0][4]).toEqual(['old cue']);
        expect(tok[1]).toHaveLength(7);
        expect(tok[1][3]).toBe(false);            // replace untouched
        expect(tok[1][4]).toEqual(['new cue']);
        expect(tok[1][5]).toBe(4);
        expect(tok[1][6]).toBe(true);
        expect(src).toContain('gemini-3.1-flash-lite (fallback)');
        expect(fin[0][0]).toBe('Whole answer.');
        expect(logs).toContain('[Answer] full: "Whole answer."');
        expect(logs.some((l) => /^\[IntelligenceEngine\] answer restarted turn=4: 8 chars of the dead stream dropped$/.test(l))).toBe(true);
    });

    // review I3: nothing of the turn was visible when the stream restarted: the next token is an ordinary first token.
    it('E2: a restart before any visible token sends no restart flag (six arguments), and the re-ask\'s cues still arrive', async () => {
        vi.spyOn(WhatToAnswerLLM.prototype, 'generateStream').mockImplementation(async function* (_t: any, _tc: any, _ir: any, _img: any, _f: any, _s: any, _l: any, onCues?: (c: string[]) => void) {
            onCues?.(['old cue']);
            yield ANSWER_RESTART;
            onCues?.(['new cue']);
            yield 'Whole answer.';
        });
        vi.spyOn(console, 'log').mockImplementation(() => {});
        const engine = new IntelligenceEngine({} as any, new SessionTracker());
        const tok: any[][] = [];
        engine.on('suggested_answer_token', (...a: any[]) => { tok.push(a); });
        await engine.runWhatShouldISay('What is a container?', 1.0, undefined, { intentOverride: 'verbal', bypassCooldown: true, turnId: 4 });
        expect(tok).toHaveLength(1);
        expect(tok[0]).toHaveLength(6);
        expect(tok[0][4]).toEqual(['new cue']);
    });
});
