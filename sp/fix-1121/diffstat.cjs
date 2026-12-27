// What changed between the 11-19 flight commit and the 11-21 flight commit (names + stats only).
const { spawnSync } = require('child_process');
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const g = (...a) => (spawnSync('git', a, { cwd: MAIN, encoding: 'utf8' }).stdout || '').trim();
console.log(g('log', '--oneline', 'b2808b66..0bc03025'));
console.log(g('diff', '--stat', 'b2808b66', '0bc03025'));
