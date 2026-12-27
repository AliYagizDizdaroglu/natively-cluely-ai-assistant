// same sequence through the pushed and the new turn logic: a declined small-talk line, then an invented ear report. Synthetic text.
for (const v of ['b6578cea','16196522']) {
  const { createInterviewerTurn } = await import(`./${v}.mjs`);
  const run = (report) => { const T=1e6, m=createInterviewerTurn(undefined,undefined,{revive:true,seal:true,rescue:true}), out=[];
    let c=T; const drain=(until)=>{for(let g=0;g<200;g++){let d=m.tick(c);while(d.kind!=='idle'&&d.kind!=='hold'){out.push(`${((c-T)/1000).toFixed(1)}s ${d.kind}${d.reason?':'+d.reason:''}`);if(d.kind==='classify')m.detected('whisper',c+80,'not-a-question',d.turnId??d.turn??m.snapshot().id,d.finals);d=m.tick(c);}const n=m.nextTimerAt(c);if(n===null||n>until)break;c=Math.max(n,c+1);}c=until;};
    m.speech(true,T+100);m.final('Right.',T+1300);m.final('Let me just grab some water quickly.',T+3280);m.speech(false,T+3400);drain(T+6250);
    if(report){const q='How would you design a caching layer for model serving at scale?';m.liveClaim(q,T+6250);const o=m.detected('live',T+6250,undefined,undefined,undefined,undefined,q);if(o)out.push('6.3s report->'+o.outcome);}
    drain(T+20000);return out.join(' | ');};
  console.log(v,'\n  invented report:',run(true),'\n  no report      :',run(false));
}
