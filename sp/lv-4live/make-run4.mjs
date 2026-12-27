// Throwaway (2026-12-17): copies run.mjs / health-probe.mjs to run4.mjs / health-probe4.mjs with the model and
// thinking level from env (LV_MODEL, LV_THINK), a per-NAME status file, and the probe pointed at the copy.
// Originals untouched. Each replace must hit exactly once or the script refuses.
import fs from 'node:fs';
const HERE = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/lv-1205';
function patch(src, dst, reps) {
  let s = fs.readFileSync(`${HERE}/${src}`, 'utf8');
  for (const [a, b] of reps) {
    const n = s.split(a).length - 1;
    if (n !== 1) throw new Error(`${src}: "${a.slice(0, 60)}" found ${n} times`);
    s = s.replace(a, b);
  }
  fs.writeFileSync(`${HERE}/${dst}`, s);
  console.log(`wrote ${dst}`);
}
const THINK = "...(process.env.LV_THINK ? { thinkingConfig: { thinkingLevel: process.env.LV_THINK } } : {}), ";
patch('run.mjs', 'run4.mjs', [
  ["const MODEL = 'gemini-3.8-live';", "const MODEL = process.env.LV_MODEL ?? (() => { throw new Error('LV_MODEL unset'); })();"],
  ["const STATUS = `${HERE}/runs/status${MOCK ? '.mock' : ''}.json`;", "const STATUS = `${HERE}/runs/status-${NAME}.json`;"],
  ["config: { responseModalities: ['AUDIO'],", `config: { ${THINK}responseModalities: ['AUDIO'],`],
  ["level: 'none',", "level: process.env.LV_THINK ?? 'none',"],
  ['`${HERE}/health-probe.mjs`', '`${HERE}/health-probe4.mjs`'],
]);
patch('health-probe.mjs', 'health-probe4.mjs', [
  ["const MODEL = 'gemini-3.8-live';", "const MODEL = process.env.LV_MODEL ?? (() => { throw new Error('LV_MODEL unset'); })();"],
  ['        config: {', `        config: { ${THINK}`],
]);
