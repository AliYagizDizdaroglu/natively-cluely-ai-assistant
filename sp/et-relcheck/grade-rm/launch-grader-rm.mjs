// launch-grader-rm.mjs: the grader launcher of the rematch (REGISTER-rematch.md rev 3a). MACHINE-DERIVED from graderm\launch-grader-rm.mjs (itself derived from grade4s\launch-grader-4s.mjs and the pinned
// router-default\grade\launch-grader-rd.mjs): same machinery (followup-turn\R\launch-grader.mjs imported, never edited), same argv (claude -p --model claude-opus-5-5 --setting-sources project,local, tools Read,Write,Edit,
// dontAsk, strict MCP, a fresh cwd per attempt), same dispatch text (rd-grader-dispatch.txt, sha-checked), same probe gate. Differences: tags rm-N.g1|g2 (N = 1..5), packet dir grade-rm\blind (or grade-rm\round2\blind
// with --round 2, the ONE allowed re-grade), probes re-run here (the gate binds to THIS launcher file), the pins include the rematch registration, and a real launch ALSO refuses when the app artefacts
// (answerprompt\ every file, run-app.mjs, the app run files) differ from the shas the build recorded. NOT RUN by the tooling build. IT CALLS THE CLAUDE CLI (a model call) when a grader or probe is launched FOR REAL;
// --plan and --dry-run call nothing.
//
//   node launch-grader-rm.mjs --plan [--round 2]                                          prints the planned launches and the gate; calls nothing, writes nothing
//   node launch-grader-rm.mjs cwdprobe-1|cwdprobe-2 --probe --model-id claude-opus-5-5 [--dry-run]     the pinned, memory-clean probes (FIRST; 2 only after 1 read clean)
//   node launch-grader-rm.mjs cwdprobe-3 --probe [--dry-run]                              the ALIAS read: no --model-id; reported, decides nothing; only after cwdprobe-2
//   node launch-grader-rm.mjs <tag> --model-id claude-opus-5-5 [--attempt k] [--round 2] [--dry-run]    <tag> = rm-N.g1|g2 (N = 1..5); at most 2 graders at once
// A re-run (memory not ABSENT, a missing key, malformed JSON, an out-of-range score): move the earlier verdicts file to verdicts.<tag>.attempt<k>.json, relaunch with --attempt k+1; max 2 attempts.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { verifyPinsRm as verifyPins, appPinsProblem, shaFile } from './librm.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const ROUND_ARG = process.argv.indexOf('--round') >= 0 ? process.argv[process.argv.indexOf('--round') + 1] : '1';
if (!['1', '2'].includes(ROUND_ARG)) { console.log('launch-grader-rm: REFUSED: --round is 1 or 2'); process.exit(2); }
const HERE = ROUND_ARG === '2' ? path.join(ROOT, 'round2') : ROOT;
const SELF = fileURLToPath(import.meta.url);
const F_R = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/followup-turn/R';
const GRADING = path.join(HERE, 'grading');
const VERDICTS = path.join(HERE, 'verdicts');
const LOGS = HERE;                                   // launches.jsonl, grader-cwd.launches.jsonl, grader-cwd.probes.out.txt
const BLIND = path.join(HERE, 'blind'), KEYHOLD = path.join(HERE, 'keyhold'), N_FILES = 5;
export const DISPATCH = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/router-default/grade/rd-grader-dispatch.txt';   // pinned (sha in lib4s PINS.Rubric)
process.env.TURN_GRADING_DIR = GRADING;          // the original reads these at import: set BEFORE the dynamic imports below
process.env.FQ_OUT_DIR = HERE;
const L = await import(pathToFileURL(path.join(F_R, 'launch-grader.mjs')).href);
const A = await import(pathToFileURL(path.join(F_R, 'audit-graders.mjs')).href);
const { scan } = await import(pathToFileURL(path.join(F_R, 'check-grader-memory.mjs')).href);

export const PIN = 'claude-opus-5-5';
export const MODEL_ID_RX = /^claude-[a-z0-9][a-z0-9.-]*$/;
const sha12 = (s) => createHash('sha256').update(s).digest('hex').slice(0, 12);
export const LAUNCHER_SHA12 = sha12(fs.readFileSync(SELF));
const winP = (p) => path.resolve(p).replace(/\//g, '\\');
const GATED_TOOLS = ['Read', 'Write', 'Edit'];
const pinsProblem = () => { try { verifyPins(); return null; } catch (e) { return e.message; } };

// ---------------------------------------------------------------- argv (flight-eq's form)
/** The argv shared by every grader and probe. `--setting-sources project,local`: USER settings (claude-mem plugin, SessionStart hook) are never loaded (live defect 2026-10-06 05:4x, memory LOADED). NO second directory flag here. */
export const FLAGS = (prompt, model) => ['-p', prompt, '--model', model, '--output-format', 'json', '--permission-mode', 'dontAsk', '--tools', 'Read,Write,Edit', '--strict-mcp-config', '--setting-sources', 'project,local'];
export const probeArgs4s = ({ prompt, inFile, outFile, model }) => { const rules = [L.absRule('Read', inFile), L.absRule('Edit', outFile)]; return { args: [...FLAGS(prompt, model), '--allowed-tools', ...rules], rules }; };
export const pairsArgs = ({ prompt, pairs, verdicts, rubric = A.RUBRIC, model }) => { const rules = [L.absRule('Read', pairs), L.absRule('Read', rubric), L.absRule('Edit', verdicts)]; return { args: [...FLAGS(prompt, model), '--allowed-tools', ...rules], rules }; };
/** The dispatch text: the template with ONLY the pairs path, the verdicts path and the tag substituted (the audit's own dispatch check re-proves it). */
export const buildPromptFiles = (template, { pairs, verdicts, tag }) => template.replace('RUN\\<pairs file>', () => winP(pairs)).replace('<VERDICTS_FILE> = VERDICTS', () => `<VERDICTS_FILE> = ${winP(verdicts)}`).replace('`TAG`', () => `\`${tag}\``);
/** The model the CLI reports (and every assistant message) must be EXACTLY the pin. */
export const modelMatchesPin = (model, pin) => !!model && model.split('+').every((m) => m === pin);   // exactly the pin: no suffix, no alias, no other model
/** The model of every assistant message of a transcript (synthetic placeholders aside). */
export const transcriptModels = (text) => [...new Set(text.split('\n').flatMap((line) => { try { const j = JSON.parse(line); return j?.type === 'assistant' && j.message?.model ? [j.message.model] : []; } catch { return []; } }).filter((m) => m !== '<synthetic>'))];

// ---------------------------------------------------------------- the tags
/** { file, graders, pairsRel } of a tag, or null. 2 graders (g1, g2) per pairs file, N = 1..N_FILES. */
export function parseTag(tag) {
    const m = /^rm-(\d+)\.g([12])$/.exec(tag);
    if (m && +m[1] >= 1 && +m[1] <= N_FILES) return { file: `rm-${m[1]}`, graders: 2, pairsRel: `pairs.rm-${m[1]}.json` };
    return null;
}
export const verdictsPathOf = (tag) => path.join(VERDICTS, `verdicts.${tag}.json`);
/** The planned launches: pairs files as found on disk (the export decides how many), 2 graders each. */
export function planFor() {
    const ns = fs.existsSync(BLIND) ? fs.readdirSync(BLIND).map((f) => /^pairs\.rm-(\d+)\.json$/.exec(f)).filter(Boolean).map((m) => +m[1]).filter((n) => n >= 1 && n <= N_FILES).sort((a, b) => a - b) : [];
    const tags = ns.flatMap((n) => [`rm-${n}.g1`, `rm-${n}.g2`]);
    return tags.map((tag) => { const info = parseTag(tag); const pairsPath = path.join(BLIND, info.pairsRel); let items = null; try { items = JSON.parse(fs.readFileSync(pairsPath, 'utf8')).items.length; } catch { /* absent */ } return { tag, ...info, pairsPath, items, verdictsPath: verdictsPathOf(tag) }; });
}
/** null when the build record exists (not a dry export), the key file matches the sha recorded at build time and, if given, the pairs file matches its recorded sha; else why not. */
export function buildRecordProblem(pairsPath = null) {
    const rec = path.join(KEYHOLD, 'build-record-rm.json'), key = path.join(KEYHOLD, 'key-rm.json');
    if (!fs.existsSync(rec) || !fs.existsSync(key)) return 'no build record / key in keyhold: run build-blind-rm.mjs first (the key map sha is recorded before the first grader)';
    const r = JSON.parse(fs.readFileSync(rec, 'utf8'));
    if (r.dry) return 'the build record is a dry export';
    if (shaFile(key) !== r.keySha256) return 'the key file does not match the sha recorded at build time';
    const ap = appPinsProblem(r); if (ap) return `app artefacts ${ap}`;
    if (pairsPath) { const f = path.basename(pairsPath).replace(/^pairs\.|\.json$/g, ''); if (!r.packets?.[f] || shaFile(pairsPath) !== r.packets[f].sha256) return `${path.basename(pairsPath)} differs from the packet sha recorded at build time`; }
    return null;
}

// ---------------------------------------------------------------- the probe gate
/** null when a probe's last record is clean: exit 0, written by THIS launcher file, its transcript found and re-read (memory ABSENT, exactly one Read and one Write, nothing else), the models = the pin (not for the alias probe). */
export function probeRecordProblem(rec, { alias = false, projects = L.PROJECTS, launcherSha = LAUNCHER_SHA12 } = {}) {
    if (!rec) return 'no record';
    if (rec.exit !== 0) return `exit ${rec.exit}`;
    if (rec.launcher !== launcherSha) return `written by another launcher version (${rec.launcher ?? 'none'}, this one is ${launcherSha}): probe again`;
    if (rec.slugJsonl !== 1) return `slugJsonl ${rec.slugJsonl}`;
    if (rec.memoryDir === 'non-empty') return 'the projects folder holds a non-empty memory';
    const t = rec.session_id ? L.findSession(rec.session_id, projects) : null;
    if (!t) return 'its transcript was not found';
    const text = fs.readFileSync(t, 'utf8');
    const tools = L.toolCounts(text);
    if (tools.Read !== 1 || tools.Write !== 1 || Object.keys(tools).length !== 2) return `tools ${JSON.stringify(tools)} (need exactly one Read and one Write)`;
    const mem = scan(text);
    if (mem.loaded) return `memory LOADED (project ${mem.projectMemory.total}, claude-mem ${mem.claudeMem.total})`;
    if (!alias) {
        if (!modelMatchesPin(rec.model, PIN)) return `the CLI reports model ${rec.model}, not the pin`;
        const ms = transcriptModels(text);
        if (!ms.length || !ms.every((m) => modelMatchesPin(m, PIN))) return `transcript models ${JSON.stringify(ms)} are not the pin`;
    }
    return null;
}
/** The gate a real grader launch needs: cwdprobe-1 and cwdprobe-2 clean and pinned, cwdprobe-3 (the alias read) clean. */
export function probeGate({ launchesFile, projects = L.PROJECTS } = {}) {
    const recs = L.readLaunches(launchesFile);
    const last = (slot) => recs.filter((r) => r.slot === slot).at(-1);
    const problems = [];
    for (const [slot, alias] of [['cwdprobe-1', false], ['cwdprobe-2', false], ['cwdprobe-3', true]]) { const p = probeRecordProblem(last(slot), { alias, projects }); if (p) problems.push(`${slot}: ${p}`); }
    const t3 = last('cwdprobe-3'), tf = t3?.session_id ? L.findSession(t3.session_id, projects) : null;
    return { ok: problems.length === 0, problems, alias: tf ? transcriptModels(fs.readFileSync(tf, 'utf8')).join('+') || null : null };
}

/** null when `vv` has a valid verdict (0-2 correctness, on_topic, delivery) for every key and nothing else. */
const verdictFileProblem = (vv, keys) => {
    if (!vv || typeof vv !== 'object' || Array.isArray(vv)) return 'not a JSON object';
    const extra = Object.keys(vv).filter((k) => !keys[k]);
    if (extra.length) return `grades keys that are not in the pairs file: ${extra.join(', ')}`;
    for (const k of Object.keys(keys)) { const s = vv[k]; if (!s || ![s.correctness, s.on_topic, s.delivery].every((x) => [0, 1, 2].includes(x))) return `no valid verdict for ${k}`; }
    return null;
};

async function main() {
    const argv = process.argv.slice(2);
    const arg = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
    const refuse = (why) => { console.log(`launch-grader-rm: REFUSED: ${why}`); process.exit(2); };
    const known = new Set(['--attempt', '--dry-run', '--model-id', '--probe', '--plan', '--round']);
    const valued = new Set(['--attempt', '--model-id', '--round']);
    for (let i = 0; i < argv.length; i++) { if (argv[i].startsWith('--') && !known.has(argv[i])) refuse(`unknown option ${argv[i]}`); if (valued.has(argv[i]) && (argv[i + 1] == null || argv[i + 1].startsWith('--'))) refuse(`${argv[i]} needs a value`); }
    const dry = argv.includes('--dry-run');
    const modelId = arg('--model-id');
    if (modelId != null && modelId !== PIN) refuse(`--model-id "${modelId}" is not the pin: a grader or pinned probe takes exactly --model-id ${PIN} (no alias, no other model)`);
    const attempt = Number(arg('--attempt') ?? 1);
    if (!Number.isInteger(attempt) || attempt < 1) refuse('--attempt must be a positive integer');
    if (attempt > 2) refuse('at most 2 attempts per grader per file (prereg Grading); a third failure = the batch is VOID');
    const launchesFile = path.join(LOGS, 'launches.jsonl'), probeFile = path.join(LOGS, 'grader-cwd.launches.jsonl'), probeOut = path.join(LOGS, 'grader-cwd.probes.out.txt');
    const pp = pinsProblem();
    if (pp) refuse(pp);

    // ---- probes
    const probe = argv.find((a) => /^cwdprobe-[123]$/.test(a));
    if (argv.includes('--probe') !== !!probe) refuse('--probe goes with exactly cwdprobe-1, cwdprobe-2 or cwdprobe-3');
    if (probe) {
        const k = Number(probe.slice(-1));
        if (attempt !== 1) refuse('a probe runs as attempt 1 (cwdprobe-<n>-a1)');
        if (k === 3 && modelId) refuse('cwdprobe-3 reads what the ALIAS resolves to: it must not carry --model-id');
        if (k !== 3 && !modelId && !dry) refuse(`${probe} is a pinned probe: --model-id ${PIN} is required for a real launch`);
        const model = k === 3 ? 'opus' : modelId ?? 'opus';
        const lines = [`$ node launch-grader-rm.mjs ${argv.join(' ')}`];
        const say = (s) => { lines.push(s); console.log(s); };
        const finish = (code) => { if (!dry) { fs.mkdirSync(LOGS, { recursive: true }); fs.appendFileSync(probeOut, `${lines.join('\n')}\n\n`); } process.exit(code); };
        if (k > 1) {
            const prev = L.readLaunches(probeFile).filter((l) => l.slot === `cwdprobe-${k - 1}`).at(-1);
            const why = probeRecordProblem(prev, { alias: k - 1 === 3 });
            if (why) { say(`${probe}: ${dry ? 'a real launch would be ' : ''}REFUSED: it starts only after cwdprobe-${k - 1} read clean (${why})`); if (!dry) finish(2); }
        }
        const inFile = path.join(GRADING, 'probe-input.txt');
        if (!dry) { fs.mkdirSync(GRADING, { recursive: true }); if (!fs.existsSync(inFile)) fs.writeFileSync(inFile, 'synthetic line one\nsynthetic line two\nsynthetic line three\n'); }
        const cwd = path.join(GRADING, `${probe}-a1`), outFile = path.join(cwd, 'out.txt');
        const { args, rules } = probeArgs4s({ prompt: L.probePrompt(inFile, outFile), inFile, outFile, model });
        say(`claude ${args.map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(' ')}`);
        say(`permission rules: ${rules.join(' | ')}`);
        if (k === 3) say('alias read: this probe carries no --model-id; its transcript model is what `opus` resolves to today (reported, decides nothing)');
        if (dry) { say(`DRY RUN ${probe}: model ${model}${modelId || k === 3 ? '' : ' (NOT pinned: a real launch would refuse)'}; cwd ${cwd} (${fs.existsSync(cwd) ? 'EXISTS: would refuse' : 'fresh'}); .jsonl ${L.slugJsonls(cwd).length}; memory entries ${L.memoryEntries(cwd).length}`); finish(0); }
        const r = L.launchAttempt({ slot: probe, attempt, cwd, args });
        if (r.error) { say(`${probe}: REFUSED ${r.error}`); finish(2); }
        const text = r.transcript ? fs.readFileSync(r.transcript, 'utf8') : '';
        const rec = { ...r.record, launcher: LAUNCHER_SHA12, memory: r.memory?.status ?? 'unknown', tools: r.tools, models: transcriptModels(text) };
        fs.mkdirSync(LOGS, { recursive: true });
        fs.appendFileSync(probeFile, `${L.launchRecord(rec)}\n`);
        const why = probeRecordProblem(rec, { alias: k === 3 }), wrote = fs.existsSync(outFile);
        say(`${probe} a1: session ${rec.session_id} model ${rec.model} exit ${rec.exit} slugJsonl ${rec.slugJsonl} memoryDir ${rec.memoryDir} memory ${rec.memory} tools ${JSON.stringify(rec.tools)} transcript models ${JSON.stringify(rec.models)} out.txt ${wrote ? 'written' : 'MISSING'} -> ${why || !wrote ? `NOT OK (${why ?? 'no out.txt'})` : 'ok'}`);
        if (k === 3) say(`alias read: \`opus\` resolves to ${rec.models.join('+') || 'unknown'} today (reported only)`);
        say(!why && wrote ? `${probe} OK (the controller still runs check-grader-memory.mjs on session:${rec.session_id})` : `${probe} FAILED: no grader runs on a failed probe; the transcript is kept`);
        finish(!why && wrote ? 0 : 1);
    }

    const gate = probeGate({ launchesFile: probeFile });

    if (argv.includes('--plan')) {
        const plan = planFor(), blockers = [];
        if (!plan.length) blockers.push('no pairs file in blind\\ (run build-blind-rm.mjs first)');
        const bp = buildRecordProblem(); if (bp) blockers.push(bp);
        console.log(`PLAN grader model pin ${PIN}; launcher sha12 ${LAUNCHER_SHA12}; prereg and ${Object.keys(shaPins()).length} pinned files hash OK`);
        for (const p of plan) {
            if (p.items === null) blockers.push(`${p.tag}: pairs file missing or unreadable (${p.pairsRel})`);
            if (fs.existsSync(p.verdictsPath)) blockers.push(`${p.tag}: a verdicts file already exists`);
            console.log(`PLAN ${p.tag.padEnd(10)} graders-of-this-file=${p.graders} pairs=${p.items === null ? 'MISSING' : `${p.items} items`} verdicts=${fs.existsSync(p.verdictsPath) ? 'EXISTS' : 'to write'} -> ${path.relative(HERE, p.verdictsPath)}`);
        }
        const files = new Set(plan.map((p) => p.file)).size;
        console.log(`PLAN ${plan.length} grader launches over ${files} pairs files (2 graders each), at most 2 at once, one fresh cwd each`);
        console.log(`PLAN probe gate: ${gate.ok ? `OK (alias read: opus -> ${gate.alias})` : `BLOCKED (${gate.problems.join('; ')})`}; probes still to run: ${['cwdprobe-1', 'cwdprobe-2', 'cwdprobe-3'].filter((s) => gate.problems.some((p) => p.startsWith(s))).join(', ') || 'none'}`);
        console.log(blockers.length ? `PLAN BLOCKED: ${blockers.join(' | ')}` : 'PLAN OK: nothing blocks the launches except the probe gate above (no model was called)');
        process.exit(blockers.length ? 3 : 0);
    }

    // ---- one grader attempt
    const tag = argv.find((a, i) => !a.startsWith('--') && !(i > 0 && valued.has(argv[i - 1])));
    if (!tag) refuse('no tag given (rm-N.g1 | rm-N.g2)');
    const info = parseTag(tag);
    if (!info) refuse(`"${tag}" is not a tag of this check (rm-1..${N_FILES}.g1|g2)`);
    if (!modelId && !dry) refuse(`a real grader launch needs --model-id ${PIN} (no other model grades this check)`);
    const model = modelId ?? 'opus';
    const pairsPath = path.join(BLIND, info.pairsRel), verdictsPath = verdictsPathOf(tag);
    if (!fs.existsSync(pairsPath)) refuse(`${pairsPath} does not exist`);
    if (fs.existsSync(verdictsPath)) refuse(`${verdictsPath} already exists: move the earlier attempt's verdicts away before a re-grade`);
    const bp = buildRecordProblem(pairsPath);
    if (bp && !dry) refuse(bp);
    let items; try { items = JSON.parse(fs.readFileSync(pairsPath, 'utf8')).items; } catch { refuse(`${pairsPath} is not a pairs JSON file`); }
    if (!Array.isArray(items) || !items.length || new Set(items.map((i) => i.key)).size !== items.length || items.some((i) => typeof i.key !== 'string' || !i.key)) refuse(`${pairsPath}: items must be a non-empty list with unique string keys`);
    const keysOf = Object.fromEntries(items.map((i) => [i.key, 1]));
    const template = A.dispatchTemplate(DISPATCH);
    if (!template) refuse(`${DISPATCH} holds no dispatch marker`);
    const prompt = buildPromptFiles(template, { pairs: pairsPath, verdicts: verdictsPath, tag });
    const why = A.dispatchProblem(prompt, template, { blindDir: path.dirname(pairsPath), files: { pairs: pairsPath, verdicts: verdictsPath }, tag });
    if (why) refuse(`the built prompt does not pass the audit's own dispatch check: ${why}`);
    const { args, rules } = pairsArgs({ prompt, pairs: pairsPath, verdicts: verdictsPath, model });
    const cwd = path.join(GRADING, `${tag}-a${attempt}`);
    const argvLine = `claude ${args.map((a) => (a === prompt ? `<prompt ${prompt.length} chars sha12 ${sha12(prompt)}>` : /\s/.test(a) ? `"${a}"` : a)).join(' ')}`;
    if (dry) {
        console.log(`DRY RUN ${tag} attempt ${attempt}: ${info.graders} grader(s) for this file; ${items.length} items; model ${model}${modelId ? '' : ' (NOT pinned: a real launch would refuse)'}; cwd ${cwd} (${fs.existsSync(cwd) ? 'EXISTS: would refuse' : 'fresh'}); .jsonl ${L.slugJsonls(cwd).length}; memory entries ${L.memoryEntries(cwd).length}`);
        console.log(`dispatch file sha12 ${sha12(fs.readFileSync(DISPATCH))}; build record: ${bp ? `BLOCKS a real launch (${bp})` : 'OK'}`);
        console.log(argvLine);
        console.log(`permission rules: ${rules.join(' | ')}`);
        console.log(`probe gate: ${gate.ok ? `OK (alias read: opus -> ${gate.alias})` : `BLOCKED (${gate.problems.join('; ')}); a real launch would be refused`}`);
        return;
    }
    if (!gate.ok) refuse(`the probe gate is not passed: ${gate.problems.join('; ')}`);
    console.log(argvLine);
    const r = L.launchAttempt({ slot: tag, attempt, cwd, args });
    if (r.error) refuse(r.error);
    const text = r.transcript ? fs.readFileSync(r.transcript, 'utf8') : '';
    const models = transcriptModels(text);
    const pinned = modelMatchesPin(r.record.model, PIN) && models.length > 0 && models.every((m) => modelMatchesPin(m, PIN));
    const rec = { ...r.record, launcher: LAUNCHER_SHA12, memory: r.memory?.status ?? 'unknown', tools: r.tools, models, pinned, pairsSha12: sha12(fs.readFileSync(pairsPath)), verdictsSha12: fs.existsSync(verdictsPath) ? sha12(fs.readFileSync(verdictsPath)) : null };   // the scorer binds both files to this launch
    fs.mkdirSync(LOGS, { recursive: true });
    fs.appendFileSync(launchesFile, `${L.launchRecord(rec)}\n`);
    if (!rec.model && Object.keys(rec.tools).length === 0) console.log(`${tag} a${attempt}: RATE-LIMIT-REFUSAL? no model and no tool call in the session: not a grader attempt; wait for the reset and relaunch as attempt ${attempt + 1} with a fresh cwd name`);
    let vp = 'verdicts file MISSING/INVALID';
    try { const p = verdictFileProblem(JSON.parse(fs.readFileSync(verdictsPath, 'utf8')), keysOf); vp = p ? `verdicts file MISSING/INVALID (${p.slice(0, 100)})` : `verdicts file valid on its pairs (${items.length} keys)`; } catch { /* absent or unparsable */ }
    const toolsOk = Object.keys(rec.tools).every((t) => GATED_TOOLS.includes(t));
    console.log(`${tag} a${attempt}: session ${rec.session_id} model ${rec.model} exit ${rec.exit} cwd ${path.basename(cwd)} slugJsonl ${rec.slugJsonl} memoryDir ${rec.memoryDir} memory ${rec.memory} tools ${JSON.stringify(rec.tools)}${toolsOk ? '' : ' TOOL OUTSIDE Read/Write/Edit'} ${vp}${pinned ? ' PINNED' : ` MODEL IS NOT THE PIN ${PIN} (cli ${rec.model}, transcript ${JSON.stringify(models)})`}`);
    console.log('the controller still runs check-grader-memory.mjs on this session, and names the model in the result note');
    process.exit(rec.exit === 0 && rec.slugJsonl === 1 && rec.memoryDir !== 'non-empty' && rec.memory === 'ABSENT' && toolsOk && pinned && /valid on its pairs/.test(vp) ? 0 : 1);
}
const shaPins = () => verifyPins();
if (process.argv[1] && path.resolve(process.argv[1]) === SELF) await main();
