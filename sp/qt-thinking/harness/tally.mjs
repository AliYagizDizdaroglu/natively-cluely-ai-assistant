// node tally.mjs --out <run folder> [--g1 <root>] [--g2 <root>] [--cue-g1 <root>] [--cue-g2 <root>] [--router-log <file> --timeline <json>] [--write]
// Ids, counts and labels only. Refuses a partial grading (the tally never runs on it) unless --allow-partial (then every label is INCONCLUSIVE).
import fs from 'node:fs';
import path from 'node:path';
import { OUT_DIR, BASE_ORDER, CLASSES } from './config.mjs';
import { loadPrompts } from './lib/prompts.mjs';
import { makeRounds } from './lib/schedule.mjs';
import { loadRun, loadVerdicts } from './lib/tally-load.mjs';
import { tallyAll, recommend, q8, oracle, idsFor, routingCell } from './lib/tally-core.mjs';
import { routingAll } from './lib/routing.mjs';
import { routerLabels } from './lib/router-labels.mjs';
import { deriveCue } from './lib/cue-score.mjs';
import { armClassMetrics, heatCarryover, privateGrowth, verbalFailures, routingOverall } from './lib/metrics.mjs';
import { ledgerRead } from './lib/schedule.mjs';

export function buildData({ out, g1, g2 = null, cueG1 = null, cueG2 = null, decisions, ids, roundOf, allowPartial = false, penalties = {}, order = null }) {
  const arms = decisions.keptArms, run = loadRun(out, { ids, roundOf, arms }), v1 = loadVerdicts(g1);
  if (!v1.complete && !allowPartial) throw new Error('REFUSED: g1 grading incomplete (a KEY tag has no verdict file)');
  const data = { arms, ids, roundOf, recs: run.recs, rounds: run.rounds, g1: v1.grades, g2: {}, cue: { ids: [], g1: {}, g2: {} }, gradingComplete: { g1: v1.complete, g2: true }, order: order ?? CLASSES.flatMap((c) => ids[c]), penalties };
  if (g2) { const v = loadVerdicts(g2); data.g2 = v.grades; data.gradingComplete.g2 = v.complete; }
  // B6: the cue verdict that counts is the kit's derive() of the per-line scores (the grader's own label is only a check); a missing or partial cue grading is incomplete, never zero cue-wrong
  const cl = (v) => deriveCue(v);
  data.gradingComplete.cue = false;
  if (!cueG1 && !allowPartial) throw new Error('REFUSED: --cue-g1 is required (cue-wrong is a deciding G input); --allow-partial marks every label INCONCLUSIVE');
  if (cueG1) { const v = loadVerdicts(cueG1, cl); data.cue.g1 = v.grades; data.cue.ids = [...new Set(Object.values(v.grades).flatMap((o) => Object.keys(o)))]; if (!v.complete && !allowPartial) throw new Error('REFUSED: cue g1 grading incomplete'); data.gradingComplete.cue = v.complete; }
  if (cueG2) data.cue.g2 = loadVerdicts(cueG2, cl).grades;
  return data;
}

export function report(data, { labels, rec, routing, q8r, orc }) {
  const L = [`# qt-thinking tally (ids and counts only)`, ''];
  for (const [a, byC] of Object.entries(labels)) for (const c of CLASSES) { const x = byC[c]; L.push(`${a} ${c}: ${x.label}${x.why?.length ? ` (${x.why.join('; ')})` : ''}${x.A ? `  A ${x.A.x}/${x.n} (OFF-a ${x.A.a}, OFF-b ${x.A.b}), B ${x.B}, W ${x.W.x}/${x.W.a}/${x.W.b}, H ${x.H.x}/${x.H.a}/${x.H.b}` : ''}`); }
  L.push('', 'recommendation:', ...rec.lines.map((l) => `  ${l}`), '', `Q8: ${q8r.text}`);
  if (routing) for (const [a, r] of Object.entries(routing)) L.push(`routing ${a}: ${Object.entries(r).map(([k, v]) => `${k}=${routingCell(k, v)}`).join(' ')}`);
  if (orc) L.push('', `oracle (all 44 ids): best ${JSON.stringify(orc.best)}, speed-limited ${JSON.stringify(orc.speedLimited)}`);
  void data; return L.join('\n');
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('tally.mjs')) {
  const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : null; }, has = (n) => process.argv.includes(`--${n}`);
  const out = arg('out') ?? OUT_DIR, decisions = JSON.parse(fs.readFileSync(path.join(out, 'decisions.json'), 'utf8'));
  const { choosePromptsFile } = await import('./lib/prompts.mjs'); void choosePromptsFile;
  const prompts = JSON.parse(fs.readFileSync(path.join(out, 'prompts-ids.json'), 'utf8')), ids = prompts.classes, rounds = makeRounds(ids), roundOf = Object.fromEntries(rounds.flatMap((r, i) => r.map((id) => [id, i])));
  const data = buildData({ out, g1: arg('g1') ?? path.join(out, 'g1'), g2: arg('g2'), cueG1: arg('cue-g1'), cueG2: arg('cue-g2'), decisions, ids, roundOf, allowPartial: has('allow-partial'), penalties: decisions.penalties ?? {}, order: prompts.timeline });
  const { labels } = tallyAll(data), rec0 = recommend({ labels, data });
  let labelsR = {}; if (arg('router-log') && arg('timeline')) { const rl = routerLabels({ logText: fs.readFileSync(arg('router-log'), 'utf8'), timeline: JSON.parse(fs.readFileSync(arg('timeline'), 'utf8')), expected: ['RH05', 'RH07', 'RH09'] }); if (rl.note) console.log(rl.note); labelsR = { b: rl.b, c: null }; }   // S9: (b) only when the 3 long-question turns calibrate; S10: label (c) is NOT run (no parser), reported as such
  const routing = Object.fromEntries(Object.keys(labels).map((a) => [a, routingAll(data, a, labelsR)])), rec = recommend({ labels, routing, data });
  const all = CLASSES.flatMap((c) => ids[c]), common = idsFor(data, Object.keys(labels)[0]); void common;
  const text = report(data, { labels, rec: rec ?? rec0, routing, q8r: q8(data, labels), orc: oracle(data, all) });
  // S15: section 12 metrics (numbers only)
  const mL = ['', '## metrics (section 12)'];
  for (const a of data.arms) { for (const c of CLASSES) mL.push(`${a} ${c}: ${JSON.stringify(armClassMetrics(ids[c].filter((id) => data.recs[a][id]).map((id) => data.recs[a][id]), data.g1[a]))}`); mL.push(`${a} verbal-check failures: ${JSON.stringify(await verbalFailures(all.filter((id) => data.recs[a][id]).map((id) => data.recs[a][id])))}`); }
  mL.push(`heat carryover (OFF-a vs OFF-b): ${JSON.stringify(heatCarryover(data, all))}`, `private MB growth per arm: ${JSON.stringify(privateGrowth(ledgerRead(out)))}`);
  for (const [a, r] of Object.entries(routing)) mL.push(`routing ${a} overall fw: ${JSON.stringify(routingOverall(r.a))}`);
  const full = `${text}\n${mL.join('\n')}`;
  console.log(full); if (has('write')) fs.writeFileSync(path.join(out, 'TALLY.md'), full);
}
void BASE_ORDER; void loadPrompts;
