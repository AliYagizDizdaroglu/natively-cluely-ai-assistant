// Reads tokenizer.chat_template from a GGUF header (v3) and prints its length and sha256; writes it to the given out path.
// Usage: node gguf-template.cjs <gguf> <out.txt>
const fs = require('fs'), crypto = require('crypto');
const [file, out] = process.argv.slice(2);
const fd = fs.openSync(file, 'r'); const buf = Buffer.alloc(64 * 1024 * 1024); fs.readSync(fd, buf, 0, buf.length, 0);
let o = 0; const u32 = () => { const v = buf.readUInt32LE(o); o += 4; return v; }, u64 = () => { const v = Number(buf.readBigUInt64LE(o)); o += 8; return v; };
const str = () => { const n = u64(); const s = buf.toString('utf8', o, o + n); o += n; return s; };
if (buf.toString('ascii', 0, 4) !== 'GGUF') throw new Error('not GGUF'); o = 4; u32(); u64(); const nkv = u64();
const size = { 0: 1, 1: 1, 2: 2, 3: 2, 4: 4, 5: 4, 6: 4, 7: 1, 10: 8, 11: 8, 12: 8 };
const skip = (t) => { if (t === 8) { str(); return; } if (t === 9) { const at = u32(), n = u64(); for (let i = 0; i < n; i++) skip(at); return; } o += size[t]; };
for (let i = 0; i < nkv; i++) {
    const k = str(), t = u32();
    if (k === 'tokenizer.chat_template' && t === 8) {
        const s = str(); fs.writeFileSync(out, s);
        console.log('len', s.length, 'sha256', crypto.createHash('sha256').update(s).digest('hex').toUpperCase().slice(0, 16)); process.exit(0);
    }
    skip(t);
}
console.log('no template key');
