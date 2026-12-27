// q4-1210 night fix round 1 (H3): a detached watchdog. usage: node watchdog.mjs <orchestrator pid> <llama-server pid> [pollMs]
// If the orchestrator dies hard (taskkill /F, a session restart, power) no exit handler runs and llama-server would keep ~16 GB of commit: this process notices and kills
// that ONE pid, and only while the pid is still a llama-server.exe (a recycled pid is never touched). It exits when llama-server is gone. Started only by env.mjs loadModel.
import { spawnSync } from 'node:child_process';
import { runWatchdog } from './stale.mjs';

const [parent, child, poll] = process.argv.slice(2).map(Number);
if (parent && child) {
  const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e?.code === 'EPERM'; } };   // pin-ok: signal 0 = existence check only
  const imageOf = async (pid) => ((spawnSync('tasklist', ['/FI', `PID eq ${pid}`, '/fo', 'csv', '/nh'], { encoding: 'utf8', timeout: 15000 }).stdout || '').match(/^"([^"]+)"/m) ?? [])[1] ?? '';
  const cmdOf = async (pid) => spawnSync('powershell', ['-NoProfile', '-Command', `(Get-CimInstance Win32_Process -Filter "ProcessId=${Number(pid)}").CommandLine`], { encoding: 'utf8', timeout: 20000 }).stdout || '';
  const kill = (pid) => spawnSync('taskkill', ['/F', '/T', '/PID', String(pid)]);   // pin-ok: the one pid above, verified to be llama-server.exe
  await runWatchdog({ parent, child, alive, imageOf, cmdOf, kill, sleep: (ms) => new Promise((r) => setTimeout(r, ms)), pollMs: poll || 5000 });
}
