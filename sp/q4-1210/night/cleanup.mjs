// q4-1210 night: nothing of ours stays running after the night ends, crashes or is interrupted. syncKill() is what the synchronous process 'exit'
// handler can do: taskkill /F /T by pid for every pid of OURS (llama-server, hog, typeperf and its pollers). NEVER any other process: WoW, the user's
// Chrome, Claude, Broadcast and the app are not in this list (PREREG 0, pinned by test). Idempotent, never throws. (q4-1209 cleanup.mjs minus Ollama.)
import { spawnSync as realSpawnSync } from 'node:child_process';

export const ourPids = ({ proc, cam, gpu, hog, ram = [], extra = [] }) => [...new Set([proc, cam, gpu, hog, ...ram, ...extra].filter(Boolean))];

export function makeCleanup({ spawnSync = realSpawnSync, pids }) {
  const killed = new Set();
  return {
    syncKill() {
      let list = []; try { list = pids() ?? []; } catch { /* nothing to kill */ }
      for (const pid of list) { if (!pid || killed.has(pid)) continue; killed.add(pid); try { spawnSync('taskkill', ['/F', '/T', '/PID', String(pid)]); } catch { /* best effort */ } }
    },
  };
}

export function installExitHandlers(cleanup, proc = process) {
  proc.on('exit', () => cleanup.syncKill());
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGBREAK']) proc.on(sig, () => { cleanup.syncKill(); proc.exit(130); });
  proc.on('uncaughtException', (e) => { try { console.error(String(e?.stack ?? e).slice(0, 500)); } catch { /* ignore */ } cleanup.syncKill(); proc.exit(2); });
}
