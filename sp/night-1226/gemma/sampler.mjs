// muse-1221: memory/VRAM sampler in its OWN process (stage1's first run blocked its event loop on PowerShell every 2 s, which delayed
// stream reads by up to ~2 s). Usage: node sampler.mjs <pid> <outfile.jsonl>; appends one row per ~2 s; exits when killed.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
const [pid, out] = process.argv.slice(2);
const run = (f, a) => new Promise((res) => execFile(f, a, { encoding: 'utf8', timeout: 20000 }, (e, so) => res(e ? '' : so.trim())));
for (;;) {
  const t = Date.now();
  const [o, g] = await Promise.all([
    run('powershell', ['-NoProfile', '-Command', `$c=(Get-Counter '\\Memory\\Committed Bytes','\\Memory\\Commit Limit','\\Memory\\Available MBytes').CounterSamples; $p=Get-Process -Id ${pid} -ErrorAction SilentlyContinue; "$([math]::Round($c[0].CookedValue/1MB)) $([math]::Round($c[1].CookedValue/1MB)) $([math]::Round($c[2].CookedValue)) $(if($p){[math]::Round($p.PrivateMemorySize64/1MB)}else{-1}) $(if($p){[math]::Round($p.WorkingSet64/1MB)}else{-1})"`]),
    run('nvidia-smi', ['--query-gpu=memory.used,memory.free', '--format=csv,noheader,nounits']),
  ]);
  const a = o.split(/\s+/).map(Number), [vu, vf] = g.split(',').map((s) => Number(s.trim()));
  if (a.length === 5 && !a.some(Number.isNaN)) fs.appendFileSync(out, JSON.stringify({ t, commit: a[0], limit: a[1], availMB: a[2], privMB: a[3], wsMB: a[4], vu, vf }) + '\n');
  const wait = 2000 - (Date.now() - t); if (wait > 0) await new Promise((r) => setTimeout(r, wait));
}
