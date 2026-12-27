// l1.cjs <main> <clip> <targetId>: does an open loopback capture follow a change of the default output? Numbers only.
const { execFileSync, spawn } = require("node:child_process"), path = require("node:path");
const { app } = require('electron'); app.setPath('userData', path.join(require('node:os').tmpdir(), 'l1probe')); const [MAIN, CLIP, TARGET] = process.env.L1.split('|'), PS = (a) => execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, '..', 'dev.ps1'), ...a], { encoding: 'utf8' }).trim();
const { SystemAudioCapture } = require(path.join(MAIN, 'native-module', 'index.win32-x64-msvc.node')), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function cap(name) { const c = { name, bytes: 0, sq: 0, n: 0, errs: 0 }; c.m = new SystemAudioCapture(null);
  c.start = () => c.m.start((e, b) => { if (e) { c.errs++; return; } c.bytes += b.length; for (let i = 0; i + 1 < b.length; i += 2) { const s = b.readInt16LE(i); c.sq += s * s; c.n++; } }, () => {}); c.start();
  c.take = () => { const r = `${name}: rms ${c.n ? Math.round(Math.sqrt(c.sq / c.n)) : 0}, ${c.bytes} bytes, ${c.errs} errors`; c.bytes = c.sq = c.n = c.errs = 0; return r; }; return c; }
const play = () => new Promise((r) => spawn('powershell.exe', ['-NoProfile', '-Command', `$p=New-Object Media.SoundPlayer '${CLIP}';$p.PlaySync()`], { stdio: 'ignore' }).on('close', r));
app.whenReady().then(async () => {
  const a = cap('OLD capture'); await sleep(2500); a.take(); await play(); await sleep(700); console.log('1 original output   |', a.take());
  console.log(PS(['set', TARGET])); await sleep(1500); const b = cap('NEW capture'); await sleep(2500); a.take(); b.take();
  await play(); await sleep(700); console.log('2 after the switch  |', a.take(), '|', b.take());
  a.m.stop(); await sleep(300); a.start(); await sleep(2500); a.take(); b.take(); await play(); await sleep(700); console.log('3 OLD stop+start    |', a.take(), '|', b.take());
  a.m.stop(); b.m.stop(); process.exit(0);
});
