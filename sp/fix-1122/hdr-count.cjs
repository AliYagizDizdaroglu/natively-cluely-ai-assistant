// node hdr-count.cjs [--self-test] -> per b1 run and arm: answers whose FIRST prose line after the __CUES__ block (or the first line, if
// no block) is an invented `__WORDS__` header (not MORE/CUES). Reads `raw` (model text) when present, else `spoken`. Counts + header shapes only.
const fs = require('fs'), path = require('path');
const R = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs';
const HDR = /^_{2}\s*([A-Za-z][A-Za-z0-9_ ]*?)\s*_{2}:?$/;
const header = (text) => {
  const lines = String(text || '').split('\n'); let i = 0;
  while (i < lines.length && !lines[i].trim()) i++;
  if (lines[i] !== undefined && lines[i].trim().startsWith('__CUES__')) { lines[i] = lines[i].trim().slice(8); for (; i < lines.length; i++) { const t = lines[i].trim(); if (t === '' || t === '__CUES__' || /^\d+\s*\|/.test(t)) continue; break; } }
  const t = (lines[i] || '').trim(); const m = t.match(HDR);
  return m && !/^(MORE|CUES)$/.test(m[1]) ? t : null;
};
if (process.argv.includes('--self-test')) {
  const cases = [['__CUES__\n1| a\n__SPOKEN ANSWER__\nI would', '__SPOKEN ANSWER__'], ['__CUES__\n1| a\n__spoken answer__\nI', '__spoken answer__'],
    ['__CUES__\n1| a\nI would use __init__ here', null], ['I would.\n\n__MORE__\n1| x', null], ['__CUES__\n1| a\n__CUES__\nI would', null], ['__AS_SPOKEN__\nI', '__AS_SPOKEN__']];
  for (const [t, want] of cases) console.log(header(t) === want ? 'ok ' : 'BAD', JSON.stringify(want)); process.exit(0);
}
for (const d of fs.readdirSync(R).filter((x) => /^2026-1[01]-.*b1-(final|smoke)$/.test(x))) {
  const out = [];
  for (const f of fs.readdirSync(path.join(R, d)).filter((x) => /^interview60\.answers\..*\.json$/.test(x))) {
    const j = JSON.parse(fs.readFileSync(path.join(R, d, f), 'utf8')); const it = (Array.isArray(j) ? j : (j.items || Object.values(j))).filter((x) => x && typeof x === 'object');
    const hits = it.map((x) => header(x.raw ?? x.spoken ?? x.answer ?? x.text)).filter(Boolean);
    out.push(`${f.replace(/interview60\.answers\.|\.json/g, '')} ${hits.length}/${it.length}${hits.length ? ' ' + JSON.stringify([...new Set(hits)]) : ''}`);
  }
  console.log(d, out.join(' | '));
}
