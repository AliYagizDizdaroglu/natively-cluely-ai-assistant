// q4-1210 night: the video-call stand-in's heartbeat check (PREREG 1.1, N2 ruling). The page (page/cam.html + page/cam-worker.js, served by camserver.mjs)
// counts camera frames in a Worker and POSTs {frames, t} every 5 s; the server appends {frames, t, rx, label} to out/cam-heartbeat.jsonl. A unit's load is
// LIVE iff the newest heartbeat is < 90 s old at EVERY 60-s check AND the frame rate averaged over the unit is >= 20 fps. Not live = the load was not present =
// that unit INCONCLUSIVE (never FAIL). Pure over the file's text and a clock; nothing here opens a camera.
import { STEP1 } from './config.mjs';

export function parseHeartbeats(text) {
  const out = [];
  for (const l of String(text ?? '').split(/\r?\n/)) {
    if (!l.trim()) continue;
    let j; try { j = JSON.parse(l); } catch { continue; }
    if (Number.isFinite(j?.frames) && Number.isFinite(j?.t) && Number.isFinite(j?.rx)) out.push({ frames: j.frames, t: j.t, rx: j.rx });
  }
  return out.sort((a, b) => a.rx - b.rx);
}

// one 60-s check: the newest heartbeat's age on the harness clock (receive time), null when there is none
export function checkAt(beats, now, cfg = STEP1.heartbeat) {
  const last = beats.at(-1);
  if (!last) return { fresh: false, ageMs: null };
  const ageMs = now - last.rx;
  return { fresh: ageMs >= 0 && ageMs < cfg.maxAgeMs, ageMs };
}

// frame rate over [from, to] (receive times): frames gained / page seconds elapsed, over consecutive heartbeats inside the window. A page reload resets the
// counter (frames goes DOWN): that pair is skipped, never counted as negative. null = fewer than two heartbeats in the window.
export function fpsOver(beats, from, to) {
  const w = beats.filter((b) => b.rx >= from && b.rx <= to);
  let frames = 0, sec = 0;
  for (let i = 1; i < w.length; i++) {
    const df = w[i].frames - w[i - 1].frames, dt = (w[i].t - w[i - 1].t) / 1000;
    if (df < 0 || dt <= 0) continue;
    frames += df; sec += dt;
  }
  return sec > 0 ? +(frames / sec).toFixed(2) : null;
}

// the unit's verdict on the load: `checks` = the 60-s check results taken during the unit; a unit with NO check is not live
export function loadLive({ beats, checks, from, to, cfg = STEP1.heartbeat }) {
  const fps = fpsOver(beats, from, to), stale = checks.filter((c) => !c.fresh).length;
  const reasons = [];
  if (!checks.length) reasons.push('no 60-s heartbeat check was taken');
  if (stale) reasons.push(`${stale} of ${checks.length} 60-s checks found the newest heartbeat >= ${cfg.maxAgeMs / 1000} s old or missing`);
  if (fps === null) reasons.push('fewer than two heartbeats in the unit: fps unknown');
  else if (!(fps >= cfg.minFps)) reasons.push(`${fps} fps averaged over the unit < ${cfg.minFps}`);
  return { live: reasons.length === 0, fps, checks: checks.length, stale, reasons };
}
