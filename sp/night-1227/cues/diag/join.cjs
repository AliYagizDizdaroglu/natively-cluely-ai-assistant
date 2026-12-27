const fs=require('fs');
const d='C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-n5/electron/test/golden/interview60.runs/';
const lab='C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/cue-grader-1227/';
const {createHash}=require('crypto');
const op=s=>createHash('sha256').update('cue-grader|'+s).digest('hex').slice(0,8);
const runs={o1:'2026-12-26T09-52-53-o1-v1',w1:'2026-12-26T08-56-49-w1-v2',h1:'2026-12-26T20-15-36-h1-v2'};
const W=s=>(s||'').match(/\S+/g)||[];
const norm=s=>W(s.toLowerCase().replace(/[^a-z0-9 ]+/g,' '));
const verdict={};
for(const n of [1,2,3]){const key=JSON.parse(fs.readFileSync(lab+'keyhold/key.mix-'+n+'.json')).items;
 const vs=['g1','g2'].map(g=>JSON.parse(fs.readFileSync(lab+'verdicts/v-'+op(`mix-${n}.${g}`)+'.json')));
 for(const [k,m] of Object.entries(key)){ if(m.origin!=='real')continue; const V=Math.min(...vs.map(v=>v[k].V)); verdict[m.run+':'+m.id+':'+m.turn]={V, m}}}
const out=[];
for(const [run,dir] of Object.entries(runs)){
 const R=d+dir+'/';
 const pairs=JSON.parse(fs.readFileSync(R+'interview60.judge.pairs.json')).items;
 const log=fs.readFileSync(R+'natively_debug.log','utf8').split('\n');
 const prompts=fs.readFileSync(R+'verbal-prompts.log','utf8').split('\n').filter(Boolean).map(JSON.parse);
 const tl=JSON.parse(fs.readFileSync(R+'interview60.timeline.json'));
 const turns={}; let t=null;
 for(const l of log){let m; if((m=/\[Router\] dispatch turn=(\d+) at=(\d+)/.exec(l))){t=+m[1];turns[t]={at:+m[2]}}
  else if(t&&(m=/\[Answer\] cue rule: (\w+) words=(\d+)/.exec(l))){turns[t].rule=m[1];turns[t].words=+m[2]}
  else if(t&&(m=/\[Answer\] full: (.*)$/.exec(l))){turns[t].full=JSON.parse(m[1])}
  else if((m=/\[Router\] turn=(\d+) route=(\S+) .*shown=(pipeline|live)/.exec(l))&&turns[+m[1]]){turns[+m[1]].shown=m[3];turns[+m[1]].route=m[2]}}
 
 for(const [k,v] of Object.entries(verdict)){const [r,id,turn]=k.split(':'); if(r!==run)continue; const tn=+turn, x=turns[tn];
  const it=tl.items.find(i=>i.id===id);
  const p=pairs.find(p=>p.id===id&&x&&p.answer===x.full);
  const prev=turns[tn-1];
  const earlierSame = pairs.filter(q=>q.id===id && p && q.key!==p.key);
  const first=earlierSame[0];
  const pr=prompts.find(j=>j.turn===tn&&Date.parse(j.at)>=x.at-1000&&Date.parse(j.at)<x.at+40000);
  let lines=[]; if(pr){const u=pr.user; lines=[...u.matchAll(/^\[(INTERVIEWER|ASSISTANT)[^\]]*\]:\s*(.*)$/gm)].map(m=>[m[1][0],m[2]])}
  const last=[...lines].reverse().find(l=>l[0]==='I');
  const info={run,id,turn:tn,V:v.V,shownCue:v.m.onScreen,writer:v.m.writer,pairKey:p?.key,qW:W(it.q).length,heardW:p?W(p.heard).length:null,ruleW:x?.words,
   firstHalfTurn:!!first, firstHeardW:first?W(first.heard).length:0, firstRule:first?turns[tn-1]?.rule:'-', firstShown:first?turns[tn-1]?.shown:'-',
   captured:!!pr, pinW:last?W(last[1]).length:null, tail:lines.slice(-4).map(l=>l[0]).join(''), earlierBlock:pr?/EARLIER QUESTION/.test(pr.user):null, prevResp:pr?/PREVIOUS RESPONSES/.test(pr.user):null,
   gapS: first&&prev?((x.at-prev.at)/1000).toFixed(1):'-'};
  out.push(info)}
}
fs.writeFileSync(process.argv[2],JSON.stringify(out));
const two=out.filter(o=>o.firstHalfTurn), one=out.filter(o=>!o.firstHalfTurn);
console.log('all',out.length,'weakV',out.filter(o=>o.V<2).length);
console.log('follower blocks',two.length,'weak',two.filter(o=>o.V<2).length,'| non-follower',one.length,'weak',one.filter(o=>o.V<2).length);
const f=o=>`${o.run} ${o.id} t${o.turn} V${o.V} ${o.writer} scr=${o.shownCue?1:0} q=${o.qW} heard=${o.heardW} rule=${o.ruleW} first=${o.firstHalfTurn?o.firstHeardW:'-'} firstRule=${o.firstRule} firstShown=${o.firstShown} gap=${o.gapS} cap=${o.captured?1:0} pin=${o.pinW} tail=${o.tail} EQ=${o.earlierBlock?1:0}`;
for(const o of out.filter(o=>o.V<2||o.firstHalfTurn).sort((a,b)=>a.id.localeCompare(b.id))) console.log(f(o));
console.log('--- captured pins');
for(const o of out.filter(o=>o.V<2||o.firstHalfTurn)) console.log(o.run,o.id,'cap',o.captured?1:0,'pin',o.pinW,'heard',o.heardW,'tail',o.tail,'EQ',o.earlierBlock?1:0,'prevResp',o.prevResp?1:0);
let trims={};for(const [run,dir] of Object.entries(runs)){const log=fs.readFileSync(d+dir+'/natively_debug.log','utf8').split('\n');let t=null;for(const l of log){let m;if((m=/\[Router\] dispatch turn=(\d+)/.exec(l)))t=+m[1];if((m=/\[Answer\] cues trimmed: (.*)$/.exec(l))){const j=JSON.parse(m[1]);const o=out.find(o=>o.run===run&&o.turn===t);if(o)console.log('trim',run,o.id,'V'+o.V,'rawLines',j.rawLines,'dropped',j.dropped.length,'cut',j.cut.length,'cleaned',j.cleaned.length)}}}
console.log('trim done');
console.log('--- dispatch kinds');
for(const [run,dir] of Object.entries(runs)){const log=fs.readFileSync(d+dir+'/natively_debug.log','utf8').split('\n');let kinds=[],t=null,cur=[];const byTurn={};
for(const l of log){let m;
 if((m=/\[Main\] dispatch: (\w+) source=(\w+)/.exec(l))) cur.push(m[1]+':'+m[2]);
 else if(/\[Main\] turn: close reason=(\S+)/.test(l)) cur.push('close:'+/reason=(\S+)/.exec(l)[1]);
 else if((m=/\[Main\] turn: turn=(\d+)/.exec(l))) cur.push('t='+m[1]);
 else if((m=/\[Router\] dispatch turn=(\d+)/.exec(l))){byTurn[+m[1]]=cur;cur=[]}}
 for(const o of out.filter(o=>o.run===run&&o.firstHalfTurn)) console.log(run,o.id,'turn',o.turn,'events:',(byTurn[o.turn]||[]).join(' '),'| answeredAsSupersede',(byTurn[o.turn]||[]).some(s=>s.startsWith('supersede')));}
console.log('--- turns in item window');
const n2=s=>(s||'').toLowerCase().replace(/[^a-z0-9 ]+/g,' ').split(/\s+/).filter(Boolean);
const agg={};
for(const [run,dir] of Object.entries(runs)){const R=d+dir+'/';const log=fs.readFileSync(R+'natively_debug.log','utf8').split('\n');const tl=JSON.parse(fs.readFileSync(R+'interview60.timeline.json'));
 const its=[...tl.items].sort((a,b)=>a.playedAt-b.playedAt);const ds=[];let t=null;
 for(const l of log){let m;if((m=/\[Router\] dispatch turn=(\d+) at=(\d+)/.exec(l))){t=+m[1];ds.push({t,at:+m[2]})}else if((m=/\[Answer\] cue rule: (\w+) words=(\d+)/.exec(l))){const x=ds.at(-1);if(x&&x.t===t&&!x.rule){x.rule=m[1];x.words=+m[2]}}}
 for(const o of out.filter(o=>o.run===run)){const i=its.findIndex(x=>x.id===o.id);const a=its[i].playedAt,b=its[i+1]?.playedAt??a+60000;const before=ds.filter(x=>x.at>=a&&x.at<b&&x.t<o.turn);
  o.split=before.length>0;const k=(o.split?'split':'whole')+(o.V<2?' weak':' good');agg[k]=(agg[k]||0)+1;
  if(o.V<2)console.log(run,o.id,'t'+o.turn,'split',o.split?1:0,'before',before.map(x=>x.words+':'+x.rule).join(','),'q',o.qW,'heard',o.heardW,'onScreen',o.shownCue?1:0)}}
console.log(agg);
fs.writeFileSync(process.argv[2],JSON.stringify(out));
console.log('--- prompt structure, split weak');
let c={cap:0,earlierInterviewerThenAssistant:0,pinIsSecondOnly:0,leftover:0,n:0,uncap:[]};
for(const [run,dir] of Object.entries(runs)){const R=d+dir+'/';const prompts=fs.readFileSync(R+'verbal-prompts.log','utf8').split('\n').filter(Boolean).map(JSON.parse);
 const log=fs.readFileSync(R+'natively_debug.log','utf8').split('\n');const at={},full={};let t=null;for(const l of log){let m;if((m=/\[Router\] dispatch turn=(\d+) at=(\d+)/.exec(l))){t=+m[1];at[t]=+m[2]}else if((m=/\[Answer\] full: (.*)$/.exec(l))&&t)full[t]=JSON.parse(m[1])}
 for(const o of out.filter(o=>o.run===run&&o.split&&o.V<2)){c.n++;if(/^\s*(\d\s*\||__CUES__)/.test(full[o.turn]||''))c.leftover++;
  const pr=prompts.find(j=>j.turn===o.turn&&Date.parse(j.at)>=at[o.turn]-1000&&Date.parse(j.at)<at[o.turn]+40000);
  if(!pr){c.uncap.push(run+':'+o.id);continue}c.cap++;
  const L=[...pr.user.matchAll(/^\[(INTERVIEWER|ASSISTANT)[^\]]*\]:\s*(.*)$/gm)].map(m=>[m[1][0],m[2]]);
  if(L.slice(-3).map(x=>x[0]).join('')==='IAI')c.earlierInterviewerThenAssistant++;
  const last=L.at(-1)?.[1]||'';if(n2(last).length===o.heardW)c.pinIsSecondOnly++;}}
console.log(c);
