// fix-1126: copy of fix-1125/grade-flight-0625/run-graders.cjs for the ink2-* arms (same frozen prompt, flags, one at a time). Usage: node run-graders.cjs ink2-<arm>-<tag>-cleaned ...
// 2026-11-25 06:15 flight: generated from fix-1123/grade-1123/run-graders.cjs by prep-grade-0625.cjs (run name, LAB, before = 11-23).
// 2026-11-23 flight: generated from fix-1122/grade-1122/run-graders.cjs by prep-grade-1123.cjs (run name, LAB, before = 11-22).
// 2026-11-22 flight: generated from fix-1121/grade-1121/run-graders.cjs by prep-grade-1122.cjs (run name, LAB, before = 11-21).
// 2026-11-21 flight: generated from fix-1119/grade-1119/run-graders.cjs by prep-grade-1121.cjs (run name, LAB, plain export pairs).
// 2026-11-19 reflight: copied from grade-1117 by prep-grade-1119.cjs (run name, LAB, + qwen-cleaned arm).
// 2026-11-17 flight (2026-11-25T03-37-44-b1-final, descriptive): six Opus graders ONE AT A TIME through claude-grader.cjs (own token,
// never the interactive login). Same dispatch text, frozen grader prompt and flags as grade-r6\grade-qwen-q.sh: fresh cwd per arm,
// --setting-sources project,local (memory ABSENT), tools Read/Write/Edit limited to the prompt, the pairs and the verdicts file.
// Skips an arm whose verdicts file already exists (rerun-safe). Usage: node run-graders.cjs [arm ...]
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const LAB = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/fix-1126/inkling/grade';
const RUN = 'C:\\Users\\sotka\\OneDrive\\Masaüstü\\natively-cluely-ai-assistant\\electron\\test\\golden\\interview60.runs\\2026-11-25T03-37-44-b1-final';
const GP = 'C:\\Users\\sotka\\OneDrive\\Masaüstü\\natively-cluely-ai-assistant\\electron\\test\\golden\\interview60.grader-prompt.md';
const WRAP = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/claude-grader.cjs';
const ARMS = new Proxy({}, { get: (_, a) => /^ink2-/.test(a) ? `interview60.judge.pairs.${a}.json` : undefined }); const _OLD_ARMS = { inkling: 'interview60.judge.pairs.inkling.json', 'inkling-cleaned': 'interview60.judge.pairs.inkling-cleaned.json', 'inapp.g1': 'interview60.judge.pairs.json', 'inapp.g2': 'interview60.judge.pairs.json', high: 'interview60.judge.pairs.gemini-3.5-flash-lite_high.json', low: 'interview60.judge.pairs.gemini-3.1-flash-lite_low.json', 'captured-high': 'interview60.judge.pairs.gemini-3.5-flash-lite_captured-high.json', qwen: 'interview60.judge.pairs.qwen-live-shadow.json', 'qwen-cleaned': 'interview60.judge.pairs.qwen-live-shadow-cleaned.json' };
const rule = (p) => p.replace(/\\/g, '/').replace(/^C:/, '//c');
const want = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(ARMS);
for (const arm of want) {
    if (!ARMS[arm]) { console.log('unknown arm', arm); process.exit(2); }
    const PAIRS = `${RUN}\\${ARMS[arm]}`, VERD = `${LAB.replace(/\//g, '\\')}\\verdicts\\verdicts.${arm}.json`;
    if (fs.existsSync(VERD)) { console.log(`${arm}: verdicts exist, skipped`); continue; }
    const cwd = path.join(LAB, 'grading', `${arm}-a1`); if (fs.existsSync(cwd)) { console.log(`${arm}: cwd exists (reused cwd refused)`); continue; }
    fs.mkdirSync(cwd, { recursive: true });
    const PROMPT = `You are grading one arm of an interview-answer flight, using a frozen grading instrument.

FIRST, read this file IN FULL: ${GP}

It is a frozen instrument. Follow everything after the \`---\` line in that file VERBATIM. Do not paraphrase it, do not add or drop strictness language, do not "improve" it for this run, and do not apply any rubric of your own. Its wording is the measurement.

Substitute these two values wherever the file says \`<PAIRS_FILE>\` and \`<VERDICTS_FILE>\`:

<PAIRS_FILE> = ${PAIRS}
<VERDICTS_FILE> = ${VERD}

Constraints: do NOT dispatch subagents of any kind. Do not read other flight files, do not read any other arm's pairs or verdicts, and do not compare against any other arm — grading must be independent. Never print, read or copy an API key or any .env file. Do not modify anything in the run folder.

When finished, reply with ONLY: the tag \`${arm}\`, the number of items graded, and the count of each verdict class you assigned.`;
    const args = [WRAP, '-p', PROMPT, '--model', 'claude-opus-5-5', '--output-format', 'json', '--permission-mode', 'dontAsk', '--tools', 'Read,Write,Edit', '--strict-mcp-config', '--setting-sources', 'project,local',
        '--allowed-tools', `Read(${rule(GP)})`, `Read(${rule(PAIRS)})`, `Edit(${rule(VERD)})`, `Write(${rule(VERD)})`];
    const t0 = Date.now();
    const r = spawnSync(process.execPath, args, { cwd, encoding: 'utf8', maxBuffer: 64 << 20, timeout: 45 * 60000 });
    fs.writeFileSync(path.join(LAB, 'grading', `${arm}.result.json`), r.stdout || ''); fs.writeFileSync(path.join(LAB, 'grading', `${arm}.err.txt`), (r.stderr || '') + (r.error ? String(r.error) : ''));
    let s = `exit ${r.status}`; try { const j = JSON.parse(r.stdout); s += ` session ${j.session_id} is_error ${j.is_error} result: ${String(j.result).replace(/\s+/g, ' ').slice(0, 160)}`; } catch { s += ' (unparsable stdout)'; }
    console.log(`${new Date().toISOString().slice(11, 19)} ${arm} ${Math.round((Date.now() - t0) / 1000)} s ${s} verdicts ${fs.existsSync(VERD) ? 'WRITTEN' : 'MISSING'}`);
    if (r.status === 3) { console.log('token missing: stopping'); process.exit(3); }
}
console.log('ALL GRADERS DONE');
