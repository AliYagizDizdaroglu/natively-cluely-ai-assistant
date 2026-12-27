// q4-1210 night fix round 1 (H3): an orphaned llama-server (the orchestrator was killed hard) keeps ~16 GB of commit and the port. Two pure pieces:
//   staleLlamaPids : which pids are OURS to sweep at an entry point: llama-server.exe whose command line holds our gguf file name, listening on the port or in the pid file
//   runWatchdog    : the detached watcher: when the orchestrator pid is gone, kill the llama pid, but only while that pid is still a llama-server.exe
import { GGUF } from './config.mjs';

const GG = GGUF.split(String.fromCharCode(92)).at(-1).toLowerCase();
const isOurs = (p) => !!p && String(p.name ?? '').toLowerCase() === 'llama-server.exe' && String(p.cmd ?? '').toLowerCase().includes(GG);

export function staleLlamaPids({ listeners = [], procs = [], pidRec = null }) {
  const byPid = new Map(procs.map((p) => [p.pid, p])), ids = new Set([...listeners.map((l) => l.pid), pidRec?.pid].filter(Boolean));
  return [...ids].filter((pid) => isOurs(byPid.get(pid)));
}

export async function runWatchdog({ parent, child, alive, imageOf, cmdOf, kill, sleep, pollMs }) {
  for (;;) {
    if (!alive(child)) return 'child gone';
    if (!alive(parent)) { if (String(await imageOf(child)).toLowerCase() === 'llama-server.exe' && String(await cmdOf(child)).toLowerCase().includes(GG)) kill(child); return 'parent gone'; }   // kill only if the image AND our gguf in its command line match
    await sleep(pollMs);
  }
}
