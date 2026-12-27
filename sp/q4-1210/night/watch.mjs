// q4-1210 night fix round 1 (B2): which MAIN processes are watched for exits (PREREG 1.1: Natively main, Chrome browser process, Claude main, Broadcast).
// Pure over a process list [{pid, ppid, name, cmd}]. A "main" process is a ROOT: its parent is not a process of the same image name.
// The dev app runs as electron.exe (not natively.exe): it is the root whose command line holds the ASCII tail of the whole-turn worktree path.
import { WATCH } from './config.mjs';

const lc = (s) => String(s ?? '').toLowerCase().split(String.fromCharCode(92)).join('/');
const rootsOf = (procs, image) => { const same = procs.filter((p) => String(p.name ?? '').toLowerCase() === image), pids = new Set(same.map((p) => p.pid)); return same.filter((p) => !pids.has(p.ppid)); };

export function pickWatched(procs) {
  const out = [], list = procs ?? [];
  // live 2026-12-11: the WT dev app's root runs MAIN's electron with "."; only its children carry --app-path=...wt-llama, so a root matches on its own line OR a child's
  const hasMark = (p) => lc(p.cmd).includes(WATCH.appMark);
  const app = rootsOf(list, 'electron.exe').find((r) => hasMark(r) || list.some((c) => c.ppid === r.pid && String(c.name ?? '').toLowerCase() === 'electron.exe' && hasMark(c)));
  if (app) out.push({ name: 'electron.exe', pid: app.pid, role: 'app' });
  const bc = rootsOf(list, 'nvidia broadcast.exe')[0]; if (bc) out.push({ name: 'NVIDIA Broadcast.exe', pid: bc.pid });
  const ch = rootsOf(list, 'chrome.exe')[0]; if (ch) out.push({ name: 'chrome.exe', pid: ch.pid });
  const cl = rootsOf(list, 'claude.exe').find((p) => lc(p.cmd).includes(WATCH.claudeMark)); if (cl) out.push({ name: 'claude.exe', pid: cl.pid });   // the desktop app, not a CLI session
  return out;
}
export const appPidsOf = (procs) => pickWatched(procs).filter((w) => w.role === 'app').map((w) => w.pid);
