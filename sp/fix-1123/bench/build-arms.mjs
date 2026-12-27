// Build the two captured-prompt files. NO network, NO model. Prints counts and shas only, never prompt text.
//   C = the 44 captures of 2026-11-22 byte for byte;  T = C with "\n" + RULE inserted before the anchor in each system prompt.
// REFUSES unless: the anchor occurs exactly once; line count +1; exactly one added line, equal to the rule; the user turn and all other fields unchanged.
//   node build-arms.mjs --design cut1|full
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SRC, RULE, ANCHOR, D, DESIGNS, REG_SHA12, REGISTRATION, registrationSha12, sha12, sha256, writeJsonNew, loadLive40, expectedIds, count, distShas } from './common.mjs';

/** The T system text of one capture. Pure; throws, naming what was violated, unless the insertion is exactly the registered change. */
export function transformSystem(id, system) {
    const n = count(system, ANCHOR);
    if (n !== 1) throw new Error(`${id}: the anchor occurs ${n} times, need exactly 1`);
    return system.replace(ANCHOR, () => `\n${RULE}${ANCHOR}`);
}
/** Gate: how T differs from C for one capture, as numbers. Throws unless exactly the one rule line was added. */
export function diffGate(id, c, t) {
    const cl = c.system.split('\n'), tl = t.system.split('\n');
    if (tl.length !== cl.length + 1) throw new Error(`${id}: line count ${cl.length} -> ${tl.length}, need +1`);
    let i = 0; while (i < cl.length && cl[i] === tl[i]) i++;
    if (tl[i] !== RULE) throw new Error(`${id}: the added line is not the rule`);
    if (tl[i + 1] !== ANCHOR.slice(1)) throw new Error(`${id}: the rule is not immediately before the anchor line`);
    if (JSON.stringify(cl.slice(i)) !== JSON.stringify(tl.slice(i + 1))) throw new Error(`${id}: more than the one rule line differs`);
    if (t.system.length - c.system.length !== RULE.length + 1) throw new Error(`${id}: ${t.system.length - c.system.length} chars added, need ${RULE.length + 1}`);
    for (const k of Object.keys(c)) if (k !== 'system' && JSON.stringify(c[k]) !== JSON.stringify(t[k])) throw new Error(`${id}: field ${k} changed`);
    if (Object.keys(c).length !== Object.keys(t).length) throw new Error(`${id}: field set changed`);
    return { lines: cl.length, addedAt: i + 1, added: RULE.length + 1 };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const refuse = (m) => { console.log(`REFUSED: ${m}`); process.exit(2); };
    const di = process.argv.indexOf('--design');
    const design = di >= 0 ? process.argv[di + 1] : null;
    if (!DESIGNS[design]) refuse('--design cut1|full is required (cut1 is the registered plan)');
    const regSha = registrationSha12();
    if (regSha !== REG_SHA12) refuse(`registration sha ${regSha} is not the one this bench was built for (${REG_SHA12}); update common.mjs only after reading the changes`);
    const raw = fs.readFileSync(SRC);
    const all = JSON.parse(raw.toString('utf8'));
    let ids; try { ids = expectedIds(await loadLive40(), all); } catch (e) { refuse(e.message); }
    if (!ids.every((i) => all[i]?.system && all[i]?.user)) refuse('a capture lacks system or user');
    const C = {}, T = {}, gate = {};
    try {
        for (const id of ids) { C[id] = all[id]; T[id] = { ...all[id], system: transformSystem(id, all[id].system) }; gate[id] = diffGate(id, C[id], T[id]); }
        for (const id of ids) if (count(all[id].user, ANCHOR) !== 0) throw new Error(`${id}: the user turn contains the anchor`);
    } catch (e) { refuse(e.message); }
    const fC = path.join(D.arms, 'captured.C.json'), fT = path.join(D.arms, 'captured.T.json');
    if (fs.existsSync(D.design)) refuse(`${D.design} exists: arms are built once`);
    writeJsonNew(fC, C); writeJsonNew(fT, T);
    const shapes = new Set(Object.values(gate).map((g) => `${g.lines}/${g.addedAt}/${g.added}`));
    const manifest = { builtAt: new Date().toISOString(), design, ids: ids.length, registrationSha12: regSha, srcSha256: sha256(raw), srcCaptures: Object.keys(all).length, capturedSha12: sha12(fs.readFileSync(fC)), transformedSha12: sha12(fs.readFileSync(fT)), ruleChars: RULE.length, distSha16: distShas(), shapes: [...shapes], gate };
    fs.writeFileSync(path.join(D.arms, 'manifest.json'), JSON.stringify(manifest, null, 1));
    fs.writeFileSync(D.design, JSON.stringify({ design, at: manifest.builtAt }));
    fs.appendFileSync(D.ledger, JSON.stringify({ event: 'registration', sha12: regSha, design, at: manifest.builtAt }) + '\n');
    console.log(`arms: C ${ids.length} captures (sha12 ${manifest.capturedSha12}); T ${ids.length} (sha12 ${manifest.transformedSha12}); design ${design}; registration ${regSha} recorded in the ledger`);
    console.log(`gate: every capture: anchor once, +1 line, ${RULE.length + 1} chars added, user turn and other fields identical; (lines/addedAt/added) variants: ${[...shapes].join(' ')}`);
    console.log(`dist sha16: ${JSON.stringify(manifest.distSha16)}`);
}
