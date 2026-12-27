// Counts/lengths/ids only — never prints prompt or question text.
import fs from 'fs';
const SP = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/followup-context/';
const ref = await import('file:///' + SP + 'earlierQuestions.ref.mjs');
const LABEL = 'EARLIER QUESTION (already asked and answered; context only, do not answer it again; answer only the question under INTERVIEWER JUST SAID):';
console.log('new label chars', LABEL.length, 'old label chars', ref.BLOCK_LABEL.length);
for (const f of ['parity-fixture.json', 's50l-parity-fixture.json']) {
  const j = JSON.parse(fs.readFileSync(SP + f, 'utf8'));
  const ids = Object.keys(j).filter(k => /^S\dQ\d+F?$/.test(k));
  let maxCur = 0, maxAns = 0, n = 0, fires = [];
  // simulate new selector: parent = newest answered entry not current; no grandparent; no age cap
  const out = [];
  for (const id of ids) {
    const e = j[id]; n++;
    maxCur = Math.max(maxCur, e.current.length);
    for (const a of e.answered) maxAns = Math.max(maxAns, (a.text ?? '').length);
    const g = ref.gate(e.current);
    if (!g.fires) continue;
    fires.push(id + ':' + g.cue);
    const norm = (t) => t.toLowerCase().replace(/\s+/g, ' ').trim();
    const isCur = (t) => { const a = norm(t), b = norm(e.current); return a.length >= 3 && b.length >= 3 && (a === b || a.includes(b) || b.includes(a)); };
    let parent = null;
    for (let i = e.answered.length - 1; i >= 0; i--) { const t = e.answered[i].text; if (t && !isCur(t)) { parent = { t, i, age: Math.round((e.now - e.answered[i].timestamp) / 1000), last: i === e.answered.length - 1 }; break; } }
    const inWin = parent && (e.windowLines ?? []).some(l => ref.sameAnchor(l, parent.t));
    const inPin = parent && norm(e.current).includes(norm(parent.t));
    out.push(`${id} cue=${g.cue} answered=${e.answered.length} parentIdx=${parent?.i} isNewest=${parent?.last} age=${parent?.age}s parentChars=${parent?.t.length} inWindow=${inWin} inPinned=${inPin} => ${parent && !inWin && !inPin ? 'BLOCK' : "''"} | design2 expectedBlock chars=${e.expectedBlock.length}`);
  }
  console.log(`\n${f}: ids=${n} maxCurrentChars=${maxCur} maxAnsweredChars=${maxAns} gateFires=${fires.length} [${fires.join(' ')}]`);
  for (const l of out) console.log('  ' + l);
}
