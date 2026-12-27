// Small wav helpers shared by the generator and the clip checks. 24 kHz mono 16-bit only.
import fs from 'node:fs';
import { createHash } from 'node:crypto';

export const SR = 24000;
export const sha256 = (f) => createHash('sha256').update(fs.readFileSync(f)).digest('hex');

/** PCM samples of a clip; refuses any other format. */
export function pcm(f) {
    const b = fs.readFileSync(f);
    if (b.toString('ascii', 0, 4) !== 'RIFF' || b.readUInt32LE(24) !== SR || b.readUInt16LE(22) !== 1 || b.readUInt16LE(34) !== 16 || b.readUInt16LE(20) !== 1) throw new Error(`format (need ${SR} Hz mono 16-bit PCM): ${f}`);
    let o = 12;
    while (b.toString('ascii', o, o + 4) !== 'data') { o += 8 + b.readUInt32LE(o + 4) + (b.readUInt32LE(o + 4) & 1); if (o + 8 > b.length) throw new Error(`no data chunk: ${f}`); }
    const n = Math.min(b.readUInt32LE(o + 4), b.length - o - 8);
    return new Int16Array(new Uint8Array(b.subarray(o + 8, o + 8 + n - (n % 2))).buffer);
}

export function writeWav(f, a) {
    const h = Buffer.alloc(44), n = a.length * 2;
    h.write('RIFF', 0); h.writeUInt32LE(36 + n, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
    h.writeUInt32LE(SR, 24); h.writeUInt32LE(SR * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(n, 40);
    fs.writeFileSync(f, Buffer.concat([h, Buffer.from(a.buffer, a.byteOffset, n)]));
}

// gen-stress.mjs's own trim and join: samples under 200 are cut from the inner ends, then exact digital silence.
const te = (x) => { let e = x.length; while (e && Math.abs(x[e - 1]) < 200) e--; return x.subarray(0, e); };
const ts = (x) => { let s = 0; while (s < x.length && Math.abs(x[s]) < 200) s++; return x.subarray(s); };
export function join(a, ms, b) {
    a = te(a); b = ts(b);
    const g = Math.round(ms * SR / 1000), o = new Int16Array(a.length + g + b.length);
    o.set(a); o.set(b, a.length + g);
    return o;
}

const lcg = (seed) => { let x = seed; return () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648); };
const HISS_AMP = 430;   // gen-stress.mjs
const rmsOf = (a) => { let s = 0; for (const v of a) s += v * v; return Math.sqrt(s / Math.max(1, a.length)); };

/** gen-stress.mjs's hiss, one running generator for the whole wav. */
export function hissSource(seed = 20261223) {
    const rnd = lcg(seed); let pk = 0;
    return (n) => { const o = new Float64Array(n); for (let k = 0; k < n; k++) { pk = 0.95 * pk + (rnd() * 2 - 1); o[k] = pk * HISS_AMP; } return o; };
}
/** RMS of the hiss, the level the typing noise is set to (same loudness, so same margin under the voice). */
export const HISS_RMS = rmsOf(hissSource(1)(SR * 30));

/** noise-1223/kinds.mjs `keyboard` (a click every 0.17 s over a faint hiss), scaled to the hiss RMS. */
export function typingSource(seed = 11) {
    const make = (s) => {
        const r = lcg(s), rnd = () => r() * 2 - 1; let p = 0;
        return (n) => { const o = new Float64Array(n); for (let k = 0; k < n; k++) { const c = k % (SR * 0.17 | 0); o[k] = (c < SR * 0.012 ? rnd() * 8 : 0) + (p = 0.95 * p + rnd()) * 0.05; } return o; };
    };
    const gain = HISS_RMS / rmsOf(make(seed)(SR * 30));
    const g = make(seed);
    return (n) => g(n).map((v) => v * gain);
}

export function addNoise(target, offset, noise) {
    for (let k = 0; k < noise.length; k++) target[offset + k] = Math.max(-32768, Math.min(32767, target[offset + k] + Math.round(noise[k])));
}

export const END_SILENCE_MS = 780;   // REVIEW-2 H1: what the S60, X, TP, scenario50, live40 and interview60 clips end with
/** Milliseconds of samples under 200 at the end of a clip. */
export function endSilenceMs(a) { return (a.length - te(a).length) / SR * 1000; }
export function padEnd(a, ms = END_SILENCE_MS) { const o = new Int16Array(a.length + Math.round(ms * SR / 1000)); o.set(a); return o; }

const db = (v) => v > 0 ? +(20 * Math.log10(v / 32768)).toFixed(1) : -120;
/** Level meter: peak, RMS of the frames with sound, and the quiet runs (20 ms frames under -45 dBFS) inside the speech. */
export function levels(a) {
    let peak = 0, clipped = 0;
    for (const v of a) { const m = Math.abs(v); if (m > peak) peak = m; if (m >= 32767) clipped++; }
    const F = SR / 50, frames = [];
    for (let k = 0; (k + 1) * F <= a.length; k++) frames.push(rmsOf(a.subarray(k * F, (k + 1) * F)));
    const loud = frames.map((r) => db(r) >= -45);
    const first = loud.indexOf(true), last = loud.lastIndexOf(true);
    const act = frames.filter((r, k) => loud[k]);
    const quiet = [];
    for (let k = first; k >= 0 && k <= last; k++) { if (loud[k]) continue; let e = k; while (e <= last && !loud[e]) e++; quiet.push([k * 20, (e - k) * 20]); k = e; }
    const longest = quiet.reduce((m, q) => q[1] > m[1] ? q : m, [0, 0]);
    let zeros = 0, run = 0;
    for (const v of a) { run = v === 0 ? run + 1 : 0; if (run > zeros) zeros = run; }
    return { sec: +(a.length / SR).toFixed(2), peakDb: db(peak), activeDb: db(act.length ? Math.sqrt(act.reduce((s, r) => s + r * r, 0) / act.length) : 0), clipped, longestQuietMs: longest[1], longestQuietAtMs: longest[0], longestZeroMs: Math.round(zeros / SR * 1000) };
}
