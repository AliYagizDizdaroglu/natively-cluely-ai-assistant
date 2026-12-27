// The follow-up failure map (systematic-debugging Phase 1): every roster follow-up answered in the graded hours with
// captured prompts (s50e..s50m, h40a..h40d), one row each:
//   run, id, parent, gap (parent dispatch -> follow-up dispatch, s), in-app grade (A acceptable / w weak / X wrong /
//   - unanswered), c t d, ear source + dispatch verdict, the dispatched text's cover of the roster follow-up, the
//   dispatched text's cover of the PARENT (an ear merge reads high), the prompt's transcript section: interviewer and
//   assistant line counts and the parent's cover inside it, the PREVIOUS RESPONSES preview length, and the captured
//   twins' acceptance on the same prompt (k/n over every captured arm the hour graded).
// Prints ids, numbers and flags only: never prompt text, answers or the profile. Writes followup-map.json beside it.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const G = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden';
const RUNS = `${G}/interview60.runs`;
const J = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const S50 = (await import(pathToFileURL(`${G}/scenario50.questions.mjs`).href)).SCENARIO50;
const H40 = (await import(pathToFileURL(`${G}/holdout40.questions.mjs`).href)).HOLDOUT40;
const runs = fs.readdirSync(RUNS).filter((d) => /-(s50[e-m]|h40[a-d])$/.test(d)).sort();
const STOP = new Set('the a an and or of to in on for with is are be it that this what how would you your do does if when which why can could should about from at by as we i me my our than then there their them they into out up so not no'.split(' '));
const toks = (s) => (String(s ?? '').toLowerCase().match(/[a-z0-9][a-z0-9.\-]*/g) ?? []).filter((w) => w.length > 2 && !STOP.has(w));
const cover = (q, h) => { const H = new Set(toks(h)); const Q = [...new Set(toks(q))]; return Q.length ? Q.filter((w) => H.has(w)).length / Q.length : 0; };
const cls = (v) => (!v ? '-' : v.correctness === 2 && v.on_topic === 2 && v.delivery >= 1 ? 'A' : v.correctness === 0 || v.on_topic === 0 ? 'X' : 'w');
const rows = [];
for (const run of runs) {
    const R = `${RUNS}/${run}`;
    const roster = run.endsWith('h40a') || run.includes('-h40') ? H40 : S50;
    const judge = J(`${R}/interview60.judge.json`).items;
    const prompts = J(`${R}/interview60.prompts.json`);
    const pairs = J(`${R}/interview60.judge.pairs.json`).items;
    const twinFiles = fs.readdirSync(R).filter((f) => /^interview60\.judge\.gemini-.+_captured-.+\.json$/.test(f) && !/minimal/.test(f));
    const twins = twinFiles.map((f) => J(`${R}/${f}`).items);
    const timeline = J(`${R}/interview60.timeline.json`).items;
    const played = new Set(timeline.map((x) => x.id));
    for (const it of roster.filter((x) => x.level === 'followup' && played.has(x.id))) {
        const parent = roster.find((x) => x.id === it.chain);
        const v = judge[it.id];
        const pr = pairs.filter((p) => p.id === it.id);
        const pp = pairs.filter((p) => p.id === it.chain);
        const disp = pr[0]?.dispatchedAt ?? v?.dispatchedAt;
        const pdisp = pp[0]?.dispatchedAt ?? judge[it.chain]?.dispatchedAt;
        const gap = disp && pdisp ? (Date.parse(disp) - Date.parse(pdisp)) / 1000 : null;
        const u = String(prompts[it.id]?.user ?? '');
        const just = u.indexOf('INTERVIEWER JUST SAID:');
        const tr = just >= 0 ? u.slice(just) : '';
        const trLines = tr.split('\n');
        const iv = trLines.filter((l) => /^\[INTERVIEWER\]/.test(l));
        const as = trLines.filter((l) => /^\[ASSISTANT\]/.test(l));
        const prevM = u.match(/PREVIOUS RESPONSES[^\n]*\n((?:\d+\. "[^\n]*\n?)+)/);
        const prevLen = prevM ? prevM[1].length : 0;
        const pinned = iv.at(-1) ?? '';
        const heard = pr.map((p) => p.heard).join(' ');
        const tw = twins.map((t) => cls(t[it.id])).filter((c) => c !== '-');
        rows.push({
            run: run.replace(/^.*-/, ''), id: it.id, parent: it.chain, gap,
            grade: cls(v), c: v?.correctness ?? null, t: v?.on_topic ?? null, d: v?.delivery ?? null,
            source: pr[0]?.source ?? v?.source ?? '-', dverdict: pr[0]?.verdict ?? '-', answers: pr.length,
            heardFollowCover: +cover(it.q, heard).toFixed(2), heardParentCover: +cover(parent?.q, heard).toFixed(2),
            prompt: !!prompts[it.id], ivLines: iv.length, asLines: as.length,
            parentCoverInTranscript: +cover(parent?.q, iv.slice(0, -1).join(' ') + ' ' + as.join(' ')).toFixed(2),
            parentCoverInPinned: +cover(parent?.q, pinned).toFixed(2),
            prevPreviewChars: prevLen, twinsA: tw.filter((c) => c === 'A').length, twinsN: tw.length,
        });
    }
}
fs.writeFileSync(path.join(HERE, 'followup-map.json'), JSON.stringify(rows, null, 1));
const f = (x, w) => String(x ?? '-').padEnd(w);
console.log(f('run', 6) + f('id', 7) + f('par', 6) + f('gap', 6) + f('g', 2) + f('ctd', 4) + f('src', 8) + f('dverd', 13) + f('n', 2) + f('hF', 5) + f('hP', 5) + f('iv', 3) + f('as', 3) + f('pT', 5) + f('pPin', 5) + f('prev', 5) + 'twins');
for (const r of rows) console.log(f(r.run, 6) + f(r.id, 7) + f(r.parent, 6) + f(r.gap?.toFixed(0), 6) + f(r.grade, 2) + f(r.c === null ? '-' : `${r.c}${r.t}${r.d}`, 4) + f(r.source, 8) + f(r.dverdict, 13) + f(r.answers, 2) + f(r.heardFollowCover, 5) + f(r.heardParentCover, 5) + f(r.ivLines, 3) + f(r.asLines, 3) + f(r.parentCoverInTranscript, 5) + f(r.parentCoverInPinned, 5) + f(r.prevPreviewChars, 5) + `${r.twinsA}/${r.twinsN}`);
console.log(`\nrows ${rows.length} (runs ${runs.length}: ${runs.map((r) => r.replace(/^.*-/, '')).join(' ')})`);
