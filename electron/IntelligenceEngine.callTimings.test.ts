// The engine hands the writer of the answer to the call timings (same stubbed stream as IntelligenceEngine.answeredBy.test.ts).
import { describe, it, expect, vi, afterEach } from 'vitest';

vi.mock('electron', () => ({
    app: { getPath: vi.fn(() => 'C:/tmp'), getName: vi.fn(() => 'test'), on: vi.fn() },
    safeStorage: { isEncryptionAvailable: () => false, encryptString: (s: string) => Buffer.from(s), decryptString: (b: Buffer) => b.toString() },
    ipcMain: { handle: vi.fn(), on: vi.fn() },
}));

import { IntelligenceEngine } from './IntelligenceEngine';
import { SessionTracker } from './SessionTracker';
import { WhatToAnswerLLM } from './llm/WhatToAnswerLLM';
import * as timings from './services/callTimings';

describe('call timings: the writer', () => {
    afterEach(() => { vi.restoreAllMocks(); timings.setActiveCallTimings(null); });

    it('is the engine\'s answeredBy, for the answer\'s turn', async () => {
        const writtenBy = vi.fn();
        timings.setActiveCallTimings({ writtenBy } as any);
        vi.spyOn(WhatToAnswerLLM.prototype, 'generateStream').mockImplementation(async function* () {
            yield '__model_source:gemini-3.5-flash-lite (hedge)__'; yield 'A long enough spoken answer.';
        });
        vi.spyOn(console, 'log').mockImplementation(() => {});
        const engine = new IntelligenceEngine({} as any, new SessionTracker());
        await engine.runWhatShouldISay('What is a container?', 1.0, undefined, { intentOverride: 'verbal', bypassCooldown: true, turnId: 4 });
        expect(writtenBy).toHaveBeenCalledWith(4, 'gemini-3.5-flash-lite');
    });
});
