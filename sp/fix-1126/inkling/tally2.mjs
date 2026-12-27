// fix-1126: acceptable/weak/wrong per arm on the SAME question ids (the 42 Inkling ids), with the app's verdictOf. Counts and ids only.
import fs from 'fs';
import { verdictOf } from 'file:///C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.judge.mjs';
const OLD = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/fix-1125/grade-flight-0625/verdicts';
const NEW = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/fix-1126/inkling/grade/verdicts';
const arms = [['captured-high (3.5-lite HIGH, same prompts)', `${OLD}/verdicts.captured-high.json`], ['qwen-cleaned (11-25)', `${OLD}/verdicts.qwen-cleaned.json`],
  ['inkling-cleaned 11-25 (qwen sampling, no think)', `${OLD}/verdicts.inkling-cleaned.json`], ['inapp.g1 (app)', `${OLD}/verdicts.inapp.g1.json`], ['inapp.g2 (app)', `${OLD}/verdicts.inapp.g2.json`],
  ...fs.readdirSync(NEW).filter((f) => f.startsWith('verdicts.ink2-')).map((f) => [f.slice(9, -5), `${NEW}/${f}`])];
const ids = Object.keys(JSON.parse(fs.readFileSync(`${OLD}/verdicts.inkling-cleaned.json`, 'utf8')));
for (const [label, f] of arms) {
    if (!fs.existsSync(f)) { console.log(label.padEnd(48), 'missing'); continue; }
    const v = JSON.parse(fs.readFileSync(f, 'utf8')); const c = { acceptable: 0, weak: 0, wrong: 0 }, bad = []; let n = 0;
    for (const id of ids) { if (!v[id]) continue; n++; const k = verdictOf(v[id]); c[k]++; if (k !== 'acceptable') bad.push(`${id}:${k}`); }
    console.log(`${label.padEnd(48)} n ${n}  ${c.acceptable}/${c.weak}/${c.wrong}  not acceptable: ${bad.join(' ') || 'none'}`);
}
