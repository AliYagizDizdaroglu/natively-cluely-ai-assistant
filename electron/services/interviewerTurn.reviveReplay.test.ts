import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { parseRunLog, replayLogEvents, type LogEvents } from './interviewerTurn.logReplay';
import { replayRun, itemAt, type RosterItem } from './interviewerTurn.bundle2Replay';

// Spec: R2-RECHECK-2026-10-27.md section 5, RP1-RP3. RP1/RP1b replay the two recorded losses from committed
// fixtures (the item's window of the run's natively_debug.log, extracted by interviewerTurn.logReplay's parser);
// RP3 reads the whole-turn run logs, which live untracked beside the golden files (NATIVELY_RUNS_DIR overrides).
const FIXTURES = path.resolve(__dirname, '../test/golden/fixtures');
interface Fixture { run: string; item: string; playedAt: number; clipEndAt: number; from: number; to: number; events: LogEvents }
const load = (name: string): Fixture => JSON.parse(fs.readFileSync(path.join(FIXTURES, name), 'utf8'));

describe.each([
    ['RP1 (RH19, 2026-10-26T17-33-25-b1-smoke)', 'turn-revive-RH19.json', 3],
    ['RP1b (RE14, 2026-10-28T06-03-05-b1-smoke)', 'turn-revive-RE14.json', 1],
])('%s', (_label, file, finals) => {
    const f = load(file);
    const off = replayLogEvents(f.events, { revive: false });
    const on = replayLogEvents(f.events, { revive: true });
    const dispatches = (r: typeof on) => r.decisions.filter((o) => o.d.kind === 'dispatch');

    it('flag off: the item is lost (no dispatch; the declined turn closes, then an empty one dies nothing-heard)', () => {
        expect(dispatches(off)).toHaveLength(0);
        expect(off.decisions.filter((o) => o.d.kind === 'close').map((o) => (o.d as any).reason)).toEqual(['not-a-question', 'nothing-heard']);
    });

    it('flag on: answered once from the turn\'s own finals, no later than 3.7 s after the clip ended', () => {
        const d = dispatches(on);
        expect(d).toHaveLength(1);
        expect(d[0].d).toMatchObject({ kind: 'dispatch', finals, fromLive: false });
        expect(d[0].at - f.clipEndAt).toBeLessThanOrEqual(3700);
        expect(on.decisions.map((o) => o.d.kind === 'close' ? (o.d as any).reason : o.d.kind)).not.toContain('nothing-heard');
        expect(on.outcomes.map((o) => o.o.outcome)).toEqual(['declined', 'revived']);
    });

    it('flag on: the dispatch is made under the SAME open turn id the classify was asked under (the router arbiter pairs on it)', () => {
        const classify = on.turnIds.filter((x) => x.kind === 'classify');
        const dispatch = on.turnIds.filter((x) => x.kind === 'dispatch');
        expect(classify).toHaveLength(1);
        expect(dispatch).toHaveLength(1);
        expect(dispatch[0].id).toBe(classify[0].id);
    });
});

// ---- RP3: no recorded whole-turn run gains a second answer -----------------------------------------------------
// Every run is held to no new double, no second revival and no statement gain. "The arms differ with no revival" is held only
// to the recordings it was calibrated on (the newest of them is 2026-12-04): later runs were flown on a turn machine with
// revive on, so their flag-off arm replays classifications that app never made (2026-12-27: g1-v1, g1p1-v1 and o1-v1).
const RUNS_BEFORE = '2026-12-05';
const RUNS = process.env.NATIVELY_RUNS_DIR ?? path.resolve(__dirname, '../test/golden/interview60.runs');
const runs = fs.existsSync(RUNS) ? fs.readdirSync(RUNS).filter((n) => n >= '2026-10-12' && fs.existsSync(path.join(RUNS, n, 'natively_debug.log')) && fs.existsSync(path.join(RUNS, n, 'interview60.timeline.json'))) : [];

/** The RP3 judgement of one run: items that gained something with the flag on. */
function compareArms(items: { id: string; playedAt: number; clipSecs: number }[], off: ReturnType<typeof replayLogEvents>, on: ReturnType<typeof replayLogEvents>) {
    const newDoubles: string[] = [], unexplained: string[] = [], reviveTwice: string[] = [], statementGains: string[] = [], revivedIds: string[] = [];
    let revived = 0, differing = 0;
    items.forEach((it, k) => {
        const from = it.playedAt - 2000, to = (items[k + 1]?.playedAt ?? it.playedAt + it.clipSecs * 1000 + 90_000) - 2000;
        const mine = (r: typeof on) => r.decisions.filter((o) => o.at >= from && o.at < to && o.d.kind === 'dispatch');
        const a = mine(off), b = mine(on);
        const rv = on.outcomes.filter((o) => o.at >= from && o.at < to && o.o.outcome === 'revived').length;
        revived += rv;
        if (rv > 0) revivedIds.push(it.id);
        if (/^ST/.test(it.id) && b.length > a.length) statementGains.push(it.id);   // a statement item must never gain an answer
        if (b.length > 1 && a.length <= 1) newDoubles.push(it.id);
        if (rv > 1) reviveTwice.push(it.id);
        if (JSON.stringify(a) !== JSON.stringify(b)) { differing++; if (rv === 0) unexplained.push(it.id); }
    });
    return { newDoubles, unexplained, reviveTwice, statementGains, revivedIds, revived, differing };
}

/** What of one run's comparison fails it. */
function failures(run: string, r: ReturnType<typeof compareArms>) {
    const { statementGains, newDoubles, reviveTwice } = r;
    return { statementGains, newDoubles, reviveTwice, unexplained: run < RUNS_BEFORE ? r.unexplained : [] };
}

it('RP3 calibration: a planted double and a planted second revival are seen, two equal arms are clean', () => {
    const items = [{ id: 'A01', playedAt: 10_000, clipSecs: 3 }];
    const dispatch = (at: number) => ({ at, d: { kind: 'dispatch' } });
    const arm = (ds: number[], revivals = 0) => ({ decisions: ds.map(dispatch), outcomes: Array.from({ length: revivals }, () => ({ at: 12_000, o: { outcome: 'revived' } })) }) as any;
    expect(compareArms(items, arm([11_000]), arm([11_000]))).toMatchObject({ newDoubles: [], unexplained: [], reviveTwice: [], differing: 0 });
    expect(compareArms(items, arm([11_000]), arm([11_000, 13_000]))).toMatchObject({ newDoubles: ['A01'], unexplained: ['A01'] });
    expect(compareArms(items, arm([]), arm([11_000], 2)).reviveTwice).toEqual(['A01']);
});

it('RP3 calibration: on a run newer than the pin a double still fails, a difference alone does not (M4)', () => {
    const r = { statementGains: [] as string[], newDoubles: ['A01'], reviveTwice: [] as string[], unexplained: ['A02'] };
    expect(failures('2026-12-25T00-00-00-x', r as any)).toEqual({ statementGains: [], newDoubles: ['A01'], reviveTwice: [], unexplained: [] });
    expect(failures('2026-11-01T00-00-00-x', r as any).unexplained).toEqual(['A02']);
});

describe.skipIf(runs.length === 0)('RP3: every recorded whole-turn run since 2026-10-12, flag on vs off', () => {
    it.each(runs)('%s', (run) => {
        const ev = parseRunLog(fs.readFileSync(path.join(RUNS, run, 'natively_debug.log'), 'utf8'));
        const items = (JSON.parse(fs.readFileSync(path.join(RUNS, run, 'interview60.timeline.json'), 'utf8')).items) as { id: string; playedAt: number; clipSecs: number }[];
        const off = replayLogEvents(ev, { revive: false });
        const on = replayLogEvents(ev, { revive: true });
        const result = compareArms(items, off, on);
        const { newDoubles, revivedIds, revived, differing } = result;
        console.log(`RP3 ${run}: items=${items.length} dispatches off=${off.decisions.filter((o) => o.d.kind === 'dispatch').length} on=${on.decisions.filter((o) => o.d.kind === 'dispatch').length} revived=${revived} differing items=${differing} new doubles=${newDoubles.length} revived items=[${revivedIds.join(',')}]`);
        // no statement gains an answer; no item gains a second one; every `revived` is on its own item; and (calibrated runs)
        // an item whose decline is not followed by a positive decides identically in both arms
        expect(failures(run, result)).toEqual({ statementGains: [], newDoubles: [], reviveTwice: [], unexplained: [] });
    });

    // bundle-2 R10: the rescue (a dropped stale-mark whisper positive reviving a declined turn) fires only on RH19, across every run since 2026-10-12,
    // with revive on and with revive off.
    it('bundle-2 rescue: `revived source=whisper-stale` appears only on RH19 items, revive on and revive off', () => {
        const hits: string[] = [];
        for (const run of runs) {
            const ev = parseRunLog(fs.readFileSync(path.join(RUNS, run, 'natively_debug.log'), 'utf8'));
            const items = (JSON.parse(fs.readFileSync(path.join(RUNS, run, 'interview60.timeline.json'), 'utf8')).items) as RosterItem[];
            for (const revive of [true, false]) {
                const r = replayRun(ev, items, { revive, seal: true, rescue: true, vadStandIn: 'logged' });
                for (const at of r.rescues) hits.push(`${run.slice(0, 10)} revive=${revive}: ${itemAt(items, at) ?? 'gap'}`);
            }
        }
        console.log('RP3 rescue hits: ' + (hits.join(' | ') || 'none'));
        expect(hits.filter((h) => !/: RH19$/.test(h))).toEqual([]);
    });

    // Skipped where the folder holds neither of the two recordings (the flight worktree's holds only later ones).
    const losses = [['2026-10-26T17-33-25-b1-smoke', 'RH19'], ['2026-10-28T06-03-05-b1-smoke', 'RE14']].filter(([run]) => runs.includes(run));
    it.skipIf(losses.length === 0)('the flag-on arm does revive the two recorded losses', () => {
        for (const [run, id] of losses) {
            const ev = parseRunLog(fs.readFileSync(path.join(RUNS, run, 'natively_debug.log'), 'utf8'));
            const items = (JSON.parse(fs.readFileSync(path.join(RUNS, run, 'interview60.timeline.json'), 'utf8')).items) as { id: string; playedAt: number }[];
            const k = items.findIndex((i) => i.id === id);
            const on = replayLogEvents(ev, { revive: true });
            const inItem = (at: number) => at >= items[k].playedAt - 2000 && at < items[k + 1].playedAt - 2000;
            expect(on.outcomes.filter((o) => inItem(o.at) && o.o.outcome === 'revived'), `${run} ${id}`).toHaveLength(1);
            expect(on.decisions.filter((o) => inItem(o.at) && o.d.kind === 'dispatch'), `${run} ${id}`).toHaveLength(1);
        }
    });
});
