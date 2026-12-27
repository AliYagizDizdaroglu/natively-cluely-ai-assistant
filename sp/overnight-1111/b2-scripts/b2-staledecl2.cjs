// Over every run folder: whisper stale-mark drops that land while a declined turn is open (between `turn: declined` and that turn's
// close / revive / dispatch). Prints run, item id, and the revive-candidate measures (no text): shared topic words between the dropped
// detection and the declined finals, and new words in the finals not in the answered question.
const fs = require('fs'); const path = require('path');
const [runsDir] = process.argv.slice(2);
const cw = (s) => new Set((s.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => w.length > 3));
const FRAME = new Set(['would', 'could', 'should', 'what', 'when', 'where', 'which', 'whose', 'your', 'this', 'that', 'have', 'does', 'about', 'design', 'describe', 'explain', 'walk', 'through', 'tell', 'give', 'between', 'difference', 'like']);
const tw = (s) => new Set([...cw(s)].filter((w) => !FRAME.has(w)));
let tot = { declined: 0, staleInDecl: 0 };
for (const run of fs.readdirSync(runsDir).sort()) {
  const dir = path.join(runsDir, run); const lp = path.join(dir, 'natively_debug.log'); const tp = path.join(dir, 'interview60.timeline.json');
  if (!fs.existsSync(lp) || !fs.existsSync(tp)) continue;
  const log = fs.readFileSync(lp, 'utf8'); if (!log.includes('turn: declined')) continue;
  const items = JSON.parse(fs.readFileSync(tp, 'utf8')).items;
  const itemOf = (at) => { let id = 'PRE'; for (const it of items) if (at >= it.playedAt - 1000) id = it.id; return id; };
  let decl = null; let finals = []; let lastAnswered = null; const out = [];
  for (const l of log.split(/\r?\n/)) {
    const m = /^(\S+Z) /.exec(l); if (!m) continue; const at = Date.parse(m[1]); let r;
    if ((r = /isFinal=true, text="(.*)"$/.exec(l)) && r[1].trim()) finals.push({ at, text: r[1] });
    if ((r = /\[Main\] dispatch: answer .*? question=("(?:[^"\\]|\\.)*")\s*$/.exec(l))) { lastAnswered = JSON.parse(r[1]); decl = null; }
    if ((r = /\[Main\] turn: declined finals=(\d+)/.exec(l))) { decl = { at, n: Number(r[1]), finals: finals.slice(-Number(r[1])).map((f) => f.text).join(' ') }; tot.declined++; out.push(`${itemOf(at)}:declined lastEnd=${JSON.stringify((finals[finals.length-1]?.text||"").trim().slice(-1))}`); }
    if (/\[Main\] turn: (close|revived)/.test(l)) { if (decl && /revived/.test(l)) out.push(`${itemOf(decl.at)}:revived`); decl = null; }
    if (decl && (r = /\[Main\] dispatch: drop source=(\w+) .*reason=stale-mark question=("(?:[^"\\]|\\.)*")\s*$/.exec(l))) {
      tot.staleInDecl++;
      const q = JSON.parse(r[2]); const D = tw(q), F = tw(decl.finals), A = tw(lastAnswered ?? '');
      let shared = 0; for (const w of D) if (F.has(w)) shared++;
      let fresh = 0; for (const w of F) if (!A.has(w)) fresh++;
      out.push(`${itemOf(at)}:stale(${r[1]}) shared=${shared}/${D.size} finalsNew=${fresh}/${F.size}`);
    }
  }
  if (out.length) console.log(run, out.join(' | '));
}
console.log(JSON.stringify(tot));
