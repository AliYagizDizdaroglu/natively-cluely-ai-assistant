// independent check: (a) the flight report's own method (debug-log slice between the timeline offsets); (b) three blocks re-read straight from the raw log line. ids and counts only.
import fs from 'node:fs';
import { extract, RUNS_1227 } from './export-1227.mjs';
const W='C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-n5/electron/test/golden/interview60.runs';
for (const run of Object.keys(RUNS_1227)) {
  const d=`${W}/${RUNS_1227[run]}`, tl=JSON.parse(fs.readFileSync(`${d}/interview60.timeline.json`)), raw=fs.readFileSync(`${d}/natively_debug.log`);
  const count=(t)=>{const c=[...t.matchAll(/\[Answer\] cues: (\[.*\])\r?$/gm)].map(m=>JSON.parse(m[1]).length); return `${c.filter(k=>k>0).length}+${c.filter(k=>k===0).length}`};
  console.log(run,'present+empty: byte slice',count(raw.subarray(tl.startDebug,tl.endDebug).toString('utf8')),'| char slice',count(raw.toString('utf8').slice(tl.startDebug,tl.endDebug)));
  const b=extract(run).blocks, lines=raw.toString('utf8').split('\n');
  const pick=[b.find(x=>!x.windowAgrees)??b[0], b.find(x=>!x.onScreen), b.find(x=>x.onScreen&&x.writer!=='3.5-lite')];
  for (const x of pick) { const m=/\[Answer\] cues: (.*)$/.exec(lines[x.logLine-1]); let j=x.logLine-1; while(j>=0 && !/\[Router\] dispatch turn=/.test(lines[j])) j--; const t=+/turn=(\d+)/.exec(lines[j])[1];
    console.log(`  ${x.pairKey}: turn ${x.turn} (nearest dispatch above ${t}); cue lines raw ${JSON.parse(m[1]).length} / block ${x.cues.length}; onScreen ${x.onScreen}; writer ${x.writer}`); }
}
