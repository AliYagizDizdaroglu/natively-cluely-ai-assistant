// node make.mjs : synthesises parts (one PowerShell process, to files), composes the clips, cuts the pauses, adds noise, checks every clip with a level meter. Prints ids and numbers only.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
import { K1, K2, K3, K4, K5, K6, K7, PAUSES, SEP, THINK, TUNE } from './items.mjs';
os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);
const HERE = path.dirname(fileURLToPath(import.meta.url)), DIR = path.join(HERE, 'clips'), SR = 24000; fs.mkdirSync(path.join(DIR, 'parts'), { recursive: true });
const defs = [], add = (id, kind, o) => defs.push({ id, kind, ...o });
const pad = (n) => String(n).padStart(2, '0');
K1.forEach((t, i) => add('U' + pad(i + 1), 1, { text: t, ms: [PAUSES[i]] }));
K2.forEach((p, i) => add('C' + pad(i + 1), 2, { parts: p, ms: [PAUSES[i]] }));
K3.forEach((p, i) => add('S' + pad(i + 1), 3, { parts: p, ms: [SEP[i]] }));
K4.forEach((t, i) => add('O' + pad(i + 1), 4, { text: t }));
K5.forEach((t, i) => add('L' + pad(i + 1), 5, { text: t, ms: THINK[i % 4].slice(0, t.split('|').length - 1) }));
TUNE.forEach((t, i) => add('T' + (i + 1), t.kind, { ...t, tune: true }));
K6.forEach((p, i) => add('V' + pad(i + 1), 6, { parts: p, ms: [PAUSES[i]] }));
K7.forEach((p, i) => add('W' + pad(i + 1), 7, { parts: p, ms: [SEP[i]] }));
const todo = [];
for (const d of defs) { d.src = d.parts ? d.parts.map((t, k) => ({ id: `${d.id}-${k}`, text: t })) : [{ id: d.id, text: d.text.replace(/\s*\|\s*/g, ' ') }];
  for (const s of d.src) { s.wav = path.join(DIR, 'parts', s.id + '.wav'); const st = s.wav + '.txt'; if (!(fs.existsSync(s.wav + '.marks.json') && fs.existsSync(st) && fs.readFileSync(st, 'utf8') === s.text)) todo.push(s); } }
if (todo.length) { const list = path.join(DIR, 'parts', 'list.json'); fs.writeFileSync(list, JSON.stringify(todo));
  const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(HERE, 'synth.ps1'), '-List', list], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim().split(/\s+/);
  for (const s of todo) fs.writeFileSync(s.wav + '.txt', s.text); console.log('synthesised', out.length, 'of', todo.length); }
const pcm = (f) => { const b = fs.readFileSync(f); if (b.readUInt32LE(24) !== SR || b.readUInt16LE(22) !== 1 || b.readUInt16LE(34) !== 16) throw new Error('format ' + f); let o = 12; while (b.toString('ascii', o, o + 4) !== 'data') o += 8 + b.readUInt32LE(o + 4) + (b.readUInt32LE(o + 4) & 1); const n = Math.min(b.readUInt32LE(o + 4), b.length - o - 8); return new Int16Array(new Uint8Array(b.subarray(o + 8, o + 8 + n - (n % 2))).buffer); };
const wav = (f, a) => { const h = Buffer.alloc(44), n = a.length * 2; h.write('RIFF', 0); h.writeUInt32LE(36 + n, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(SR, 24); h.writeUInt32LE(SR * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(n, 40); fs.writeFileSync(f, Buffer.concat([h, Buffer.from(a.buffer, a.byteOffset, n)])); };
const te = (x) => { let e = x.length; while (e && Math.abs(x[e - 1]) < 200) e--; return x.subarray(0, e); }, ts = (x) => { let s = 0; while (s < x.length && Math.abs(x[s]) < 200) s++; return x.subarray(s); };
const cat = (a) => { const o = new Int16Array(a.reduce((n, x) => n + x.length, 0)); let p = 0; for (const x of a) { o.set(x, p); p += x.length; } return o; };
const ms2n = (ms) => Math.round(ms * SR / 1000), n2ms = (n) => Math.round(n / SR * 1000);
const rmsAt = (x, c, w) => { let s = 0, n = 0; for (let i = Math.max(0, c - w); i < Math.min(x.length, c + w); i++) { s += x[i] * x[i]; n++; } return Math.sqrt(s / Math.max(1, n)); };
// quiet stretches (20 ms frames under -45 dBFS) inside the speech, [startMs, lenMs]
const quiet = (x) => { const F = ms2n(20), out = []; let s = -1; for (let k = 0; (k + 1) * F <= x.length; k++) { const r = rmsAt(x, k * F + F / 2, F / 2); const q = !r || 20 * Math.log10(r / 32768) < -45; if (q) { if (s < 0) s = k; } else { if (s > 0) out.push([s * 20, (k - s) * 20]); s = -1; } } return out; };
const manifest = []; let bad = 0, noiseSeed = 20261224;
const rnd = () => ((noiseSeed = (noiseSeed * 1103515245 + 12345) % 2147483648) / 2147483648);
for (const d of defs) {
  let pieces;
  if (d.parts) pieces = d.src.map((s, k) => { let x = pcm(s.wav); if (k) x = ts(x); if (k < d.src.length - 1) x = te(x); return x; });
  else { const full = te(pcm(d.src[0].wav)), marks = JSON.parse(fs.readFileSync(d.src[0].wav + '.marks.json', 'utf8')); const cuts = []; let pos = 0; const segs = d.text.split('|').map((s) => s.trim());
    for (let k = 0; k < segs.length - 1; k++) { pos += segs[k].length + 1; const m = marks.find(([c]) => c >= pos); if (!m) throw new Error('no mark ' + d.id); let c = ms2n(m[1] / 1.5), best = c, /* SAPI reports positions on its 16 kHz clock while the file is 24 kHz */ bv = Infinity; for (let j = c - ms2n(120); j <= c + ms2n(60); j += ms2n(5)) { const v = rmsAt(full, j, ms2n(8)); if (v < bv) { bv = v; best = j; } } cuts.push(best); d.cutDb = [...(d.cutDb || []), Math.round(20 * Math.log10((bv || 1) / 32768))]; }
    pieces = []; let a = 0; for (const c of cuts) { pieces.push(full.slice(a, c)); a = c; } pieces.push(full.slice(a)); pieces = pieces.map((x, k) => { if (k) x = ts(x); if (k < pieces.length - 1) x = te(x); return x; }); }
  // SAPI's own sentence-end rests (about 0.9 s) would close a turn by themselves: shorten any unplanned rest over 0.6 s to 0.5 s
  pieces = pieces.map((x) => { const drop = quiet(x).filter(([, l]) => l > 450); if (!drop.length) return x; const keep = []; let a = 0; for (const [s, l] of drop) { keep.push(x.subarray(a, ms2n(s + 180))); a = ms2n(s + l - 180); } keep.push(x.subarray(a)); return cat(keep); });
  // pauses: exactly ms of added digital silence between the pieces
  const seq = [], pauses = []; let n = 0; pieces.forEach((x, k) => { seq.push(x); n += x.length; if (k < pieces.length - 1) { const g = ms2n(d.ms[k]); pauses.push([n2ms(n), n2ms(n + g)]); seq.push(new Int16Array(g)); n += g; } });
  const clean = te(cat(seq)); const end = n2ms(clean.length);
  const q = quiet(clean); const planned = pauses.map(([a, b]) => q.find(([s, l]) => s < b && s + l > a));
  const measured = planned.map((p) => p ? p[1] : 0); const other = Math.max(0, ...q.filter((x) => !planned.includes(x)).map((x) => x[1]));
  const ok = measured.every((m, k) => m >= d.ms[k] - 40 && m <= d.ms[k] + 450) && other < 700 && (d.kind !== 5 || (end >= 20000 && end <= 35000));
  if (!ok) bad++;
  const num = +d.id.replace(/^\D+/, ''); const noise = !d.tune && num % 4 === 0; const out = Int16Array.from(clean);
  if (noise) { let pk = 0; for (let k = 0; k < out.length; k++) { pk = 0.95 * pk + (rnd() * 2 - 1); out[k] = Math.max(-32768, Math.min(32767, out[k] + Math.round(pk * 430))); } }
  wav(path.join(DIR, d.id + '.wav'), out);
  manifest.push({ id: d.id, kind: d.kind, tune: !!d.tune, noise, end, pauses, nominal: d.ms || [], measured, otherQuiet: other, ok });
  console.log(d.id, 'kind', d.kind, 'len', (end / 1000).toFixed(1), 'pause want', (d.ms || []).join('/') || '-', 'got', measured.join('/') || '-', 'other', other, d.cutDb ? 'cutdB ' + d.cutDb.join('/') : '', noise ? 'noise' : '', ok ? 'OK' : 'BAD');
}
fs.writeFileSync(path.join(DIR, 'manifest.json'), JSON.stringify(manifest));
console.log('clips', manifest.length, 'bad', bad);
