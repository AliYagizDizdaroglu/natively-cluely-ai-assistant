import fs from 'node:fs';
const d = JSON.parse(fs.readFileSync('C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/live-misses/data.json', 'utf8'));
for (const f of d) {
  const c = {}; f.rows.forEach((r) => (c[r.status] = (c[r.status] || 0) + 1));
  const low = f.rows.filter((r) => r.overlap !== null && r.overlap < 0.4).map((r) => r.id);
  const miss = f.rows.filter((r) => r.status !== 'reported');
  console.log(f.run, f.drill ? 'DRILL' : '', JSON.stringify(c), 'groqSaves', miss.filter((r) => r.groq).length, 'groqTotal', f.rows.filter((r) => r.groq).length, 'lowOverlap', low.join(','));
  console.log('   misses:', miss.map((r) => `${r.id}:${r.status}${r.groq ? '+G' : ''}${r.fragCw.length ? '[cw' + r.fragCw + ']' : ''}`).join(' '));
}
