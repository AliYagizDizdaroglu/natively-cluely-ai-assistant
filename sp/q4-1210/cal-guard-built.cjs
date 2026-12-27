// Built-guard calibration (PLAN L-g): the BUILT answerGuard.js classifyHead over the same data. Prints ids + pattern names + counts only (never answer text).
// usage: node cal3.cjs q4out <dir> | node cal3.cjs runs <MAIN interview60.runs dir>
const fs = require('fs'), path = require('path');
const G = require(process.env.GUARD_JS); if (typeof G.classifyHead !== 'function') throw new Error('classifyHead missing');
const hit = (s) => { const k = G.classifyHead(String(s || '')); return k ? [k] : []; };
const [mode, dir] = process.argv.slice(2);
let n = 0; const hits = []; const by = {};
const note = (tag, id, s) => { n++; const m = hit(s); if (m.length) { hits.push(`${tag} ${id} [${m}]`); m.forEach((k) => by[k] = (by[k] || 0) + 1); } };
if (mode === 'q4out') {
  for (const f of fs.readdirSync(dir).filter((f) => /^[a-zA-Z0-9]+-?(fu|full)?\d*\.json$/.test(f) && !/^(s0|s1|fstar|gate|calibration|probes)/.test(f))) {
    let j; try { j = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { continue; }
    const recs = j.records || []; for (const r of recs) note(f.replace('.json', ''), r.id, r.spoken);
  }
} else if (mode === 'runs') {
  for (const run of fs.readdirSync(dir)) {
    const d = path.join(dir, run); if (!fs.statSync(d).isDirectory()) continue;
    for (const f of fs.readdirSync(d).filter((f) => /^interview60\.answers\.gemini.*\.json$/.test(f) && !f.includes('.stale-'))) {
      let j; try { j = JSON.parse(fs.readFileSync(path.join(d, f), 'utf8')); } catch { continue; }
      for (const [id, r] of Object.entries(j)) if (r && typeof r === 'object') note(`${run.slice(0, 19)}/${f.replace('interview60.answers.', '').replace('.json', '')}`, id, r.spoken);
    }
  }
}
console.log(mode, 'answers', n, 'hits', hits.length, JSON.stringify(by)); hits.forEach((h) => console.log(' ', h));

