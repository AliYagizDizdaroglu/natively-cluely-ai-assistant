// Throwaway: apply one mutation to a source file, run the named tests, restore the file, print the result line.
// usage: node break.cjs <wt dir> <label> <file rel> <from-regex> <to> <test files...>
const fs = require('fs'), path = require('path'), cp = require('child_process');
const [wt, label, rel, from, to, ...tests] = process.argv.slice(2);
const f = path.join(wt, rel), orig = fs.readFileSync(f, 'utf8');
const re = new RegExp(from);
if (!re.test(orig)) { console.log(`${label}: PATTERN NOT FOUND`); process.exit(2); }
fs.writeFileSync(f, orig.replace(re, to));
try {
  const r = cp.spawnSync('node', ['node_modules/vitest/vitest.mjs', 'run', ...tests], { cwd: wt, encoding: 'utf8' });
  const line = (r.stdout + r.stderr).split(/\r?\n/).filter((l) => /Tests /.test(l)).map((l) => l.replace(/\x1b\[[0-9;]*m/g, '').trim()).join(' | ');
  const names = [...new Set((r.stdout + r.stderr).replace(/\x1b\[[0-9;]*m/g, '').split(/\r?\n/).filter((l) => /^\s*FAIL /.test(l)).map((l) => l.trim().split(' > ').pop()))];
  console.log(`${label}: ${line}${names.length ? ' || failing: ' + names.slice(0, 4).join(' ;; ') : ''}`);
} finally { fs.writeFileSync(f, orig); }
