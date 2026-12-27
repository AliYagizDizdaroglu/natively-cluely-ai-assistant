// Grader launcher (2026-11-16): runs `claude <args>` with the grader's OWN long-lived token, so graders never use or refresh
// the interactive login (parallel `claude -p` graders racing the shared OAuth refresh is the suspected cause of the user's
// logouts; memory tooling_grader_oauth_logout). The token file is user-made (`claude setup-token`); it is read in-process and
// never printed. REFUSES when the file is missing or empty: no fallback to the shared login. Run graders ONE AT A TIME.
//   node claude-grader.cjs -p "<prompt>" --model claude-opus-5-5 ...   (stdin/stdout/stderr and exit code pass through)
const fs = require('fs'), os = require('os'), path = require('path'), { spawnSync } = require('child_process');
const file = path.join(os.homedir(), '.claude', 'grader-oauth-token');
let tok = '';
try { tok = fs.readFileSync(file, 'utf8').replace(/\s+/g, ''); } catch { /* handled below */ }
if (!tok) { console.error(`REFUSED: no grader token at ${file} (run \`claude setup-token\` and save it there); not falling back to the interactive login`); process.exit(3); }
const env = { ...process.env, CLAUDE_CODE_OAUTH_TOKEN: tok };
delete env.ANTHROPIC_API_KEY;
// The real exe, no shell: a long grader prompt with quotes must reach claude byte for byte.
const exe = process.env.CLAUDE_EXE || path.join(os.homedir(), '.local', 'bin', process.platform === 'win32' ? 'claude.exe' : 'claude');
const r = spawnSync(exe, process.argv.slice(2), { env, stdio: 'inherit' });
if (r.error) { console.error(`claude-grader: could not start ${exe}: ${r.error.message}`); process.exit(1); }
process.exit(r.status ?? 1);
