// fix-1126: verify the downloaded UD-IQ3_XXS GGUF (size + sha256 = HF LFS oid) and register it with Ollama the 11-25 way:
// move it into the blob store as sha256-<oid>, then `ollama pull hf.co/unsloth/Inkling-2-Mini-GGUF:UD-IQ3_XXS` (finds the blob, fetches metadata only).
// Refuses on any mismatch; never deletes anything. node register-iq3.cjs [--go]
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { spawnSync } = require('child_process');
const SRC = 'C:/Users/sotka/natively-models/inkling/Inkling-2-Mini-UD-IQ3_XXS.gguf';
const OID = 'fd9ccedae17c1bb89744612fbb46730b5275f2a342133d0419776bd1ae311657', SIZE = 11660000000;   // size checked to 0.01 GB below (HF listing 11.66 GB)
const BLOBS = path.join(process.env.OLLAMA_MODELS || path.join(process.env.USERPROFILE, '.ollama', 'models'), 'blobs');
const DST = path.join(BLOBS, `sha256-${OID}`);
const st = fs.statSync(SRC); console.log('size', st.size);
if (Math.abs(st.size - SIZE) > 10_000_000) { console.log('REFUSED: size differs from 11.66 GB'); process.exit(2); }
const h = crypto.createHash('sha256'); const fd = fs.openSync(SRC, 'r'); const buf = Buffer.alloc(1 << 24); let n;
while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) h.update(buf.subarray(0, n)); fs.closeSync(fd);
const got = h.digest('hex'); console.log('sha256', got.slice(0, 12) + '...', got === OID ? 'MATCH' : 'MISMATCH');
if (got !== OID) process.exit(2);
if (!process.argv.includes('--go')) { console.log('dry: would move to', DST, 'and pull'); process.exit(0); }
if (fs.existsSync(DST)) { console.log('blob already present'); } else { fs.renameSync(SRC, DST); console.log('moved into blob store'); }
const exe = path.join(process.env.LOCALAPPDATA, 'Programs', 'Ollama', 'ollama.exe');
const r = spawnSync(exe, ['pull', 'hf.co/unsloth/Inkling-2-Mini-GGUF:UD-IQ3_XXS'], { encoding: 'utf8', timeout: 600000 });
console.log('pull exit', r.status, ((r.stdout || '') + (r.stderr || '')).replace(/\r/g, '\n').split('\n').filter(Boolean).slice(-3).join(' | '));
