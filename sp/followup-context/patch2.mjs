// Throwaway: selector fixes — containment-only guard against the current question, window
// excludes the pinned line, 'reference' = parent + grandparent, parent cap 450.
import fs from 'node:fs';
let s = fs.readFileSync('earlierQuestions.ref.mjs', 'utf8');
const rep = (a, b) => { if (!s.includes(a)) throw new Error('missing: ' + a.slice(0, 70)); s = s.replace(a, b); };

rep(`export const SEARCH_CUES = new Set(['callback', 'reference']);`, `export const SEARCH_CUES = new Set(['callback']);          // the key-term search runs only on an explicit reference
export const GRANDPARENT_CUES = new Set(['reference']);      // "extend that design": the question two back, no search`);
rep(`export const PARENT_MAX_AGE_MS = 300_000;   // as 6c50ec3: longest roster gap (180 s) + answer + clip, with room`, `export const PARENT_MAX_AGE_MS = 300_000;   // as 6c50ec3: longest roster gap (180 s) + answer + clip, with room
export const GRANDPARENT_MAX_AGE_MS = 600_000; // main -> follow-up (60 s) -> main: the main two back is ~250-300 s old`);
rep(`export const PARENT_MAX_CHARS = 400;        // 99 of 100 scenario50 questions fit whole; the reference can sit at the end`, `export const PARENT_MAX_CHARS = 450;        // every scenario50 question (max 407 chars) fits whole with STT filler; the reference can sit at its end`);

const oldSel = s.slice(s.indexOf('/**\n * answered: [{ text, timestamp }]'), s.indexOf('// ── Formatter'));
const newSel = `/**
 * answered: [{ text, timestamp }] — the pinned questions the app answered this session, in
 * delivery order (oldest first). windowLines: the [INTERVIEWER] texts already in the prompt's
 * transcript BEFORE the pinned current question (the pinned line itself excluded). Returns the
 * lines to show, oldest first, parent last; [] when nothing qualifies.
 */
export function selectEarlier(current, cue, answered, windowLines, now) {
    if (!answered?.length) return { lines: [], skipped: 0, parent: null, callbacks: [] };
    const norm = (t) => t.toLowerCase().replace(/\\s+/g, ' ').trim();
    // The current question itself (a re-ask, or the same text stored twice): containment only —
    // the reconciler's 50% overlap would drop a callback's own referent.
    const isCurrent = (text) => { const a = norm(text), b = norm(current); return a.length >= 3 && b.length >= 3 && (a === b || a.includes(b) || b.includes(a)); };
    const inWindow = (text) => windowLines.some((l) => sameAnchor(l, text));
    const usable = (text) => !!text?.trim() && !isCurrent(text) && !inWindow(text);
    let skipped = 0;
    const last = answered[answered.length - 1];
    let parent = null;
    if (last.text?.trim() && now - last.timestamp <= PARENT_MAX_AGE_MS) {
        if (usable(last.text)) parent = last.text.trim(); else skipped++;
    }
    let callbacks = [];
    if (GRANDPARENT_CUES.has(cue) && answered.length >= 2) {
        const gp = answered[answered.length - 2];
        if (gp.text?.trim() && now - gp.timestamp <= GRANDPARENT_MAX_AGE_MS) {
            if (usable(gp.text) && !(parent && sameAnchor(parent, gp.text))) callbacks = [gp.text.trim()]; else skipped++;
        }
    }
    if (SEARCH_CUES.has(cue)) {
        const texts = answered.map((a) => a.text ?? '');
        const scored = [];
        for (let i = answered.length - 2; i >= 0; i--) {
            const c = answered[i].text?.trim();
            if (!c) continue;
            const shared = sharedRareTerms(current, c, texts);
            if (!shared.length) continue;
            if (!usable(c) || (parent && sameAnchor(parent, c)) || scored.some((s) => sameAnchor(s.text, c))) { skipped++; continue; }
            scored.push({ text: c, score: shared.length, i, shared });
        }
        scored.sort((a, b) => b.score - a.score || b.i - a.i); // more shared rare terms first, then more recent
        callbacks = scored.slice(0, MAX_CALLBACKS).sort((a, b) => a.i - b.i).map((s) => s.text); // oldest first
    }
    const lines = [...callbacks.map((c) => clip(c, CALLBACK_MAX_CHARS)), ...(parent ? [clip(parent, PARENT_MAX_CHARS)] : [])];
    return { lines, skipped, parent, callbacks };
}

`;
s = s.replace(oldSel, newSel);
fs.writeFileSync('earlierQuestions.ref.mjs', s);

let g = fs.readFileSync('gate-report.mjs', 'utf8');
const rep2 = (a, b) => { if (!g.includes(a)) throw new Error('missing: ' + a.slice(0, 70)); g = g.replace(a, b); };
rep2(`    const sel = g.fires ? selectEarlier(current, g.cue, answered, windowLines, at) : { lines: [], skipped: 0, parent: null, callbacks: [] };`,
     `    const sel = g.fires ? selectEarlier(current, g.cue, answered, windowLines.slice(0, -1), at) : { lines: [], skipped: 0, parent: null, callbacks: [] };`);
rep2(`    const windowLines = [...kept.map((l) => INTERVIEWER_LINE.exec(l)?.[1]).filter(Boolean), c.q];`, `    const windowLines = kept.map((l) => INTERVIEWER_LINE.exec(l)?.[1]).filter(Boolean);`);
rep2(`    const selectedRef = sel.callbacks.some((k) => sameAnchor(k, refText) || sharedRareTerms(refText, k, []).length >= 2);`, `    const selectedRef = sel.callbacks.some((k) => sameAnchor(k, refText));`);
fs.writeFileSync('gate-report.mjs', g);
console.log('patched');
