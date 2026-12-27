// Replay of the A10 vote over the recorded runs with the REAL shortQuestionVote and dropsAsLiveFragment. Counts and ids only.
// Run: copy to electron/services/zz_replay.test.ts in the worktree, RUNS=<interview60.runs> npx vitest run it, delete it.
import { it } from 'vitest';
import fs from 'node:fs';
import { shortQuestionVote, dropsAsLiveFragment } from './turnDispatch';

const IGNORE = 'A01 E01 E03 E04 E06 E08 E10 E11 E13 E15 E16 F16'.split(' ');
const un = (s: string): string => { try { return JSON.parse(s); } catch { return s.replace(/^"/, ''); } };

it('replay', () => {
    const R = process.env.RUNS!;
    let drops = 0, ignoreDrops = 0, ignoreKept = 0;
    const out: string[] = [];
    for (const d of fs.readdirSync(R)) {
        const lf = `${R}/${d}/natively_debug.log`, tf = `${R}/${d}/interview60.timeline.json`;
        if (!fs.existsSync(tf)) continue;
        const items = JSON.parse(fs.readFileSync(tf, 'utf8')).items.filter((x: any) => x.playedAt);
        const L = fs.readFileSync(lf, 'utf8').split('\n');
        const tm = (l: string) => Date.parse(l.slice(0, 24));
        const answered: string[] = [];
        L.forEach((l, i) => {
            const a = l.match(/dispatch: answer source=.* question=(".*)/);
            if (a) { answered.push(un(a[1].trim())); if (answered.length > 3) answered.shift(); }
            if (!/dispatch: drop source=live anchor=.* verdict=fragment /.test(l)) return;
            drops++;
            const t = tm(l);
            let id = '?';
            for (const x of items) if (x.playedAt <= t) id = x.id;
            const claim = un(l.slice(l.indexOf(' question=') + 10).trim());
            let gate: number | null = null, verdict: any;
            for (let j = i - 1; j >= 0 && t - tm(L[j]) < 20_000; j--) {
                let m;
                if (gate === null && t - tm(L[j]) < 50 && (m = L[j].match(/turn: gate=(\d+)/))) gate = +m[1];
                if (!verdict && (m = L[j].match(/dispatch: mark source=live .* verdict=(\w+)/))) verdict = m[1];
            }
            const voiceOffAt = gate === null ? null : t - gate;
            const calls: { at: number; text: string }[] = [];
            let untexted = 0;
            for (let j = i - 1; j >= 0 && voiceOffAt !== null && tm(L[j]) >= voiceOffAt; j--) {
                const h = L[j].match(/\[RouterHidden\] (\{.*\})/);
                if (h) { const o = JSON.parse(h[1]); if (o.reason === 'unpaired') calls.push({ at: tm(L[j]), text: o.text }); }
                if (/\[Router\] turn=- route=easy-answer reason=unpaired/.test(L[j])) untexted++;
            }
            const vote = shortQuestionVote({ env: undefined, speaking: false, voiceOffAt, now: t, claim, spareCalls: () => calls, answered: () => answered });
            const kept = !dropsAsLiveFragment({ source: 'live', question: claim, turnDispatch: true, textFromLive: true, verdict }, vote);
            if (IGNORE.includes(id)) { ignoreDrops++; if (kept) ignoreKept++; }
            const model = [...new Set(L.flatMap((x) => x.match(/\[Router\] session connect model=(\S+)/)?.[1] ?? []))].join('+');
            const hidden = L.some((x) => x.includes('[RouterHidden]'));
            out.push(`${d.slice(5, 10)} ${d.slice(20)} ${id} model=${model} verdict=${verdict} kept=${kept} callTexts=${calls.length} textNotRecorded=${!hidden && untexted > 0}`);
        });
    }
    process.stdout.write(`${out.join('\n')}\ndrops=${drops} onIgnoreItems=${ignoreDrops} newlyAnsweredIgnore=${ignoreKept}\n`);
});
