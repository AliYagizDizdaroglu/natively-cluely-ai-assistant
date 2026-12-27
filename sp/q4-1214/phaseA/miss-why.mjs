// Why do half the pairs reuse 0 tokens? Per pair: system identical?, first differing char in system / in user, cue rule present (by length class). Numbers only.
import fs from 'fs';
const RUN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-llama/electron/test/golden/interview60.runs/2026-12-13T13-59-30-f3-drill';
const P = JSON.parse(fs.readFileSync(`${RUN}/interview60.prompts.json`, 'utf8'));
const ids = Object.keys(P).filter((k) => typeof P[k]?.system === 'string' && typeof P[k]?.user === 'string').slice(0, 13);
const diff = (a, b) => { let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++; return i; };
for (let i = 1; i < ids.length; i++) {
  const a = P[ids[i - 1]], b = P[ids[i]];
  const sd = diff(a.system, b.system);
  console.log(`${ids[i]} sysLen ${a.system.length}->${b.system.length} sysSame ${a.system === b.system} sysDiffAt ${sd} | userDiffAt ${a.system === b.system ? diff(a.user, b.user) : '-'} userLen ${b.user.length}`);
}
