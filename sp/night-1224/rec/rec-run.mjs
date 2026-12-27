// rec-run.mjs <outRoot> <label>: recording test, cwd = the WT, run by a scheduled task through run-with-main-env.mjs.
//  M1: start, play 7 clips (easy, hard, behavioural, two quick ones = replaced answer, long, easy), normal quit.  M2: start (must archive M1), 3 clips, HARD KILL mid-answer.
//  M3: start (must recover + archive M2), wait, stop. Then facts: folder names, sizes, manifest numbers, alignment. Ids and numbers only.
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync, spawn } from 'node:child_process';
const PROJ = process.cwd(), G = path.join(PROJ, 'electron/test/golden'), HARNESS = path.join(G, 'interview60.run.mjs'), LOG = path.join(PROJ, 'natively_debug.log');
const OUT = path.join(path.resolve(process.argv[2]), process.argv[3]); fs.mkdirSync(OUT, { recursive: true });
const ROOT = path.join(process.env.LOCALAPPDATA, 'natively', 'interviews'), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (s) => console.log(`REC ${new Date().toISOString()} ${s}`), facts = { label: process.argv[3], plays: [] }, save = () => fs.writeFileSync(path.join(OUT, 'facts.json'), JSON.stringify(facts, null, 1));
const ps = (c) => execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', c], { encoding: 'utf8', timeout: 60000 }).trim();
const mainPid = () => { const o = ps(`Get-CimInstance Win32_Process -Filter "Name='electron.exe'" | Select-Object ProcessId,CommandLine | ConvertTo-Json -Compress`); if (!o) return null; const j = [].concat(JSON.parse(o)); return j.find((p) => !/--type=|ELECTRON_RUN_AS_NODE/.test(String(p.CommandLine ?? '')))?.ProcessId ?? null; };
const text = () => { try { return fs.readFileSync(LOG, 'utf8'); } catch { return ''; } };
const until = async (re, ms) => { const e = Date.now() + ms; while (Date.now() < e) { if (re.test(text())) return true; await sleep(1000); } return false; };
const start = () => /listening in Auto/.test(execFileSync(process.execPath, [HARNESS, 'app:start'], { cwd: PROJ, env: process.env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], timeout: 400000 }));
const stop = () => { try { execFileSync(process.execPath, [HARNESS, 'app:stop'], { cwd: PROJ, encoding: 'utf8' }); } catch {} };
const pcm = (f) => { const b = fs.readFileSync(f), o = b.indexOf('data', 12, 'ascii') + 8; return { rate: b.readUInt32LE(24), ch: b.readUInt16LE(22), data: b.subarray(o) }; };
const clip = (id) => ['stress60-tts-local', '../../../../../../../../electron/test/golden/scenario50-tts-local'].map((d) => path.join(G, d, id + '.wav')).find(fs.existsSync) ?? (() => { throw new Error('no clip ' + id); })();
function wav(name, items) { const c = [], pos = []; let r, ch, n = 0; const add = (b) => { c.push(b); n += b.length; };
  for (const [id, gap] of [[null, 6], ...items]) { if (id) { const p = pcm(clip(id)); r ??= p.rate; ch ??= p.ch; if (p.rate !== r || p.ch !== ch) throw new Error('format ' + id); pos.push([id, n]); add(p.data); } else { const p = pcm(clip(items[0][0])); r = p.rate; ch = p.ch; } add(Buffer.alloc(Math.round(gap * r) * ch * 2)); }
  const d = Buffer.concat(c), h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + d.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(ch, 22); h.writeUInt32LE(r, 24); h.writeUInt32LE(r * ch * 2, 28); h.writeUInt16LE(ch * 2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(d.length, 40);
  const f = path.join(OUT, name); fs.writeFileSync(f, Buffer.concat([h, d])); facts.plays.push({ name, items: pos.map(([id, b]) => [id, +(b / (r * ch * 2)).toFixed(2)]) }); return f; }
const play = (f) => { const p = facts.plays.find((x) => x.name === path.basename(f)); p.at = Date.now(); return new Promise((r) => { const c = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `$p=New-Object Media.SoundPlayer '${f}';$p.Load();[Console]::Out.WriteLine('go');$p.PlaySync()`], { stdio: ['ignore', 'pipe', 'ignore'] }); c.stdout.once('data', () => { p.at = Date.now(); }); c.on('close', r); }); };
const keep = (n) => { try { fs.copyFileSync(LOG, path.join(OUT, n + '.debug.log')); } catch {} };
const dirs = () => (fs.existsSync(ROOT) ? fs.readdirSync(ROOT) : []);
try {
  const before = new Set(dirs()); facts.before = [...before].length;
  const w1 = wav('m1.wav', [['A04', 14], ['A08', 18], [process.env.REC_BEHAV || 'S5Q05', 18], ['D07', 3.5], ['D08', 14], ['F10', 18], ['F01', 14]]), w2 = wav('m2.wav', [['A06', 14], ['A07', 40], ['A14', 3]]); save();
  say('M1 start'); facts.m1 = { up: start() }; await sleep(4000); await play(w1); await sleep(6000); const p = mainPid(); const t = Date.now(); try { execFileSync('taskkill', ['/PID', String(p)], { stdio: 'ignore' }); } catch {}
  while (Date.now() < t + 30000 && mainPid()) await sleep(500); facts.m1.quitMs = Date.now() - t; facts.m1.clean = !mainPid(); keep('m1'); if (!facts.m1.clean) stop(); await sleep(4000); save();
  say('M2 start'); facts.m2 = { up: start() }; await sleep(4000); await play(w2); await sleep(1500); const p2 = mainPid(); try { execFileSync('taskkill', ['/PID', String(p2), '/F'], { stdio: 'ignore' }); } catch {} facts.m2.killedAt = Date.now(); await sleep(1500); keep('m2'); stop(); await sleep(4000); save();
  say('M3 start'); facts.m3 = { up: start() }; const n0 = Date.now(); while (Date.now() < n0 + 200000 && dirs().filter((d) => !before.has(d)).length < 2) await sleep(3000); facts.m3.archivedAfterMs = Date.now() - n0; await sleep(5000); keep('m3'); stop();
  facts.newDirs = dirs().filter((d) => !before.has(d)); save();
} catch (e) { facts.error = String(e.message).slice(0, 300); say('ERROR ' + facts.error); stop(); } finally { save(); say('DONE'); }
