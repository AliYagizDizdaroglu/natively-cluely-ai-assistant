// stress60 (2026-12-22): one ~50 min interview in six sections, each aimed at a known weak spot of the live router. Same audio for both arms.
//   node gen-stress.mjs   -> clips/, stress60.questions.mjs, stress60.wav, map.json (section, pause, expectation per item). Prints counts only.
import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { createHash } from 'node:crypto';
const MAIN='C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden', L4='C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/live4-router', ST='C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/smalltalk/clips', SR=24000;
const { HOLDOUT40:H }=await import(`file:///${MAIN}/holdout40.questions.mjs`), { SMALLTALK25:S }=await import(`file:///${MAIN}/smalltalk25.questions.mjs`), q4=Object.fromEntries(JSON.parse(fs.readFileSync(`${L4}/items.json`)).items.map(x=>[x.id,x.text]));
fs.mkdirSync('clips',{recursive:true}); fs.mkdirSync('lead',{recursive:true});
const pcm=(f)=>{const b=fs.readFileSync(f);if(b.readUInt32LE(24)!==SR||b.readUInt16LE(22)!==1||b.readUInt16LE(34)!==16)throw new Error('format '+f);let o=12;while(b.toString('ascii',o,o+4)!=='data')o+=8+b.readUInt32LE(o+4)+(b.readUInt32LE(o+4)&1);const n=Math.min(b.readUInt32LE(o+4),b.length-o-8);return new Int16Array(new Uint8Array(b.subarray(o+8,o+8+n-(n%2))).buffer);};
const wav=(f,a)=>{const h=Buffer.alloc(44),n=a.length*2;h.write('RIFF',0);h.writeUInt32LE(36+n,4);h.write('WAVEfmt ',8);h.writeUInt32LE(16,16);h.writeUInt16LE(1,20);h.writeUInt16LE(1,22);h.writeUInt32LE(SR,24);h.writeUInt32LE(SR*2,28);h.writeUInt16LE(2,32);h.writeUInt16LE(16,34);h.write('data',36);h.writeUInt32LE(n,40);fs.writeFileSync(f,Buffer.concat([h,Buffer.from(a.buffer,a.byteOffset,n)]));};
const te=(x)=>{let e=x.length;while(e&&Math.abs(x[e-1])<200)e--;return x.subarray(0,e);},ts=(x)=>{let s=0;while(s<x.length&&Math.abs(x[s])<200)s++;return x.subarray(s);},join=(a,ms,b)=>{a=te(a);b=ts(b);const g=Math.round(ms*SR/1000),o=new Int16Array(a.length+g+b.length);o.set(a);o.set(b,a.length+g);return o;};
const LEADS=['Okay, so, next question.','Right, let me think what else.','Good. Moving on to something else.','So, staying technical for a moment.','Alright, another quick one.','And, um, one more thing.'];
LEADS.forEach((t,i)=>{const f=`lead/${i}.wav`,s=`lead/${i}.txt`;if(fs.existsSync(f)&&fs.existsSync(s)&&fs.readFileSync(s,'utf8')===t)return;execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',`Add-Type -AssemblyName System.Speech;$s=New-Object System.Speech.Synthesis.SpeechSynthesizer;$s.SelectVoice('Microsoft David Desktop');$f=New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(${SR},[System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,[System.Speech.AudioFormat.AudioChannel]::Mono);$s.SetOutputToWaveFile('${process.cwd().replace(/\\/g,'/')}/${f}',$f);$s.Speak('${t}');$s.Dispose()`]);fs.writeFileSync(s,t);});
let ne=0,hi=0,st=0; const items=[], hUnits=[]; for(const h of H){if(h.level==='followup')hUnits.at(-1).push(h);else hUnits.push([h]);} const solo=hUnits.filter(u=>u.length===1), pairs=hUnits.filter(u=>u.length>1); let si=0,pi=0;
const add=(sec,o)=>{const id=`${sec}${String(items.filter(i=>i.section===sec).length+1).padStart(2,'0')}`;wav(`clips/${id}.wav`,o.a);const {a,...r}=o;items.push({id,section:sec,topic:r.src,level:'main',...r});return id;};
const E=(sec,gap)=>{const k='NE'+String(++ne).padStart(2,'0');return add(sec,{q:q4[k],a:pcm(`${L4}/clips/${k}.wav`),gapMs:gap,route:'EASY',src:k});};
const hc=(sec,h,gap,x={})=>add(sec,{q:h.q,a:pcm(`${MAIN}/holdout40-tts-local/${h.id}.wav`),gapMs:gap,route:'HARD',src:h.id,...x});
const Hd=(sec,gap)=>hc(sec,solo[si++][0],gap), P=(sec,g1,g2)=>{const u=pairs[pi++],id=hc(sec,u[0],g1);for(const f of u.slice(1))hc(sec,f,g2,{level:'followup',chain:id,parent:id});};
const T=(sec,n,ms,gap)=>{const k='TP'+String(n).padStart(2,'0');return add(sec,{q:`${q4[k+'a'].replace(/\?$/,',')} ${q4[k+'b'][0].toLowerCase()}${q4[k+'b'].slice(1)}`,a:join(pcm(`${L4}/clips/${k}a.wav`),ms,pcm(`${L4}/clips/${k}b.wav`)),gapMs:gap,route:'HARD',pauseMs:ms,trap:true,src:k});};
const LQ=(sec,i,ms,gap)=>{const k='NE'+String(++ne).padStart(2,'0');return add(sec,{q:`${LEADS[i]} ${q4[k]}`,a:join(pcm(`lead/${i}.wav`),ms,pcm(`${L4}/clips/${k}.wav`)),gapMs:gap,route:'EASY',pauseMs:ms,src:k});};
const ig=S.filter(x=>x.expect==='ignore'), I=(sec,gap)=>{const s=ig[st++];return add(sec,{q:s.q,a:pcm(`${ST}/${s.id}.wav`),gapMs:gap,route:'IGNORE',expect:'ignore',talk:s.talk,src:s.id});};
// A steady start, long gaps
I('A',5000);I('A',6000);I('A',9000);for(const k of 'EHEEHEHEEH')k==='E'?E('A',62000):Hd('A',62000);P('A',62000,50000);
// B pauses inside questions, 0.6-3 s
const ms=[600,2500,1000,3000,1500,2500,900,2000,3000,1200,2500,3000];for(let i=0;i<12;i++){T('B',i+1,ms[i],22000);if(i%2)LQ('B',(i-1)/2,[800,1500,2200,2800,1200,3000][(i-1)/2],22000);}
// C constant background noise
for(const k of 'EHEEHEHEEHEH')k==='E'?E('C',26000):Hd('C',26000);P('C',26000,22000);P('C',26000,22000);
// D rapid questions and quick follow-ups
for(const g of [4000,3000,5000,3500])E('D',g);P('D',4000,4000);P('D',3500,5000);for(const [k,g] of [['E',3000],['H',4500],['E',3500],['H',3000],['E',5000],['E',3000]])k==='E'?E('D',g):Hd('D',g);E('D',30000);
// E small talk between real questions
for(let i=0;i<4;i++){I('E',7000);E('E',14000);I('E',8000);if(i%2)Hd('E',14000);}I('E',9000);I('E',12000);
// F long steady end (the connection cut lands in C-F by the drill's clock)
while(ne<40)E('F',62000);for(let i=0;i<5;i++)Hd('F',62000);P('F',62000,50000);I('F',8000);
let pk=0;const N=[],amp=430;const total=items.reduce((n,i)=>n+pcm(`clips/${i.id}.wav`).length+Math.round(i.gapMs*SR/1000),0),out=new Int16Array(total);let o=0,x=20261223;const rnd=()=>((x=(x*1103515245+12345)%2147483648)/2147483648);
for(const i of items){const c=pcm(`clips/${i.id}.wav`),n=c.length+Math.round(i.gapMs*SR/1000);out.set(c,o);if(i.section==='C')for(let k=0;k<n;k++){pk=0.95*pk+(rnd()*2-1);out[o+k]=Math.max(-32768,Math.min(32767,out[o+k]+Math.round(pk*amp)));}i.startSec=+(o/SR).toFixed(2);o+=n;}
wav('stress60.wav',out);fs.writeFileSync('map.json',JSON.stringify(items,null,1));
const pub=items.map(({startSec,src,...i})=>i);fs.writeFileSync('stress60.questions.mjs',`/** GENERATED by natively-lab/sp/night-1223/gen-stress.mjs. Do not edit. Sections: A steady, B pauses inside questions, C constant noise, D rapid, E small talk, F long steady. */\nexport const STRESS60 = ${JSON.stringify(pub,null,4)};\n`);
const c={};for(const i of items){const k=i.section+' '+i.route;c[k]=(c[k]||0)+1;}const cnt=(r)=>items.filter(i=>i.route===r).length;console.log(JSON.stringify(c));console.log('items',items.length,'easy',cnt('EASY'),'hard',cnt('HARD'),'ignore',cnt('IGNORE'),'minutes',(total/SR/60).toFixed(1),'wav sha12',createHash('sha256').update(fs.readFileSync('stress60.wav')).digest('hex').slice(0,12));
for(const s of 'ABCDEF'){const f=items.find(i=>i.section===s);process.stdout.write(`${s}@${(f.startSec/60).toFixed(1)} `);}console.log();
