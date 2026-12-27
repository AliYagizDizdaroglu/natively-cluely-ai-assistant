// 2026-11-25: SPEC-qwen-fallback 4.4. Derived from fix-1123/grade-1123/tally.mjs (verdictOf counts), now split per writer.
// Counts and ids only. No answer or question text is printed.
//
//   node tally.mjs --sidecar <run>/interview60.judge.answeredBy.json --verdicts <verdicts.json> [--verdicts <more.json>]
//       acceptable/weak/wrong per answeredBy (null -> "none"), plus a row `qwen-local n=<k>` (0 when absent).
//       The join is by KEY (W01, W01#2), not by id: a doubled item has two writers.
//   node tally.mjs --calibrate <run-dir>
//       Deterministic: for every pair with an answer, answeredBy must equal the model of the LAST
//       `verbal hedge: won by <m> at` line inside the same window (after the pair's start line, before its
//       claimed full line). Bar: 100 % agreement; per-model counts must equal the per-pair sum. Read-only.
//
// JUDGE_MJS overrides the judge module (default: the qwen-fallback worktree, until it is merged to MAIN).
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';

const JUDGE = process.env.JUDGE_MJS
    ?? 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/qwen-fallback/electron/test/golden/interview60.judge.mjs';
const { verdictOf, pairAnswers, keepClaimed, keyPairs, exportParts } = await import(pathToFileURL(JUDGE).href);

const args = process.argv.slice(2);
const opts = (name) => args.flatMap((a, i) => (a === `--${name}` ? [args[i + 1]] : []));
const one = (name) => opts(name)[0] ?? null;
const label = (m) => (m == null ? 'none' : m);

/** per-writer verdict counts; `writers` = { key: {answeredBy} }, `verdicts` = { key: scores } */
export function tallyByWriter(writers, verdicts) {
    const rows = {};
    const missing = [];
    for (const [key, s] of Object.entries(verdicts)) {
        if (!writers[key]) { missing.push(key); continue; }
        const w = label(writers[key].answeredBy);
        const r = (rows[w] ??= { acceptable: 0, weak: 0, wrong: 0, n: 0 });
        const v = verdictOf(s); r[v] = (r[v] || 0) + 1; r.n++;
    }
    return { rows, missing };
}

function printTally(file, writers, verdicts) {
    const { rows, missing } = tallyByWriter(writers, verdicts);
    console.log(`${path.basename(file)}  keys ${Object.keys(verdicts).length}${missing.length ? `  NOT IN SIDECAR: ${missing.join(' ')}` : ''}`);
    for (const [w, r] of Object.entries(rows).sort()) console.log(`  ${w.padEnd(26)} n ${String(r.n).padStart(3)}  ${r.acceptable}/${r.weak}/${r.wrong}`);
    console.log(`  qwen-local n=${rows['qwen-local']?.n ?? 0}`);
    return missing.length === 0;
}

/** The calibration. Pure over (debug log, timeline); returns counts only. */
export function calibrate(dbg, timeline) {
    const pairs = keepClaimed(pairAnswers(dbg, timeline), () => {});
    const won = [...dbg.matchAll(/^\S+ \[LOG\] \[LLMHelper\] verbal hedge: won by (\S+) at \d+ms/gm)].map((m) => ({ idx: m.index, model: m[1] }));
    const fulls = [...dbg.matchAll(/^(\S+) \[LOG\] \[Answer\] full: (".*")$/gm)].map((m) => ({ idx: m.index, at: Date.parse(m[1]), text: JSON.parse(m[2]) }));
    const dispatches = [...dbg.matchAll(/^(\S+) \[LOG\] \[Main\] dispatch: (answer|extend|supersede) /gm)].map((m) => ({ idx: m.index, iso: m[1], action: m[2] }));
    const waits = [...dbg.matchAll(/^\S+ \[LOG\] \[Main\] answer queue: wait turn=(\d+) behind=/gm)].map((m) => ({ idx: m.index, turn: m[1] }));
    const starts = [...dbg.matchAll(/^\S+ \[LOG\] \[Main\] answer queue: start turn=(\d+) waitedMs=/gm)].map((m) => ({ idx: m.index, turn: m[1] }));
    const lives = [...dbg.matchAll(/^\S+ \[LOG\] \[RouterAnswer\] (\{.*\})$/gm)].flatMap((m) => { try { const o = JSON.parse(m[1]); return o.kind === 'live' ? [{ idx: m.index, text: o.text }] : []; } catch { return []; } });
    const keyed = keyPairs(pairs);
    const res = { live: 0, liveAgree: 0, pairs: keyed.length, withAnswer: 0, agree: 0, disagree: [], noWon: 0, skippedExtendOrSupersede: 0, perModel: {}, perPairSum: {} };
    for (const { key, pair } of keyed) {
        if (!pair.answer) continue;
        res.withAnswer++;
        if (pair.extended || pair.superseded) { res.skippedExtendOrSupersede++; continue; }
        // start of the window: this pair's dispatch line (matched by its timestamp, in order), moved to the
        // queue start line when the dispatch waited behind another answer
        const cands = dispatches.filter((d) => d.action === 'answer' && Date.parse(d.iso) === Date.parse(pair.dispatchedAt));
        const next = (d) => dispatches.find((x) => x.idx > d.idx)?.idx ?? Infinity;
        const dis = cands.find((d) => { const lineEnd = dbg.indexOf('\n', d.idx); return dbg.slice(d.idx, lineEnd).includes(JSON.stringify(pair.heard).slice(1, -1)); }) ?? cands[0];
        if (!dis) { res.disagree.push(`${key}:no-dispatch`); continue; }
        let lo = dis.idx;
        const w = waits.find((x) => x.idx > dis.idx && x.idx < next(dis));
        if (w) { const st = starts.find((x) => x.idx > w.idx && x.turn === w.turn); lo = st ? st.idx : lo; }
        const full = fulls.find((f) => f.idx > lo && f.text === pair.answer);
        if (!full) { res.disagree.push(`${key}:no-full`); continue; }
        // Live-delivered pairs: the claimed full text must equal a [RouterAnswer] kind=live capture after the pair's start, and ONLY then is the label gemini-3.8-live
        const isLive = lives.some((c) => c.idx > lo && c.text === pair.answer);
        if (isLive || pair.answeredBy === 'gemini-3.8-live') { res.live++; if (isLive && pair.answeredBy === 'gemini-3.8-live') { res.liveAgree++; res.agree++; } else res.disagree.push(`${key}:live ${isLive ? 'text' : 'label'} mismatch (${label(pair.answeredBy)})`); continue; }
        const last = won.filter((x) => x.idx > lo && x.idx < full.idx).pop()?.model ?? null;
        if (last == null) res.noWon++;
        if (last === (pair.answeredBy ?? null)) res.agree++; else res.disagree.push(`${key}:${label(pair.answeredBy)}!=${label(last)}`);
    }
    const checked = res.withAnswer - res.skippedExtendOrSupersede;
    res.checked = checked;
    res.pct = checked ? (100 * res.agree / checked) : 0;
    // per-model counts: the sidecar route (what the tally joins on) vs a direct per-pair sum
    const { sidecar } = exportParts(pairs);
    for (const { key, pair } of keyed) {
        if (!pair.answer) continue;
        const a = label(sidecar[key].answeredBy), b = label(pair.answeredBy);
        res.perModel[a] = (res.perModel[a] ?? 0) + 1;
        res.perPairSum[b] = (res.perPairSum[b] ?? 0) + 1;
    }
    res.sumsEqual = JSON.stringify(Object.entries(res.perModel).sort()) === JSON.stringify(Object.entries(res.perPairSum).sort());
    return res;
}

const runDir = one('calibrate');
if (runDir) {
    const timeline = JSON.parse(fs.readFileSync(path.join(runDir, 'interview60.timeline.json'), 'utf8'));
    const dbg = fs.readFileSync(path.join(runDir, 'natively_debug.log'), 'utf8');
    const r = calibrate(dbg, timeline);
    const nHedge = (dbg.match(/\[Main\] answer source: \S+ \((hedge|fallback)\)$/gm) ?? []).length;
    console.log(`CALIBRATE ${path.basename(runDir)}  pairs ${r.pairs}  with-answer ${r.withAnswer}  checked ${r.checked}  skipped(extend/supersede) ${r.skippedExtendOrSupersede}`);
    console.log(`  Live-delivered pairs ${r.live} (label and text agree: ${r.liveAgree})`);
    console.log(`  (hedge|fallback) source lines ${nHedge}  pairs with no won-by line ${r.noWon}`);
    console.log(`  agreement ${r.agree}/${r.checked} = ${r.pct.toFixed(1)} %  ${r.disagree.length ? 'DISAGREE: ' + r.disagree.join(' ') : ''}`);
    console.log(`  per-model (sidecar) ${JSON.stringify(r.perModel)}  per-pair sum ${JSON.stringify(r.perPairSum)}  sums equal: ${r.sumsEqual}`);
    const ok = r.checked > 0 && r.agree === r.checked && r.sumsEqual;
    console.log(`  RESULT: ${ok ? 'PASS (100 %)' : 'FAIL'}`);
    process.exit(ok ? 0 : 1);
} else if (one('sidecar') && opts('verdicts').length) {
    const writers = JSON.parse(fs.readFileSync(one('sidecar'), 'utf8'));
    let ok = true;
    for (const f of opts('verdicts')) ok = printTally(f, writers, JSON.parse(fs.readFileSync(f, 'utf8'))) && ok;
    process.exit(ok ? 0 : 1);
} else if (!process.env.TALLY_IMPORT_ONLY) {
    console.error('usage: tally.mjs --calibrate <run-dir> | --sidecar <file> --verdicts <file> [--verdicts <file>]');
    process.exit(2);
}
