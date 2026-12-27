// Prints MAIN's branch, the fix branch head, and status of passes/ (names only).
const { spawnSync } = require('child_process');
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const g = (...a) => (spawnSync('git', a, { cwd: MAIN, encoding: 'utf8' }).stdout || '').trim();
console.log('branch', g('rev-parse', '--abbrev-ref', 'HEAD'), '| HEAD', g('rev-parse', 'HEAD'));
console.log('fix branch', g('rev-parse', 'refs/heads/fix/coding-style-suffix-all-gemini'));
console.log('passes status:\n' + g('status', '--short', '--', 'electron/test/golden/passes'));
console.log('log:\n' + g('log', '--oneline', '-3'));
