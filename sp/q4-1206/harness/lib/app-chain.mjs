// bq-1204: the app's shipped filter chain and the golden verbal checks, loaded read-only from MAIN's dist (as qsmall.mjs does).
// post(raw) = stripCueBlock -> filterCodeFences -> stripSuggestionBlock -> stripSpokenNotation.
// checks(ctx, system) = VERBAL_CHECKS, cue checks only where the system prompt carries the cue rule.
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

export const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
export async function loadAppChain(main = MAIN) {
  const GOLD = `${main}/electron/test/golden`;
  const require = createRequire(`${main}/package.json`);
  const P = require(`${main}/dist-electron/electron/llm/prompts.js`);
  const { stripSuggestionBlock, stripSpokenNotation, filterCodeFences, stripCueBlock } = require(`${main}/dist-electron/electron/llm/verbalStreamFilter.js`);
  const { VERBAL_CHECKS } = await import(pathToFileURL(`${GOLD}/problems.verbal.mjs`).href);
  const { carriesCueRule } = await import(pathToFileURL(`${GOLD}/cueArm.mjs`).href);
  const post = async (raw) => {
    async function* gen() { for (const ch of raw) yield ch; }
    let spoken = '', offers = null, cues = [];
    for await (const p of stripSpokenNotation(stripSuggestionBlock(filterCodeFences(stripCueBlock(gen(), (c) => { cues = c; })), (o) => { offers = o; }))) spoken += p;
    return { spoken: spoken.trim(), offers, cues };
  };
  const checks = ({ spoken, offers, cues, wordCount }, system) => {
    const expectCues = carriesCueRule(system, P.CUE_RULE);
    const ctx = { spoken, offers, cues, sentinel: P.SUGGESTIONS_SENTINEL, cuesSentinel: P.CUES_SENTINEL, cueMaxLines: P.CUE_MAX_LINES, cueMaxWords: P.CUE_MAX_WORDS, budget: P.SPOKEN_WORD_BUDGET, wordCount };
    return Object.fromEntries(Object.entries(VERBAL_CHECKS).filter(([n]) => expectCues || !n.startsWith('cues_')).map(([n, f]) => [n, f(ctx).ok]));
  };
  return { post, checks, P };
}
