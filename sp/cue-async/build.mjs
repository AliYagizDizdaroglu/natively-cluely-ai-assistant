import fs from 'node:fs';
const CA = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/cue-async';
const C = JSON.parse(fs.readFileSync('C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/length-spike/arms/captured.A0.json', 'utf8'));
const A = '[CUES FIRST]', B = 'You generate interview-ready speech';
const cnt = (s, m) => s.split(m).length - 1;
const c = {}, nc = {}; let removed = 0;
for (const [id, e] of Object.entries(C)) {
  const k = cnt(e.system, A); if (k === 0) continue;
  if (k !== 1 || cnt(e.system, B) !== 1) throw new Error(`${id}: markers ${k}/${cnt(e.system, B)}`);
  const i = e.system.indexOf(A), j = e.system.indexOf(B);
  if (j <= i) throw new Error(`${id}: order`);
  c[id] = e;
  const n = { ...e, system: e.system.slice(0, i) + e.system.slice(j) };
  if (n.user !== e.user || e.system.length - n.system.length !== j - i || n.system.includes(A)) throw new Error(`${id}: assert`);
  nc[id] = n; removed += j - i;
}
const ids = Object.keys(c); if (ids.length !== 21) throw new Error('count ' + ids.length);
fs.writeFileSync(CA + '/arms/C.json', JSON.stringify(c, null, 1)); fs.writeFileSync(CA + '/arms/NC.json', JSON.stringify(nc, null, 1));
console.log('ids', ids.length, 'chars removed total', removed, 'mean', Math.round(removed / 21));
console.log(ids.join(','));
