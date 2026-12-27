// Grader launch helpers, pure (no spawn, no network). Dispatch text, flags and allowed-tools form are those of fix-1122/grade-1122/run-graders.cjs;
// the post-session checks are af launch-grader-b1.mjs's (model pin in the CLI and every transcript message, memory ABSENT, tools within Read/Write/Edit, verdict key set equal to the pairs file's).
import path from 'node:path';
import { GRADER_PROMPT, PIN, GRADING_DEADLINE_ISO } from './common.mjs';

export const GATED_TOOLS = ['Read', 'Write', 'Edit'];
export const USAGE_MAX_PCT = 85;
export const winP = (p) => path.resolve(p).replace(/\//g, '\\');
export const rule = (p) => winP(p).replace(/\\/g, '/').replace(/^([A-Za-z]):/, (_, d) => `//${d.toLowerCase()}`);

/** The frozen dispatch text (fix-1122 run-graders.cjs), with the pairs path, verdicts path and tag substituted. */
export function dispatchPrompt({ pairs, verdicts, tag }) {
    const GP = winP(GRADER_PROMPT), PAIRS = winP(pairs), VERD = winP(verdicts);
    return `You are grading one arm of an interview-answer flight, using a frozen grading instrument.

FIRST, read this file IN FULL: ${GP}

It is a frozen instrument. Follow everything after the \`---\` line in that file VERBATIM. Do not paraphrase it, do not add or drop strictness language, do not "improve" it for this run, and do not apply any rubric of your own. Its wording is the measurement.

Substitute these two values wherever the file says \`<PAIRS_FILE>\` and \`<VERDICTS_FILE>\`:

<PAIRS_FILE> = ${PAIRS}
<VERDICTS_FILE> = ${VERD}

Constraints: do NOT dispatch subagents of any kind. Do not read other flight files, do not read any other arm's pairs or verdicts, and do not compare against any other arm — grading must be independent. Never print, read or copy an API key or any .env file. Do not modify anything in the run folder.

When finished, reply with ONLY: the tag \`${tag}\`, the number of items graded, and the count of each verdict class you assigned.`;
}
/** argv after claude-grader.cjs: the 11-22 flags, model pinned, allowed tools limited to the prompt, the pairs file and the verdicts file. */
export function graderArgs({ prompt, pairs, verdicts }) {
    return ['-p', prompt, '--model', PIN, '--output-format', 'json', '--permission-mode', 'dontAsk', '--tools', 'Read,Write,Edit', '--strict-mcp-config', '--setting-sources', 'project,local',
        '--allowed-tools', `Read(${rule(GRADER_PROMPT)})`, `Read(${rule(pairs)})`, `Edit(${rule(verdicts)})`, `Write(${rule(verdicts)})`];
}
export const modelMatchesPin = (model, pin = PIN) => !!model && model.split('+').every((x) => x === pin);
export const transcriptModels = (text) => [...new Set(text.split('\n').flatMap((l) => { try { const j = JSON.parse(l); return j?.type === 'assistant' && j.message?.model ? [j.message.model] : []; } catch { return []; } }).filter((x) => x !== '<synthetic>'))];
/** null when vv has a valid verdict for every key of the pairs file and nothing else. */
export function verdictFileProblem(vv, keys) {
    if (!vv || typeof vv !== 'object' || Array.isArray(vv)) return 'not a JSON object';
    const set = new Set(keys);
    const extra = Object.keys(vv).filter((k) => !set.has(k));
    if (extra.length) return `grades keys that are not in the pairs file: ${extra.slice(0, 5).join(', ')}`;
    for (const k of keys) { const s = vv[k]; if (!s || ![s.correctness, s.on_topic, s.delivery].every((x) => [0, 1, 2].includes(x))) return `no valid verdict for ${k}`; }
    return null;
}
/** The post-session checks of one attempt, as one record's `clean` flag and the list of failures. Pure. */
export function sessionChecks({ exit, cliModel, models, memory, tools, slugJsonl, memoryDir, verdictProblem }) {
    const bad = [];
    if (exit !== 0) bad.push(`exit ${exit}`);
    if (!(modelMatchesPin(cliModel) && models.length > 0 && models.every((x) => modelMatchesPin(x)))) bad.push(`model is not the pin ${PIN} (cli ${cliModel}, transcript ${JSON.stringify(models)})`);
    if (memory !== 'ABSENT') bad.push(`memory ${memory}`);
    const outside = Object.keys(tools || {}).filter((t) => !GATED_TOOLS.includes(t));
    if (outside.length) bad.push(`tool outside Read/Write/Edit: ${outside.join(',')}`);
    if (slugJsonl !== 1 || memoryDir === 'non-empty') bad.push(`slug folder facts (slugJsonl ${slugJsonl}, memoryDir ${memoryDir})`);
    if (verdictProblem) bad.push(`verdicts: ${verdictProblem}`);
    return { clean: bad.length === 0, bad };
}
/** Usage gate before every launch: the controller reads get_usage and passes the 5-hour percentage. */
export function usageGate(pct) {
    if (pct === null || pct === undefined || Number.isNaN(Number(pct))) return 'no --usage-pct given: read get_usage and pass the 5-hour window percentage';
    return Number(pct) > USAGE_MAX_PCT ? `usage ${pct}% is above ${USAGE_MAX_PCT}% of the 5-hour window: launch nothing, pause` : null;
}
/** Whether a launch of `tag` is allowed given the earlier records: one relaunch after an unclean attempt, at most `max` records, at most 2 relaunched tags. */
export function launchGate(recs, tag, tags, max) {
    const mine = recs.filter((r) => r.tag === tag);
    if (recs.length >= max) return `${recs.length} launch records already (max ${max}): stop and ask the user`;
    if (mine.length >= 2) return `${tag} already had its one relaunch`;
    if (mine.length === 1 && mine[0].clean) return `${tag} is already graded and clean`;
    if (mine.length === 1) { const relaunched = new Set(recs.filter((r) => r.attempt === 2).map((r) => r.tag)); if (relaunched.size >= 2) return 'two relaunches were already used'; }
    if (!tags.includes(tag)) return `${tag} is not a tag of this design`;
    return null;
}
/** The scorer's check of the launch records: every tag has a last record that is clean, no tag has more than 2 records, total within max. */
export function launchProblems(recs, tags, max) {
    const out = [];
    if (recs.length > max) out.push(`${recs.length} launch records (max ${max})`);
    for (const t of tags) {
        const mine = recs.filter((r) => r.tag === t);
        if (!mine.length) { out.push(`${t}: no launch record`); continue; }
        if (mine.length > 2) out.push(`${t}: ${mine.length} records`);
        const last = mine[mine.length - 1];
        if (!last.clean) out.push(`${t}: last attempt not clean (${(last.bad || []).join('; ')})`);
    }
    return out;
}

// ---- review I1 / I2
/** I1: a grader launch after 15:15 TST (cut 2) is refused. */
export const launchTooLate = (nowMs, deadlineIso = GRADING_DEADLINE_ISO) => (nowMs > Date.parse(deadlineIso) ? `after 15:15 TST (cut 2): grading must not start; the rule stays out` : null);
/** I1: VOID reasons for the scorer: any grader session that ended after 15:15 TST ("grading still running at 15:15"). */
export function gradingLateProblems(recs, deadlineIso = GRADING_DEADLINE_ISO) {
    const late = recs.filter((r) => Date.parse(r.endedAt) > Date.parse(deadlineIso));
    return late.length ? [`grading still running at 15:15 TST (cut 2): ${late.map((r) => r.tag).join(', ')} ended after it; the rule stays out`] : [];
}
/** I2: each tag's verdict file must be the one its LAST launch record wrote, for the pairs file it was exported with. fileShaOf(tag) = sha12 of the verdicts file on disk; pairsShaOf = build-record pairsSha12 by file tag. */
export function verdictBindingProblems(recs, tags, fileShaOf, pairsShaOf) {
    const out = [];
    for (const t of tags) {
        const mine = recs.filter((r) => r.tag === t); const L = mine[mine.length - 1];
        if (!L) { out.push(`${t}: no launch record`); continue; }
        if (fileShaOf(t) !== L.verdictsSha12) out.push(`${t}: the verdicts file is not the one its last clean session wrote (sha12 ${fileShaOf(t)} vs record ${L.verdictsSha12})`);
        if (L.pairsSha12 !== pairsShaOf(t.replace(/\.g[12]$/, ''))) out.push(`${t}: the session graded a different pairs file than the one exported`);
    }
    return out;
}