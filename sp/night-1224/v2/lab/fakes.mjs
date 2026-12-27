// node fakes.mjs  Writes raw/fake-{question,no,perfect}.jsonl to calibrate score.mjs: the first two must fail their marks, the third must pass.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)), { LINES } = await import('./lines.mjs');
fs.mkdirSync(path.join(HERE, 'raw'), { recursive: true });
for (const mode of ['question', 'no', 'perfect']) {
  const rows = [{ type: 'meta', label: `fake-${mode}`, total: LINES.length }]; let start = 0, id = 0;
  for (const l of LINES) {
    const p2 = l.parts.length > 1 ? 4000 : null, wavMs = p2 ? 8000 : 3000;
    const stops = p2 ? [start + 4000 - l.parts[0].pauseAfterMs, start + wavMs] : [start + wavMs];
    const calls = [], advice = [];
    const call = (stop, kind, easy, relation = 'new') => { const c = { t: stop + 1200, gen: 1, id: `c${++id}`, kind, easy }; calls.push(c); advice.push({ t: c.t, gen: 1, id: c.id, status: 'finished', relation }); };
    for (const [i, s] of stops.entries()) {
      if (mode === 'question') call(s, 'question', true);
      else if (mode === 'no') call(s, 'no');
      else if (l.kind === 'N' || (l.kind === 'L' && i === 0)) call(s, 'no');
      else call(s, 'question', l.kind !== 'O', l.kind === 'P' && i ? 'continues' : 'new');
    }
    rows.push({ type: 'line', id: l.id, kind: l.kind, noise: l.noise, voice: l.voice, start, wavMs, p2, cutAt: l.cutMid ? 1500 : null, calls, advice, ev: [], vad: stops.map((t) => ({ t, on: false })) });
    start += 26000 * l.parts.length;
  }
  rows.push({ type: 'end', why: 'done' });
  fs.writeFileSync(path.join(HERE, 'raw', `fake-${mode}.jsonl`), rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
}
