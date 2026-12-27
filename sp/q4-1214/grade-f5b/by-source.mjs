// In-app verdicts split by who answered (qwen-local vs everything else), per grader. Counts and ids only.
import fs from 'fs';
import { verdictOf } from 'file:///C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.judge.mjs';
const RUNS = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-llama/electron/test/golden/interview60.runs';
const sets = [['F3 12-13', '2026-12-13T13-59-30-f3-drill', 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/q4-1212/grade-f3/verdicts'],
              ['F5b 12-14', '2026-12-14T09-40-22-f3-drill', 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/q4-1214/grade-f5b/verdicts']];
for (const [label, run, vd] of sets) {
  const by = JSON.parse(fs.readFileSync(`${RUNS}/${run}/interview60.judge.answeredBy.json`, 'utf8'));
  const isQ = (id) => /qwen/i.test(by[id]?.answeredBy ?? '');
  for (const g of ['inapp.g1', 'inapp.g2']) {
    const v = JSON.parse(fs.readFileSync(`${vd}/verdicts.${g}.json`, 'utf8'));
    const out = { qwen: { acceptable: 0, weak: 0, wrong: 0, bad: [] }, other: { acceptable: 0, weak: 0, wrong: 0, bad: [] } };
    for (const [id, s] of Object.entries(v)) { const k = verdictOf(s), o = out[isQ(id) ? 'qwen' : 'other']; o[k]++; if (k !== 'acceptable') o.bad.push(`${id}:${k}`); }
    for (const w of ['qwen', 'other']) { const o = out[w]; console.log(`${label} ${g} ${w.padEnd(5)} ${o.acceptable}/${o.weak}/${o.wrong}  ${o.bad.join(' ')}`); }
  }
  const src = {}; for (const x of Object.values(by)) src[x.answeredBy] = (src[x.answeredBy] || 0) + 1;
  console.log(`${label} answeredBy: ${Object.entries(src).map(([k, n]) => `${k} ${n}`).join(', ')}`);
}
