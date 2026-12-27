// q4-1210 night: the WoW rule (PREREG 0, controller ruling B1) and the "only our own pids" rule.
// WoW is the user's game: never closed, never signalled. Detection is by IMAGE NAME (/^wow.*\.exe$/i), so Wow.exe, WowClassic.exe, Wow-64.exe and
// WowVoiceProxy.exe (L-a) all count as present. Everything here is pure; the real process list comes from env.mjs.
import { WOW_IMAGE } from './config.mjs';

export const isWowImage = (name) => WOW_IMAGE.test(String(name ?? '').trim());

// procs: [{pid, name, privMB?, wsMB?}] -> the WoW ones, with their image names (recorded with every number taken under WoW)
export const wowProcs = (procs) => (procs ?? []).filter((p) => isWowImage(p.name));
export const wowPresent = (procs) => wowProcs(procs).length > 0;

// one 60-second record: private bytes, working set and per-process VRAM of every matched WoW process; names only, no command lines
export function wowRecord({ t, procs, vram = [] }) {
  const w = wowProcs(procs), v = new Map((vram ?? []).map((x) => [x.pid, x.mb]));
  return { t, present: w.length > 0, procs: w.map((p) => ({ name: p.name, pid: p.pid, privMB: p.privMB ?? null, wsMB: p.wsMB ?? null, vramMB: v.get(p.pid) ?? null })) };
}

// a unit's "WoW present" = any sample of the unit saw one (WoW appearing mid-window counts; the result says "WoW present")
export const wowSeen = (records) => (records ?? []).some((r) => r.present);
export const wowNames = (records) => [...new Set((records ?? []).flatMap((r) => (r.procs ?? []).map((p) => p.name)))].sort();

// The harness only ever signals pids in its OWN list (llama-server, hog, typeperf, its pollers). Every kill goes through this: a pid that is not ours
// (WoW, the user's Chrome, Claude, Broadcast, the app) is refused loudly instead of killed.
export function makeSignaler({ ours, kill }) {
  return (pid) => {
    const set = ours();
    if (!pid || !set.has(pid)) throw new Error(`REFUSED: pid ${pid} is not in the harness's own list; the harness never signals another process`);
    return kill(pid);
  };
}

// fix round 1 (H4a): the result of `tasklist /fo csv /nh` -> { present, names, unknown }. A failed, timed-out or empty tasklist means WoW is UNKNOWN, and unknown counts as
// present (the hog refuses / frees, a U0 / U1-P unit does not start): a fail-open read could grow the hog beside a running game.
export function parseTasklist({ status, stdout, error }) {
  const text = String(stdout ?? '');
  if (error || status !== 0 || !text.trim()) return { present: true, names: ['(tasklist failed: WoW unknown)'], unknown: true };
  const names = [...new Set(text.split(String.fromCharCode(10)).map((l) => (/^"([^"]+)"/.exec(l) ?? [])[1]).filter((n) => n && isWowImage(n)))];
  return { present: names.length > 0, names, unknown: false };
}
