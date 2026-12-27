// lv-1205 WAV helpers (PCM16 only). Reads only the bytes it needs, so a 265 MB roster WAV is never loaded whole.
import fs from 'node:fs';

export function parseHeader(buf) {
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') throw new Error('not a RIFF/WAVE file');
  let off = 12, fmt = null;
  while (off < buf.length - 8) {
    const id = buf.toString('ascii', off, off + 4), len = buf.readUInt32LE(off + 4);
    if (id === 'fmt ') fmt = { ch: buf.readUInt16LE(off + 10), rate: buf.readUInt32LE(off + 12), bits: buf.readUInt16LE(off + 22) };
    if (id === 'data') {
      if (!fmt) throw new Error('data before fmt');
      if (fmt.bits !== 16) throw new Error(`${fmt.bits}-bit wav`);
      return { ...fmt, dataOff: off + 8, dataLen: len };
    }
    off += 8 + len + (len & 1);
  }
  throw new Error('no data chunk in the first bytes');
}
export function wavFromPcm({ ch, rate }, pcm) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0, 'ascii'); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8, 'ascii'); h.write('fmt ', 12, 'ascii');
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(ch, 22); h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * ch * 2, 28); h.writeUInt16LE(ch * 2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36, 'ascii'); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}
export function wavSeconds(buf) { const h = parseHeader(buf); return Math.min(h.dataLen, buf.length - h.dataOff) / (h.rate * h.ch * 2); }
// Cut [startSec, startSec + clipSecs) out of a roster WAV on disk; returns a standalone WAV buffer.
export function cutWavFile(file, startSec, clipSecs) {
  const fd = fs.openSync(file, 'r');
  try {
    const head = Buffer.alloc(4096); fs.readSync(fd, head, 0, 4096, 0);
    const h = parseHeader(head), frame = h.ch * 2;
    const start = Math.round(startSec * h.rate) * frame, len = Math.round(clipSecs * h.rate) * frame;
    if (start + len > h.dataLen) throw new Error(`cut ${startSec}+${clipSecs}s runs past the data chunk`);
    const pcm = Buffer.alloc(len); fs.readSync(fd, pcm, 0, len, h.dataOff + start);
    return wavFromPcm(h, pcm);
  } finally { fs.closeSync(fd); }
}
