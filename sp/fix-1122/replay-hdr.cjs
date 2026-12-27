// node replay-hdr.cjs <new dist llm dir> -> replays every stored raw answer (arms' `raw` field, all b1 runs) through stripCueBlock (7-char
// chunks) and extractCues of the OLD build (old-dist/, snapshot of MAIN dist @2105a1cf) and the NEW build. Counts only, no texts:
//   headers dropped (old prose starts with a header line, new prose = old prose minus that line), other differences (must be 0),
//   cues differing (must be 0), stream != extractCues in the new build (must be 0).
const fs = require('fs'), path = require('path');
const R = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs';
const OLD = require(path.join(__dirname, 'old-dist/verbalStreamFilter.js')), NEW = require(path.join(process.argv[2], 'verbalStreamFilter.js'));
const HDR = /^_{2}\s*[A-Za-z][A-Za-z0-9_ ]*?\s*_{2}:?$/;
async function* chunks(t) { for (let i = 0; i < t.length; i += 7) yield t.slice(i, i + 7); }
const stream = async (lib, t) => { let out = '', cues = null; for await (const p of lib.stripCueBlock(chunks(t), (c) => { cues = c; })) out += p; return { out, cues }; };
(async () => {
  let n = 0, withBlock = 0, dropped = 0, other = 0, cueDiff = 0, sVsE = 0; const shapes = {};
  for (const d of fs.readdirSync(R).filter((x) => /^2026-1[01]-.*b1-(final|smoke)$/.test(x))) {
    for (const f of fs.readdirSync(path.join(R, d)).filter((x) => /^interview60\.answers\..*\.json$/.test(x))) {
      const j = JSON.parse(fs.readFileSync(path.join(R, d, f), 'utf8'));
      for (const x of (Array.isArray(j) ? j : (j.items || Object.values(j)))) {
        if (!x || typeof x.raw !== 'string') continue; n++;
        const t = x.raw; if (/^\s*__CUES__/.test(t)) withBlock++;
        const o = await stream(OLD, t), w = await stream(NEW, t), e = NEW.extractCues(t);
        if (JSON.stringify(o.cues) !== JSON.stringify(w.cues)) cueDiff++;
        if (w.out !== e.prose || JSON.stringify(w.cues) !== JSON.stringify(e.cues)) sVsE++;
        if (o.out === w.out) continue;
        const ol = o.out.split('\n'); let i = 0; while (i < ol.length && !ol[i].trim()) i++;
        const h = (ol[i] || '').trim();
        if (HDR.test(h) && w.out.trim() === ol.slice(i + 1).join('\n').trim()) { dropped++; shapes[h] = (shapes[h] || 0) + 1; } else other++;
      }
    }
  }
  console.log({ raws: n, withBlock, headersDropped: dropped, otherDifferences: other, cuesDiffer: cueDiff, streamVsExtract: sVsE, shapes });
})();
