const fs=require('fs');
const all=require('./all-rows.json');
const picks=[['short','RE10'],['short','RH13'],['single-part','RE18'],['single-part','RE11'],['many-part','RH05'],['many-part','RH12']];
let md='# Answer-first spike: control / treatment pairs for review\n\nLab-only file, never committed. Control = captured b1-final prompt as-is (3.5-lite HIGH). T1 = + the answer-first paragraph. T2 = T1 + a "every part still answered" sentence. 2 reps each (rep 1 / rep 2); spoken text only (cue block stripped).\n';
for(const [kind,id] of picks){
  const q=all.C.find(r=>r.id===id).q;
  md+=`\n---\n\n## ${id} (${kind})\n\n**Question:** ${q}\n`;
  for(const a of Object.keys(all)) for(const r of all[a].filter(r=>r.id===id)) md+=`\n**${a} rep ${r.rep}** (${r.words} words):\n> ${r.spoken.replace(/\n+/g,' ')}\n`;
}
fs.writeFileSync('pairs-for-review.md',md);console.log(md.length);
