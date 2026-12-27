const fs=require('fs'),path=require('path');const R=f=>JSON.parse(fs.readFileSync(path.join(__dirname,f)));
const c=R('codes.json'),k=R('key.json');
const rows=Object.entries(k).map(([key,m])=>({...m,...c[key]})).sort((a,b)=>(b.follower-a.follower)||a.id.localeCompare(b.id));
for(const r of rows)console.log(r.run,r.id,r.follower?'F':'-','V'+r.V,'earlier',r.earlier_parts,'q',+r.earlier_is_question,'cue',r.earlier_in_cues,'ans',r.earlier_in_answer,'prevAns',r.earlier_answered_before,'| now',r.now_parts,'cue',r.now_in_cues,'ans',r.now_in_answer,'needs',+r.now_needs_earlier);
const S=(f,name)=>{const x=rows.filter(f);const sum=k=>x.reduce((a,r)=>a+r[k],0);console.log(name,'n',x.length,'earlier parts',sum('earlier_parts'),'in cues',sum('earlier_in_cues'),'in answer',sum('earlier_in_answer'),'answered before',sum('earlier_answered_before'),'| now parts',sum('now_parts'),'in cues',sum('now_in_cues'),'in answer',sum('now_in_answer'),'| blocks missing a now-part',x.filter(r=>r.now_in_cues<r.now_parts).length)};
S(r=>r.follower&&r.V<2,'follower weak');S(r=>r.follower&&r.V===2,'follower good');S(r=>!r.follower,'other weak');
