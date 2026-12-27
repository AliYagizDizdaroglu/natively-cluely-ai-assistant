// Throwaway, read-only: evidence per not-acceptable h40c in-app item, to separate PIPELINE defects
// (what the app fed the model: missing parent, mis-heard question, context steering, no dispatch)
// from MODEL insufficiency (a complete, correct prompt answered badly).
// Per item: scripted question; what the prompt carried (interviewer lines, parent present?, Live
// rendering?, previous-answer preview); in-app grade + reason; the six captured twins on the SAME
// prompt; and the same item on h40b/h40a: in-app, twins, and the BARE arms (roster text, no pipeline).
//   node h40c-miss-diagnosis.mjs [ids...]
import fs from 'node:fs';

const RUNS = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs';
const H = { h40c: '2026-09-29T11-42-00-h40c', h40b: '2026-09-26T11-39-51-h40b', h40a: '2026-09-24T08-20-12-h40a' };
const ids = process.argv.slice(2).length ? process.argv.slice(2) : ['R05', 'R08', 'R14', 'R22', 'R23', 'R02F', 'R04F', 'R09F', 'R11F', 'R22F'];
const AB = { acceptable: 'A', weak: 'w', wrong: 'X' };
const readJ = (f) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null);

function hour(label) {
    const R = `${RUNS}/${H[label]}`;
    const judge = (tag) => readJ(`${R}/interview60.judge${tag ? '.' + tag : ''}.json`);
    return {
        tl: readJ(`${R}/interview60.timeline.json`),
        prompts: readJ(`${R}/interview60.prompts.json`) ?? {},
        inapp: judge(''),
        twinsHigh: ['gemini-3.5-flash-lite_captured-high', 'gemini-3.5-flash-lite_captured-high-r2', 'gemini-3.5-flash-lite_captured-high-r3'].map(judge),
        twinsLow: ['gemini-3.1-flash-lite_captured-low', 'gemini-3.1-flash-lite_captured-low-r2', 'gemini-3.1-flash-lite_captured-low-r3'].map(judge),
        bare: { '3.1': judge('gemini-3.1-flash-lite'), '3.5': judge('gemini-3.5-flash-lite'), '3.1L': judge('gemini-3.1-flash-lite_low'), '3.5H': judge('gemini-3.5-flash-lite_high') },
    };
}
const hrs = Object.fromEntries(Object.keys(H).map((k) => [k, hour(k)]));
const v = (j, id) => (j ? AB[j.items?.[id]?.verdict] ?? '-' : '.');
const inappOf = (h, id) => Object.entries(h.inapp?.items ?? {}).filter(([k, x]) => (x.id ?? k.replace(/#\d+$/, '')) === id).map(([k, x]) => `${k}:${AB[x.verdict]}`).join(',') || 'unanswered';
const words = (s) => new Set(String(s).toLowerCase().match(/[a-z0-9]{4,}/g) ?? []);
function overlap(a, b) { const A = words(a), B = words(b); if (!A.size) return 0; let n = 0; for (const w of A) if (B.has(w)) n++; return n / A.size; }

for (const id of ids) {
    const c = hrs.h40c;
    const item = c.tl.items.find((i) => i.id === id);
    const parentId = /F\d*$/.test(id) ? id.replace(/F\d*$/, '') : null;
    const parent = parentId ? c.tl.items.find((i) => i.id === parentId) : null;
    console.log(`\n==================== ${id}  (${item?.level ?? '?'}, ${item?.topic ?? '?'})`);
    console.log(`Q: ${item?.q}`);
    if (parent) console.log(`parent ${parentId}: ${parent.q}`);
    for (const label of ['h40c', 'h40b', 'h40a']) {
        const h = hrs[label];
        const p = h.prompts[id];
        const user = String(p?.user ?? '');
        const lines = [...user.matchAll(/\[INTERVIEWER\]:\s*([^\n]*)/g)].map((m) => m[1].trim());
        const liveBlock = /THE LIVE LISTENER HEARD/.test(user);
        const prev = (user.match(/PREVIOUS RESPONSES[^\n]*\n1\. "([^\n]*)"/) ?? [])[1] ?? '';
        const parentHit = parent ? Math.max(0, ...lines.map((l) => overlap(parent.q, l))) : null;
        const ownHit = Math.max(0, ...lines.map((l) => overlap(item.q, l)));
        const twH = h.twinsHigh.map((j) => v(j, id)).join('');
        const twL = h.twinsLow.map((j) => v(j, id)).join('');
        const bare = Object.entries(h.bare).map(([k, j]) => `${k}:${v(j, id)}`).join(' ');
        console.log(`  [${label}] in-app ${inappOf(h, id)} | twins HIGH ${twH} LOW ${twL} | bare ${bare}`);
        if (p) console.log(`         prompt: ${lines.length} interviewer line(s); own question words matched ${(ownHit * 100).toFixed(0)}%${parent ? `; parent words in any line ${(parentHit * 100).toFixed(0)}%` : ''}; Live block ${liveBlock ? 'YES' : 'no'}; prev-answer preview ${prev.length} chars`);
        else console.log('         prompt: none captured');
        if (label === 'h40c' && p) {
            console.log(`         interviewer lines: ${lines.map((l) => JSON.stringify(l.slice(0, 110))).join(' || ')}`);
            if (prev) console.log(`         prev preview: ${JSON.stringify(prev.slice(0, 210))}`);
        }
    }
    const reason = (j) => j?.items?.[id]?.reason;
    const r = Object.entries(c.inapp.items).filter(([k, x]) => (x.id ?? k.replace(/#\d+$/, '')) === id).map(([k, x]) => `${k}: ${x.reason}`);
    if (r.length) console.log(`  in-app reason: ${r.join(' | ')}`);
    const tw = [...c.twinsHigh, ...c.twinsLow].map(reason).filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).slice(0, 3);
    if (tw.length) console.log(`  twin reasons (first 3): ${tw.map((x) => x.slice(0, 140)).join(' | ')}`);
}
