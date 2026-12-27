// h40d diagnosis per not-acceptable item: what the app heard and dispatched against the roster text, the source
// (live / whisper), supersede/extend flags, the winner model, the captured prompt's question line, and the in-app
// answer's length. Prints the INTERVIEWER's question texts and counts only: never an answer, never the profile.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
const G = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden';
const R = `${G}/interview60.runs/2026-10-02T11-39-41-h40d`;
const J = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const pairs = J(`${R}/interview60.judge.pairs.json`).items;
const prompts = J(`${R}/interview60.prompts.json`);
const ho = await import(pathToFileURL(`${G}/holdout40.questions.mjs`).href);
const roster = Object.values(ho).find((v) => Array.isArray(v) && v.some?.((x) => x?.id === 'R01'));
const toks = (s) => (String(s).toLowerCase().match(/[a-z0-9.]+/g) ?? []);
const cover = (q, h) => { const H = new Set(toks(h)); const Q = toks(q); return Q.length ? Q.filter((w) => H.has(w)).length / Q.length : 0; };
const ids = process.argv.slice(2).length ? process.argv.slice(2) : ['R33', 'R11F', 'R02F', 'R07F', 'R08', 'R12', 'R13', 'R22F', 'R22'];
for (const id of ids) {
    const p = pairs.find((x) => x.id === id), r = roster.find((x) => x.id === id), c = prompts[id];
    if (!p) { console.log(`${id}: no in-app pair`); continue; }
    const u = String(c?.user ?? '');
    const just = u.indexOf('INTERVIEWER JUST SAID:');
    const block = just >= 0 ? u.slice(just, u.indexOf('YOUR RESPONSE', just)).trim().split('\n').filter((l) => /^\[INTERVIEWER\]/.test(l)).map((l) => l.slice(0, 160)) : [];
    const prev = /PREVIOUS RESPONSES/.test(u);
    const assistantLines = just >= 0 ? u.slice(just).split('\n').filter((l) => /^\[ASSISTANT\]/.test(l)).length : 0;
    console.log(`\n${id} (${r?.level ?? '?'}${r?.chain ? `, follow-up of ${r.chain}` : ''}) source=${p.source} verdict=${p.verdict} superseded=${!!p.superseded} extended=${!!p.extended} answer ${String(p.answer).split(/\s+/).length} words`);
    console.log(`  roster : ${r?.q}`);
    console.log(`  heard  : ${String(p.heard ?? '').slice(0, 220)}  (covers ${(100 * cover(r?.q ?? '', p.heard ?? '')).toFixed(0)}% of the roster words)`);
    console.log(`  prompt : INTERVIEWER lines ${block.length}; ASSISTANT lines ${assistantLines}; PREVIOUS RESPONSES ${prev ? 'yes' : 'no'}; last interviewer line: ${block.at(-1) ?? '(none)'}`);
    if (r?.chain) { const par = roster.find((x) => x.id === r.chain); console.log(`  parent : ${par?.q?.slice(0, 160)}  -> parent words present in the prompt: ${(100 * cover(par?.q ?? '', u.slice(just))).toFixed(0)}%`); }
}
