// fix-1130: tally the Inkling llama.cpp arms with the flight tally's verdict rule (copied verbatim from grade-flight/tally.mjs).
import fs from 'fs';
import { verdictOf } from 'file:///C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.judge.mjs';
for (const a of ['cap64', 'cap32']) {
  const v = JSON.parse(fs.readFileSync(new URL(`./grade/verdicts/verdicts.ink2-${a}-iq3-b12854-cleaned.json`, import.meta.url), 'utf8'));
  const c = { acceptable: 0, weak: 0, wrong: 0 }, bad = [];
  for (const [id, s] of Object.entries(v)) { const k = verdictOf(s); c[k]++; if (k !== 'acceptable') bad.push(`${id}:${k}`); }
  console.log(`Inkling llama.cpp ${a}: n ${Object.keys(v).length}  ${c.acceptable}/${c.weak}/${c.wrong}  not acceptable: ${bad.join(' ')}`);
}
