// G8 code identity: sha256 prefix of every frozen file (PREREG section 3), at Phase 0 start, full-run start and full-run end. A changed hash = STOP before the next step.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { FROZEN } from './../config.mjs';

export function checkFrozen(map = FROZEN) {
  const bad = [];
  for (const [file, prefix] of Object.entries(map)) {
    if (!fs.existsSync(file)) { bad.push({ file: file.split('/').slice(-2).join('/'), why: 'missing' }); continue; }
    const sha = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase();
    if (!sha.startsWith(prefix.toUpperCase())) bad.push({ file: file.split('/').slice(-2).join('/'), why: `sha ${sha.slice(0, 16)} != ${prefix.slice(0, 16).toUpperCase()}` });
  }
  return { ok: bad.length === 0, bad, checked: Object.keys(map).length };
}

// B3: GGUF shards by byte size (hashing 36 GB is not worth it; q4-1210 checked sizes the same way)
export function checkSizes(files, stat = (p) => fs.statSync(p)) {
  const bad = [], name = (p) => p.split(/[\\/]/).slice(-1)[0];
  for (const { path: p, bytes } of files) {
    let sz; try { sz = stat(p).size; } catch { bad.push({ file: name(p), why: 'missing' }); continue; }
    if (sz !== bytes) bad.push({ file: name(p), why: `size ${sz} != ${bytes}` });
  }
  return { ok: bad.length === 0, bad };
}
