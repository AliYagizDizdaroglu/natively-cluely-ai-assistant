// q4-1210 night entry: node run.mjs --step 1 | --step 3 --calls-used N --guard-sha SHA [--only id,id] | --grade | --tally   (see orchestrator.mjs)
// Wires the real dependencies. Nothing here runs at import time except the main block at the bottom.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pathToFileURL } from 'node:url';
import { OUT, H, MAIN, RUNS, WT, GUARD_JS, R1_REF, JUDGE_EXPORT, HERE } from './config.mjs';
import { runEntry } from './orchestrator.mjs';
import { runStep1 } from './step1.mjs';
import { runSchedule3 } from './runs3.mjs';
import { soakIds } from './soak.mjs';
import { exportStep3 } from './export3.mjs';
import { gradeAll } from './grade/run-graders.mjs';
import { tallyFromDisk } from './tally3.mjs';
import { loadPrompts, checkGuard, checkQuota } from './preflight3.mjs';
import { readGemKey, makeGemClient } from './gem.mjs';
import { loadChainParts, makeChain } from './lib/app-chain.mjs';
import { makeRealEnv } from './env.mjs';

const judge = { fn: () => { throw new Error('judge export not loaded'); } };
const J = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
export function realDeps() {
  const logFile = path.join(OUT, 'night.log'); let chain = null;
  const log = (l) => { fs.mkdirSync(OUT, { recursive: true }); fs.appendFileSync(logFile, l + '\n'); console.log(l); };
  const getChain = () => (chain ??= makeChain(loadChainParts({ main: MAIN, guardJs: GUARD_JS })));
  return {
    log, clock: { now: () => Date.now(), sleep: (ms) => new Promise((r) => setTimeout(r, ms)) }, refFile: R1_REF,
    loadRosters: () => J(`${H}/data/roster.json`), loadQuestions: () => J(`${H}/data/questions.json`), soakIds,
    loadPrompts: (rosters) => loadPrompts({ dataDir: `${H}/data`, runsDir: RUNS, rosters }),
    checkGuard: ({ guardSha }) => checkGuard({ guardJs: GUARD_JS, wt: WT, guardSha }), checkQuota,
    readGemKey: () => readGemKey(), makeGemClient: (key) => makeGemClient({ key }),
    makeEnv: ({ camera, prompts, gemClient }) => makeRealEnv({ outDir: OUT, logFile, camera, prompts, chain: getChain(), gemClient }),
    runStep1, runSchedule3, exportStep3, gradeAll,
    judgeExport: (a) => judge.fn(a),   // preloaded below for --grade (the export is synchronous)
    tallyFromDisk: (root) => tallyFromDisk(root, OUT),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv.includes('--grade')) judge.fn = (await import(pathToFileURL(JUDGE_EXPORT).href)).realJudgeExport;
    const r = await runEntry({ argv: process.argv.slice(2), deps: realDeps(), root: HERE, outDir: OUT }); console.log(JSON.stringify({ name: r.name, ok: r.ok, note: r.note ?? null })); process.exit(r.ok ? 0 : 1);
  }
  catch (e) { console.error(String(e.message)); process.exit(2); }
}
