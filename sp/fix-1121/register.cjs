// node register.cjs smoke|flight all|verify|dry|main|precheck "yyyy-MM-dd HH:mm"  -> runs bundle-1\smoke\register-b1.ps1 (it never starts a task)
const { spawnSync } = require('child_process'), path = require('path');
const [kind, which, T] = process.argv.slice(2);
const ps1 = path.resolve(__dirname, '..', 'bundle-1', 'smoke', 'register-b1.ps1');
const r = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ps1, '-Kind', kind, '-Which', which, '-T', T], { encoding: 'utf8', timeout: 300000 });
console.log((r.stdout || '') + (r.stderr || ''));
console.log('exit', r.status);
