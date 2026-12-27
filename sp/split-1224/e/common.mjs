// the padded signal of one item as today's app would hear it, and the app's voice detector over it (noise-1223/vadlib.mjs, fixed settings)
import fs from 'node:fs'; import { run as vad } from '../../noise-1223/vadlib.mjs';
export const man = JSON.parse(fs.readFileSync(new URL('../clips/manifest.json', import.meta.url))).filter((m) => !m.tune);
export const signal = (m) => { const b = fs.readFileSync(new URL(`../clips/${m.id}.wav`, import.meta.url)); const clip = new Int16Array(new Uint8Array(b.subarray(44)).buffer);
  const LEAD = m.noise ? 6000 : 1000, TAIL = 9000, a = new Int16Array((LEAD + TAIL) * 24 + clip.length); a.set(clip, LEAD * 24);
  if (m.noise) { let seed = 7, pk = 0; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648); for (let k = 0; k < a.length; k++) if (k < LEAD * 24 || k >= LEAD * 24 + clip.length) { pk = 0.95 * pk + (rnd() * 2 - 1); a[k] = Math.round(pk * 430); } }
  return { a, LEAD }; };
export const levels = (a) => { const out = []; for (let p = 0; p + 480 <= a.length; p += 480) { let s = 0; for (let i = 0; i < 480; i++) s += a[p + i] ** 2; const q = Math.sqrt(s / 480); out.push(q ? 20 * Math.log10(q / 32768) : -100); } return out; };
// [{at, on, seen}] ms from signal start: `at` is what the app stamps (stop = last loud frame), `seen` when it reports it (stop = +250 ms)
export const transitions = (a) => vad(levels(a), { w: 5, p: .02, m: 10 }).map(([t, on]) => ({ at: t, on: !!on, seen: on ? t : t + 250 }));
