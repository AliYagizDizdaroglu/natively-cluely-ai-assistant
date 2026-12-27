// Live check: each fixed harness loads MAIN's rebuilt dist and runs a sample through its chain.
import { pathToFileURL } from 'url';
const SP = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp';
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const imp = (f) => import(pathToFileURL(`${SP}/${f}`).href);
const raw = '__CUES__\n1| cue one\n\n1. Numbered line stays.\nUse `map` here, **fast**.\n__MORE__\n1| an offer';
const ok = (name, spoken) => console.log(name.padEnd(36), /^1\. Numbered line stays\. Use map here, fast\.$/.test(spoken.replace(/\s+/g, ' ')) ? 'OK' : 'UNEXPECTED: ' + JSON.stringify(spoken));
for (const f of ['bq-1204/lib/app-chain.mjs', 'q4-1206/harness/lib/app-chain.mjs']) {
  const { post } = await (await imp(f)).loadAppChain(); ok(f, (await post(raw)).spoken);
}
{ const L = await imp('q4-1210/night/lib/app-chain.mjs'); const { run } = L.makeChain(L.loadChainParts({ main: MAIN }));
  ok('q4-1210/night/lib/app-chain.mjs', (await run([...raw].map((s, i) => ({ t: i, s })))).spoken); }
{ const f = (await imp('lv-1205/lib/app-filter.mjs')).loadAppFilter(); ok('lv-1205/lib/app-filter.mjs (no cue stage)', await f([raw.split('\n\n')[1]])); }
