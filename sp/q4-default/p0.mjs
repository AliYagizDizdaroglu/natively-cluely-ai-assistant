// q4-default P0 (2026-12-19, throwaway): the real-setup memory gate with NO app and NO model load.
// The user's setup tonight: Chrome open (the call runs in Chrome) + NVIDIA Broadcast with eye contact (user allowed starting it).
// Steps: start Broadcast if not running (never close anything), start the q4-1210 ffmpeg dshow camera reader (Broadcast idles its
// effects without a reader), wait for the eye-contact state 'on' from Broadcast's log, then sample commit + VRAM 6 times over 60 s.
// Gate (PLAN §6 P0): max used + 16,400 (code gate) + 2,000 (the app) <= 90% of the commit limit. Leaves Broadcast running, stops the reader.
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { FFMPEG, CAM, BC_LOGS } from '../q4-1210/night/config.mjs';
import { effectStateFromLog, newestLog } from '../q4-1210/night/harness.mjs';

const BC_EXE = 'C:/Program Files/NVIDIA Corporation/NVIDIA Broadcast/NVIDIA Broadcast.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ps = (cmd) => execFileSync('powershell', ['-NoProfile', '-Command', cmd], { encoding: 'utf8', timeout: 60000 }).trim();
const effect = () => { const f = newestLog(BC_LOGS); if (!f) return 'unknown'; return effectStateFromLog(fs.readFileSync(f, 'utf8')); };
const commit = () => { const [u, l] = ps("(Get-Counter '\\Memory\\Committed Bytes','\\Memory\\Commit Limit').CounterSamples | % { [math]::Round($_.CookedValue/1MB) }").split(/\s+/).map(Number); return { used: u, limit: l }; };
const vram = () => execFileSync('nvidia-smi', ['--query-gpu=memory.used,memory.free', '--format=csv,noheader,nounits'], { encoding: 'utf8' }).trim().split(',').map((s) => Number(s.trim()));

const alive = ps("[bool](Get-Process -Name 'NVIDIA Broadcast' -ErrorAction SilentlyContinue)") === 'True';
console.log('broadcast running before:', alive);
if (!alive) { spawn(BC_EXE, [], { detached: true, stdio: 'ignore' }).unref(); await sleep(15000); }
const cam = spawn(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-f', 'dshow', '-rtbufsize', '64M', '-framerate', '30', '-i', `video=${CAM.device}`, '-f', 'null', '-'], { stdio: 'ignore' });
let st = 'unknown';
for (let i = 0; i < 30 && st !== 'on'; i++) { await sleep(2000); st = effect(); }
console.log('eye contact:', st);
const rows = [];
for (let i = 0; i < 6; i++) { const c = commit(), [vu, vf] = vram(); rows.push({ ...c, vu, vf }); console.log(`sample ${i}: commit ${c.used}/${c.limit} MB (${(100 * c.used / c.limit).toFixed(1)}%), vram used ${vu} free ${vf} MiB`); await sleep(10000); }
cam.kill();
const maxUsed = Math.max(...rows.map((r) => r.used)), lim = rows[0].limit, minFree = Math.min(...rows.map((r) => r.vf));
const need = maxUsed + 16400 + 2000, bar = Math.round(0.9 * lim);
console.log(`P0 gate: ${maxUsed} + 18400 = ${need} vs 90% ${bar} -> ${need <= bar ? 'PASS' : 'FAIL'} (headroom ${bar - need} MB); vram free min ${minFree} MiB (Qwen4 needs ~14,482 incl. Broadcast per q4-1209)`);
