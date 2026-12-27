// THROWAWAY spike runner: mirrors bundle-1/routing/run.mjs (same engine, same connect, same clip handling, same substitute context), only the instruction differs per arm.
// node run-spike.mjs --arm B0|T|T2 --rep N [--plan] [--smoke]. Key read in-process, never printed.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const KIT = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/bundle-1/routing';
const OUT = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/answer-first/spike-live/runs';
const C = await import(pathToFileURL(`${KIT}/common.mjs`).href);
const { runPass, TIMING } = await import(pathToFileURL(`${KIT}/engine.mjs`).href);
const argv = process.argv.slice(2), arg = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const arm = arg('--arm'), rep = Number(arg('--rep')), SMOKE = argv.includes('--smoke'), PLAN = argv.includes('--plan');
const OLD_SENT = 'Open with substance, not with a restatement of the question.';
export const WORDINGS = {
  T: "Your first sentence is the answer itself, with its key reason; never restate or paraphrase the question first, and never open with 'To <do what was asked>, you can'. This decides only how the answer opens, not its length.",
  T2: process.env.T2_WORDING || null,
};
const refuse = (m) => { console.log('REFUSED:', m); process.exit(2); };
if (!['B0', 'T', 'T2'].includes(arm)) refuse('arm');
const ctx = C.loadSubstitute(`${KIT}/substitute-context.txt`);
const { instr, block } = await C.oldPieces();               // checks e29bf3810128 / e11c240063ea
let ins = instr;
if (arm !== 'B0') {
  if (!WORDINGS[arm]) refuse('no wording for ' + arm);
  if (instr.split(OLD_SENT).length !== 2) refuse('opening sentence not found exactly once');
  ins = instr.replace(OLD_SENT, WORDINGS[arm]);
}
const system = C.composeSystem(ins, ctx, block);
const shas = { instruction: C.sha12(ins), block: C.sha12(block), ctx: C.sha12(ctx), system: C.sha12(system) };
const outFile = `${OUT}/${arm}-r${rep}${SMOKE ? '-smoke' : ''}.json`;
if (fs.existsSync(outFile)) refuse(outFile + ' exists');
const roster = await C.loadRoster('live40');
const bad = C.rosterProblems(roster); if (bad.length) refuse(bad.join('|'));
let items = roster.map((i) => ({ id: i.id, parent: i.parent, pcm: C.toPcm16k(C.parseWav(fs.readFileSync(i.wav))) }));
if (SMOKE) items = items.slice(0, 3);
console.log(`spike arm ${arm} rep ${rep}; ${items.length} clips; shas ${JSON.stringify(shas)}; out ${outFile}`);
if (PLAN) process.exit(0);
const envTxt = (() => { try { return fs.readFileSync(`${C.MAIN}/.env`, 'utf8'); } catch { return ''; } })();
const apiKey = process.env.GEMINI_API_KEY?.trim() || (envTxt.match(/^GEMINI_API_KEY=(.+)$/m) ?? [])[1]?.trim().replace(/^["']|["']$/g, '');
if (!apiKey) refuse('GEMINI_API_KEY not available');
const { GoogleGenAI } = createRequire(`${C.BUNDLE}/package.json`)('@google/genai');
const ai = new GoogleGenAI({ apiKey, apiVersion: 'v1beta' });
const connect = (config, callbacks) => ai.live.connect({ model: 'gemini-3.8-live', config, callbacks });
const clock = { now: () => Date.now(), sleep: (ms) => new Promise((r) => setTimeout(r, ms)) };
const meta = { schema: 'spike-live/1', arm, rep, smoke: SMOKE, model: 'gemini-3.8-live', startedAt: new Date().toISOString(), timing: TIMING, shas, instructionText: ins };
const save = (res, partial) => fs.writeFileSync(outFile, JSON.stringify({ ...meta, partial, ...res }, null, 1));
const res = await runPass({ items, system, connect, clock, hooks: { onItemDone: (r) => save(r, true) }, log: () => {} });
save(res, false);
console.log(`wrote ${outFile}; played ${res.items.filter((i) => i.played).length}/${items.length}; reconnects ${res.reconnects}; unplanned ${res.unplanned}; stopped ${res.stopped ?? 'no'}`);
process.exit(res.stopped ? 5 : 0);
