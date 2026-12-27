const p=require('C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs/2026-10-11T18-43-32-b1-final/interview60.prompts.json');
const id=process.argv[2]||'RH03';
const e=p[id];console.log(e.model,e.at);console.log('=====SYSTEM TAIL');console.log(e.system.slice(-5500));console.log('=====USER');console.log(e.user.slice(-1500));
