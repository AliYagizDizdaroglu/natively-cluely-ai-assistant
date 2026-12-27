// F8 calibration (AMENDMENT-r3 rev 4 line 64): re-export r2 with the CURRENT judge (ea9cfa60) on a COPY of the run folder,
// and show turn:30 -> EF05. r2's own files are never written. Prints ids/counts only.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const SRC = `${MAIN}/electron/test/golden/interview60.runs/2026-10-13T03-23-31-b1-final-r2`;
const DST = 'C:/Users/sotka/natively-fixtures/f8-r2copy/2026-10-13T03-23-31-b1-final-r2';
fs.rmSync(path.dirname(DST), { recursive: true, force: true });
const copy = (s, d) => { fs.mkdirSync(d, { recursive: true }); for (const e of fs.readdirSync(s, { withFileTypes: true })) { const a = path.join(s, e.name), b = path.join(d, e.name); e.isDirectory() ? copy(a, b) : fs.copyFileSync(a, b); } };
copy(SRC, DST);
const old = JSON.parse(fs.readFileSync(`${SRC}/interview60.judge.pairs.json`, 'utf8'));
const r = spawnSync(process.execPath, [`${MAIN}/electron/test/golden/interview60.judge.mjs`, DST, '--export'], { cwd: MAIN, encoding: 'utf8' });
console.log(`export exit ${r.status}`);
const neu = JSON.parse(fs.readFileSync(`${DST}/interview60.judge.pairs.json`, 'utf8'));
const items = (j) => (j.pairs ?? j.items ?? j).map((p) => p.id ?? p.item ?? p.qid).filter(Boolean);
const a = items(old), b = items(neu);
console.log(`r2 pairs: old ${a.length} items (EF05 ${a.includes('EF05') ? 'present' : 'ABSENT'}) -> re-export ${b.length} items (EF05 ${b.includes('EF05') ? 'present' : 'ABSENT'})`);
console.log(`added: [${b.filter((x) => !a.includes(x))}] removed: [${a.filter((x) => !b.includes(x))}]`);
const srcSha = fs.readFileSync(`${SRC}/interview60.judge.pairs.json`).length === fs.readFileSync(`${SRC}/interview60.judge.pairs.json`).length;
console.log(`r2 original pairs file untouched: ${JSON.stringify(old) === fs.readFileSync(`${SRC}/interview60.judge.pairs.json`, 'utf8') ? 'yes (re-read equal)' : 'CHECK'}`);
