import fs from 'fs';
const L=JSON.parse(fs.readFileSync('LABELS.json','utf8')), K=JSON.parse(fs.readFileSync('KEY.json','utf8'));
const ids=Object.keys(L); let easy=0,easyLive=0,hardLive=0,missing=0; const byRoute={};
for(const id of ids){const k=K[id]; if(!k){missing++;continue}
 if(L[id].label==='EASY'){easy++; if(k.already_shown_live)easyLive++; byRoute[k.route]=(byRoute[k.route]||0)+1;} else if(k.already_shown_live)hardLive++;}
console.log({labelled:ids.length,keyed:Object.keys(K).length,missing,easy,easyLive,hardLive,gainable:easy-easyLive,easyByTodayRoute:byRoute});
