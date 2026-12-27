// q4-1209 night: nothing of ours stays running after the night ends, crashes or is interrupted (review findings 3 and round 2 B/D). syncKill() is what the
// synchronous process 'exit' handler can do: (1) if a q38 run is in progress, ask Ollama to unload qwen3.8 (keep_alive 0) - possible inside 'exit' because
// it is a spawnSync of a tiny node process that does one fetch (best effort, 8 s cap); (2) taskkill /F /T by pid for every pid of ours (whole tree).
// Idempotent, never throws.
import { spawnSync as realSpawnSync } from 'node:child_process';
import { OLLAMA, QWEN } from './config.mjs';

// the exit-time kill list: our llama-server, the camera reader, the nvidia-smi sampler, the RAM sampler's typeperf + PowerShell (callers pass only LIVE pids)
export const ourPids = ({ proc, cam, gpu, ram = [], bonsai = [] }) => [...new Set([proc, cam, gpu, ...ram, ...bonsai].filter(Boolean))];

const UNLOAD_JS = 'fetch(process.argv[1], { method: "POST", body: process.argv[2], signal: AbortSignal.timeout(6000) }).catch(() => {}).finally(() => process.exit(0));';

export function makeCleanup({ spawnSync = realSpawnSync, pids, qwenActive = () => false, ollama = { url: OLLAMA, model: QWEN } }) {
  const killed = new Set(); let unloaded = false;
  return {
    syncKill() {
      try { if (!unloaded && qwenActive()) { unloaded = true; spawnSync(process.execPath, ['-e', UNLOAD_JS, `${ollama.url}/api/generate`, JSON.stringify({ model: ollama.model, keep_alive: 0 })], { timeout: 8000, windowsHide: true }); } } catch { /* best effort */ }
      let list = []; try { list = pids() ?? []; } catch { /* nothing to kill */ }
      for (const pid of list) { if (!pid || killed.has(pid)) continue; killed.add(pid); try { spawnSync('taskkill', ['/F', '/T', '/PID', String(pid)]); } catch { /* best effort */ } }
    },
  };
}

// exit / SIGINT / SIGTERM / uncaughtException: kill ours first, then end (signals and exceptions must still exit non-zero)
export function installExitHandlers(cleanup, proc = process) {
  proc.on('exit', () => cleanup.syncKill());
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGBREAK']) proc.on(sig, () => { cleanup.syncKill(); proc.exit(130); });
  proc.on('uncaughtException', (e) => { try { console.error(String(e?.stack ?? e).slice(0, 500)); } catch { /* ignore */ } cleanup.syncKill(); proc.exit(2); });
}
