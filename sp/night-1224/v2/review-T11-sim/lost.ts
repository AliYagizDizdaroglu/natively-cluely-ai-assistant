import { createSpotter } from './src/electron/services/spotter';
for(const first of ['call after the dispatch','no call']){let now=0,cur:any=null,disp=false;const marks:string[]=[],logs:string[]=[];
const s=createSpotter({now:()=>now,setTimer:()=>0,clearTimer(){},markSpotted:(id:number)=>id!==cur?'gone':disp?'dispatched':'marked',onMarked:(t:number)=>marks.push('turn '+t),askGroq:()=>new Promise(()=>{}),noEasyAnswer(){},reopen(){},assumeStop(){},resume(){},log:(l:string)=>logs.push(l)} as any);
const t=(x:number)=>{now=x;};
s.session({gen:1,at:0,why:'up'});t(1000);cur=1;s.voice(true,1000);s.turnIs(null,1,1000);t(2000);s.words(2000);t(3250);s.voice(false,3000);t(3500);s.final(1,'a b c d',3500);t(4200);disp=true;s.dispatched(1,4200);s.answered(1,4200);
if(first!=='no call'){t(4300);s.spot({gen:1,id:'a',kind:'question',at:4300});}
t(7000);s.voice(true,7000);for(let k=7600;k<10000;k+=400){t(k);s.words(k);}t(11300);s.spot({gen:1,id:'b',kind:'question',at:11300});
t(11550);cur=2;disp=false;s.turnIs(1,2,11550);s.final(2,'e f g h',11550);console.log('first question:',first,'| second marked:',marks.join()||'NO','|',logs.filter(l=>l.includes('id=1:b')).join(' ; '));}
