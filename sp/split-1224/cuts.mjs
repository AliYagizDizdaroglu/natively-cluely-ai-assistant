// calibration of the cut position: synthesise each prefix (text before the first '|') alone and compare its speech length with where the pause was cut.
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
import { K1, K5 } from './items.mjs';
const P = path.resolve('clips/prefix'); fs.mkdirSync(P, { recursive: true });
const M = JSON.parse(fs.readFileSync('clips/manifest.json'));
const L = [...K1.map((t, i) => ['U' + String(i + 1).padStart(2, '0'), t]), ...K5.map((t, i) => ['L' + String(i + 1).padStart(2, '0'), t])].map(([id, t]) => ({ id, text: t.split('|')[0].trim(), wav: path.join(P, id + '.wav') }));
fs.writeFileSync(path.join(P, 'list.json'), JSON.stringify(L));
execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.resolve('synth.ps1'), '-List', path.join(P, 'list.json')], { stdio: 'pipe' });
for (const x of L) { const b = fs.readFileSync(x.wav); let e = (b.length - 46) >> 1; while (e > 0 && Math.abs(b.readInt16LE(44 + e * 2)) < 200) e--; const m = M.find((z) => z.id === x.id); process.stdout.write(`${x.id} cut ${m.pauses[0][0]} prefixAlone ${Math.round(e / 24)} | `); }
console.log();
