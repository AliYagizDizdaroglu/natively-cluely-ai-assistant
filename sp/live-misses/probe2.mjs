import fs from 'node:fs';
const d = JSON.parse(fs.readFileSync('C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/live-misses/data.json', 'utf8'));
const BASE = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const dirs = {};
for (const root of [BASE, `${BASE}/.claude/worktrees/whole-turn/.claude/wt-guard`, `${BASE}/.claude/worktrees/whole-turn/.claude/wt-llama`, `${BASE}/.claude/worktrees/whole-turn/.claude/wt-integrate`]) {
  const p = `${root}/electron/test/golden/interview60.runs`; if (fs.existsSync(p)) for (const n of fs.readdirSync(p)) dirs[n] = `${p}/${n}`;
}
const FW = new Set('a about an and any are as at be been but by can could did do does for from had has have how i if in is it its just like may me might much my of on or our out should so some that the their them then there these they this to um up us was were what when where which who why will with would you your'.split(' '));
const cw = (s) => [...new Set((s.toLowerCase().match(/[a-z][a-z'-]*/g) ?? []).filter((w) => w.length > 1 && !FW.has(w)))].length;
for (const f of d) {
  const dir = dirs[f.run]; const t = JSON.parse(fs.readFileSync(`${dir}/interview60.timeline.json`, 'utf8'));
  const log = fs.readFileSync(`${dir}/natively_debug.log`, 'utf8').split('\n');
  const i = t.items.findIndex((x) => x.id === 'RE11'); const lo = t.items[i].playedAt, hi = t.items[i + 1].playedAt;
  const res = [];
  for (const l of log) { const m = l.match(/^(\S+Z) \[\w+\] (.*)$/); if (!m) continue; const ts = Date.parse(m[1]); if (ts < lo || ts >= hi) continue;
    const x = m[2].match(/^\[Main\] Live question \([^)]*\): "(.*)"/) || m[2].match(/^\[LiveRouter\] ignored fragment[^"]*"(.*)"/);
    if (x) res.push(`${m[2].startsWith('[Main]') ? 'live' : 'frag'} cw=${cw(x[1])} words=${x[1].split(/\s+/).length}`); }
  console.log(f.run, res.join(' ; '));
}
