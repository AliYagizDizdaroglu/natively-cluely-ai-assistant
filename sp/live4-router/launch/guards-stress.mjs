// static guards of the four stress launchers: real tree passes, wrong commit refuses. No app, no model, no sound.
import fs from 'node:fs'; import { spawnSync } from 'node:child_process';
for (const k of ['s38', 's4l', 's38n', 's4ln']) { let t = fs.readFileSync(`launch-${k}.cmd`, 'latin1');
  t = t.replace(/rem WAIT-SECTION-BEGINS[\s\S]*?rem WAIT-SECTION-ENDS\r\n/, ''); const i = t.indexOf('rem RUN-SECTION-BEGINS'); if (i < 0) throw new Error('no run section ' + k);
  const good = t.slice(0, i).replaceAll('launcher-error.log', 'guardtest.log') + 'echo GUARDS_ALL_PASSED\r\nexit /b 0\r\n', bad = good.replaceAll('59f44893', '00000000'); if (bad === good) throw new Error('commit not found ' + k);
  const run = (s) => { fs.writeFileSync(`_g-${k}.cmd`, s, 'latin1'); const r = spawnSync('cmd.exe', ['/c', `.\\_g-${k}.cmd`], { encoding: 'utf8' }); return `${r.status} ${r.stdout.trim()}`; };
  console.log(k, 'real:', run(good), '| wrong commit:', run(bad)); fs.unlinkSync(`_g-${k}.cmd`); }
