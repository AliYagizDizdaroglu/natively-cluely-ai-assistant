// While an utterance is in progress (last worded event was an interim): longest gap to Deepgram's next message of any kind. Numbers only.
import fs from 'fs';const D='C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-n5/electron/test/golden/interview60.runs/';let G=[],stops=0,nx=[];
for(const r of fs.readdirSync(D).filter(x=>/^2026/.test(x))){let last=null,open=false,ps=[];for(const l of fs.readFileSync(D+r+'/natively_debug.log','utf8').split('\n')){const m=/^(\S+Z) \[LOG\] \[DeepgramStreaming\] (.*)$/.exec(l);if(!m)continue;const t=Date.parse(m[1]);
 if(m[2].startsWith('finalize sent')){stops++;ps.push(t);}
 if(!m[2].startsWith('Transcript event'))continue;if(open)G.push([t-last,r.slice(11)]);for(const p of ps)nx.push(t-p);ps=[];last=t;open=m[2].includes('isFinal=false')&&!/text="(\(empty\))?"/.test(m[2]);}}
G.sort((a,b)=>b[0]-a[0]);nx.sort((a,b)=>b-a);console.log('gaps',G.length,'top',JSON.stringify(G.slice(0,8)),'p99',G[Math.floor(G.length*.01)][0],'| stops',stops,'answered',nx.length,'top ms',nx.slice(0,6).join());
