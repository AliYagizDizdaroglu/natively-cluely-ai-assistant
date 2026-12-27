// Push exactly b22bb66d to origin/fix/coding-style-suffix-all-gemini (fast-forward only; no force).
const { spawnSync } = require('child_process');
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const r = spawnSync('git', ['push', 'origin', 'b22bb66d68e9:refs/heads/fix/coding-style-suffix-all-gemini'.replace('b22bb66d68e9', process.argv[2] || 'b22bb66d')], { cwd: MAIN, encoding: 'utf8' });
console.log('exit', r.status); console.log(((r.stdout || '') + (r.stderr || '')).trim());
