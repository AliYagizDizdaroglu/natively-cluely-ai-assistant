// q4-1209 night: the per-question context for every GPU unit (S1, S2, S3): the night-q2 thermal rule plus ONE guard that voids on
// WoW, on Broadcast / camera reader / eye-contact effect going off (user requirement), and on a second model being resident (PREREG Void).
import { THERMAL, QWEN } from './config.mjs';
import { eyeGuard } from './eye.mjs';

export function makeCtx(env, { model } = {}) {
  let hot = false;
  const beforeQuestion = async () => {   // wait up to 3 min above 75 C; >= 90 C (or no reading) voids the run
    const t0 = env.now(); let t = env.gpuTempC();
    while (t > THERMAL.waitAboveC && t < THERMAL.voidAtC && env.now() - t0 < THERMAL.waitMaxMs) { await env.sleep(3000); t = env.gpuTempC(); }
    if (!(t < THERMAL.voidAtC)) hot = true;
    return { startTemp: t, waitedMs: env.now() - t0 };
  };
  const ext = (cause) => ({ kind: 'external', cause });
  // PREREG 0: /api/ps (polled every 2 s by the env) must show nothing during a G unit and only qwen3.8 during a q38 run; our llama-server must not run during q38.
  // Every detection is recorded with its time (writeEvent stamps it) and the model name; the unit is void (infra, rerun once).
  const secondModel = () => {
    const resident = env.ollamaModels?.() ?? [], foreign = model === 'B' ? resident : resident.filter((m) => m !== QWEN);
    const found = [...foreign, ...(model === 'Q' && env.bonsaiRunning() ? ['llama-server (ours)'] : [])];
    if (!found.length) return null;
    env.writeEvent?.({ type: 'second-model', unitModel: model, resident: found });
    return ext('second-model');
  };
  const guard = () => (hot ? ext('thermal') : env.wowRunning() ? ext('wow') : eyeGuard(env) ?? secondModel());
  return { ctx: { guard, timeUp: () => false, beforeQuestion, cpu: () => env.cpuPct(), withFps: null }, reset: () => { hot = false; } };
}
