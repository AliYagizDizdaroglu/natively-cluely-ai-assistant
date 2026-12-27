// answer-first spike: build the captured-prompt arm files from last night's b1-final capture. NO network. Prints ids/counts/shas.
//   node build-arms.mjs
// C  = the capture byte for byte.  T1/T2 = the same bytes with ONE paragraph inserted right after the first paragraph of the SPOKEN section
//      (before "If, and ONLY if, ..."), so the length rule, the structure section and the CUES FIRST rule are untouched and the cue block stays first.
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs/2026-10-11T18-43-32-b1-final/interview60.prompts.json';
const sha12 = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 12);

export const ANCHOR = 'Never sacrifice the core technical claim to save words.\n\nIf, and ONLY if,';
export const PARAGRAPHS = {
    T1: 'Open with the answer itself \u2014 the command, the choice, the name, the number \u2014 then add only the support that is needed. No preamble: never restate or paraphrase the question, no \'To <do X>, you can\u2026\', no filler or summary closer.',
    // T2 is written after T1's result (see SPIKE-REPORT.md); built only when T2.txt exists
};
if (fs.existsSync(path.join(HERE, 'T2.txt'))) PARAGRAPHS.T2 = fs.readFileSync(path.join(HERE, 'T2.txt'), 'utf8').trim();

const C = JSON.parse(fs.readFileSync(SRC, 'utf8'));
const ids = Object.keys(C);
const count = (s, sub) => s.split(sub).length - 1;
const out = { C };
for (const [arm, para] of Object.entries(PARAGRAPHS)) {
    const A = {};
    for (const id of ids) {
        const s = C[id].system;
        if (count(s, ANCHOR) !== 1) throw new Error(`${id}: anchor occurs ${count(s, ANCHOR)} times, need 1`);
        A[id] = { ...C[id], system: s.replace(ANCHOR, `Never sacrifice the core technical claim to save words.\n\n${para}\n\nIf, and ONLY if,`) };
        if (A[id].user !== C[id].user) throw new Error('user changed');
        if (A[id].system.length !== s.length + para.length + 2) throw new Error(`${id}: length delta wrong`);
    }
    out[arm] = A;
}
// SPOKEN section sha (region from its header to the end of the __MORE__ rules) for the record
const s0 = C[ids[0]].system, a = s0.indexOf('[SPOKEN LENGTH + OPTIONAL DEPTH]'), b = s0.indexOf('no __MORE__ block at all.'.replace('no', 'NO'), a) + 'NO __MORE__ block at all.'.length;
const spokenRegion = s0.slice(a, b);
console.log('ids', ids.length, '| SPOKEN region sha12', sha12(spokenRegion), '(chars', spokenRegion.length + ')', '| same region in all 42:', ids.every((i) => C[i].system.includes(spokenRegion)));
fs.mkdirSync(path.join(HERE, 'arms'), { recursive: true });
for (const [arm, A] of Object.entries(out)) {
    const f = path.join(HERE, 'arms', `captured.${arm}.json`);
    fs.writeFileSync(f, JSON.stringify(A, null, 1));
    console.log(arm, 'sha12', sha12(fs.readFileSync(f)), arm === 'C' ? '' : `paragraph: ${PARAGRAPHS[arm]}`);
}
const cueIds = ids.filter((i) => C[i].system.includes('[CUES FIRST]'));
console.log('captures carrying the cue rule:', cueIds.length, cueIds.join(','));
