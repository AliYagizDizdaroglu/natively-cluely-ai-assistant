// Which roster item(s) the metrics count as surfaced more than once, with each dispatch's action/source/verdict/time.
// usage: node which-double.mjs <run dir>. Prints roster ids, timings and dispatch metadata (no answer text).
import { pathToFileURL } from 'url';
const M = await import(pathToFileURL('C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.metrics.mjs').href);
const m = M.computeRun(process.argv[2]);
const items = m.items ?? m.perItem ?? [];
console.log('keys:', Object.keys(m).slice(0, 40).join(','));
for (const it of items.filter((i) => i.dispatches > 1)) console.log(JSON.stringify({ id: it.id, level: it.level, playedAt: it.playedAt, spokeEnd: it.spokeEnd, dispatches: it.dispatches, extended: it.extended, supersedes: it.supersedes, answeredAt: it.answeredAt, verdict: it.verdict }));
