const fs=require('fs'),path=require('path');
const R='C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs';
const runs=fs.readdirSync(R).filter(d=>/^2026-11-(17|19|2\d)T.*b1-final$/.test(d));
const q=(a,p)=>{if(!a.length)return null;const s=[...a].sort((x,y)=>x-y);return s[Math.min(s.length-1,Math.ceil(p*s.length)-1)]};
const st=a=>({n:a.length,p50:q(a,.5),p90:q(a,.9),max:a.length?Math.max(...a):null});
const out=[],all={t:[],tot:[]},allNC={t:[]};
for(const d of runs){
 const recs=fs.readFileSync(path.join(R,d,'qwen-shadow.jsonl'),'utf8').split('\n').filter(Boolean).map(l=>JSON.parse(l));
 const skipped=recs.filter(r=>r.skipped), calls=recs.filter(r=>!r.skipped);
 const fails=calls.filter(r=>r.error), ok=calls.filter(r=>!r.error&&r.ttftMs!=null);
 const errs={};fails.forEach(r=>{const k=String(r.error).replace(/\d+/g,'N').slice(0,40);errs[k]=(errs[k]||0)+1});
 const noTok=calls.filter(r=>!r.error&&r.ttftMs==null).length;
 const nonStop=ok.filter(r=>r.doneReason!=='stop').length;
 ok.sort((a,b)=>Date.parse(a.startedAt)-Date.parse(b.startedAt));
 const t0=Date.parse(ok[0].startedAt),tN=Date.parse(ok.at(-1).startedAt);
 const first=ok.filter(r=>Date.parse(r.startedAt)-t0<15*60e3).map(r=>r.ttftMs);
 const last=ok.filter(r=>tN-Date.parse(r.startedAt)<15*60e3).map(r=>r.ttftMs);
 const noCold=ok.slice(1);
 const lg=fs.readFileSync(path.join(R,d,'natively_debug.log'),'utf8').split('\n');
 const g=[];for(const l of lg){const m=l.match(/verbal hedge: won by (\S+) at (\d+)ms/);if(m)g.push(+m[2])}
 const logOk=lg.filter(l=>/qwen shadow: ttft=/.test(l)).length,logFail=lg.filter(l=>/qwen shadow: failed/.test(l)).length,logSk=lg.filter(l=>/qwen shadow: skipped/.test(l)).length;
 out.push({d,total:recs.length,calls:calls.length,ok:ok.length,fails:fails.length,errs,noTok,skipped:skipped.length,nonStop,
  first_ttft:ok[0].ttftMs,ttft:st(ok.map(r=>r.ttftMs)),ttftNoCold:st(noCold.map(r=>r.ttftMs)),total_:st(ok.map(r=>r.totalMs)),totalNoCold:st(noCold.map(r=>r.totalMs)),
  promptMs:st(ok.map(r=>r.promptMs)),evalTok:st(ok.map(r=>r.evalTokens)),spanMin:Math.round((tN-t0)/6e4),
  f15:st(first),l15:st(last),gemini:st(g),logOk,logFail,logSk});
 all.t.push(...ok.map(r=>r.ttftMs));all.tot.push(...ok.map(r=>r.totalMs));allNC.t.push(...noCold.map(r=>r.ttftMs));
}
console.log(JSON.stringify(out));
console.log('ALL ttft',JSON.stringify(st(all.t)),'total',JSON.stringify(st(all.tot)),'ttft excl first call',JSON.stringify(st(allNC.t)));
fs.writeFileSync(__dirname+'/qwen-speed.json',JSON.stringify({out,all:st(all.t),allTot:st(all.tot),allNC:st(allNC.t)},null,1));
