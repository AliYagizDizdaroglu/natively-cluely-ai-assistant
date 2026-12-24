// R1 L3: text already on screen when an answer is superseded, restarted or cut by an error is logged as `[Answer] partial:`.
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
import { answerContext } from './llm/promptCapture';

const OPTS = { intentOverride: 'verbal' as const, bypassCooldown: true };

function partials(): any[] {
    const out: any[] = [];
    vi.spyOn(console, 'log').mockImplementation((...a) => {
        const l = a.map(String).join(' ');
        if (l.startsWith('[Answer] partial: ')) out.push(JSON.parse(l.slice('[Answer] partial: '.length)));
    });
    return out;
}
const stub = (gen: () => AsyncGenerator<string>) => vi.spyOn(WhatToAnswerLLM.prototype, 'generateStream').mockImplementation(gen);
const engineOf = () => { const e = new IntelligenceEngine({} as any, new SessionTracker()); e.on('error', () => {}); return e; };

describe('partial answers are logged', () => {
    afterEach(() => vi.restoreAllMocks());

    it('superseded mid-stream: the first answer\'s text so far, with its turn', async () => {
        const out = partials();
        let release!: () => void;
        const gate = new Promise<void>((r) => { release = r; });
        let call = 0;
        stub(async function* () { if (++call === 1) { yield 'Old words '; await gate; yield 'stale tail'; } else { yield 'New answer text here.'; } });
        const engine = engineOf();
        const seen: string[] = [];
        engine.on('suggested_answer_token', (t: string) => seen.push(t));
        const first = engine.runWhatShouldISay('Q one?', 1.0, undefined, { ...OPTS, turnId: 7 });
        await vi.waitFor(() => expect(seen.length).toBe(1));
        await engine.runWhatShouldISay('Q two?', 1.0, undefined, { ...OPTS, turnId: 8 });
        release();
        await first;
        expect(out).toEqual([{ turn: 7, kind: 'aborted', text: 'Old words ' }]);
    });

    it('mid-answer restart: the dropped text is logged as restarted, the completed answer not', async () => {
        const out = partials();
        stub(async function* () { yield 'Half an '; yield ANSWER_RESTART; yield 'The whole answer again.'; });
        await engineOf().runWhatShouldISay('Q?', 1.0, undefined, { ...OPTS, turnId: 3 });
        expect(out).toEqual([{ turn: 3, kind: 'restarted', text: 'Half an ' }]);
    });

    it('a stream that throws after text: failed', async () => {
        const out = partials();
        stub(async function* () { yield 'Ten '; throw new Error('boom'); });
        await engineOf().runWhatShouldISay('Q?', 1.0, undefined, OPTS);
        expect(out).toEqual([{ turn: null, kind: 'failed', text: 'Ten ' }]);
    });

    it('a completed answer and a placeholder answer log no partial', async () => {
        const out = partials();
        stub(async function* () { yield 'A long enough spoken answer.'; });
        await engineOf().runWhatShouldISay('Q?', 1.0, undefined, OPTS);
        stub(async function* () { yield 'ok'; });
        await engineOf().runWhatShouldISay('Q?', 1.0, undefined, OPTS);
        expect(out).toEqual([]);
    });

    it('the turn id is visible to the answer stream (prompt capture)', async () => {
        partials();
        const turns: unknown[] = [];
        stub(async function* () { await Promise.resolve(); turns.push(answerContext.getStore()?.turn); yield 'A long enough spoken answer.'; });
        await engineOf().runWhatShouldISay('Q?', 1.0, undefined, { ...OPTS, turnId: 12 });
        expect(turns).toEqual([12]);
    });

    // recap, clarify and follow-up questions: each stopped by another generation, or thrown, after text was on screen
    const modes = [
        ['recapLLM', 'runRecap', 'recap_token'],
        ['clarifyLLM', 'runClarify', 'clarify_token'],
        ['followUpQuestionsLLM', 'runFollowUpQuestions', 'follow_up_questions_token'],
    ] as const;
    const modeEngine = (llm: string, gen: () => AsyncGenerator<string>) => {
        const session = new SessionTracker();
        vi.spyOn(session, 'getFormattedContext').mockReturnValue('[INTERVIEWER]: synthetic');
        const e = new IntelligenceEngine({} as any, session);
        e.on('error', () => {});
        (e as any)[llm] = { generateStream: gen };
        return e;
    };

    it.each(modes)('%s superseded mid-stream logs its text', async (llm, run, event) => {
        const out = partials();
        let release!: () => void;
        const gate = new Promise<void>((r) => { release = r; });
        const engine = modeEngine(llm, async function* () { yield 'Shown words '; await gate; yield 'more'; });
        const seen: string[] = [];
        engine.on(event as any, (t: string) => seen.push(t));
        const p = engine[run]();
        await vi.waitFor(() => expect(seen.length).toBe(1));
        engine.abortCurrentAnswer();
        release();
        await p;
        expect(out).toEqual([{ turn: null, kind: 'aborted', text: 'Shown words ' }]);
    });

    it.each(modes)('%s thrown mid-stream logs its text', async (llm, run) => {
        const out = partials();
        await modeEngine(llm, async function* () { yield 'Shown words '; throw new Error('boom'); })[run]();
        expect(out).toEqual([{ turn: null, kind: 'failed', text: 'Shown words ' }]);
    });

    it('a tokenless replacement of a shown Live answer is recorded as shown', async () => {
        partials();
        stub(async function* () { yield 'ok'; });
        const session = new SessionTracker();
        const engine = new IntelligenceEngine({} as any, session);
        session.markTurnShown(4, false, true);                                   // Live was on screen for the turn
        engine.on('suggested_answer', () => session.markTurnShown(4, true, false));   // the arbiter on the replacing final
        await engine.runWhatShouldISay('Q?', 1.0, undefined, { ...OPTS, turnId: 4, replaceAnswer: true });
        expect(session.getArchiveUsage().map((r) => r.shown)).toEqual([true]);
    });

    it('a brainstorm stopped mid-stream logs its text', async () => {
        const out = partials();
        const engine = engineOf();
        let release!: () => void;
        const gate = new Promise<void>((r) => { release = r; });
        (engine as any).brainstormLLM = { generateStream: async function* () { yield 'Approach one: use a hash map to index. '.repeat(6); await gate; yield 'more'; } };
        const seen: string[] = [];
        engine.on('suggested_answer_token', (t: string) => seen.push(t));
        const run = engine.runBrainstorm(undefined, 'two sum');
        await vi.waitFor(() => expect(seen.length).toBeGreaterThan(0));
        engine.abortCurrentAnswer();
        release();
        await run;
        expect(out.map((p) => p.kind)).toEqual(['aborted']);
        expect(out[0].text).toContain('Approach one');
    });
});
