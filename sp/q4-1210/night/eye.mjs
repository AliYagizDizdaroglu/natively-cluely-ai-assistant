// q4-1210 night: NVIDIA Broadcast eye contact is required for EVERY GPU unit (user requirement, binding): S1 configs, S2 gates, every S3 run
// of every arm (the Ollama arm included). ensureEyeContact runs BEFORE each model load (Broadcast first, then the camera reader, then the
// effect state must read 'on' within effectWaitMs, as night-q2 gate 0 / PREREG S0). If the check fails it is an infra failure: restore once
// (restart the camera reader; start Broadcast only if it is not running, as night-q2 does - no other app is ever started or closed), check
// again, and if it is still not 'on' the caller marks the unit INCONCLUSIVE and does NOT run it. eyeGuard is the mid-run void (night-q2).
import { S0 } from './config.mjs';

async function waitOn(env, ms) {
  const t0 = env.now();
  for (;;) {
    const s = env.effectState();
    if (s === 'on') return 'on';
    if (env.now() - t0 >= ms) return s;
    await env.sleep(2000);
  }
}
const healthy = (env) => env.broadcastAlive() && env.cameraAlive();

export async function ensureEyeContact(env, { unit, waitMs = S0.effectWithinMs } = {}) {
  const rec = (o) => { env.writeEvent?.({ type: 'eye-check', unit, ...o }); return o; };
  let restored = false, reason = '';
  for (let attempt = 1; attempt <= 2; attempt++) {
    if (attempt === 2) {   // restore: Broadcast first (only if it is not running), then the camera reader
      restored = true;
      if (!env.broadcastAlive()) { if (!(await env.startBroadcast())) return rec({ ok: false, state: env.effectState(), restored, attempt, reason: 'Broadcast is not running and did not start' }); }
      if (env.cameraAlive()) await env.cameraStop();
      await env.cameraStart();
    }
    if (!env.broadcastAlive()) { reason = 'Broadcast is not running'; continue; }
    if (!env.cameraAlive()) { reason = 'camera reader is not running'; continue; }
    const state = await waitOn(env, attempt === 1 ? Math.min(waitMs, 6000) : waitMs);
    if (state === 'on' && healthy(env)) return rec({ ok: true, state: 'on', restored, attempt });
    reason = `eye-contact effect state ${state}`;
  }
  const state = env.effectState();
  const why = !env.broadcastAlive() ? 'Broadcast is not running' : !env.cameraAlive() ? 'camera reader is not running' : reason;
  return rec({ ok: false, state, restored, attempt: 2, reason: why });
}

// mid-run void: Broadcast or the camera reader dead, or a MEASURED 'off' (an 'unknown' log read does not void, as night-q2)
export function eyeGuard(env) {
  const ext = (cause) => ({ kind: 'external', cause });
  return !env.broadcastAlive() ? ext('broadcast') : !env.cameraAlive() ? ext('broadcast-camera') : env.effectState() === 'off' ? ext('broadcast-effect') : null;
}
