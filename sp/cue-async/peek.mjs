import fs from 'node:fs';
const CA = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/cue-async';
for (const t of ['caC1', 'caN1']) {
  const s = JSON.parse(fs.readFileSync(`${CA}/runs/${t}.json`, 'utf8'));
  const e = s.RE01; console.log(t, Object.keys(e).join(','), 'cues', JSON.stringify(e.cues).length, 'ttft', e.ttft, 'total', e.total, 'thoughts', e.thoughts, 'words', e.words, 'rawlen', e.raw?.length);
  console.log(JSON.stringify(e.raw).slice(0, 220)); console.log(JSON.stringify(e.cues).slice(0, 200));
}
