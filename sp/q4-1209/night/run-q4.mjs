// q4-1209 night: THE launch command. Builds the real env, wires the step functions into night.mjs and runs the night to the end.
//   node run-q4.mjs [--deadline HH:MM] [--out DIR]        (no --deadline = no time limit; a rerun resumes: finished steps are skipped by their markers)
// Everything it writes is under night/ (out/, blind/, grade/, night.log, TALLY.txt, DONE.json). Prints numbers and ids only, never a prompt or an answer.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { H, S1_IDS, ARMS_G } from './config.mjs';
import { readJson } from './common.mjs';
import { makeSteps, runNight, makeRealDeps, parseArgs, parseDeadline } from './night.mjs';
import { runS0 } from './s0.mjs';
import { runS1, s1ItemsFromRoster } from './s1.mjs';
import { runGate, gateFile, gateFinal } from './fitgate.mjs';
import { runSchedule, schedule } from './runs.mjs';
import { exportQ4 } from './export-q4.mjs';
import { gradeAll } from './grade/run-graders.mjs';
import { tallyFromDisk } from './tally-q4.mjs';
import { loadStar, persistStar, starFromS1 } from './flags.mjs';
import { makeRealEnv } from './env-q4.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const J = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const finalRun = (f) => f?.header?.status === 'complete' || f?.header?.status === 'INCONCLUSIVE';

// the arms S3 runs: q38 plus every GSQ arm whose gate PASSED (same rule as runs.mjs runSchedule); [] = no S3 at all
export const s3Arms = (outDir) => { const g = ['g2', 'g3'].filter((a) => readJson(gateFile(outDir, a))?.verdict === 'PASS'); return g.length ? ['q38', ...g] : []; };

// the s3 log note: a refusal (blind key already written) must be visible in the step's own line, not only in a return value
export const runsNote = (r) => (r.refused ? `refused: ${r.refused}` : `arms ${r.arms.join(',') || 'none'}: ${r.results.map((x) => `${x.id}=${x.status}`).join(' ')}`).slice(0, 600);

export function makeMarkers({ root, outDir }) {
  const gateMark = (a) => () => gateFinal(readJson(gateFile(outDir, a)));
  return {
    s0: () => ['PASS', 'STOP'].includes(readJson(path.join(outDir, 's0.json'))?.status),
    s1: () => !!loadStar(outDir),   // F* persisted = S1 decided (or failed twice with F* = R0); never re-decided on a resume
    's2-g2': gateMark('g2'), 's2-g3': gateMark('g3'),
    s3: () => gateFinal(readJson(gateFile(outDir, 'g2'))) && gateFinal(readJson(gateFile(outDir, 'g3'))) && schedule(s3Arms(outDir)).every((s) => finalRun(readJson(path.join(outDir, `${s.id}.json`)))),
    's4-export': () => fs.existsSync(path.join(root, 'blind', 'KEY.json')),
    's4-grade': () => { const o = readJson(path.join(root, 'grade', 'order.json')); return Array.isArray(o) && o.length > 0 && o.every((t) => fs.existsSync(path.join(root, 'grade', 'verdicts', `${t}.json`))); },
  };
}

export async function main(argv) {
  const args = parseArgs(argv), deadlineMs = parseDeadline(args.deadline), root = HERE, outDir = path.resolve(args.out ?? path.join(root, 'out'));
  const rosters = J(path.join(H, 'data', 'roster.json')), questions = J(path.join(H, 'data', 'questions.json'));
  const prompts = Object.fromEntries(['b1', 'h40d', 's50m'].map((r) => [r, J(path.join(H, 'data', `prompts.${r}.json`))]));
  for (const [r, v] of Object.entries(rosters)) for (const id of v.ids) if (!prompts[r]?.[id]?.system || !prompts[r]?.[id]?.user) throw new Error(`REFUSED: no recorded prompt for ${r}:${id}`);   // fail at the boundary, before any GPU step
  const { loadAppChain } = await import(pathToFileURL(path.join(H, 'lib', 'app-chain.mjs')).href);
  const logFile = path.join(root, 'night.log'), env = makeRealEnv({ outDir, rosters, prompts, chain: await loadAppChain(), logFile });
  env.startSampler();
  const star = () => starFromS1(outDir, { reason: 'S1 did not run before the gates' }).flags;   // persisted F* verbatim (review 6)
  let s1Errors = 0;
  const api = {
    markers: makeMarkers({ root, outDir }),
    s0: async () => { const r = await runS0({ env, outFile: path.join(outDir, 's0.json') }); return { ok: r.status === 'PASS', note: `${r.status}${r.reasons?.length ? ': ' + r.reasons.join('; ').slice(0, 300) : ''}` }; },
    s1: async () => {
      try {
        const r = await runS1({ env, outDir, items: s1ItemsFromRoster(rosters, S1_IDS) });
        return { ok: true, note: `F* = ${persistStar(outDir, { chosen: r.chosen, reason: 'S1 decision' }).chosen}${r.unstable ? ' (unstable)' : ''}` };
      } catch (e) {
        if (++s1Errors < 2) throw e;   // the orchestrator retries once; a second failure persists F* = R0 with the reason and the night goes on
        return { ok: false, note: `S1 failed twice, F* = ${persistStar(outDir, { chosen: 'R0', reason: `S1 failed twice: ${String(e.message).slice(0, 160)}` }).chosen}` };
      }
    },
    gate: async (arm) => { const g = await runGate({ env, outDir, arm, rosters, star: star() }); return g.verdict === 'PASS' || g.verdict === 'FAIL' ? { ok: true, note: `${ARMS_G[arm].gate} ${g.verdict}` } : { ok: false, note: `${ARMS_G[arm].gate} ${g.verdict}: ${(g.reasons ?? []).join('; ').slice(0, 300)}` }; },
    runs: async () => { const r = await runSchedule({ env, outDir, rosters, star: star(), keyFile: path.join(root, 'blind', 'KEY.json') }); return { ok: true, note: runsNote(r) }; },
    exportAll: async () => {
      if (!s3Arms(outDir).length) return { ok: true, note: 'no S3 runs: nothing to export' };
      const runs = {}; for (const f of fs.readdirSync(outDir)) if (/^(q38|g2|g3)-(fu\d|full\d)\.json$/.test(f)) { const j = readJson(path.join(outDir, f)); if (j) runs[j.header.id] = j; }
      const { realJudgeExport } = await import(pathToFileURL(path.join(HERE, '..', '..', 'q4-1207', 'grade-kit', 'export-lean.mjs')).href);
      const r = exportQ4({ root, all: rosters, questions, runs, judgeExport: realJudgeExport });
      return { ok: true, note: `${r.files} files, ${r.answers} answers, ${r.holes} holes, excluded runs ${r.excludedRuns.length}` };
    },
    grade: async () => {
      if (!s3Arms(outDir).length) return { ok: true, note: 'no S3 runs: nothing to grade' };
      const r = await gradeAll({ root, log: (l) => env.log(l) });
      return { ok: r.status === 'DONE', note: `${r.status}${r.reason ? ' ' + r.reason : ''}${r.left?.length ? ` (${r.left.length} files left)` : ''}` };
    },
    tally: async ({ status }) => {
      const graded = !s3Arms(outDir).length || status['s4-grade'] === 'ok' || status['s4-grade'] === 'skipped-marker';
      if (!graded) return { ok: false, note: 'grading INCOMPLETE: the tally never runs partially' };
      const { tally, text } = tallyFromDisk(root, outDir); env.log(text);
      return { ok: true, outcome: tally.outcome.verdict, note: tally.outcome.verdict };
    },
  };
  let r;
  try { r = await runNight({ steps: makeSteps(api), deps: makeRealDeps({ outDir, logFile, doneFile: path.join(root, 'DONE.json') }), deadlineMs }); }
  finally { await env.shutdown(); }   // llama-server stopped, Ollama unloaded, camera reader and GPU sampler ended; Broadcast is never stopped (exit handlers cover a crash)
  return r;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { const r = await main(process.argv.slice(2)); process.exit(r.allOk ? 0 : 1); } catch (e) { console.error(String(e.message)); process.exit(2); }
}
