import fs from 'node:fs';
import { loadLive40, expectedIds } from '../../bundle-1/bench/common.mjs';
const R='C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs/2026-10-13T03-23-31-b1-final-r2/';
const p=JSON.parse(fs.readFileSync(R+'interview60.prompts.json','utf8'));
const l=await loadLive40();const want=expectedIds(l);
const ids=Object.keys(p);
console.log('in p not want',ids.filter(i=>!want.includes(i)).join(','));
console.log('want not in p',want.filter(i=>!p[i]).join(','));
console.log('live40 total',l.length);
