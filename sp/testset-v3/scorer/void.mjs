// Void rules (SPEC S1). Void = void FOR QUALITY; reliability still counts. Also usable alone on a drill folder: node void.mjs <dir> [--expect-fault router-out] [--must-fire router,writers]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const WRITERS = /gemini-3\.\d-flash-lite/;
/** Faults made outside the app, with the log line that proves they took effect. */
const OUTSIDE = { 'router-out': /\[Router\] session connect model=gemini-0-none/ };
const stamp = (l) => { const t = Date.parse(l.slice(0, 24)); return Number.isNaN(t) ? null : t; };

/** mustFire: the drill's list of parts that must show an `out fired` line (drills.json). Without it every armed part must, and `google` proves nothing. */
export function faultProblems(lines, expected = [], mustFire = null) {
    const out = [], has = (re) => lines.some((l) => re.test(l));
    const fired = (p) => has(new RegExp(`\\[Drill\\] out fired part=${p}\\b`));
    if (has(/\[Drill\] refused reason=/)) out.push('a drill switch was refused by the app');
    for (const l of lines) {
        let m;
        if ((m = /\[Drill\] armed gemini-fail (\S+)/.exec(l))) { for (const spec of m[1].split(',')) { const [kind, n] = spec.split('@'); if (!has(new RegExp(`\\[Drill\\] gemini-fail answer=${n} kind=${kind}\\b`))) out.push(`fault did not fire: gemini-fail ${spec}`); } }
        if ((m = /\[Drill\] out armed (\S+)/.exec(l))) {
            const parts = m[1].split(',');
            if (!mustFire && parts.includes('google')) out.push('fault not proven: out google is armed and no must-fire list was given');
            for (const p of mustFire ?? parts.filter((x) => x !== 'google')) if (!fired(p)) out.push(`fault did not fire: out ${p}`);
        }
        else if ((m = /\[Drill\] armed (?!gemini)(\S+)/.exec(l))) { for (const spec of m[1].split(',')) { const f = spec.split('@')[0]; if (!has(new RegExp(`\\[Drill\\] ${f}(?! skipped)(\\s|$)`))) out.push(`fault did not fire: ${f}`); } }
    }
    // a must-fire list with nothing armed at all: the switch never reached the app
    if (mustFire && !has(/\[Drill\] out armed /)) out.push(...mustFire.filter((p) => !fired(p)).map((p) => `fault did not fire: out ${p}`));
    for (const f of expected) {
        const re = OUTSIDE[f] ?? new RegExp(`\\[Drill\\] (out fired part=)?${f}\\b`);
        if (!has(re)) out.push(`fault did not fire: ${f}`);
    }
    return out;
}

/**
 * log: the run's debug log ('' when there is none). window: [from, to] ms of play (null = whole log).
 * Returns { reasons: [..], groqOutMinute: n|null }.
 */
export function voidRules({ log, window = null, version = null, expected = [], mustFire = null, gateCode = 0, rosterProblems = [] }) {
    const reasons = [], lines = log.split(/\r?\n/);
    if (!log.trim()) return { reasons: ['the app never ran (no log)', ...expected.map((f) => `fault did not fire: ${f}`)], groqOutMinute: null };
    const inPlay = (l) => { if (!window) return true; const t = stamp(l); return t !== null && t >= window[0] && t <= window[1]; };
    // Google's day limit of a WRITER. Groq running out never voids Version 1: that is its real state.
    const limit = lines.filter((l) => /GenerateRequestsPerDay/.test(l) && WRITERS.test(l) && inPlay(l)).length;
    if (limit) reasons.push(`Google's day limit of a writer was hit during play (${limit} refusals)`);
    // a refusal in other words than the two known quota names: nobody knows what was lost
    const other = lines.filter((l) => WRITERS.test(l) && /failed before (its )?first token/.test(l) && /RESOURCE_EXHAUSTED|\b429\b|quota/i.test(l) && !/GenerateRequestsPer(Day|Minute)/.test(l) && inPlay(l)).length;
    if (other) reasons.push(`a writer was refused ${other} times for a reason this scorer does not know`);
    reasons.push(...faultProblems(lines, expected, mustFire));
    if (gateCode) reasons.push(`the machine check failed (code ${gateCode})`);
    if (version) {
        const seen = lines.flatMap((l) => { const m = /\[Main\] pipeline version: (\d)/.exec(l); return m ? [+m[1]] : []; });
        const got = seen.at(-1) ?? 1;   // Version 1 builds write no line
        if (got !== version) reasons.push(`wrong version: the log shows ${got}, expected ${version}`);
    }
    reasons.push(...rosterProblems);
    const groq = lines.find((l) => /\[GroqDetectionClient\] HTTP 429/.test(l) && inPlay(l));
    return { reasons, groqOutMinute: groq && window ? Math.round((stamp(groq) - window[0]) / 60_000) : null };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const [dir, ...rest] = process.argv.slice(2);
    const expected = rest.flatMap((a, i) => (a === '--expect-fault' ? [rest[i + 1]] : []));
    const file = ['natively_debug.log', 'm1.debug.log'].map((f) => path.join(dir, f)).find((f) => fs.existsSync(f));
    const must = rest.indexOf('--must-fire') >= 0 ? rest[rest.indexOf('--must-fire') + 1].split(',') : null;
    const v = voidRules({ log: file ? fs.readFileSync(file, 'utf8') : '', expected, mustFire: must });
    console.log(v.reasons.length ? `VOID: ${v.reasons.join('; ')}` : 'not void');
    process.exit(v.reasons.length ? 1 : 0);
}
