// Tiny known-answer harness shared by the A8 calibration files. Prints one line per case: `ok|FAIL  <name>  <detail>`.
// A case that throws counts as FAIL and prints the first line of the error. Exit code 1 when any case failed.
import './cal-mut/nonet.mjs';          // N1: every cal process has no network and no .env, whoever started it (must stay the first import effect)
export function makeChecker(title) {
    let pass = 0, fail = 0;
    const lines = [];
    const out = (s) => { lines.push(s); console.log(s); };
    out(`# ${title}`);
    const ok = (name, cond, detail = '') => { cond ? pass++ : fail++; out(`${cond ? 'ok  ' : 'FAIL'}  ${name}${detail ? `  [${detail}]` : ''}`); };
    const run = async (name, fn) => {
        try { const r = await fn(); if (r === false) ok(name, false); else if (typeof r === 'string') ok(name, true, r); else ok(name, true); }
        catch (e) { ok(name, false, `threw: ${String(e.message).split('\n')[0].slice(0, 160)}`); }
    };
    /** The case passes when `fn` THROWS and the message matches `rx` (a refusal known answer). */
    const refuses = async (name, fn, rx) => {
        try { await fn(); ok(name, false, 'did not refuse'); }
        catch (e) { const m = String(e.message).split('\n')[0]; ok(name, rx.test(m), `refused: ${m.slice(0, 140)}`); }
    };
    const done = () => { out(`SUMMARY ${pass} ok, ${fail} FAIL`); return { pass, fail, lines }; };
    return { ok, run, refuses, done, out };
}
