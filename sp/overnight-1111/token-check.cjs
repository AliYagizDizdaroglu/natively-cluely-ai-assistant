// Checks the grader token WITHOUT printing it: runs one tiny `claude -p` with CLAUDE_CODE_OAUTH_TOKEN set for the child only
// (ANTHROPIC_API_KEY removed), once with the file as stored and once with internal whitespace removed. Prints ok/error only.
const fs = require('fs'), os = require('os'), path = require('path'), { spawnSync } = require('child_process');
const raw = fs.readFileSync(path.join(os.homedir(), '.claude', 'grader-oauth-token'), 'utf8');
const credBefore = fs.statSync(path.join(os.homedir(), '.claude', '.credentials.json')).mtimeMs;
for (const [label, tok] of [['as stored', raw.trim()], ['whitespace removed', raw.replace(/\s+/g, '')]]) {
    const env = { ...process.env, CLAUDE_CODE_OAUTH_TOKEN: tok }; delete env.ANTHROPIC_API_KEY;
    const r = spawnSync('claude', ['-p', 'Reply with exactly: OK', '--model', 'sonnet', '--output-format', 'json', '--setting-sources', 'project,local', '--strict-mcp-config'], { env, encoding: 'utf8', shell: true, timeout: 120000, cwd: os.tmpdir() });
    let verdict = `exit ${r.status}`;
    try { const j = JSON.parse(r.stdout); verdict += j.is_error ? ` ERROR ${String(j.result).slice(0, 80)}` : ` ok (${String(j.result).trim().slice(0, 10)})`; } catch { verdict += ` unparsable: ${String(r.stderr || r.stdout).replace(/sk-ant-\S+/g, '[token]').slice(0, 120)}`; }
    console.log(`${label}: ${verdict}`);
}
const credAfter = fs.statSync(path.join(os.homedir(), '.claude', '.credentials.json')).mtimeMs;
console.log(`interactive .credentials.json touched by the test: ${credAfter !== credBefore}`);
