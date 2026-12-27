// G1 before/after replay: in each past live40 flight, which Live-shown turns have a question of >= 20 words
// (these would move to the pipeline under the length guard). Prints ids, word counts and counts only.
const fs = require('fs'), path = require('path');
const ROOTS = ['C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs', 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab'];
const STAMPS = ['2026-11-23T12-08-13', '2026-11-25T03-37-44', '2026-11-25T09-24-10', '2026-11-26T22-07-53', '2026-11-30T04-07-48', '2026-12-02T04-12-24', '2026-12-04T03-22-53'];
const CUT = 20;
function findRun(stamp, dir, depth = 0) {
  if (dir === undefined) { for (const r of ROOTS) { const f = findRun(stamp, r, 0); if (f) return f; } return null; }
  if (depth > 5) return null;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!e.isDirectory() || e.name === 'node_modules') continue;
    const p = path.join(dir, e.name);
    if (e.name.startsWith(stamp) && fs.existsSync(path.join(p, 'interview60.timeline.json'))) return p;
    const r = findRun(stamp, p, depth + 1); if (r) return r;
  }
  return null;
}
const words = s => String(s || '').trim().split(/\s+/).filter(Boolean).length;
let totMove = 0, totRE = 0, totLive = 0;
for (const st of STAMPS) {
  const run = findRun(st);
  if (!run) { console.log(st, 'RUN NOT FOUND'); continue; }
  const items = require(path.join(run, 'interview60.timeline.json')).items;
  const qw = Object.fromEntries(items.map(i => [i.id, words(i.q)]));
  const lf = path.join(run, 'interview60.answers.router-live.json');
  const live = fs.existsSync(lf) ? require(lf).filter(x => !x.superseded) : [];
  const ids = [...new Set(live.map(x => x.id))];
  const move = ids.filter(id => qw[id] >= CUT);
  const re = move.filter(id => id.startsWith('RE'));
  totMove += move.length; totRE += re.length; totLive += ids.length;
  console.log(st, `live-shown=${ids.length}`, `move(>=${CUT}w)=${move.length}:`, move.map(id => `${id}(${qw[id]})`).join(' ') || '-', `RE moved=${re.length}`);
}
const allQ = require(path.join(findRun(STAMPS[6]), 'interview60.timeline.json')).items;
console.log('roster items >=20 words:', allQ.filter(i => words(i.q) >= CUT).map(i => `${i.id}(${words(i.q)})`).join(' '));
console.log('longest RE:', Math.max(...allQ.filter(i => i.id.startsWith('RE')).map(i => words(i.q))));
console.log(`TOTAL live-shown=${totLive} would-move=${totMove} RE-moved=${totRE}`);
