// throwaway: F sweep, old (063c7712) vs new metrics module over every recorded run folder. Usage: node f-sweep.mjs <WT> <RUNS>
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const [WT, RUNS] = process.argv.slice(2);
const g = path.join(WT, 'electron', 'test', 'golden');
const oldM = await import(pathToFileURL(path.join(g, '_old', 'interview60.metrics.mjs')).href);
const newM = await import(pathToFileURL(path.join(g, 'interview60.metrics.mjs')).href);
const sum = (m) => ({
  multi: m.surfacedMulti, doubles: m.items.filter((i) => i.dispatches > 1).map((i) => i.id).join(','),
  race: m.raceLosses, raceIds: m.items.filter((i) => i.raceLoss).map((i) => i.id).join(','), answered: m.answered, nobody: m.answersToNobody,
});
let tot = { o: { multi: 0, race: 0, nobody: 0 }, n: { multi: 0, race: 0, nobody: 0 } }, runs = 0, changed = 0;
const diffs = {};
for (const name of fs.readdirSync(RUNS).sort()) {
  const d = path.join(RUNS, name);
  if (!['interview60.timeline.json', 'natively_debug.log', 'verbal-diag.log'].every((f) => fs.existsSync(path.join(d, f)))) continue;
  let o, n;
  try { o = sum(oldM.computeRun(d)); n = sum(newM.computeRun(d)); } catch (e) { console.log(name, 'ERR', e.message.slice(0, 80)); continue; }
  runs++;
  for (const k of ['multi', 'race', 'nobody']) { tot.o[k] += o[k]; tot.n[k] += n[k]; }
  if (JSON.stringify(o) !== JSON.stringify(n)) {
    changed++;
    const dd = (a, b) => { const A = new Set(a.split(',').filter(Boolean)), B = new Set(b.split(',').filter(Boolean)); return { gone: [...A].filter((x) => !B.has(x)), new: [...B].filter((x) => !A.has(x)) }; };
    console.log(name, 'doubles', JSON.stringify(dd(o.doubles, n.doubles)), 'race', JSON.stringify(dd(o.raceIds, n.raceIds)), `answered ${o.answered}->${n.answered} nobody ${o.nobody}->${n.nobody}`);
  }
}
console.log({ runs, changed, tot });
