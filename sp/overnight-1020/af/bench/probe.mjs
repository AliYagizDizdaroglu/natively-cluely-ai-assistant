// af: the two pinned, memory-clean grader PROBES (synthetic file, no answer text) run BEFORE any grader. Same argv form as the launchers (FLAGS: pin, --setting-sources project,local, tools Read,Write,Edit).
// CALLS THE CLAUDE CLI twice. Records go to grade\probes.jsonl. Prints ids/flags only.   node probe.mjs [--dry]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const F_R = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/followup-turn/R';
const GRADE = path.join(HERE, 'grade');
process.env.TURN_GRADING_DIR = path.join(GRADE, 'grading'); process.env.FQ_OUT_DIR = GRADE;
const L = await import(pathToFileURL(`${F_R}/launch-grader.mjs`).href);
const { scan } = await import(pathToFileURL(`${F_R}/check-grader-memory.mjs`).href);
const { FLAGS, transcriptModels, modelMatchesPin, PIN } = await import(pathToFileURL(`${GRADE}/launch-grader-b1.mjs`).href);
const dry = process.argv.includes('--dry');
const inFile = path.join(GRADE, 'grading', 'probe-input.txt');
fs.mkdirSync(path.dirname(inFile), { recursive: true });
if (!fs.existsSync(inFile)) fs.writeFileSync(inFile, 'synthetic line one\nsynthetic line two\nsynthetic line three\n');
let allOk = true;
for (const k of [1, 2]) {
    const slot = `cwdprobe-${k}`, cwd = path.join(GRADE, 'grading', `${slot}-a1`), outFile = path.join(cwd, 'out.txt');
    const rules = [L.absRule('Read', inFile), L.absRule('Edit', outFile)];
    const args = [...FLAGS(L.probePrompt(inFile, outFile), PIN), '--allowed-tools', ...rules];
    if (dry) { console.log(`DRY ${slot}: cwd ${cwd} ${fs.existsSync(cwd) ? 'EXISTS' : 'fresh'}; rules ${rules.length}`); continue; }
    const r = L.launchAttempt({ slot, attempt: 1, cwd, args });
    if (r.error) { console.log(`${slot}: REFUSED ${r.error}`); allOk = false; break; }
    const text = r.transcript ? fs.readFileSync(r.transcript, 'utf8') : '';
    const models = transcriptModels(text), tools = L.toolCounts(text), mem = scan(text);
    const ok = r.record.exit === 0 && modelMatchesPin(r.record.model, PIN) && models.length > 0 && models.every((m) => modelMatchesPin(m, PIN)) && !mem.loaded && tools.Read === 1 && tools.Write === 1 && Object.keys(tools).length === 2 && r.record.slugJsonl === 1 && fs.existsSync(outFile);
    fs.appendFileSync(path.join(GRADE, 'probes.jsonl'), `${L.launchRecord({ ...r.record, memory: mem.loaded ? 'LOADED' : 'ABSENT', tools, models, ok })}\n`);
    console.log(`${slot}: session ${r.record.session_id} model ${r.record.model} exit ${r.record.exit} memory ${mem.loaded ? 'LOADED' : 'ABSENT'} tools ${JSON.stringify(tools)} out ${fs.existsSync(outFile) ? 'written' : 'MISSING'} -> ${ok ? 'OK' : 'NOT OK'}`);
    if (!ok) { allOk = false; break; }
}
console.log(allOk ? 'PROBES OK' : 'PROBES FAILED: no grader runs');
process.exit(allOk ? 0 : 1);
