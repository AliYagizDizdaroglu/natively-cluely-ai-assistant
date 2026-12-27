// node gen-freeze.mjs <name> <full sha>: launch-<name>.cmd + register-<name>.ps1 from the crash launcher (freeze-run.mjs in this folder)
import fs from 'node:fs'; const [k,sha,only='FMN',wt]=process.argv.slice(2); if(!/^[0-9a-f]{40}$/.test(sha))throw new Error('sha');
let t=fs.readFileSync('../../q4d-1222/launch/launch-crash.cmd','latin1');const rep=(a,b)=>{if(!t.includes(a))throw new Error('missing '+a);t=t.split(a).join(b);};
rep('crash-run.mjs','freeze-run.mjs');rep('natively-q4d-crash-launcher-error','natively-n24-'+k+'-launcher-error');rep('crash.launcher.log',k+'.launcher.log');rep('b7feb7367ed539d69416d30d1839a7d426cdb821',sha);rep('check-probe.mjs','suspend.ps1');
rep('"%~dp0freeze-run.mjs" "%OUTD%"','"%~dp0freeze-run.mjs" "%OUTD%" '+only);fs.writeFileSync(`launch-${k}.cmd`,t,'latin1');
let r=fs.readFileSync('../../q4d-1222/launch/register-crash.ps1','utf8');r=r.split('launch-crash.cmd').join(`launch-${k}.cmd`).split('Natively-q4d-crash').join('Natively-n24-'+k);fs.writeFileSync(`register-${k}.ps1`,r);console.log('ok',k);
