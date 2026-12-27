// node diff.cjs <worktree> <base> <head> <outfile>: writes log + stat + diff -U10 for the range.
const { spawnSync } = require('child_process'), fs = require('fs');
const [wt, base, head, out] = process.argv.slice(2);
const g = (a) => spawnSync('git', a, { cwd: wt, encoding: 'utf8', maxBuffer: 1 << 26 }).stdout;
fs.writeFileSync(out, [g(['log', '--oneline', `${base}..${head}`]), g(['diff', '--stat', base, head]), g(['diff', '-U10', base, head])].join('\n'));
console.log('wrote', out, fs.statSync(out).size, 'bytes; head', g(['rev-parse', head]).trim());
