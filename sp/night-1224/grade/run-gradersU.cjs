// night-1223: from grade-l4/run-graders.cjs; pairs are the mixed neutral files P1/P2, each graded twice.
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const LAB = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/night-1224/grade';
const RUN = 'C:\\Users\\sotka\\OneDrive\\Masaüstü\\natively-lab\\sp\\night-1224\\grade\\pairs';
const GP = 'C:\\Users\\sotka\\OneDrive\\Masaüstü\\natively-cluely-ai-assistant\\electron\\test\\golden\\interview60.grader-prompt.md';
const WRAP = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/claude-grader.cjs';
const ARMS = { 'U1.g1': 'U1.json', 'U2.g1': 'U2.json', 'U1.g2': 'U1.json', 'U2.g2': 'U2.json', 'P1.g1': 'P1.json', 'P2.g1': 'P2.json', 'P1.g2': 'P1.json', 'P2.g2': 'P2.json', 'P3.g1': 'P3.json', 'P3.g2': 'P3.json', 'H1.g1': 'H1.json', 'H1.g2': 'H1.json', 'H3.g1': 'H3.json', 'H3.g2': 'H3.json', 'P5.g1': 'P5.json', 'P5.g2': 'P5.json', 'T1.g1': 'T1.json', 'T2.g1': 'T2.json', 'T1.g2': 'T1.json', 'T2.g2': 'T2.json', 'S1.g1': 'S1.json', 'S2.g1': 'S2.json', 'S1.g2': 'S1.json', 'S2.g2': 'S2.json' };
const rule = (p) => p.replace(/\\/g, '/').replace(/^C:/, '//c');
const want = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(ARMS);
for (const arm of want) {
    if (!ARMS[arm]) { console.log('unknown arm', arm); process.exit(2); }
    const PAIRS = `${RUN}\\${ARMS[arm]}`, VERD = `${LAB.replace(/\//g, '\\')}\\verdicts\\verdicts.${arm}.json`;
    if (fs.existsSync(VERD)) { console.log(`${arm}: verdicts exist, skipped`); continue; }
    const cwd = path.join(LAB, 'grading', `${arm}-a2`); if (fs.existsSync(cwd)) { console.log(`${arm}: cwd exists (reused cwd refused)`); continue; }
    fs.mkdirSync(cwd, { recursive: true });
    const PROMPT = `You are grading one arm of an interview-answer flight, using a frozen grading instrument.

FIRST, read this file IN FULL: ${GP}

It is a frozen instrument. Follow everything after the \`---\` line in that file VERBATIM. Do not paraphrase it, do not add or drop strictness language, do not "improve" it for this run, and do not apply any rubric of your own. Its wording is the measurement.

Substitute these two values wherever the file says \`<PAIRS_FILE>\` and \`<VERDICTS_FILE>\`:

<PAIRS_FILE> = ${PAIRS}
<VERDICTS_FILE> = ${VERD}

Constraints: do NOT dispatch subagents of any kind. Do not read other flight files, do not read any other arm's pairs or verdicts, and do not compare against any other arm — grading must be independent. Never print, read or copy an API key or any .env file. Do not modify anything in the run folder.

When finished, reply with ONLY: the tag \`${arm}\`, the number of items graded, and the count of each verdict class you assigned.`;
    const args = [WRAP, '-p', PROMPT, '--model', 'claude-opus-5-6', '--output-format', 'json', '--permission-mode', 'dontAsk', '--tools', 'Read,Write,Edit', '--strict-mcp-config', '--setting-sources', 'project,local',
        '--allowed-tools', `Read(${rule(GP)})`, `Read(${rule(PAIRS)})`, `Edit(${rule(VERD)})`, `Write(${rule(VERD)})`];
    const t0 = Date.now();
    const r = spawnSync(process.execPath, args, { cwd, encoding: 'utf8', maxBuffer: 64 << 20, timeout: 45 * 60000 });
    fs.writeFileSync(path.join(LAB, 'grading', `${arm}.result.json`), r.stdout || ''); fs.writeFileSync(path.join(LAB, 'grading', `${arm}.err.txt`), (r.stderr || '') + (r.error ? String(r.error) : ''));
    let s = `exit ${r.status}`; try { const j = JSON.parse(r.stdout); s += ` session ${j.session_id} is_error ${j.is_error} result: ${String(j.result).replace(/\s+/g, ' ').slice(0, 160)}`; } catch { s += ' (unparsable stdout)'; }
    console.log(`${new Date().toISOString().slice(11, 19)} ${arm} ${Math.round((Date.now() - t0) / 1000)} s ${s} verdicts ${fs.existsSync(VERD) ? 'WRITTEN' : 'MISSING'}`);
    if (r.status === 3) { console.log('token missing: stopping'); process.exit(3); }
}
console.log('ALL GRADERS DONE');
