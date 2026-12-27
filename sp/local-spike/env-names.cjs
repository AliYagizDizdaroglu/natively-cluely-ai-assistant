// Prints the variable NAMES an env file defines (never values) plus the file's modified time. node env-names.cjs <file>
const fs = require('fs'); const f = process.argv[2];
const names = fs.readFileSync(f, 'utf8').split(/\r?\n/).map((l) => l.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/)).filter(Boolean).map((m) => m[1]);
console.log(f.split(/[\\/]/).slice(-2).join('/'), 'modified', fs.statSync(f).mtime.toISOString(), '| names:', names.join(', '));
