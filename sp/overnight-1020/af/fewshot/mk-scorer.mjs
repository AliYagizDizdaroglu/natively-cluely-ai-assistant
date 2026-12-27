// Throwaway: score-live-fs.mjs = score-live.mjs (live-r2) with ONLY the L1 system pin set to F1 (c3684b62a4c1). Lives beside the original for its relative imports.
import fs from 'node:fs'; import crypto from 'node:crypto';
const D = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/overnight-1020/af/live-r2';
const s = fs.readFileSync(`${D}/score-live.mjs`, 'utf8');
const sha = crypto.createHash('sha256').update(s).digest('hex').slice(0, 12);
if (sha !== '227794e9f439') { console.error('score-live sha', sha); process.exit(2); }
const pin = "L1: '50bc75ba3718'";
if (s.split(pin).length !== 2) { console.error('pin not found exactly once'); process.exit(2); }
fs.writeFileSync(`${D}/score-live-fs.mjs`, `// fewshot spike 2026-10-21: copy of score-live.mjs ${sha}; ONLY the L1 system pin changed to F1 c3684b62a4c1 (the L1 slot holds fs-F1r1).\n` + s.replace(pin, "L1: 'c3684b62a4c1'"));
console.log('written');
