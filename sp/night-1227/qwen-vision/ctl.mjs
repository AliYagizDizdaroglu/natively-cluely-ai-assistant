// control for the temperature-0 comparison: does ONE setting repeat itself? two fresh servers per setting, 6 prompts
import * as L from './lib.mjs';
import { P, TEXT } from './common-call.mjs';
const zero = async (i) => (await L.chat({ ...L.cueRuleToUser(TEXT[i].system, TEXT[i].user, P.CUE_RULE), sampling: { ...L.APP_SAMPLING, temperature: 0, top_k: 1, seed: 7, presence_penalty: 0, cache_prompt: false } })).text;
const runs = {};
for (const [name, cfg] of [['now1', { mmproj: false }], ['now2', { mmproj: false }], ['best1', { ctx: '8192', extra: ['-ub', '512'] }], ['proj1', {}]]) {
  await L.startServer({ ...cfg, tag: `ctl-${name}` }); runs[name] = []; for (let i = 0; i < 6; i++) runs[name].push(await zero(i));
}
const same = (a, b) => runs[a].filter((t, i) => t === runs[b][i]).length;
const prefix = (a, b) => runs[a].map((t, i) => { let k = 0; while (k < t.length && t[k] === runs[b][i][k]) k++; return k; });
for (const [a, b] of [['now1', 'now2'], ['now1', 'best1'], ['now1', 'proj1']]) console.log(a, 'vs', b, 'identical', same(a, b), '/ 6 ; common prefix chars', prefix(a, b).join(' '));
await L.stopServer(); process.exit(0);
