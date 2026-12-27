import fs from 'node:fs';
const C = JSON.parse(fs.readFileSync('C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/length-spike/arms/captured.A0.json', 'utf8'));
let n = 0;
for (const [id, c] of Object.entries(C)) {
  const s = c.system; const i = s.indexOf('[CUES FIRST]'); if (i < 0) continue; n++;
  const j = s.indexOf('You generate interview-ready speech', i);
  if (n < 3) { console.log(id, i, j); console.log(JSON.stringify(s.slice(Math.max(0, i - 80), i + 900))); console.log('END', JSON.stringify(s.slice(j - 200, j + 60))); }
}
console.log(n);
