// node gen-g1.mjs <label> <sha>: Version 1 flight launcher from launch-n24c.cmd: Groq ON (detector default), router model default, archive on, no drill
import fs from 'node:fs';const [k,sha]=process.argv.slice(2);if(!/^[0-9a-f]{40}$/.test(sha??''))throw new Error('sha');const D=import.meta.dirname+'/../../live4-router/launch/';
let t=fs.readFileSync(D+'launch-n24c.cmd','latin1');const rep=(a,b,n)=>{const c=t.split(a).length-1;if(n?c!==n:!c)throw new Error(`${c}x ${a}`);t=t.split(a).join(b);};
rep('6bf1453188ca941e43128319cdb2198a2ca557f7',sha,1);rep('auto n24c-all','auto '+k+'-v1',1);
rep('set NATIVELY_FAULT_DRILL=router-drop@3000','set NATIVELY_ARCHIVE=1',1);
rep('set NATIVELY_LIVE_ROUTER_MODEL=gemini-4-live\r\n','',1);rep('set NATIVELY_QUESTION_DETECTION_MODEL=none\r\n','',1);rep('n24c',k);
fs.writeFileSync(D+`launch-${k}.cmd`,t,'latin1');fs.writeFileSync(D+`register-${k}.ps1`,fs.readFileSync(D+'register-n24c.ps1','utf8').split('n24c').join(k));
fs.writeFileSync(D+`guards-${k}.mjs`,fs.readFileSync(D+'guards-n24c.mjs','utf8').split('n24c').join(k).split('6bf14531').join(sha.slice(0,8)));console.log('ok');
