// node gen-rec.mjs <name> <sha>: launcher for rec-run.mjs from launch-n24c.cmd (same guards, gate and environment) + NATIVELY_ARCHIVE=1
import fs from 'node:fs';const [k,sha,S='rec-run',...sets]=process.argv.slice(2);if(!/^[0-9a-f]{40}$/.test(sha??''))throw new Error('sha');const D='../../live4-router/launch/';
let t=fs.readFileSync(D+'launch-n24c.cmd','latin1');const rep=(a,b,n)=>{const c=t.split(a).length-1;if(n?c!==n:!c)throw new Error(`${c}x ${a}`);t=t.split(a).join(b);};
rep('6bf1453188ca941e43128319cdb2198a2ca557f7',sha,1);
rep('electron\\test\\golden\\interview60.run.mjs auto n24c-all','"%~dp0..\\..\\night-1224\\rec\\'+S+'.mjs" "%~dp0..\\..\\night-1224\\rec\\out" '+k,1);
rep('set NATIVELY_FAULT_DRILL=router-drop@3000','set NATIVELY_ARCHIVE=1',1);rep('n24c',k);
// extra NAME=VALUE arguments become 'set' lines after every other set, so they win (empty VALUE unsets)
if(sets.some(s=>!/^[A-Z0-9_]+=[A-Za-z0-9@,.-]*$/.test(s)))throw new Error('set');if(sets.length)rep('rem NATIVELY_QWEN_FALLBACK unset',sets.map(s=>'set '+s+'\r\n').join('')+'rem NATIVELY_QWEN_FALLBACK unset',1);
fs.writeFileSync(D+`launch-${k}.cmd`,t,'latin1');fs.writeFileSync(D+`register-${k}.ps1`,fs.readFileSync(D+'register-n24c.ps1','utf8').split('n24c').join(k));
fs.writeFileSync(D+`guards-${k}.mjs`,fs.readFileSync(D+'guards-n24c.mjs','utf8').split('n24c').join(k).split('6bf14531').join(sha.slice(0,8)));console.log('ok');
