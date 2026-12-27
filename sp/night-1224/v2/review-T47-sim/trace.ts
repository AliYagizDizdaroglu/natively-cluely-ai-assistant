import { world, run } from './sim';
const base={earWrong:0,earMiss:0,groqDead:0,late:0,cuts:false,noise:false,candidate:0};
const [,,o,seed,v,from,to]=process.argv; const w=world(+seed,{...base,...JSON.parse(o)});
run(w,(+v) as any,(s)=>{const t=+s.split(' ')[0]; if(t>=+(from??0)&&t<=+(to??1e9)) console.log(s);});
