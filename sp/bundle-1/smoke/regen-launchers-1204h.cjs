// 2026-12-04 housekeeping copy (backup dir smoke-bak-1204h). fix-1124: back up the four b1 launchers, regenerate them pinned to MAIN HEAD with the 11-23 flags, and show the diff vs the backup.
// The diff must be the commit pin only (else: restore the backup and stop). node regen-launchers.cjs [--archive x] [--extra n] [--ctx-sha12 h]
const { spawnSync } = require('child_process'), fs = require('fs'), path = require('path');
const SP = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp', S = `${SP}/bundle-1/smoke`, F = `${SP}/bundle-1/flight`;
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const head = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: MAIN, encoding: 'utf8' }).stdout.trim();
const files = [`${S}/launch-b1-smoke.cmd`, `${S}/launch-b1-smoke-dry.cmd`, `${F}/launch-b1-flight.cmd`, `${F}/launch-b1-flight-dry.cmd`];
const bak = `${S}/smoke-bak-1204h`; fs.mkdirSync(bak, { recursive: true });
const old = {}; for (const f of files) { if (!fs.existsSync(f)) { console.log('MISSING', f); process.exit(2); } old[f] = fs.readFileSync(f, 'utf8'); fs.copyFileSync(f, path.join(bak, path.basename(f))); }
// Recover the flags the current launchers were made with.
const fl = old[`${F}/launch-b1-flight.cmd`];
const get = (re) => (re.exec(fl) || [])[1];
const args = ['gen-launchers-b1.mjs', '--commit', head, '--turn-revive', get(/set NATIVELY_TURN_REVIVE=(\d)/), '--qwen-shadow', get(/set NATIVELY_QWEN_SHADOW=(\d?)/) || '0'];
const arch = get(/set NATIVELY_ARCHIVE=(\d?)/); if (arch) args.push('--archive', arch);
const extra = process.argv.slice(2); args.push(...extra);
console.log('HEAD', head.slice(0, 8), 'args', args.slice(1).join(' '));
const r = spawnSync('node', args, { cwd: S, encoding: 'utf8' });
console.log('gen exit', r.status, (r.stdout + r.stderr).split('\n').filter(Boolean).slice(-6).join(' | '));
let bad = 0;
for (const f of files) {
  const a = old[f].split(/\r?\n/), b = fs.readFileSync(f, 'utf8').split(/\r?\n/);
  const diff = []; for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) diff.push(i + 1);
  const nonPin = diff.filter((i) => !/[0-9a-f]{40}/.test((a[i - 1] || '') + (b[i - 1] || '')));
  console.log(path.basename(f), 'lines', a.length, '->', b.length, 'changed', diff.length, 'non-pin', nonPin.length, nonPin.slice(0, 5).map((i) => `L${i}: ${(a[i - 1] || '').slice(0, 90)} => ${(b[i - 1] || '').slice(0, 90)}`).join(' || '));
  if (nonPin.length || a.length !== b.length) bad++;
}
if (bad || r.status !== 0) { for (const f of files) fs.writeFileSync(f, old[f]); console.log('RESTORED backups: diff was not pin-only'); process.exit(2); }
console.log('OK pin-only');
