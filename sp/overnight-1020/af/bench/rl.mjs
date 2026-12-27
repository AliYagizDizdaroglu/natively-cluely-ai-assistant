// rl.mjs: the "restating opener" (RL) metric of SPEC-answer-first rev 2a section 3.1, as PURE functions (no files, no network, no model). Reported only in the S5 plan (never a bar).
// Text = the spoken answer after the built chain (pipeline) or the shown Live text. Question = the item's roster text.
export const STOP = 'a an the to of in on for with and or but is are was were be been it its this that these those i you we they he she me us my your our do does did can could would should will how what why when where which who if so as at by from about into not have has had'.split(' ');
const STOPSET = new Set(STOP);
const ABBR = new Set(['e.g.', 'i.e.', 'etc.', 'vs.']);
export const tokens = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(/\s+/).filter(Boolean);
const ws = (c) => c !== undefined && /\s/.test(c);

/** First sentence per spec 3.1: first boundary index i, then capped at the first 25 whitespace tokens. */
export function firstSentence(text) {
    const t = String(text);
    let end = t.length;
    for (let i = 0; i < t.length; i++) {
        const c = t[i], nx = t[i + 1];
        if ('.?!'.includes(c) && (i === t.length - 1 || ws(nx))) {
            const tok = t.slice(0, i + 1).split(/\s+/).pop().toLowerCase();
            if (ABBR.has(tok)) continue;
            end = i + 1; break;
        }
        if (';:'.includes(c) && ws(nx)) { end = i + 1; break; }
        if (c === ' ' && '-–—'.includes(nx ?? '\0') && t[i + 2] === ' ') { end = i; break; }
    }
    const cut = t.slice(0, end), parts = cut.match(/\S+/g) ?? [];
    return parts.length > 25 ? parts.slice(0, 25).join(' ') : cut;
}
/** Longest contiguous token run shared by a and b: { len, nonstop } (ties: the run with the most non-stopwords). */
export function longestRun(a, b) {
    let best = { len: 0, nonstop: 0 };
    for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) {
        let k = 0, ns = 0;
        while (i + k < a.length && j + k < b.length && a[i + k] === b[j + k]) { if (!STOPSET.has(a[i + k])) ns++; k++; if (k > best.len || (k === best.len && ns > best.nonstop)) best = { len: k, nonstop: ns }; }
    }
    return best;
}
export function restating(question, text) {
    const q = tokens(question), f = tokens(firstSentence(text));
    const run = longestRun(q, f);
    const a = run.len >= 4 && run.nonstop >= 2;
    const b = f[0] === 'to' && f.length > 1 && !STOPSET.has(f[1]) && q.includes(f[1]);
    return { rl: a || b, a, b, runLen: run.len, runNonstop: run.nonstop };
}
export const rl = (question, text) => restating(question, text).rl;

// ---- mutant templates for the calibration (spec 3.1, calibration 2)
const LEAD = new Set(['how', 'what', 'why', 'when', 'where', 'which', 'who', 'whom', 'whose', 'do', 'does', 'did', 'can', 'could', 'would', 'should', 'will', 'is', 'are', 'was', 'were', 'have', 'has', 'had']);
/** (A) "To " + the question minus its leading wh-word/auxiliary run + ", you can " + answer */
export function mutantA(question, answer) {
    const w = String(question).trim().replace(/[?.!]+$/, '').split(/\s+/);
    let i = 0; while (i < w.length - 1 && LEAD.has(w[i].toLowerCase())) i++;
    return `To ${w.slice(i).join(' ')}, you can ${answer}`;
}
/** (B) "So, " + a 4-token question run with >= 2 non-stopwords + ": " + answer; null when the question has no such run */
export function mutantB(question, answer) {
    const w = String(question).trim().replace(/[?.!,;:]+/g, '').split(/\s+/).filter(Boolean);
    for (let i = 0; i + 4 <= w.length; i++) { const run = w.slice(i, i + 4); if (tokens(run.join(' ')).length === 4 && tokens(run.join(' ')).filter((t) => !STOPSET.has(t)).length >= 2) return `So, ${run.join(' ')}: ${answer}`; }
    return null;
}
