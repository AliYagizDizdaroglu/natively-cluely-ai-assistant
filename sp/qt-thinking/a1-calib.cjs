const fs=require('fs');const dir=process.argv[2];
const T=fs.readFileSync(dir+'/gguf-template.txt','utf8').split('\n');
const log=fs.readFileSync(dir+'/out/llama.err.log','utf8').split('\n').filter(l=>l.includes('got exception'));
const errs=log.map(l=>JSON.parse(l.slice(l.indexOf('{'))).error.message);
const p1Text={'V-a':'Conflicting thinking settings: enable_thinking=false','V-b':'Unexpected reasoning effort','V-c':'Conflicting thinking settings: enable_thinking=true'};
const by={};for(const e of errs){const m=e.match(/Jinja Exception: (.*)/)[1];by[m.includes('enable_thinking=false')?'V-a':m.startsWith('Unexpected')?'V-b':'V-c']=e;}
function check(k,e,tpl=T,{heldOpen=false}={}){const m=e.match(/at line (\d+), column (\d+) in source:\n([^\n]*)\n/);if(!m)return k+' unverified';
 const L=+m[1],C=+m[2];let s=m[3].replace(/^\.\.\./,'').replace(/\.\.\.$/,'');const seg=s.split('↵').at(-1);
 const line=tpl[L-1]??'';const a=heldOpen||line.includes(p1Text[k]),b=line.includes(seg),c=line[C-1]==='('&&line.slice(0,C-1).endsWith('raise_exception');
 return `${k} L${L} C${C} text=${a} snippet=${b} col=${c} -> ${a&&b&&c?'PASS':'FAIL'}`;}
for(const k of['V-a','V-b','V-c'])console.log('real ',check(k,by[k]));
const shift=(e,d)=>e.replace(/at line (\d+)/,(x,n)=>'at line '+(+n+d));
for(const k of['V-a','V-b','V-c']){console.log('L+1  ',check(k,shift(by[k],1)));console.log('L-1  ',check(k,shift(by[k],-1)));}
console.log('col+1',check('V-b',by['V-b'].replace('column 24','column 25')));
console.log('swapV',check('V-b',by['V-a']));
const T2=T.slice();T2[99]=T2[99].replace('Unexpected reasoning effort','Unsupported reasoning effort');console.log('tplB ',check('V-b',by['V-b'],T2));
console.log('noLC ',check('V-a','Jinja Exception: Conflicting thinking settings'));
console.log('swapAC',check('V-a',by['V-c']),'|',check('V-c',by['V-a']));
// A1 rev: the reference file must be the FA5C7FB0 template (sha256 of its bytes as read), else FAIL (STOP)
const crypto=require('crypto'),os=require('os'),path=require('path');
const refOk=(buf)=>crypto.createHash('sha256').update(buf).digest('hex').toUpperCase().startsWith('FA5C7FB06AB489F8');
const real=fs.readFileSync(dir+'/gguf-template.txt');console.log('hash real  ',refOk(real)?'ok':'FAIL');
const ed=Buffer.from(real);ed[ed.indexOf('Unexpected')]^=0x20;const tmp=path.join(os.tmpdir(),'gguf-template.1byte.txt');fs.writeFileSync(tmp,ed);
const edBuf=fs.readFileSync(tmp);console.log('hash 1byte ',refOk(edBuf)?'ok':'FAIL','(bytes differ: '+[...edBuf].filter((b,i)=>b!==real[i]).length+')');fs.unlinkSync(tmp);
// A1 rev2 (R1): P1 held open -> (a) not applied. Fixture: V-b refused by a DIFFERENT raise (line 96), snippet from line 96, column at its '('
const L96=T[95],C96=L96.indexOf('raise_exception(')+'raise_exception'.length+1;
const fx=`\n------------\nWhile executing CallExpression at line 96, column ${C96} in source:\n...${L96.trim().slice(0,40)}...\n   ^\nError: Jinja Exception: (fixture)`;
console.log('held96 P1 held open ',check('V-b',fx,T,{heldOpen:true}),'| P1 held open (decided on P9)');
console.log('held96 P1 decided   ',check('V-b',fx));
