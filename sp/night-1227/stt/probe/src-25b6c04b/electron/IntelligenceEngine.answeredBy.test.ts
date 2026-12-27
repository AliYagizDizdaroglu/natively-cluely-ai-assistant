// SPEC-qwen-fallback section 4.2, T22 (engine part): `answeredBy` on the assist usage entry. The model of the LAST source sentinel with a
// (hedge) or (fallback) suffix, set when the first VISIBLE token after it is emitted; the head label (no suffix) is never used; a
// placeholder failure is null. The stream is stubbed the way WhatToAnswerLLM hands it to the engine (see IntelligenceEngine.restart.test.ts).
import { describe, it, expect, vi, afterEach } from 'vitest';

vi.mock('electron', () => ({
    app: { getPath: vi.fn(() => 'C:/tmp'), getName: vi.fn(() => 'test'), on: vi.fn() },
    safeStorage: { isEncryptionAvailable: () => false, encryptString: (s: string) => Buffer.from(s), decryptString: (b: Buffer) => b.toString() },
    ipcMain: { handle: vi.fn(), on: vi.fn() },
}));

import { IntelligenceEngine } from './IntelligenceEngine';
import { SessionTracker } from './SessionTracker';
import { WhatToAnswerLLM, NO_ANSWER_SENTINEL } from './llm/WhatToAnswerLLM';
import { ANSWER_RESTART } from './llm/streamTaps';

const HEAD = '__model_source:gemini-3.5-flash-lite__';
const hedge = (m: string) => `__model_source:${m} (hedge)__`;
const fallback = (m: string) => `__model_source:${m} (fallback)__`;
const TEXT = 'A long enough spoken answer.';

async function usageOf(tokens: string[]): Promise<any> {
    vi.spyOn(WhatToAnswerLLM.prototype, 'generateStream').mockImplementation(async function* () { for (const t of tokens) yield t; });
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const session = new SessionTracker();
    const pushed: any[] = [];
    const orig = session.pushUsage.bind(session);
    vi.spyOn(session, 'pushUsage').mockImplementation((e: any) => { pushed.push(e); orig(e); });
    const engine = new IntelligenceEngine({} as any, session);
    await engine.runWhatShouldISay('What is a container?', 1.0, undefined, { intentOverride: 'verbal', bypassCooldown: true, turnId: 4 });
    return pushed.find((e) => e.type === 'assist');
}

describe('answeredBy (T22 engine)', () => {
    afterEach(() => vi.restoreAllMocks());

    it('a (hedge) winner is the writer; the head label is never used', async () => {
        const u = await usageOf([HEAD, hedge('gemini-3.1-flash-lite'), TEXT]);
        expect(u.answeredBy).toBe('gemini-3.1-flash-lite');
    });   // mutation: the head label (first sentinel) is used
    it('qwen-local (hedge) is the writer', async () => {
        const u = await usageOf([HEAD, hedge('qwen-local'), TEXT]);
        expect(u.answeredBy).toBe('qwen-local');
    });
    it('a sentinel merged with its first words in one token counts the same', async () => {
        const u = await usageOf([HEAD, `${hedge('qwen-local')}${TEXT}`]);
        expect(u.answeredBy).toBe('qwen-local');
    });
    it('only the head label seen (no hedge, no fallback): not set', async () => {
        const u = await usageOf([HEAD, TEXT]);
        expect(u.answeredBy).toBeUndefined();
    });
    it('a (fallback) sentinel counts only once that model\'s own visible token follows (the redirect announces BEFORE its round runs)', async () => {
        const dead = await usageOf([HEAD, hedge('gemini-3.5-flash-lite'), TEXT, fallback('gemini-3.1-flash-lite')]);   // the stream ends after the label
        expect(dead.answeredBy).toBe('gemini-3.5-flash-lite');
        const rescued = await usageOf([HEAD, fallback('gemini-3.1-flash-lite'), hedge('gemini-3.5-flash-lite'), TEXT]);   // the redirect round's own (hedge) names the writer
        expect(rescued.answeredBy).toBe('gemini-3.5-flash-lite');
        const stall = await usageOf([HEAD, fallback('gemini-3.1-flash-lite'), TEXT]);   // the NATIVELY_VERBAL_HEDGE=0 stall race: the fallback's own words
        expect(stall.answeredBy).toBe('gemini-3.1-flash-lite');
    });   // mutation: (fallback) counted at the sentinel
    it('a mid-answer re-ask: the 3.5 (hedge) winner died, ANSWER_RESTART + the other model\'s (fallback) + its text: the re-ask model', async () => {
        const u = await usageOf([HEAD, hedge('gemini-3.5-flash-lite'), 'Half an ', ANSWER_RESTART, fallback('gemini-3.1-flash-lite'), TEXT]);
        expect(u.answeredBy).toBe('gemini-3.1-flash-lite');
    });
    it('a redirect that fails after its label: the answer is the placeholder: null', async () => {
        const u = await usageOf([HEAD, fallback('gemini-3.1-flash-lite'), `${NO_ANSWER_SENTINEL}both failed]`]);
        expect(u.answeredBy).toBeNull();
    });
    it('an empty / too-short answer (the "Could you repeat that?" placeholder): null', async () => {
        const u = await usageOf([HEAD, hedge('gemini-3.5-flash-lite')]);
        expect(u.answeredBy).toBeNull();
        expect(u.answer).toMatch(/^Could you repeat that/);
    });   // mutation: placeholderFailure not nulling answeredBy
});
