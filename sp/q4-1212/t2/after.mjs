// AFTER: replay stored typed/screenshot answers through the REAL guardChatStream (bundled from the worktree), 1-3 chunk splits.
// Prints ids, counts and timings only, never answer text. usage: node after.mjs <bundle.cjs> <stored.json>
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
process.env.NATIVELY_ANSWER_GUARD = '1';
const { guardChatStream } = require(process.argv[2]);
const stored = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));
const LEAD = /^[\s*#>_`"'-]+/;   // only to name the expected kind for the BEFORE comparison (same classifier as before.mjs)
const PATTERNS = [
    ['meta_subject', /^(?:the )?(?:user|interviewer)(?:'s)?(?:\s+[\w,]+){0,3}?\s+(?:is (?:asking|looking for|requesting|testing|probing|wondering)|asks|asked|wants|wanted|needs|would like)\b/i],
    ['meta_thinking', /^(?:the current )?thinking\b\s*(?:\.\.\.|â€¦|:|reveals|process)/i],
    ['error_object', /^(?:json\s*)?[{[]\s*"(?:error|code|status)"\s*:/i],
];
const before = (t) => { const h = t.replace(LEAD, '').slice(0, 160); for (const [k, re] of PATTERNS) if (re.test(h)) return k; return null; };
const splits = (t) => [[t], [t.slice(0, Math.ceil(t.length / 2)), t.slice(Math.ceil(t.length / 2))], [t.slice(0, 5), t.slice(5, Math.ceil(t.length / 2)), t.slice(Math.ceil(t.length / 2))]];
async function* gen(cs) { for (const c of cs) yield c; }
const trips = [], held = [], changed = [], byKind = {}, byAction = {}, alteredTripped = [];
let n = 0, replays = 0, noisy = 0;
for (const a of stored) {
    n++;
    const expected = before(a.text);
    for (const cs of splits(a.text)) {
        replays++;
        const lines = [];
        let out = '';
        const t0 = performance.now();
        for await (const t of guardChatStream(gen(cs), 'typed', (l) => lines.push(l))) out += t;
        const ms = performance.now() - t0;
        const tripLine = lines.find((l) => l.startsWith('guard: trip'));
        const kind = tripLine ? /kind=(\w+)/.exec(tripLine)[1] : null;
        const action = tripLine ? /action=([A-Za-z-]+)/.exec(tripLine)[1] : 'pass';
        if (expected !== null) { const k = kind + '/' + action; byAction[k] = (byAction[k] || 0) + 1; if (out !== a.text) alteredTripped.push(a.id); }
        if (kind !== expected) noisy++;            // the guard disagreed with the BEFORE classifier
        if (expected === null) { held.push(ms); if (out !== a.text) changed.push(a.id); }
        else if (cs.length === 1) { trips.push(`chat id=${a.id}`); byKind[kind] = (byKind[kind] || 0) + 1; }
    }
}
held.sort((x, y) => x - y);
const q = (p) => held[Math.min(held.length - 1, Math.floor(p * held.length))].toFixed(2);
console.log('answers', n, 'replays', replays, '(1-3 chunk splits each)');
console.log('trips', trips.length, JSON.stringify(byKind), trips.join(','));
console.log('trips by kind/action (all splits):', JSON.stringify(byAction), '| tripped answers whose output differs from the original:', [...new Set(alteredTripped)].join(',') || 'none');
console.log('kind disagreements vs BEFORE classifier:', noisy);
console.log('clean replays', held.length, 'wrapper time ms p50', q(0.5), 'p90', q(0.9), 'max', held[held.length - 1].toFixed(2));
console.log('clean answers whose output changed (byte compare):', new Set(changed).size, [...new Set(changed)].join(','));
