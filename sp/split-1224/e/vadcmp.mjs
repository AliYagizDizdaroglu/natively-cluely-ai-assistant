// calibration: vadlib (fixed) against the app's own createEnergyVad on the same signals: transitions must match
import { createRequire } from 'node:module'; import { man, signal, transitions } from './common.mjs';
const { createEnergyVad } = createRequire(import.meta.url)('./energyVad.cjs'); let same = 0, n = 0; const diff = [];
for (const m of man) { const { a } = signal(m), v = createEnergyVad({ sampleRate: 24000 }), got = [];
  for (let p = 0, i = 0; p + 480 <= a.length; p += 480, i++) { const u = v.push(Buffer.from(a.buffer, p * 2, 960), (i + 1) * 20); if (u.changed) got.push([u.at, u.speaking]); }
  const x = JSON.stringify(transitions(a).map((t) => [t.at, t.on])); n++; if (x === JSON.stringify(got)) same++; else diff.push(m.id); }
console.log('identical', same, 'of', n, diff.slice(0, 10).join(' '));
