// Throwaway: what the model was actually ASKED vs the roster. From the captured prompt's user
// message take the interviewer lines after the last [ASSISTANT] line (the dispatched turn) and
// the Live listener's text; report roster tokens missing from each, numbers first.
// usage: node qgap.mjs <run-dir>
import fs from 'node:fs';
import path from 'node:path';
const PROJ = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const { SCENARIO50 } = await import(`file:///${PROJ}/electron/test/golden/scenario50.questions.mjs`);
const dir = process.argv[2];
const P = JSON.parse(fs.readFileSync(path.join(dir, 'interview60.prompts.json'), 'utf8'));
const byId = new Map(SCENARIO50.map((i) => [i.id, i]));
const tok = (s) => (s ?? '').toLowerCase().replace(/(\d),(\d)/g, '$1$2').replace(/%/g, ' percent').replace(/[^a-z0-9.\s]/g, ' ').replace(/\.(\s|$)/g, ' ').split(/\s+/).filter((w) => w.length > 2 || /\d/.test(w));
const SHOW = new Set((process.argv[3] || '').split(',').filter(Boolean));
let totalMissing = 0, numMissing = 0;
for (const id of Object.keys(P).sort()) {
    const item = byId.get(id); if (!item) continue;
    const u = P[id].user;
    const said = u.split('INTERVIEWER JUST SAID:')[1]?.split(/THE LIVE LISTENER HEARD|YOUR RESPONSE AS THE CANDIDATE/)[0] ?? '';
    const lines = said.split('\n').map((l) => l.trim()).filter(Boolean);
    let lastAsst = -1; lines.forEach((l, i) => { if (l.startsWith('[ASSISTANT]')) lastAsst = i; });
    const turn = lines.slice(lastAsst + 1).filter((l) => l.startsWith('[INTERVIEWER]')).map((l) => l.replace('[INTERVIEWER]:', '')).join(' ');
    const live = u.split(/THE LIVE LISTENER HEARD[^\n]*\n/)[1]?.split(/\n\s*\n/)[0]?.trim() ?? '';
    const rt = tok(item.q);
    const have = new Set(tok(turn)), haveLive = new Set(tok(live));
    const missT = [...new Set(rt)].filter((w) => !have.has(w));
    const missBoth = missT.filter((w) => !haveLive.has(w));
    const nums = missT.filter((w) => /\d/.test(w));
    totalMissing += missT.length; numMissing += nums.length;
    if (!missT.length && !SHOW.has(id)) continue;
    console.log(`${id.padEnd(7)} roster ${String(rt.length).padStart(2)}w  turn ${String(tok(turn).length).padStart(2)}w  live ${live ? String(tok(live).length).padStart(2) + 'w' : ' --'}  missing-from-transcript ${String(missT.length).padStart(2)}${nums.length ? ' NUMS:' + nums.join(',') : ''}  missing-from-both ${missBoth.length}${missBoth.length ? ': ' + missBoth.join(' ') : ''}`);
    if (SHOW.has(id) || missT.length) { console.log(`    roster: ${item.q}`); console.log(`    turn:   ${turn.trim()}`); if (live) console.log(`    live:   ${live.replace(/\s+/g, ' ')}`); }
}
console.log(`\ntotal roster tokens missing from the transcript: ${totalMissing} (numbers: ${numMissing})`);
