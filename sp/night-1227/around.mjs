// node around.mjs <run> <id> [before s] [after s]: log lines around an item, times relative to its true end; quoted text and anything after text-like fields masked
import fs from 'node:fs';const [d,id,b=1,a=30]=process.argv.slice(2);const T=JSON.parse(fs.readFileSync(d+'/interview60.timeline.json')).items,k=T.findIndex(x=>x.id===id),t=T[k],e=t.playedAt+t.clipSecs*1000;
console.log('neighbours',T.slice(k-1,k+3).map(x=>`${x.id} starts ${((x.playedAt-e)/1000).toFixed(1)} ends ${((x.playedAt+x.clipSecs*1000-e)/1000).toFixed(1)}`).join(' | '));let last='',n=0;
for(const l of fs.readFileSync(d+'/natively_debug.log','utf8').split('\n')){const m=/^(\S+Z) \[\w+\] (.*)/.exec(l);if(!m)continue;const s=(Date.parse(m[1])-e)/1000;if(s<-t.clipSecs-+b||s>+a)continue;
 if(!/Router|dispatch|Detector|Detection|speech|vad|VAD|turn|supersede|queue|hedge|Qwen|qwen|LLM|abort|drop|skip|ignored|final=true|is_final=true/i.test(m[2]))continue;
 let x=m[2].replace(/"[^"]*"?/g,'"…"').replace(/(text|preview|transcript|q|question|heard|tail)[=:]\s*'[^']*'?/gi,'$1=…').replace(/\b(text|preview|question|heard|said)[:=]\s*(?!")[A-Za-z].*/i,'$1=…').slice(0,190);
 const g=x.replace(/\d+/g,'N');if(g===last){n++;continue;}if(n)console.log('      x',n+1);n=0;last=g;console.log(s.toFixed(1).padStart(6),x);}
