// Memory sweep with Broadcast + the real-camera call page running (muted, nothing played). node sweep.mjs <name...>
// Per setting: VRAM idle / load peak / image peak, shared (paged-out) GPU memory, min available RAM, text ttft + tok/s (20 recorded prompts,
// the first 10 = the earlier set), image ttft (8 screens). Numbers only.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import * as L from './lib.mjs';
import { TASKS } from './tasks.mjs';

const P = L.prompts();
const WARM = 'INTERVIEWER JUST SAID:\nWe run a service that consumes events from a message queue and writes them to a relational database. '
  + 'Messages can be delivered more than once and arrive out of order. How would you make the consumer idempotent, and what would you do about ordering?';
const texts = ['b1', 'h40d', 's50m'].flatMap((r) => Object.entries(JSON.parse(fs.readFileSync(path.join(L.HERE, `../../q4-1206/harness/data/prompts.${r}.json`), 'utf8'))).map(([id, p]) => ({ id: `${r}:${id}`, ...p })));
const step = Math.floor(texts.length / 10);
const TEXT = [...Array.from({ length: 10 }, (_, i) => texts[i * step]), ...Array.from({ length: 10 }, (_, i) => texts[i * step + 5])];
const ask = (i) => L.chat(L.cueRuleToUser(TEXT[i].system, TEXT[i].user, P.CUE_RULE));
const warmUp = () => L.chat({ ...L.cueRuleToUser(P.verbal, WARM, P.CUE_RULE), sampling: { ...L.APP_SAMPLING, max_tokens: 1 } });
export { P, TEXT, ask, warmUp };
// who listens on 8099: the call is only mine if it is the server this run spawned (another job used the port at 05:36-05:40)
const owner = () => Number(execFileSync('netstat', ['-ano', '-p', 'TCP'], { encoding: 'utf8' }).split('\n').find((l) => /127\.0\.0\.1:8099\s+\S+\s+LISTENING/.test(l))?.trim().split(/\s+/).pop() ?? 0);
export const health = async () => { try { return (await (await fetch('http://127.0.0.1:8099/health')).json()); } catch { return null; } };
let call = null;
export async function startCall() {
  for (let i = 0; owner(); i++) { if (i === 0) console.log('port 8099 busy, waiting'); if (i > 60) throw new Error('port 8099 stays busy'); await L.sleep(10000); }
  const env = { ...process.env }; delete env.QV_HEADED;
  call = spawn(process.execPath, [path.join(L.HERE, 'call', 'server.mjs')], { env, stdio: ['ignore', fs.openSync(path.join(L.HERE, 'call', 'call-real.log'), 'w'), 'ignore'] });
  fs.appendFileSync(path.join(L.HERE, 'pids.txt'), `call server pid=${call.pid}\n`);
  for (let i = 0; i < 80; i++) { await L.sleep(500); if ((await health())?.last?.state === 'connected') break; }
  await L.sleep(12000);
  if (owner() !== call.pid) throw new Error('port 8099 is not held by my call server');
  const h = await health();
  console.log('call', h?.last?.state, 'outFps', h?.last?.outFps, 'camera', /camera Camera \(NVIDIA Broadcast\)/.test(fs.readFileSync(path.join(L.HERE, 'call', 'call-real.log'), 'utf8')) ? 'BROADCAST' : 'OTHER');
  if (h?.last?.state !== 'connected') throw new Error('call did not connect');
}
export const stopCall = () => { if (call) { spawnSync('taskkill', ['/F', '/T', '/PID', String(call.pid)]); fs.appendFileSync(path.join(L.HERE, 'pids.txt'), `stopped call server tree pid=${call.pid}\n`); call = null; } };
process.on('exit', stopCall);

