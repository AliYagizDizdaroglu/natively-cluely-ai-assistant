// Derives analyze.mjs and blind.mjs from the et-live originals (exact-string replacements, each must hit once).
import fs from 'node:fs';
const SP = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp';
function derive(name, edits) {
    let s = fs.readFileSync(`${SP}/et-live/${name}`, 'utf8');
    for (const [a, b] of edits) { if (s.split(a).length !== 2) throw new Error(`${name}: not unique: ${a.slice(0, 60)}`); s = s.replace(a, () => b); }
    fs.writeFileSync(`${SP}/et-live-1130/${name}`, s);
}
// ---- blind: this run's ETLOW / ETMED / LIVE (r1) + the 10-02 APP anchor (r1-r3); fresh seed; keys outside blind/
derive('blind.mjs', [
    ["const HERE = path.dirname(fileURLToPath(import.meta.url));\nconst SP", "const HERE = path.dirname(fileURLToPath(import.meta.url));\nconst KEYS = path.join(HERE, 'keys');\nconst SP"],
    ["    for (const arm of ['LOW', 'MED']) {", "    for (const arm of ['LOW', 'MED', 'LIVE']) {"],
    ["set.push({ arm: `ET${arm}`, rep: 1, answer: a.answer.trim() }); else holes.push(`${id} ET${arm}", "set.push({ arm: arm === 'LIVE' ? 'LIVE' : `ET${arm}`, rep: 1, answer: a.answer.trim() }); else holes.push(`${id} ${arm === 'LIVE' ? '' : 'ET'}${arm}"],
    ["        const l = load(`${SP}/temp-live/runs/live38-TDEF-r${rep}.answers.json`)[id];\n        if (isAnswered(l)) set.push({ arm: 'LIVE', rep, answer: l.answer.trim() }); else holes.push(`${id} LIVE r${rep}`);\n", ""],
    ["rng(`blind:et-live:${id}`)", "rng(`blind:et-live-1130:${id}`)"],
    ["fs.mkdirSync(BLIND, { recursive: true });", "fs.mkdirSync(BLIND, { recursive: true });\nfs.mkdirSync(KEYS, { recursive: true });"],
    ["path.join(BLIND, `key.blind-${n + 1}.json`)", "path.join(KEYS, `key.blind-${n + 1}.json`)"],
]);
// ---- analyze: this run's three arms side by side; verdicts read from blind/, keys from keys/
derive('analyze.mjs', [
    ["const rec = { ETLOW: [], ETMED: [], LIVE: [] };", "const rec = { ETLOW: [], ETMED: [], LIVE: [] };\nconst KEYS = path.join(HERE, 'keys');"],
    ["for (const arm of ['LOW', 'MED']) { const A = load(path.join(HERE, 'runs', `live38et-${arm}-r1.answers.json`)) ?? {}; for (const id of IDS) rec[`ET${arm}`].push({ id, ...(A[id] ?? {}) }); }", "for (const arm of ['LOW', 'MED', 'LIVE']) { const A = load(path.join(HERE, 'runs', `live38et-${arm}-r1.answers.json`)) ?? {}; for (const id of IDS) rec[arm === 'LIVE' ? 'LIVE' : `ET${arm}`].push({ id, ...(A[id] ?? {}) }); }"],
    ["for (const rep of [1, 2, 3]) { const A = load(`${SP}/temp-live/runs/live38-TDEF-r${rep}.answers.json`) ?? {}; for (const id of IDS) rec.LIVE.push({ id, rep, ...(A[id] ?? {}) }); }\n", ""],
    ["for (const f of fs.readdirSync(BLIND).filter((f) => /^key\\./.test(f))) Object.assign(key, load(path.join(BLIND, f)));", "for (const f of fs.readdirSync(KEYS).filter((f) => /^key\\./.test(f))) Object.assign(key, load(path.join(KEYS, f)));"],
    ["const of = { ETLOW: 8, ETMED: 8, LIVE: 24, APP: 24 };", "const of = { ETLOW: 8, ETMED: 8, LIVE: 8, APP: 24 };"],
]);
console.log('ok');
