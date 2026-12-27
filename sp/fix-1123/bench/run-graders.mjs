// THIS CALLS THE CLAUDE CLI (a model call) when launched for real. --plan and --dry-run call nothing.
// One grader session per invocation, ONE AT A TIME (a lock file refuses a second), through natively-lab/sp/claude-grader.cjs (own token; it refuses without one).
// Fresh cwd per attempt, --setting-sources project,local (memory ABSENT), tools Read/Write/Edit limited to the prompt, the pairs file and the verdicts file.
// The controller reads get_usage before EVERY launch and passes the 5-hour percentage: above 85 nothing is launched.
//   node run-graders.mjs --plan
//   node run-graders.mjs <tag> --usage-pct <n> [--dry-run]       tag = <model>-g<k>.g1|g2 (see --plan)
// After the session: model pin in the CLI and every transcript message, memory ABSENT, tools within Read/Write/Edit, verdict key set equal to the pairs file's.
// An unclean attempt may be relaunched once (the bad verdicts file is moved to verdicts.<tag>.a1.json); total records are capped by the design (8 planned/10 max, cut 1: 4/6).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { D, WRAP, PIN, readDesign, readJson, sha12, graderTags, filesOf } from './common.mjs';
import { dispatchPrompt, graderArgs, verdictFileProblem, sessionChecks, usageGate, launchGate, transcriptModels, launchTooLate } from './grade-lib.mjs';
import { activeVoids } from './void-state.mjs';

const LAUNCHES = path.join(D.grade, 'launches.jsonl'), LOCK = path.join(D.grade, 'running.lock');
const verdictsOf = (tag) => path.join(D.verdicts, `verdicts.${tag}.json`);
const pairsOf = (tag) => path.join(D.blind, `pairs.${tag.replace(/\.g[12]$/, '')}.json`);
const readLaunches = () => (fs.existsSync(LAUNCHES) ? fs.readFileSync(LAUNCHES, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l)) : []);

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const argv = process.argv.slice(2);
    const refuse = (m) => { console.log(`run-graders: REFUSED: ${m}`); process.exit(2); };
    const arg = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
    const design = readDesign(), tags = graderTags(design), recs = readLaunches();
    const av = activeVoids(); if (av.length) refuse(`a VOID file exists (${av.map((v) => v.file).join(', ')}): nothing is graded`);
    if (argv.includes('--plan')) {
        console.log(`PLAN ${design.name}: pin ${PIN}; ${tags.length} sessions planned, at most ${design.sessionsMax}; records so far ${recs.length}`);
        for (const t of tags) console.log(`PLAN ${t.padEnd(12)} pairs ${fs.existsSync(pairsOf(t)) ? readJson(pairsOf(t)).items.length + ' answers' : 'MISSING'}; verdicts ${fs.existsSync(verdictsOf(t)) ? 'EXISTS' : 'to write'}; records ${recs.filter((r) => r.tag === t).length}`);
        console.log('PLAN OK (no model was called)'); process.exit(0);
    }
    const tag = argv.find((a, i) => !a.startsWith('--') && !(i > 0 && argv[i - 1] === '--usage-pct'));
    if (!tag) refuse('no tag given');
    const dry = argv.includes('--dry-run');
    const pct = arg('--usage-pct');
    const ug = usageGate(pct); if (ug) refuse(ug);
    const late = launchTooLate(Date.now()); if (late) refuse(late);
    const lg = launchGate(recs, tag, tags, design.sessionsMax); if (lg) refuse(lg);
    const pairs = pairsOf(tag), verdicts = verdictsOf(tag);
    if (!fs.existsSync(pairs)) refuse(`${pairs} does not exist: run export-pairs.mjs`);
    const items = readJson(pairs).items, keys = items.map((i) => i.key);
    if (new Set(keys).size !== keys.length) refuse('duplicate keys in the pairs file');
    const attempt = recs.filter((r) => r.tag === tag).length + 1;
    const cwd = path.join(D.grade, 'grading', `${tag}-a${attempt}`);
    if (fs.existsSync(cwd)) refuse(`${cwd} exists: a cwd is never reused`);
    if (attempt === 1 && fs.existsSync(verdicts)) refuse(`${verdicts} already exists: a grader session is never repeated silently`);
    const prompt = dispatchPrompt({ pairs, verdicts, tag });
    const args = graderArgs({ prompt, pairs, verdicts });
    if (dry) { console.log(`DRY RUN ${tag} attempt ${attempt}: ${items.length} answers; pin ${PIN}; cwd ${cwd}; argv: ${args.map((a) => (a === prompt ? `<prompt ${prompt.length} chars sha12 ${sha12(prompt)}>` : a)).join(' ')}`); process.exit(0); }
    fs.mkdirSync(D.grade, { recursive: true }); fs.mkdirSync(D.verdicts, { recursive: true });
    let fd; try { fd = fs.openSync(LOCK, 'wx'); } catch { refuse(`${LOCK} exists: another grader is running (never in parallel)`); }
    try {
        const L = await import(pathToFileURL('C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/followup-turn/R/launch-grader.mjs').href);
        const M = await import(pathToFileURL('C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/followup-turn/R/check-grader-memory.mjs').href);
        if (L.slugJsonls(cwd).length || L.memoryEntries(cwd).length) { fs.rmSync(LOCK, { force: true }); refuse('the projects folder of this cwd is not empty'); }
        if (attempt === 2 && fs.existsSync(verdicts)) fs.renameSync(verdicts, path.join(D.verdicts, `verdicts.${tag}.a1.json`));
        fs.mkdirSync(cwd, { recursive: true });
        const startedAt = new Date().toISOString();
        const r = spawnSync(process.execPath, [WRAP, ...args], { cwd, encoding: 'utf8', maxBuffer: 64 << 20, timeout: 45 * 60000 });
        const endedAt = new Date().toISOString();
        fs.mkdirSync(path.join(D.grade, 'grading'), { recursive: true });
        fs.writeFileSync(path.join(D.grade, 'grading', `${tag}-a${attempt}.result.json`), r.stdout || '');
        fs.writeFileSync(path.join(D.grade, 'grading', `${tag}-a${attempt}.err.txt`), (r.stderr || '') + (r.error ? String(r.error) : ''));
        let j = null; try { j = JSON.parse(r.stdout); } catch { /* unparsable */ }
        const session = j?.session_id ?? null, cliModel = j?.modelUsage ? Object.keys(j.modelUsage).join('+') : null;
        const transcript = session ? L.findSession(session) : null, text = transcript ? fs.readFileSync(transcript, 'utf8') : '';
        const sc = transcript ? M.scan(text) : null, facts = L.slugFacts(cwd, session, transcript);
        let vp = 'verdicts file missing or unparsable'; try { vp = verdictFileProblem(readJson(verdicts), keys); } catch { /* keep */ }
        const exit = r.status === 0 && (!j || j.is_error) ? 1 : r.status;
        const chk = sessionChecks({ exit, cliModel, models: transcriptModels(text), memory: sc ? (sc.loaded ? 'LOADED' : 'ABSENT') : 'unknown', tools: L.toolCounts(text), slugJsonl: facts.slugJsonl, memoryDir: facts.memoryDir, verdictProblem: vp });
        const rec = { tag, attempt, session_id: session, cliModel, exit, cwd, startedAt, endedAt, usagePct: Number(pct), pairsSha12: sha12(fs.readFileSync(pairs)), verdictsSha12: fs.existsSync(verdicts) ? sha12(fs.readFileSync(verdicts)) : null, clean: chk.clean, bad: chk.bad };
        fs.appendFileSync(LAUNCHES, JSON.stringify(rec) + '\n');
        console.log(`${tag} a${attempt}: session ${session} model ${cliModel} exit ${exit} ${chk.clean ? 'CLEAN' : `NOT CLEAN: ${chk.bad.join('; ')}`}; the controller still runs check-grader-memory on this session`);
        process.exitCode = chk.clean ? 0 : 1;
        if (r.status === 3) console.log('grader token missing');
    } finally { fs.closeSync(fd); fs.rmSync(LOCK, { force: true }); }
}
