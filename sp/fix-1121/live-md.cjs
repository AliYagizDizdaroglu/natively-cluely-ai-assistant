// Across run folders: Live-shown turns, and how many Live/shadow RouterAnswer texts carry markdown chars (counts only).
const fs = require('fs'), path = require('path');
const RUNS = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs';
const md = { backtick: /`/, bold: /\*\*|__[a-z]/, star: /(^|\s)\*\s/, heading: /(^|\n)#{1,6}\s/, numbered: /(^|\n)\s*\d+\.\s/, bullet: /(^|\n)\s*[-•]\s/, latex: /\$|\\[a-z]+\{/ };
for (const d of fs.readdirSync(RUNS).filter((d) => /b1-(final|smoke)$/.test(d)).sort()) {
  const f = path.join(RUNS, d, 'natively_debug.log'); if (!fs.existsSync(f)) continue;
  const lines = fs.readFileSync(f, 'utf8').split(/\r?\n/);
  const shownLive = lines.filter((l) => /\[Router\] turn=\d+ .*shown=live/.test(l)).length;
  const cnt = { live: {}, shadow: {} }, n = { live: 0, shadow: 0 };
  for (const l of lines) { const i = l.indexOf('[RouterAnswer] '); if (i < 0) continue; let o; try { o = JSON.parse(l.slice(i + 15)); } catch { continue; }
    if (!(o.kind in n)) continue; n[o.kind]++; for (const [k, re] of Object.entries(md)) if (re.test(o.text)) cnt[o.kind][k] = (cnt[o.kind][k] || 0) + 1; }
  console.log(d, 'shown=live', shownLive, '| live texts', n.live, JSON.stringify(cnt.live), '| shadow texts', n.shadow, JSON.stringify(cnt.shadow));
}
