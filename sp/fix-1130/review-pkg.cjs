// Review package for fix/qwen-default-on: log, stat, full diff b22bb66d..d7f99209 -> review-pkg.txt
const { spawnSync } = require('child_process'), fs = require('fs'), path = require('path');
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const g = (a) => spawnSync('git', a, { cwd: MAIN, encoding: 'utf8', maxBuffer: 1 << 28 }).stdout;
const R = 'b22bb66d..d7f99209';
const out = ['# log', g(['log', '--format=%h %s', R]), '# stat', g(['diff', '--stat', R]), '# diff', g(['diff', '-U10', R])].join('\n');
fs.writeFileSync(path.join(__dirname, 'review-pkg.txt'), out);
console.log('bytes', out.length); console.log(g(['diff', '--stat', R]));
