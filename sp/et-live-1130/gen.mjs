// Derives run.mjs from et-live/run.mjs with exact-string replacements; each must hit exactly once.
import fs from 'node:fs';
const SP = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp';
let s = fs.readFileSync(`${SP}/et-live/run.mjs`, 'utf8');
const rep = (a, b) => { if (s.split(a).length !== 2) throw new Error(`not unique: ${a.slice(0, 50)}`); s = s.replace(a, () => b); };
rep("const HERE = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/et-live';", "const HERE = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/et-live-1130';");
rep("const MODEL = 'gemini-3.8-live-extended-thinking';\n", "const ET = 'gemini-3.8-live-extended-thinking', BARE = 'gemini-3.8-live';\n");
rep("const ARMS = { LOW: 'low', MED: 'medium' };", "const ARMS = { LOW: { model: ET, level: 'low' }, MED: { model: ET, level: 'medium' }, LIVE: { model: BARE, level: null } };");
rep("${HERE}/../l20c/run.mjs", "${HERE}/../l20c/run.mjs");
rep("out: `${HERE}/runs/live38et-${k}.json`", "out: `${HERE}/runs/live38et-${k}.json`");
rep("JSON.stringify({ model: MODEL, arm: F.arm, thinkingLevel: ARMS[F.arm],", "JSON.stringify({ model: ARMS[F.arm].model, arm: F.arm, thinkingLevel: ARMS[F.arm].level,");
rep("const thinkingLevel = ARMS[F.arm];", "const { model: MODEL, level: thinkingLevel } = ARMS[F.arm];");
rep("            thinkingConfig: { thinkingLevel },\n", "            ...(thinkingLevel ? { thinkingConfig: { thinkingLevel } } : {}),\n");
rep("const order = (i + rep) % 2 === 0 ? ['LOW', 'MED'] : ['MED', 'LOW'];", "const base = ['LOW', 'MED', 'LIVE'], order = [...base.slice((i + rep) % 3), ...base.slice(0, (i + rep) % 3)];");
rep("            const F = fileState(arm, rep);\n            const startIdx", "            if (process.env.STOP_AFTER_PAIRS && i >= Number(process.env.STOP_AFTER_PAIRS)) continue;\n            const F = fileState(arm, rep);\n            const startIdx");
fs.writeFileSync(`${SP}/et-live-1130/run.mjs`, s);
console.log('ok');
