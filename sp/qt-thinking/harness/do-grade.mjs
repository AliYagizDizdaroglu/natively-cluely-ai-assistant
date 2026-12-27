// Grades one blind batch root with the frozen graders (README section 4). Usage: node do-grade.mjs <batch> [cues]
// The controller writes out/usage.json from get_usage before each batch; the gate fails closed above 85 percent or when stale.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const [batch, kind] = process.argv.slice(2);
const OUT = path.join(here, '..', 'out');
const m = await import('./grade/run-graders.mjs');
const { usageGate } = await import('./lib/usage-gate.mjs');
const f = path.join(OUT, 'usage.json');
const r = await m.gradeAll({ root: path.join(OUT, batch), ...(kind === 'cues' ? { kind: 'cues' } : {}), usageOk: async () => usageGate({ file: f }), activeFile: process.env.USERPROFILE + '/.claude/supervisor/ACTIVE-WORK.json' });
console.log(JSON.stringify(r ?? 'done').slice(0, 400));
