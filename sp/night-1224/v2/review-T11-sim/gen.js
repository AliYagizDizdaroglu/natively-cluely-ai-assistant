const fs=require('fs');const A=process.argv[2];
let s=fs.readFileSync(A+'/sim.after.ts','utf8'),m=fs.readFileSync(A+'/main.after.ts','utf8');
s=s.replace(/'C:[^']*services\//g,"'./src/electron/services/");
s=s.replace("late:number;","late:number; lo?:number; hi?:number;");
const a="earDelay: r()<o.late? 1820+r()*1500 : 990+r()*830"; if(!s.includes(a))throw 1;
s=s.replace(a,"earDelay: o.lo!==undefined ? o.lo+r()*(o.hi!-o.lo) : (r()<o.late? 1820+r()*1500 : 990+r()*830)");
m=m.replace("'./sim.after'","'./sim'");
const i=m.indexOf('const scen'), j=m.indexOf('];',i)+2;
m=m.slice(0,i)+`const scen:[string,Partial<Opt>,number][]=[['noise m',{noise:true,earMiss:.1,lo:700,hi:2007},3000],['noise,groq dead m',{noise:true,earMiss:.1,groqDead:1,lo:700,hi:2007},3000],['late m',{noise:true,lo:700,hi:2007},3000],['everything m',{earWrong:.05,earMiss:.1,groqDead:.3,cuts:true,noise:true,candidate:.3,lo:700,hi:2007},4000],['noise orig',{noise:true,earMiss:.1},1500],['late orig',{late:.3,noise:true},1500],['everything orig',{earWrong:.05,earMiss:.1,groqDead:.3,late:.1,cuts:true,noise:true,candidate:.3},4000]];`+m.slice(j);
for(const d of process.argv.slice(3)){fs.writeFileSync(d+'/sim.ts',s);fs.writeFileSync(d+'/main.ts',m);}
