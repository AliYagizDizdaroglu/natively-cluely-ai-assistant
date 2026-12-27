// answer-first spike scorer. Deterministic, NO network, NO model.  node score.mjs [--calibrate-only]
// arms: C = runs/afc1,afc2 ; T1 = runs/aft11,aft12 ; T2 = runs/aft21,aft22 (whichever exist)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const median = (a) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const pctile = (a, p) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.max(0, Math.ceil(p * s.length) - 1))]; };
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
const wc = (s) => (String(s).trim().match(/\S+/g) || []).length;

// ---- (a) restating opener -- pinned definition
const STOP = new Set('what when where which while that this those these with from have does would could should about into your you the and for are was were will than then them they their there here how why who whom whose been being also just only some such very more most make made like each both between need needs'.split(' '));
const contentWords = (s) => (String(s).toLowerCase().match(/[a-z0-9]+/g) || []).filter((w) => w.length > 3 && !STOP.has(w));
const firstSentence = (s) => { const t = String(s).trim().replace(/\s+/g, ' '); const m = /^(.+?[.!?])(\s|$)/.exec(t); return m ? m[1] : t; };
const THRESH = 0.6;
export function restating(question, spoken) {
    const q = [...new Set(contentWords(question))], a = new Set(contentWords(firstSentence(spoken)));
    const share = q.length ? q.filter((w) => a.has(w)).length / q.length : 0;
    const toVerb = /^(to|in order to)\s+[a-z]+/i.test(String(spoken).trim());
    return { share, toVerb, restating: share >= THRESH || toVerb };
}
const CAL = [
    { name: 'restating (the user\'s own example)', q: 'How do you undo your last commit in Git?', a: 'To undo your last commit in Git while keeping your changes, you can use the command git reset --soft HEAD~1. If you want to discard them, use --hard.', want: true },
    { name: 'direct (the user\'s ideal opener)', q: 'How do you undo your last commit in Git?', a: 'git reset --soft HEAD~1 — that moves the branch back one commit and keeps your changes staged. Use --hard instead to discard them.', want: false },
];
let calOk = true;
const calLines = CAL.map((c) => { const r = restating(c.q, c.a); const ok = r.restating === c.want; calOk &&= ok; return `calibration ${c.name}: share ${r.share.toFixed(2)} toVerb ${r.toVerb} -> restating=${r.restating} (expected ${c.want}) ${ok ? 'OK' : 'WRONG'}`; });
calLines.forEach((l) => console.log(l));
if (!calOk) { console.log('CALIBRATION FAILED: metric not trusted'); process.exit(3); }
if (process.argv.includes('--calibrate-only')) process.exit(0);

// ---- (e) many-part items: pinned asks (regexes on the lowercased answer). Hand-pinned from the question text, before looking at any treatment answer.
const ASKS = {
    RH04: { dag: /acyclic|directed|graph|dag\b/, why: /dependenc|order|parallel|retry|re-?run|cycle|loop|schedul/ },
    RH05: { startup: /startup/, readiness: /readiness/, liveness: /liveness/ },
    RH07: { buys: /concurren|event loop|non-?blocking|await|throughput|many requests|idle/, blockingClient: /blocking (http|client|call|request|i\/o|io)|synchronous|sync(hronous)? (http|client)|requests library|blocks? the (event )?loop|stall|freez/, cpuWork: /cpu|thread ?pool|process pool|worker process|executor|multiprocess|separate process/ },
    RH08: { asyncio: /async/, threadPool: /thread/, processes: /process/, worker: /worker|queue|celery|external/ },
    RH12: { failover: /failover|fail over|fallback|circuit/, rateLimit: /rate[- ]limit|token bucket|quota|throttl/, costTracking: /cost|token usage|spend|billing|usage/ },
    RH19: { realtime: /real[- ]?time/, serverless: /serverless/, batch: /batch/ },
    RE01: { mutable: /\bmutable\b|lists?|dict/, immutable: /immutable|tuples?|strings?/ },
    RE08: { pod: /\bpods?\b/, deployment: /deployment/ },
    RE12: { precision: /precision/, recall: /recall/ },
    RE13: { data: /data drift|input|feature|distribution/, concept: /concept drift|relationship|target|label/ },
    RE15: { inner: /inner/, left: /left/ },
    RE17: { merge: /merge/, rebase: /rebase/ },
};
const covered = (id, spoken) => { const t = spoken.toLowerCase(); return Object.values(ASKS[id]).filter((re) => re.test(t)).length; };
const MANY = Object.keys(ASKS);

// ---- load
const ARMS = { C: ['afc1', 'afc2'], T1: ['aft11', 'aft12'], T2: ['aft21', 'aft22'] };
const arms = {};
for (const [arm, tags] of Object.entries(ARMS)) {
    const reps = tags.map((t) => path.join(HERE, 'runs', `${t}.json`)).filter(fs.existsSync).map(readJson);
    if (reps.length) arms[arm] = reps;
}
const ids = Object.keys(arms.C[0]);
// the runner's `spoken` sometimes keeps a leaked sentinel fragment as its first line ("__RES__", "___", "__CUES__"; pre-existing, also in C): counted as a leak, stripped before measuring
const LEAK = /^\s*_{2,}[A-Z]*_*\s*\n/;
const rows = (arm) => arms[arm].flatMap((rep, ri) => ids.filter((id) => rep[id]?.spoken).map((id) => { const r = rep[id]; const leak = LEAK.test(r.spoken); const spoken = r.spoken.replace(LEAK, ''); r.leak = leak; return { arm, rep: ri + 1, id, q: r.q, level: r.level, leak, spoken, words: wc(spoken), ttft: r.ttft, total: r.total, raw: r.raw, cues: r.cues, checks: r.checks, finish: r.finish, many: MANY.includes(id), cov: MANY.includes(id) ? covered(id, r.spoken) : null, rs: restating(r.q, r.spoken) }; }));
const all = Object.fromEntries(Object.keys(arms).map((a) => [a, rows(a)]));
const f = (x, d = 0) => (Number.isFinite(x) ? x.toFixed(d) : 'n/a');
const pct = (n, d) => (d ? `${f(100 * n / d, 0)}% (${n}/${d})` : 'n/a');
const wstat = (rs) => `${f(median(rs.map((r) => r.words)), 0)} / ${f(pctile(rs.map((r) => r.words), 0.9), 0)}`;

const out = [];
const P = (s = '') => { out.push(s); console.log(s); };
const armNames = Object.keys(arms);
P(`arms: ${armNames.map((a) => `${a} (${arms[a].length} rep(s), ${all[a].length} answers)`).join('; ')}`);
const cueRows = (a) => all[a].filter((r) => r.cues && r.cues.length || (r.raw || '').startsWith('__CUES__'));
const metrics = [
    ['restating opener (share>=0.6 OR "To <verb>")', (a) => pct(all[a].filter((r) => r.rs.restating).length, all[a].length)],
    ['  of which starts "To <verb>"', (a) => pct(all[a].filter((r) => r.rs.toVerb).length, all[a].length)],
    ['  restating, non-definitional questions (not "What is/are ...")', (a) => { const m = all[a].filter((r) => !/^what (is|are) (a|an|the)\b/i.test(r.q) && !/^what does it mean/i.test(r.q)); return pct(m.filter((r) => r.rs.restating).length, m.length); }],
    ['  restating, main only', (a) => { const m = all[a].filter((r) => r.level === 'main'); return pct(m.filter((r) => r.rs.restating).length, m.length); }],
    ['  restating, follow-up only', (a) => { const m = all[a].filter((r) => r.level !== 'main'); return pct(m.filter((r) => r.rs.restating).length, m.length); }],
    ['words median / p90, all', (a) => wstat(all[a])],
    ['words median / p90, main', (a) => wstat(all[a].filter((r) => r.level === 'main'))],
    ['words median / p90, follow-up', (a) => wstat(all[a].filter((r) => r.level !== 'main'))],
    ['words median / p90, many-part (12 pinned)', (a) => wstat(all[a].filter((r) => r.many))],
    ['words median / p90, other', (a) => wstat(all[a].filter((r) => !r.many))],
    ['words mean, many-part', (a) => f(mean(all[a].filter((r) => r.many).map((r) => r.words)), 1)],
    ['asks covered, many-part (sum of pinned asks hit / total)', (a) => { const m = all[a].filter((r) => r.many); const tot = m.reduce((s, r) => s + Object.keys(ASKS[r.id]).length, 0); const hit = m.reduce((s, r) => s + r.cov, 0); return pct(hit, tot); }],
    ['cue block first + well-formed (cue-carrying captures)', (a) => { const c = all[a].filter((r) => (r.checks || {}).cues_present !== undefined); const ok = c.filter((r) => String(r.raw).startsWith('__CUES__') && r.checks.cues_present && r.checks.cues_wellformed && r.checks.cues_clean).length; return pct(ok, c.length); }],
    ['all runner checks pass', (a) => pct(all[a].filter((r) => Object.values(r.checks || {}).every(Boolean)).length, all[a].length)],
    ['TTFT median / p90 ms', (a) => `${f(median(all[a].map((r) => r.ttft)))} / ${f(pctile(all[a].map((r) => r.ttft), 0.9))}`],
    ['sentinel fragment leaked into spoken', (a) => pct(all[a].filter((r) => r.leak).length, all[a].length)],
    ['finish != STOP', (a) => String(all[a].filter((r) => r.finish !== 'STOP').length)],
];
P();
P(`| metric | ${armNames.join(' | ')} |`);
P(`|---|${armNames.map(() => '---').join('|')}|`);
for (const [n, fn] of metrics) P(`| ${n} | ${armNames.map((a) => fn(a)).join(' | ')} |`);

// (e) flags: per many-part id, mean covered asks in the treatment below control's (pooled over reps); also per-id words change
P();
for (const t of armNames.filter((a) => a !== 'C')) {
    const flags = [], detail = [];
    for (const id of MANY) {
        const c = all.C.filter((r) => r.id === id), x = all[t].filter((r) => r.id === id);
        if (!c.length || !x.length) continue;
        const mc = mean(c.map((r) => r.cov)), mx = mean(x.map((r) => r.cov)), wc_ = mean(c.map((r) => r.words)), wx = mean(x.map((r) => r.words));
        detail.push(`${id}: asks ${f(mc, 1)}->${f(mx, 1)} of ${Object.keys(ASKS[id]).length}, words ${f(wc_)}->${f(wx)}`);
        if (mx < mc) flags.push(id);
    }
    P(`${t} lost-part flags (mean pinned asks covered below control): ${flags.length ? flags.join(', ') : 'none'}`);
    detail.forEach((d) => P(`  ${d}`));
    const bigCut = MANY.filter((id) => { const c = all.C.filter((r) => r.id === id), x = all[t].filter((r) => r.id === id); return c.length && x.length && mean(x.map((r) => r.words)) < 0.85 * mean(c.map((r) => r.words)); });
    P(`${t} many-part ids shortened by >15% in mean words: ${bigCut.length ? bigCut.join(', ') : 'none'}`);
}
fs.writeFileSync(path.join(HERE, 'score.out.txt'), out.join('\n') + '\n');
fs.writeFileSync(path.join(HERE, 'all-rows.json'), JSON.stringify(all, null, 1));
