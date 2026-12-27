// lv-1205 health gate (PREREG.frozen.md section 3): `health-probe.mjs` before EACH rep must give 5/5 answered and no abnormal close (no 1011).
// Fail: retry +1 h, then +2 h (user rule); a third failure = the rep is not run, verdict "NOT RUN (service)".
const words = (s) => String(s ?? '').trim().split(/\s+/).filter(Boolean).length;
// `answered` = health-probe.mjs / l20c gate.mjs: first word seen, >= 25 words, no system-error apology. `abnormal` = the probe's own flag (close code != 1000 or no clip end).
export function probeVerdict(J) {
  const rs = J.results ?? [];
  const answered = rs.filter((r) => r.firstWordMs != null && words(r.text) >= 25 && !/system error/i.test(r.text)).length;
  const abnormal = rs.filter((r) => r.abnormal).length, c1011 = rs.filter((r) => r.closed?.code === 1011).length;
  return { n: rs.length, answered, abnormal, closes1011: c1011, pass: rs.length === 5 && answered === 5 && abnormal === 0 && c1011 === 0 };
}
export const GATE_WAITS_MS = [3600e3, 7200e3];
export async function gateWithRetries({ runProbe, sleep, waits = GATE_WAITS_MS, log = () => {} }) {
  const tries = [];
  for (let i = 0; i <= waits.length; i++) {
    const v = probeVerdict(await runProbe());
    tries.push(v);
    log(`health probe ${i + 1}/${waits.length + 1}: ${v.answered}/${v.n} answered, ${v.abnormal} abnormal, ${v.closes1011} x 1011 -> ${v.pass ? 'PASS' : 'FAIL'}`);
    if (v.pass) return { state: 'pass', tries };
    if (i < waits.length) { log(`waiting ${waits[i] / 3600e3} h before the next probe`); await sleep(waits[i]); }
  }
  return { state: 'fail', tries };
}
