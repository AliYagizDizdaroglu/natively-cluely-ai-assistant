// Throwaway scan (2026-11-24): the early and backward stale-mark rescue shapes over every natively_debug.log* in MAIN's interview60 runs.
// Prints NO transcript text: run folder, item id, gap, finals count, cue true/false, shared topic words, decision before/after.
// Run:  node scan-rescue.mjs <worktree> <runsDir> <beforeCommit>
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';

const [worktree, runsDir, beforeRef] = process.argv.slice(2);
const require = createRequire(path.join(worktree, 'package.json'));
const esbuild = require('esbuild');
const services = path.join(worktree, 'electron', 'services');
const outDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '_scan_tmp');
fs.mkdirSync(outDir, { recursive: true });

const beforeSrc = execSync(`git -C "${worktree}" show ${beforeRef}:electron/services/interviewerTurn.ts`, { encoding: 'utf8' });
const swapPlugin = {
    name: 'swap-turn',
    setup(b) {
        b.onResolve({ filter: /^\.\/interviewerTurn$/ }, () => ({ path: 'before-interviewerTurn', namespace: 'before' }));
        b.onLoad({ filter: /.*/, namespace: 'before' }, () => ({ contents: beforeSrc, loader: 'ts', resolveDir: services }));
    },
};
async function bundle(name, contents, plugins) {
    const outfile = path.join(outDir, name + '.mjs');
    await esbuild.build({ stdin: { contents, resolveDir: services, loader: 'ts', sourcefile: name + '.ts' }, bundle: true, platform: 'node', format: 'esm', outfile, plugins, logLevel: 'error' });
    return import(pathToFileURL(outfile).href + '?t=' + Date.now());
}
const after = await bundle('after', `
export { parseRunLog } from './interviewerTurn.logReplay';
export { replayRun, itemAt } from './interviewerTurn.bundle2Replay';
export { ownQuestionCue } from './interviewerTurn';
export { FRAME_WORDS } from './ChipDeduper';`, []);
const before = await bundle('before', `
export { replayRun } from './interviewerTurn.bundle2Replay';`, [swapPlugin]);

const contentWords = (s) => new Set((s.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => w.length > 3));
const topicWords = (s) => new Set([...contentWords(s)].filter((w) => !after.FRAME_WORDS.has(w)));
const WINDOW = 20000;
const OPTS = { revive: true, seal: true, rescue: true, vadStandIn: 'logged' };

const nearest = (outcomes, at, kinds, within) => {
    let best = null;
    for (const o of outcomes) if (kinds.includes(o.o.outcome) && Math.abs(o.at - at) <= within && (!best || Math.abs(o.at - at) < Math.abs(best.at - at))) best = o;
    return best;
};
const decision = (res, shape, anchorAt) => {
    // early: the verdict outcome near the logged classify; backward: a revived outcome near the stale positive
    const o = nearest(res.outcomes, anchorAt, shape === 'early' ? ['revived', 'declined'] : ['revived', 'declined', 'stepped-aside'], shape === 'early' ? 5000 : 5000);
    if (!o) return 'no-outcome';
    if (shape === 'backward') { const rv = nearest(res.outcomes, anchorAt, ['revived'], 3000); return rv ? 'revived' : 'declined'; }
    return o.o.outcome;
};

const lines = [];
const out = (s) => { lines.push(s); console.log(s); };
out('run | log | shape | item | gapMs | finals | ownQuestionCue | sharedTopicWords | decision before -> after');
const runs = fs.readdirSync(runsDir).sort();
let total = 0, nLogs = 0, nWithRaws = 0;
const summary = { early: { hits: 0, revBefore: 0, revAfter: 0 }, backward: { hits: 0, revBefore: 0, revAfter: 0 } };
for (const run of runs) {
    const dir = path.join(runsDir, run);
    if (!fs.statSync(dir).isDirectory()) continue;
    const logs = fs.readdirSync(dir).filter((f) => f.startsWith('natively_debug.log'));
    for (const lf of logs) {
        nLogs++;
        let ev;
        try { ev = after.parseRunLog(fs.readFileSync(path.join(dir, lf), 'utf8')); } catch (e) { out(`${run} | ${lf} | PARSE-ERROR ${String(e.message).slice(0, 60)}`); continue; }
        const stale = (ev.raws ?? []).filter((r) => r.kind === 'drop' && r.reason === 'stale-mark' && r.source === 'whisper');
        const nos = ev.classifies.filter((c) => c.verdict === 'not-a-question');
        if (stale.length) nWithRaws++;
        if (!stale.length || !nos.length) continue;
        let items = [];
        const tl = path.join(dir, 'interview60.timeline.json');
        if (fs.existsSync(tl)) { try { items = JSON.parse(fs.readFileSync(tl, 'utf8')).items ?? []; } catch { /* no items: ids n/a */ } }
        // the verdict time is the classify's return time when logged (the app applies the verdict then), else its ask time
        const vAt = (c) => c.returnAt ?? c.at;
        const hits = [];
        for (const s of stale) for (const c of nos) {
            const v = vAt(c);
            if (v >= s.at && v - s.at <= WINDOW) hits.push({ shape: 'early', s, c, v, gap: v - s.at });
            else if (s.at > v && s.at - v <= WINDOW) hits.push({ shape: 'backward', s, c, v, gap: s.at - v });
        }
        if (!hits.length) continue;
        let rb, ra;
        try { rb = before.replayRun(ev, items, OPTS); ra = after.replayRun(ev, items, OPTS); } catch (e) { out(`${run} | ${lf} | REPLAY-ERROR ${String(e.message).slice(0, 80)}`); continue; }
        for (const h of hits) {
            const nFin = ev.classifies.length ? h.c.finals : 0;
            const upTo = ev.finals.filter((f) => f.at <= h.v + 1).sort((a, b) => a.at - b.at);
            const fins = upTo.slice(Math.max(0, upTo.length - nFin));
            const joined = fins.map((f) => f.text).join(' ');
            const mine = topicWords(joined);
            let shared = 0; for (const w of topicWords(h.s.text)) if (mine.has(w)) shared++;
            const cue = after.ownQuestionCue(fins);
            const anchor = h.shape === 'early' ? h.v : h.s.at;
            const db = decision(rb, h.shape, anchor), da = decision(ra, h.shape, anchor);
            const item = items.length ? (after.itemAt(items, h.v) ?? 'n/a') : 'n/a';
            total++;
            summary[h.shape].hits++;
            if (db === 'revived') summary[h.shape].revBefore++;
            if (da === 'revived') summary[h.shape].revAfter++;
            out(`${run} | ${lf} | ${h.shape} | ${item} | ${h.gap} | ${fins.length} | ${cue} | ${shared} | ${db} -> ${da}`);
        }
    }
}
out(`-- logs scanned ${nLogs}, logs with whisper stale-mark drops ${nWithRaws}, hits ${total}`);
for (const k of Object.keys(summary)) out(`-- ${k}: hits ${summary[k].hits}, replay-revived before ${summary[k].revBefore}, after ${summary[k].revAfter}`);
fs.writeFileSync(path.join(path.dirname(outDir), 'scan-rescue.out.txt'), lines.join('\n') + '\n');
