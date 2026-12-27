// lv-1205: the app's own answer filter chain, loaded from MAIN's built dist exactly as et10/et-extract.mjs does (filterCodeFences
// -> stripSuggestionBlock -> stripSpokenNotation). Refuses (throws) if the built files are missing: an unfiltered Live answer would not be comparable
// with the Qwen / GEM `spoken` fields, which already went through this chain.
import { createRequire } from 'node:module';
import { MAIN } from './paths.mjs';

export function loadAppFilter() {
  const require = createRequire(`${MAIN}/package.json`);
  const { stripSuggestionBlock, stripSpokenNotation, filterCodeFences } = require(`${MAIN}/dist-electron/electron/llm/verbalStreamFilter.js`);
  for (const [n, f] of Object.entries({ stripSuggestionBlock, stripSpokenNotation, filterCodeFences })) if (typeof f !== 'function') throw new Error(`app filter: ${n} missing from MAIN dist`);
  return async function appFilter(chunks) {
    async function* gen() { for (const c of chunks) yield c; }
    let spoken = '';
    for await (const p of stripSpokenNotation(stripSuggestionBlock(filterCodeFences(gen()), () => {}))) spoken += p;
    return spoken.trim();
  };
}
