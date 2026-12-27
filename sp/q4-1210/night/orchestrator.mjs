// q4-1210 night: the entry points, resumable, with markers and events.jsonl. The controller launches them as separate processes:
//   node run.mjs --step 1                                  step 1 (PREREG 1)
//   node run.mjs --step 3 --calls-used N --guard-sha SHA [--only id,id]   step 3 runs (PREREG 3.1-3.2); everything is checked BEFORE the first request
//   node run.mjs --grade                                   blind export (if KEY does not exist yet), then the graders one at a time
//   node run.mjs --tally                                   the tally (never partial)
// Markers: out/marker-<name>.json = {status: started | done | failed, at, note}. A `done` marker makes a relaunch a no-op; the step functions themselves resume from
// their own files (attempt files, unit files, verdicts), so a relaunch after a crash continues where the files say. Exit 0 = done, 1 = not done / refused.
// Every dependency is injected (run.mjs wires the real ones), so the refusals and the sequencing are tested without a machine.
import fs from 'node:fs';
import path from 'node:path';
import { SCHEDULE, GEM } from './config.mjs';
import { readJson } from './common.mjs';

export function parseArgs(argv) {
  const a = { step: null, grade: false, tally: false, callsUsed: undefined, guardSha: undefined, only: null };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--step') a.step = argv[++i]; else if (k === '--grade') a.grade = true; else if (k === '--tally') a.tally = true;
    else if (k === '--calls-used') a.callsUsed = argv[++i]; else if (k === '--guard-sha') a.guardSha = argv[++i]; else if (k === '--only') a.only = String(argv[++i]).split(',').filter(Boolean);
    else throw new Error(`REFUSED: unknown argument ${k}`);
  }
  const modes = [a.step != null, a.grade, a.tally].filter(Boolean).length;
  if (modes !== 1) throw new Error('REFUSED: give exactly one of --step 1 | --step 3 | --grade | --tally');
  if (a.step != null && !['1', '3'].includes(a.step)) throw new Error(`REFUSED: --step ${a.step}: only 1 and 3 exist`);
  if (a.only) for (const id of a.only) if (!SCHEDULE.some((s) => s.id === id)) throw new Error(`REFUSED: --only ${id}: not in the schedule (${SCHEDULE.map((s) => s.id).join(', ')})`);
  return a;
}

export async function runEntry({ argv, deps, root, outDir }) {
  const args = parseArgs(argv); fs.mkdirSync(outDir, { recursive: true });
  const name = args.step ? `step${args.step}` : args.grade ? 'grade' : 'tally';
  const event = (e) => fs.appendFileSync(path.join(outDir, 'events.jsonl'), JSON.stringify({ at: new Date().toISOString(), ...e }) + '\n');
  const marker = (status, note = null) => fs.writeFileSync(path.join(outDir, `marker-${name}.json`), JSON.stringify({ status, at: new Date().toISOString(), note }));
  if (readJson(path.join(outDir, `marker-${name}.json`))?.status === 'done') { event({ type: 'entry-skipped', name, why: 'done marker' }); return { ok: true, skipped: true, name }; }
  marker('started'); event({ type: 'entry-start', name });
  try {
    const r = args.step === '1' ? await step1(deps, outDir) : args.step === '3' ? await step3(deps, args, outDir, root) : args.grade ? await grade(deps, root, outDir) : await tally(deps, root, outDir);
    marker(r.ok ? 'done' : 'failed', r.note ?? null); event({ type: 'entry-end', name, ok: r.ok, note: r.note ?? null }); return { ...r, name };
  } catch (e) { const note = String(e.message).slice(0, 300); marker('failed', note); event({ type: 'entry-failed', name, note }); return { ok: false, name, note, refused: /^REFUSED/.test(note) }; }
}

async function step1(deps, outDir) {
  const rosters = deps.loadRosters(), items = deps.soakIds(rosters), prompts = deps.loadPrompts(rosters);
  const env = deps.makeEnv({ camera: 'both', prompts });   // H1: the ffmpeg reader AND the page heartbeat (PREREG 0 / 1.1)
  try {
    await env.killStaleHog?.(); await env.killStaleLlama?.(); await env.keepAwake?.();
    const res = await deps.runStep1({ env, clock: deps.clock, outDir, items, refFile: deps.refFile });
    return { ok: !!res.verdict, note: res.label ?? res.verdict };
  } finally { await env.shutdown?.(); }
}

async function step3(deps, args, outDir, root) {
  const plan = SCHEDULE.filter((s) => !args.only || args.only.includes(s.id)), gem = plan.some((s) => s.arm === 'gem');
  const rosters = deps.loadRosters();
  const guard = deps.checkGuard({ guardSha: args.guardSha });                        // 1. the built guard is the one that was reviewed
  const quota = gem ? deps.checkQuota({ callsUsed: args.callsUsed }) : null;           // 2. gem starts only with enough quota left
  const prompts = deps.loadPrompts(rosters);                                           // 3. the prompts are the captured ones, byte for byte
  const gemClient = gem ? deps.makeGemClient(deps.readGemKey()) : null;                // 4. the key, by name only; its value goes nowhere but the client
  const key = path.join(root, 'blind', 'KEY.json'); if (fs.existsSync(key)) throw new Error(`REFUSED: ${key} exists: the blind key is written, no new run may start`);
  fs.writeFileSync(path.join(outDir, 'step3-start.json'), JSON.stringify({ at: new Date().toISOString(), guard, quota, plan: plan.map((s) => s.id), gemModel: gem ? `${GEM.model} ${GEM.thinking}` : null }, null, 1));
  const env = deps.makeEnv({ camera: 'ffmpeg', prompts, gemClient });
  try {
    await env.killStaleHog?.(); await env.killStaleLlama?.(); await env.keepAwake?.();
    const r = await deps.runSchedule3({ env, clock: deps.clock, outDir, rosters, only: args.only, keyFile: key, schedule: SCHEDULE });
    if (r.refused) return { ok: false, note: r.refused };
    const finals = SCHEDULE.filter((s) => !args.only || args.only.includes(s.id)).map((s) => readJson(path.join(outDir, `${s.id}.json`))?.header?.status);
    const ok = finals.every((st) => ['complete', 'stopped', 'INCONCLUSIVE'].includes(st));
    return { ok, note: plan.map((s, i) => `${s.id}:${finals[i] ?? 'none'}`).join(' ') };
  } finally { await env.shutdown?.(); }
}

async function grade(deps, root, outDir) {
  const missing = SCHEDULE.filter((s) => !['complete', 'stopped', 'INCONCLUSIVE'].includes(readJson(path.join(outDir, `${s.id}.json`))?.header?.status)).map((s) => s.id);
  if (missing.length) throw new Error(`REFUSED: runs not final yet: ${missing.join(', ')} (the export is one batch and writes the blind key once)`);
  if (!fs.existsSync(path.join(root, 'blind', 'KEY.json'))) {
    const runs = {}; for (const s of SCHEDULE) runs[s.id] = readJson(path.join(outDir, `${s.id}.json`));
    const r = deps.exportStep3({ root, all: deps.loadRosters(), questions: deps.loadQuestions(), runs, judgeExport: deps.judgeExport });
    fs.appendFileSync(path.join(outDir, 'events.jsonl'), JSON.stringify({ at: new Date().toISOString(), type: 'export', files: r.files, answers: r.answers, holes: r.holes, excludedRuns: r.excludedRuns }) + '\n');
  }
  const g = await deps.gradeAll({ root, log: (l) => deps.log?.(l) });
  return { ok: g.status === 'DONE', note: `${g.status}${g.reason ? ' ' + g.reason : ''}${g.left?.length ? ` (${g.left.length} files left)` : ''}` };
}

async function tally(deps, root) {
  const { text } = deps.tallyFromDisk(root); deps.log?.(text); return { ok: true, note: 'TALLY.txt written' };
}
