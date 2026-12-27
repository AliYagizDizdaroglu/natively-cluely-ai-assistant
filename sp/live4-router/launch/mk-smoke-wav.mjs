// mk-smoke-wav.mjs: builds ONE continuous short wav for the smoke from the first N live40 TTS clips (the existing drill-smoke audio source) with real
// silence between them (one file keeps the capture hot: interview60.run.mjs playWav note). Reads clips, writes <out>; plays nothing.
//   node mk-smoke-wav.mjs <outFile> [clips=6] [gapSec=7] [clipDir]
// Only the RE clips (standalone easy mains; EF clips are follow-ups that need a parent turn). Refuses (exit 2) when a clip is not 16-bit PCM or the clips disagree on format. The clip ids go to <out>.json (ids only, no text).
import fs from 'node:fs';
import path from 'node:path';

const [outFile, nArg, gapArg, dirArg] = process.argv.slice(2);
if (!outFile) { console.log('usage: mk-smoke-wav.mjs <outFile> [clips=6] [gapSec=7] [clipDir]'); process.exit(2); }
const N = Number(nArg ?? 6), GAP = Number(gapArg ?? 7);
const DIR = dirArg ?? path.resolve('electron/test/golden/live40-tts-local');
const ids = fs.readdirSync(DIR).filter((f) => /^RE\d\d\.wav$/.test(f)).sort().slice(0, N);
if (ids.length < N) { console.log(`REFUSED: only ${ids.length} clips in ${DIR}`); process.exit(2); }

function parse(buf, name) {
    if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') throw new Error(`${name}: not RIFF/WAVE`);
    let p = 12, fmt = null, data = null;
    while (p + 8 <= buf.length) {
        const id = buf.toString('ascii', p, p + 4), size = buf.readUInt32LE(p + 4);
        if (id === 'fmt ') fmt = { tag: buf.readUInt16LE(p + 8), ch: buf.readUInt16LE(p + 10), rate: buf.readUInt32LE(p + 12), bits: buf.readUInt16LE(p + 22) };
        if (id === 'data') { data = buf.subarray(p + 8, p + 8 + size); break; }
        p += 8 + size + (size & 1);
    }
    if (!fmt || !data) throw new Error(`${name}: no fmt or data chunk`);
    if (fmt.tag !== 1 || fmt.bits !== 16) throw new Error(`${name}: not 16-bit PCM (tag ${fmt.tag}, ${fmt.bits} bit)`);
    return { fmt, data };
}
try {
    const parts = ids.map((f) => parse(fs.readFileSync(path.join(DIR, f)), f));
    const f0 = parts[0].fmt;
    for (const [i, p] of parts.entries()) if (p.fmt.ch !== f0.ch || p.fmt.rate !== f0.rate) throw new Error(`${ids[i]}: format differs from ${ids[0]}`);
    const gap = Buffer.alloc(Math.round(GAP * f0.rate) * f0.ch * 2);
    const chunks = [gap];   // lead-in silence: the capture is hot before the first word
    parts.forEach((p) => { chunks.push(p.data, gap); });
    const data = Buffer.concat(chunks);
    const h = Buffer.alloc(44);
    h.write('RIFF', 0, 'ascii'); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8, 'ascii'); h.write('fmt ', 12, 'ascii');
    h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(f0.ch, 22); h.writeUInt32LE(f0.rate, 24); h.writeUInt32LE(f0.rate * f0.ch * 2, 28); h.writeUInt16LE(f0.ch * 2, 32); h.writeUInt16LE(16, 34);
    h.write('data', 36, 'ascii'); h.writeUInt32LE(data.length, 40);
    fs.mkdirSync(path.dirname(path.resolve(outFile)), { recursive: true });
    fs.writeFileSync(outFile, Buffer.concat([h, data]));
    const sec = data.length / (f0.rate * f0.ch * 2);
    fs.writeFileSync(`${outFile}.json`, JSON.stringify({ clips: ids, gapSec: GAP, seconds: Math.round(sec * 10) / 10, rate: f0.rate, channels: f0.ch }));
    console.log(`WROTE ${outFile} ${ids.length} clips ${sec.toFixed(1)} s ${f0.rate} Hz ${f0.ch} ch`);
} catch (e) { console.log(`REFUSED: ${e.message}`); process.exit(2); }
