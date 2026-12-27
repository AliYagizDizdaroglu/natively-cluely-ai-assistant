// Throwaway (I1 verification): compares userA of s50l-gated.json with s50m-gated.json per id. Prints ids,
// booleans, lengths and sha12 only — never prompt text (the prompts carry the user's profile).
import fs from 'node:fs';
import { createHash } from 'node:crypto';
const C = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/followup-context';
const sha12 = (s) => createHash('sha256').update(s).digest('hex').slice(0, 12);
const L = JSON.parse(fs.readFileSync(`${C}/s50l-gated.json`, 'utf8'));
const M = JSON.parse(fs.readFileSync(`${C}/s50m-gated.json`, 'utf8'));
const PREVIEW_HEAD = '\n\nPREVIOUS RESPONSES (Avoid Repetition):\n';
// Strips the PREVIOUS RESPONSES part (up to the next blank-line-separated section) if present.
function stripPreview(u) {
    const i = u.indexOf(PREVIEW_HEAD);
    if (i < 0) return { s: u, had: false };
    const j = u.indexOf('\n\n', i + PREVIEW_HEAD.length);
    return { s: u.slice(0, i) + (j < 0 ? '' : u.slice(j)), had: true };
}
console.log(`s50l ids: ${Object.keys(L).length}; s50m ids: ${Object.keys(M).length}`);
const rows = { identical: [], previewOnly: [], different: [] };
for (const id of Object.keys(L)) {
    const a = L[id], b = M[id];
    if (!b) { console.log(`${id}\tNOT IN s50m`); continue; }
    const same = a.userA === b.userA;
    const pa = stripPreview(a.userA), pb = stripPreview(b.userA);
    const sameNoPreview = pa.s === pb.s;
    const sameBlock = a.block === b.block;
    const sameSystem = a.system === b.system;
    const cls = same ? 'identical' : sameNoPreview ? 'previewOnly' : 'different';
    rows[cls].push(id);
    console.log(`${id}\t${a.kind}\tuserA same=${same}\tsameExceptPreview=${sameNoPreview}\tpreview l/m=${pa.had}/${pb.had}\tlen l/m=${a.userA.length}/${b.userA.length}\tblock same=${sameBlock} sha12 l/m=${sha12(a.block)}/${sha12(b.block)}\tsystem same=${sameSystem}`);
}
console.log(`identical: ${rows.identical.join(' ')}`);
console.log(`identical except preview: ${rows.previewOnly.join(' ')}`);
console.log(`different: ${rows.different.join(' ')}`);
