const { app, BrowserWindow } = require('electron'), path = require('node:path'), { execFile } = require('node:child_process'), fs = require('node:fs');
app.setPath('userData', path.join(require('node:os').tmpdir(), 'l1detect')); const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ps = (a) => new Promise((r) => execFile('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, '..', 'dev.ps1'), ...a], (e, o) => r(String(o).trim())));
app.whenReady().then(async () => { fs.writeFileSync(path.join(__dirname, 'p.html'), '<p>x'); const w = new BrowserWindow({ show: false }); await w.loadFile(path.join(__dirname, 'p.html'));
  w.webContents.on('console-message', (...a) => { const m = a[0]?.message ?? a[2]; console.log(Date.now(), 'EVENT', m); });
  const snap = `navigator.mediaDevices.enumerateDevices().then(d=>{const o=d.filter(x=>x.kind==='audiooutput');const q=o.find(x=>x.deviceId==='default');return JSON.stringify({outs:o.length,hasDefault:!!q,group:(q?.groupId||'').slice(0,8),label:!!q?.label})})`;
  await w.webContents.executeJavaScript(`navigator.mediaDevices.addEventListener('devicechange',()=>${snap}.then(s=>console.log(s)));${snap}`).then((s) => console.log(Date.now(), 'START', s));
  await sleep(5000); console.log(Date.now(), 'quiet control over'); console.log(Date.now(), 'switching', await ps(['set', '{0.0.0.00000000}.{4217487c-9812-4489-991f-d2196f2879b3}']), Date.now()); await sleep(6000);
  console.log(Date.now(), 'back', await ps(['restore', path.join(__dirname, '..', 'orig.txt')]), Date.now()); await sleep(6000); process.exit(0); });
