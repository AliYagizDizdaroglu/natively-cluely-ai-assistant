// q4-1214 B: on the llama.cpp leg the cue rule moves from the system message to the head of the user message, so the system message is the
// same bytes on every question and llama-server can reuse its prompt cache (a hybrid model checkpoints only the end of the system message).
import { describe, it, expect } from 'vitest';
import { cueRuleToUser } from './llamaLocal';
import { CUE_RULE, cueRuleApplies, verbalPromptFor } from './prompts';

const CUE_Q = 'Walk me through how you would design the cache, the queue, and the retry policy.';
const PLAIN_Q = 'What is a vector database?';
// the production wrapping around the verbal prompt: a context header before it, a style suffix after it (LLMHelper `verbalSystem`)
const wrap = (prompt: string) => `HEADER: résumé context\n${prompt}\n\nSTYLE SUFFIX`;

describe('cueRuleToUser', () => {
    it('the gate really splits the two questions (precondition of the key property)', () => {
        expect(cueRuleApplies(CUE_Q)).toBe(true);
        expect(cueRuleApplies(PLAIN_Q)).toBe(false);
    });
    it('KEY PROPERTY: a cue question and a non-cue question give byte-identical system messages', () => {
        const a = cueRuleToUser(wrap(verbalPromptFor(CUE_Q)), `user: ${CUE_Q}`);
        const b = cueRuleToUser(wrap(verbalPromptFor(PLAIN_Q)), `user: ${PLAIN_Q}`);
        expect(a.system).toBe(b.system);
        expect(a.system.includes('[CUES FIRST]')).toBe(false);
    });
    it('the user message starts with the trimmed cue rule and ends with the original user message unchanged', () => {
        const user = `  user: ${CUE_Q}\n`;
        const r = cueRuleToUser(wrap(verbalPromptFor(CUE_Q)), user);
        expect(r.user.startsWith(CUE_RULE.trim())).toBe(true);
        expect(r.user).toBe(`${CUE_RULE.trim()}\n\n${user}`);
        expect(r.user.endsWith(user)).toBe(true);
    });
    it('a non-cue system message comes back unchanged', () => {
        const sys = wrap(verbalPromptFor(PLAIN_Q));
        expect(cueRuleToUser(sys, 'u')).toEqual({ system: sys, user: 'u' });
    });
    it('a doubled cue rule is not guessed at: both unchanged', () => {
        const sys = `${CUE_RULE}middle${CUE_RULE}`;
        expect(cueRuleToUser(sys, 'u')).toEqual({ system: sys, user: 'u' });
    });
});
