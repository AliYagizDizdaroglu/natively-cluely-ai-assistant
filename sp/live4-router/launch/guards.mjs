import fs from 'node:fs'; import { spawnSync } from 'node:child_process';
for (const k of ['smoke', 'flight']) { let t = fs.readFileSync(`launch-${k}.cmd`, 'latin1');
  t = t.replace(/rem WAIT-SECTION-BEGINS[\s\S]*?rem WAIT-SECTION-ENDS\r\n/, ''); const i = t.indexOf('rem RUN-SECTION-BEGINS'); const good = t.slice(0, i) + 'echo GUARDS_ALL_PASSED\r\nexit /b 0\r\n';
  const run = (s) => { fs.writeFileSync(`_g-${k}.cmd`, s, 'latin1'); const r = spawnSync('cmd.exe', ['/c', `.\\_g-${k}.cmd`], { encoding: 'utf8' }); return `${r.status} ${r.stdout.trim()}`; };
  console.log(k, 'real:', run(good), '| wrong commit:', run(good.replace('55df7daa', '00000000')), '| wrong marker:', run(good.replace('/C:"on (default)" "dist-electron\\electron\\llm\\llama', '/C:"NOPE" "dist-electron\\electron\\llm\\llama'))); fs.unlinkSync(`_g-${k}.cmd`); }
