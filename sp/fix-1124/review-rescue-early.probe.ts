import { createInterviewerTurn as brMk } from 'BR/interviewerTurn';
import { createInterviewerTurn as baseMk } from './svc/interviewerTurn';

const T = 1_000_000;
type M = ReturnType<typeof brMk>;
function drain(m: M, from: number, until: number) {
    const out: { at: number; d: any }[] = [];
    let clock = from;
    for (let g = 0; g < 80; g++) {
        let d = m.tick(clock);
        while (d.kind !== 'idle' && d.kind !== 'hold') { out.push({ at: clock, d }); d = m.tick(clock); }
        const next = m.nextTimerAt(clock);
        if (next === null || next > until) break;
        clock = next;
    }
    return out;
}
const acts = (a: { at: number; d: any }[]) => a.filter((x) => ['dispatch', 'supersede', 'close', 'classify'].includes(x.d.kind)).map((x) => `${x.at - T}:${x.d.kind}${x.d.reason ? '/' + x.d.reason : ''}${x.d.text ? ' "' + x.d.text + '"' : ''}`);

const PREV = 'When would you choose a real time endpoint over batch transform?';

// ---- Q1: equivalence of rescue() return across states, base vs branch, opts on
function states(mk: any) {
    const res: Record<string, any> = {};
    const o = { revive: true, rescue: true, seal: true };
    // S1 no turn, no lastDeclined
    { const m = mk(undefined, undefined, o); res.S1_null = m.rescue(T, PREV); }
    // S2 open turn with finals, undetected, lastDeclined present & fresh (decline turn A, close, open B)
    {
        const m = mk(undefined, undefined, o);
        m.speech(true, T); m.final('Real time endpoint versus batch transform,', T + 1000); m.speech(false, T + 1200);
        const id = m.snapshot().id; m.detected('whisper', T + 3000, 'not-a-question', id, 1, 0);
        drain(m, T + 3000, T + 12000); // parked then closes (declined) -> lastDeclined
        m.speech(true, T + 12500); m.final('and the batch transform cost', T + 13000); m.speech(false, T + 13200);
        res.S2_openWithFinals_lastDeclined = { out: m.rescue(T + 14000, PREV), snap: m.snapshot() };
        res.S2_after = acts(drain(m, T + 14000, T + 40000));
    }
    // S3 open turn with NO finals (speech only), lastDeclined present
    {
        const m = mk(undefined, undefined, o);
        m.speech(true, T); m.final('Real time endpoint versus batch transform,', T + 1000); m.speech(false, T + 1200);
        const id = m.snapshot().id; m.detected('whisper', T + 3000, 'not-a-question', id, 1, 0);
        drain(m, T + 3000, T + 12000);
        m.speech(true, T + 12500);
        res.S3_openNoFinals = m.rescue(T + 13000, PREV);
    }
    // S4 parked turn
    {
        const m = mk(undefined, undefined, o);
        m.speech(true, T); m.final('Real time endpoint versus batch transform,', T + 1000); m.speech(false, T + 1200);
        const id = m.snapshot().id; m.detected('whisper', T + 3000, 'not-a-question', id, 1, 0); m.tick(T + 3000);
        res.S4_parked = m.rescue(T + 4000, PREV);
    }
    // S5 rejoined turn (declined then a final joined; verdictAt set, declined null)
    {
        const m = mk(undefined, undefined, o);
        m.speech(true, T); m.final('Real time endpoint versus batch transform,', T + 1000); m.speech(false, T + 1200);
        const id = m.snapshot().id; m.detected('whisper', T + 3000, 'not-a-question', id, 1, 0); m.tick(T + 3000);
        m.final('for the scoring job', T + 4000);
        res.S5_rejoined = m.rescue(T + 4500, PREV);
    }
    // S6 detected (dispatched) turn
    {
        const m = mk(undefined, undefined, o);
        m.speech(true, T); m.final('Real time endpoint versus batch transform,', T + 1000); m.speech(false, T + 1200);
        m.detected('whisper', T + 1500, undefined, undefined, undefined, undefined, 'q');
        res.S6_detected = m.rescue(T + 2000, PREV);
    }
    return res;
}
console.log('Q1 base  ', JSON.stringify(states(baseMk), null, 0));
console.log('Q1 branch', JSON.stringify(states(brMk), null, 0));

// ---- Q2: a LEAD-IN statement after an answered same-topic question. Stale positive (PREV verbatim) arrives before the verdict.
function leadIn(mk: any, rescue: boolean) {
    const m = mk(undefined, undefined, { revive: true, rescue, seal: true });
    m.speech(true, T); m.final('So say the real time endpoint and the batch transform both exist,', T + 2000); m.speech(false, T + 2200);
    const id = m.snapshot().id;
    const pre = drain(m, T + 2200, T + 3500); // classify asked
    const r = m.rescue(T + 3600, PREV);
    const out = m.detected('whisper', T + 4000, 'not-a-question', id, 1, 0);
    const a1 = drain(m, T + 4000, T + 6000);
    // the actual question follows after a 4 s pause
    m.speech(true, T + 8000); m.final('how would you split traffic between them?', T + 10000); m.speech(false, T + 10200);
    const a2 = drain(m, T + 10200, T + 40000);
    return { r, out, acts: acts([...pre, ...a1, ...a2]) };
}
console.log('Q2 base   rescue on ', JSON.stringify(leadIn(baseMk, true)));
console.log('Q2 branch rescue on ', JSON.stringify(leadIn(brMk, true)));

// ---- Q2b: a statement (feedback) after an answer, unterminated (Deepgram comma), same topic
function statement(mk: any) {
    const m = mk(undefined, undefined, { revive: true, rescue: true, seal: true });
    m.speech(true, T); m.final('Okay good, real time endpoint for latency and batch transform for the nightly stuff,', T + 2000); m.speech(false, T + 2200);
    const id = m.snapshot().id;
    drain(m, T + 2200, T + 3500);
    m.rescue(T + 3600, PREV);
    const out = m.detected('whisper', T + 4000, 'not-a-question', id, 1, 0);
    return { out, acts: acts(drain(m, T + 4000, T + 30000)) };
}
console.log('Q2b base  ', JSON.stringify(statement(baseMk)));
console.log('Q2b branch', JSON.stringify(statement(brMk)));

// ---- Q3: positive stored BEFORE a first decline (terminated final), turn rejoins with an unterminated final, re-classify no -> ?
function staleAcrossDecline(mk: any) {
    const m = mk(undefined, undefined, { revive: true, rescue: true, seal: true });
    m.speech(true, T); m.final('We use a real time endpoint and batch transform today.', T + 1000); m.speech(false, T + 1200);
    const id = m.snapshot().id;
    drain(m, T + 1200, T + 2500);
    m.rescue(T + 2600, PREV);
    const o1 = m.detected('whisper', T + 3000, 'not-a-question', id, 1, 0); m.tick(T + 3000);
    m.speech(true, T + 4000); m.final('and the team is happy with it,', T + 5000); m.speech(false, T + 5200);
    const pre = drain(m, T + 5200, T + 6500);
    const o2 = m.detected('whisper', T + 7000, 'not-a-question', id, 2, 0);
    return { o1, o2, acts: acts([...pre, ...drain(m, T + 7000, T + 30000)]) };
}
console.log('Q3 base  ', JSON.stringify(staleAcrossDecline(baseMk)));
console.log('Q3 branch', JSON.stringify(staleAcrossDecline(brMk)));

// ---- Q4: after early revive + dispatch, a later fresh whisper positive / live claim / another stale positive -> doubles?
function after(mk: any) {
    const m = mk(undefined, undefined, { revive: true, rescue: true, seal: true });
    m.speech(true, T); m.final('Real time,', T + 1500); m.speech(true, T + 1600);
    m.final('serverless or batch transform for a model called 2,000 times a day with a two second SLA,', T + 7300); m.speech(false, T + 9000);
    m.rescue(T + 4600, PREV);
    const id = m.snapshot().id;
    const pre = drain(m, T + 9000, T + 10300);
    const out = m.detected('whisper', T + 10500, 'not-a-question', id, 2, 0);
    const a1 = drain(m, T + 10500, T + 14000);
    const r2 = m.rescue(T + 14500, PREV);
    m.liveClaim('Real-time, serverless or batch transform for a model called two thousand times a day?', T + 15000);
    const o3 = m.detected('live', T + 15000, undefined, undefined, undefined, undefined, 'Real-time, serverless or batch transform for a model called two thousand times a day?');
    const o4 = m.detected('whisper', T + 15500, undefined, undefined, undefined, undefined, 'Real-time, serverless or batch transform for a model called two thousand times a day with a two-second SLA?');
    const a2 = drain(m, T + 15500, T + 40000);
    return { out, r2, o3, o4, acts: acts([...pre, ...a1, ...a2]) };
}
console.log('Q4 branch', JSON.stringify(after(brMk)));

// ---- Q5: flags off equivalence on the RH19-early shape
for (const [rv, rs] of [[false, false], [true, false], [false, true]] as const) {
    const run = (mk: any) => {
        const m = mk(undefined, undefined, { revive: rv, rescue: rs, seal: true });
        m.speech(true, T); m.final('Real time,', T + 1500); m.final('serverless or batch transform for a model called 2,000 times a day with a two second SLA,', T + 7300); m.speech(false, T + 9000);
        m.rescue(T + 4600, PREV);
        const id = m.snapshot().id;
        const pre = drain(m, T + 9000, T + 10300);
        const out = m.detected('whisper', T + 10500, 'not-a-question', id, 2, 0);
        return JSON.stringify({ out, acts: acts([...pre, ...drain(m, T + 10500, T + 40000)]) });
    };
    console.log(`Q5 revive=${rv} rescue=${rs} same=${run(baseMk) === run(brMk)} branch=${run(brMk)}`);
}
