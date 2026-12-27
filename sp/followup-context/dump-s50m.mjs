// Throwaway: text-only dump of the s50m captured prompts, timeline and one answers entry.
// No model calls. Reads MAIN read-only.
import fs from 'node:fs';
import path from 'node:path';

const MAIN = 'C:\\Users\\sotka\\OneDrive\\Masaüstü\\natively-cluely-ai-assistant';
const RUN = path.join(MAIN, 'electron', 'test', 'golden', 'interview60.runs', '2026-09-22T08-22-50-s50m');
const PROMPTS = JSON.parse(fs.readFileSync(path.join(RUN, 'interview60.prompts.json'), 'utf8'));
const TL = JSON.parse(fs.readFileSync(path.join(RUN, 'interview60.timeline.json'), 'utf8'));

const BEFORE_MARKER = 'INTERVIEWER JUST SAID:\n';
const AFTER_MARKERS = ['\n\nTHE LIVE LISTENER', '\n\nYOUR RESPONSE'];
function splitUser(user) {
    const mi = user.indexOf(BEFORE_MARKER);
    if (mi < 0) return null;
    const before = user.slice(0, mi + BEFORE_MARKER.length);
    const rest = user.slice(mi + BEFORE_MARKER.length);
    const hits = AFTER_MARKERS.map((m) => rest.indexOf(m)).filter((i) => i >= 0);
    const idx = hits.length ? Math.min(...hits) : rest.length;
    return { before, block: rest.slice(0, idx), after: rest.slice(idx) };
}

const ids = Object.keys(PROMPTS);
console.log(`ids (${ids.length}): ${ids.join(' ')}`);
console.log('');
console.log('id | user chars | system chars | keys | prevResponses | interviewer lines | other lines | live block | block lines');
for (const id of ids) {
    const p = PROMPTS[id];
    const s = splitUser(p.user ?? '');
    if (!s) { console.log(`${id} | NO MARKER | keys=${Object.keys(p).join(',')}`); continue; }
    const lines = s.block.split('\n').map((l) => l.trim()).filter(Boolean);
    const intv = lines.filter((l) => /^\[INTERVIEWER\]:/.test(l)).length;
    const prev = (p.user.match(/^\d+\. "/gm) ?? []).length;
    const live = s.after.startsWith('\n\nTHE LIVE LISTENER') ? 'yes' : 'no';
    console.log(`${id} | ${p.user.length} | ${(p.system ?? '').length} | ${Object.keys(p).join(',')} | ${prev} | ${intv} | ${lines.length - intv} | ${live} | ${lines.map((l) => l.slice(0, 70).replace(/\|/g, '/')).join('  //  ')}`);
}

console.log('\n===== S1Q04F full user =====');
console.log(PROMPTS['S1Q04F']?.user);
console.log('\n===== S1Q04F keys/other fields =====');
for (const [k, v] of Object.entries(PROMPTS['S1Q04F'] ?? {})) if (k !== 'user' && k !== 'system') console.log(k, JSON.stringify(v).slice(0, 300));
console.log('\n===== S1Q04 (parent) block =====');
console.log(splitUser(PROMPTS['S1Q04']?.user ?? '')?.block);

console.log('\n===== timeline keys =====');
console.log(Object.keys(TL));
console.log('startedAt', TL.startedAt, 'items', TL.items?.length);
console.log('first item keys', Object.keys(TL.items?.[0] ?? {}));
for (const it of TL.items ?? []) {
    console.log(`${it.id}\t${it.startedMs ?? it.at ?? ''}\t${it.endedMs ?? ''}\t${it.level ?? ''}\t${it.chain ?? ''}\t${(it.q ?? '').slice(0, 60)}`);
}

console.log('\n===== answers entry shape (captured-low) =====');
const ans = JSON.parse(fs.readFileSync(path.join(RUN, 'interview60.answers.gemini-3.1-flash-lite_captured-low.json'), 'utf8'));
console.log('top keys', Object.keys(ans).slice(0, 5), '...', Object.keys(ans).length);
const e = ans['S1Q04F'] ?? ans[Object.keys(ans)[0]];
for (const [k, v] of Object.entries(e ?? {})) console.log(k, JSON.stringify(v).slice(0, 200));
