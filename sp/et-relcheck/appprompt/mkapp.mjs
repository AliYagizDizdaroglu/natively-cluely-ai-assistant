// builds the app's Live system instruction (ROUTER_INSTRUCTION + ctx + ROUTER_BLOCK_B) from MAIN's routerInstruction.ts; prints shas/lengths only, never text
import fs from 'node:fs'; import { createHash } from 'node:crypto';
const OUT = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/et-relcheck/appprompt';
const SP = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/bundle-1/routing';
const src = fs.readFileSync('C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/audio/routerInstruction.ts', 'utf8');
const g = (n) => JSON.parse(src.match(new RegExp('export const ' + n + ' = ("(?:[^"\\\\]|\\\\.)*");'))[1]);
const I = g('ROUTER_INSTRUCTION'), B = g('ROUTER_BLOCK_B');
const h = (s) => createHash('sha256').update(s).digest('hex');
console.log('instr', h(I), 'block', h(B));
const ctx = fs.readFileSync(SP + '/substitute-context.txt', 'utf8');
const sys = `${I}\n\n${ctx}\n\n${B}`;
fs.writeFileSync(OUT + '/app-system.txt', sys);
console.log('system sha256', h(sys), 'chars', sys.length, 'ctx sha12', h(ctx).slice(0, 12), 'ctxchars', ctx.length);
