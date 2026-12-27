// make-guard-qf.mjs (final review finding 3): derives guard-qf.mjs from bundle-1\smoke\guard-b1.mjs, which is NOT edited. Edits (each must match exactly once):
//   - HERE is the bundle-1\smoke folder (b1-proofs.mjs, night gates, the precheck stamp and the two helper imports stay there)
//   - ENV_NAMES_GUARDED gets the 8 QWEN/DRILL names (10a)
//   - a row q1 after d1: exact env values, the .env names, and the BUILT startup line + drill parse (guard-qf-rows.mjs)
//   - the dist-newer-than-source list gets llm/qwenFallback and llm/qwenLocal
//   node make-guard-qf.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const B1 = path.resolve(HERE, '..', '..', 'bundle-1', 'smoke');
let s = fs.readFileSync(path.join(B1, 'guard-b1.mjs'), 'utf8');
const rep = (a, b) => { if (s.split(a).length !== 2) throw new Error('not unique in guard-b1.mjs: ' + a.slice(0, 80)); s = s.replace(a, () => b); };
const url = (f) => pathToFileURL(f).href;

rep("from './guard-b1-git.mjs';", `from '${url(path.join(B1, 'guard-b1-git.mjs'))}';`);
rep("from './haiku-rows-b1.mjs';", `from '${url(path.join(B1, 'haiku-rows-b1.mjs'))}';\nimport { QF_ENV_NAMES, QF_BUILT_FILES, qfEnvProblem, qfEnvFileClash, qfBuiltProblem } from '${url(path.join(HERE, 'guard-qf-rows.mjs'))}';`);
rep("const HERE = path.dirname(fileURLToPath(import.meta.url));      // LAB\\bundle-1\\smoke",
    `const HERE = ${JSON.stringify(B1)};      // LAB\\bundle-1\\smoke (this file is guard-qf.mjs, a COPY made by fix-1125\\smoke\\make-guard-qf.mjs)`);
rep("const ENV_NAMES_GUARDED = [", "const ENV_NAMES_GUARDED = [...QF_ENV_NAMES, ");
rep("// b1. The dist proofs (b1-proofs.mjs as a child",
`// q1 (QF copy only). The Qwen fallback drill smoke's environment: exact values (NATIVELY_B1_QF=1 marks the QF launcher; every other kind needs the fallback and the drill ABSENT),
//     the .env must not carry any of the 8 QWEN/DRILL names (names only, never values), and the BUILT code must print the expected startup line and parse the drill to 5 tokens.
{
    const isQf = process.env.NATIVELY_B1_QF === '1' || process.env.NATIVELY_B1_QF === '2';   // 1 = QF drill smoke, 2 = QF flight (no drill, shipped breaker)
    const qe = qfEnvProblem(process.env, isQf);
    if (qe) fail('q1', qe);
    const qEnvPath = opts['--env-file'] ?? \`\${PROJ}/.env\`;
    if (fs.existsSync(qEnvPath)) { const clash = qfEnvFileClash(readText('q1', qEnvPath)); if (clash.length) fail('q1', \`.env declares \${clash.join(', ')} - this would reach the app and never reach this guard; remove it from .env\`); }
    if (isQf) { const qb = qfBuiltProblem(\`\${PROJ}/dist-electron\`, process.env); if (qb) fail('q1', qb); }
    console.log(\`Q1 OK: \${process.env.NATIVELY_B1_QF === '2' ? 'QF FLIGHT arm exact (fallback 1, shipped breaker 3/10 min, no drill, shadow empty), built startup line matches' : isQf ? 'QF arm exact (fallback 1, breaker 3 min, drill 5 tokens), built startup line and drill parse match' : 'fallback and Gemini-fail drill absent'}, .env carries none of the \${QF_ENV_NAMES.length} QWEN/DRILL names\`);
}

// b1. The dist proofs (b1-proofs.mjs as a child`);
rep("'services/faultDrill', 'llm/prompts',", "'services/faultDrill', ...(['1', '2'].includes(process.env.NATIVELY_B1_QF) ? QF_BUILT_FILES : []), 'llm/prompts',");
fs.writeFileSync(path.join(HERE, 'guard-qf.mjs'), s);
console.log('wrote guard-qf.mjs', s.split('\n').length, 'lines');
