import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { parseRunLog, type LogEvents } from './interviewerTurn.logReplay';
import {
    replayRun, deliverToday, deliverQueue, itemTimings, armStats, recordedDecisionItems, reproduced, stretchItem, scriptCoverage,
    type RosterItem, type VadStandIn, type ItemTiming, type ArmStats, type RunResult,
} from './interviewerTurn.bundle2Replay';

/**
 * bundle-2 B9: the REPLAY gate (SPEC-bundle-2.md 6.1), the deciding gate for seal, queue, rescue and the D2 fix.
 * Reads the recorded interview60 runs (NATIVELY_RUNS_DIR overrides the default; skipped where the untracked run folders are absent).
 *   BEFORE  new flags off, engine today          AFTER  seal + rescue + queue, revive ON (as flown) and revive OFF (the default path)
 * under all three VAD stand-ins. The table lines start with "B9 " so a reader can grep them out of the run's output.
 */
const RUNS = process.env.NATIVELY_RUNS_DIR ?? path.resolve(__dirname, '../test/golden/interview60.runs');
const NAMES: Record<string, string> = { N: '2026-11-11T00-07-51-b1-smoke', Q1: '2026-11-10T15-58-43-b1-smoke', Q2: '2026-11-09T09-02-01-b1-smoke', R6: '2026-11-04T12-59-46-b1-final' };
const present = Object.values(NAMES).every((r) => fs.existsSync(path.join(RUNS, r, 'natively_debug.log')) && fs.existsSync(path.join(RUNS, r, 'interview60.timeline.json')));
const STANDINS: VadStandIn[] = ['logged', 'flap', 'stuck'];
const MULTI_PART = ['RH06', 'RH07', 'RH09', 'RH17', 'RH18'];
const pct = (a: number[], p: number): number | string => { if (!a.length) return '-'; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * (s.length - 1) + 0.5))]; };

interface Loaded { name: string; ev: LogEvents; items: RosterItem[]; timing: (ids: string[]) => ItemTiming }
const loaded: Record<string, Loaded> = {};
if (present) {
    for (const [name, run] of Object.entries(NAMES)) {
        const ev = parseRunLog(fs.readFileSync(path.join(RUNS, run, 'natively_debug.log'), 'utf8'));
        const items = (JSON.parse(fs.readFileSync(path.join(RUNS, run, 'interview60.timeline.json'), 'utf8')).items) as RosterItem[];
        loaded[name] = { name, ev, items, timing: itemTimings(ev, items) };
    }
}

interface Arm { res: RunResult; stats: ArmStats; deliveredTexts: Map<string, string[]> }
const cache = new Map<string, Arm>();
function arm(name: string, stand: VadStandIn, which: 'BEFORE' | 'AFTER-revive-on' | 'AFTER-revive-off'): Arm {
    const key = `${name}|${stand}|${which}`;
    const hit = cache.get(key);
    if (hit) return hit;
    const L = loaded[name];
    const after = which !== 'BEFORE';
    const res = replayRun(L.ev, L.items, { revive: which !== 'AFTER-revive-off', seal: after, rescue: after, vadStandIn: stand });
    const delivered = after ? deliverQueue(res.decisions, L.timing) : deliverToday(res.decisions, L.timing);
    const stats = armStats(res, delivered, L.items);
    // item -> the texts of the delivered answers covering it
    const deliveredTexts = new Map<string, string[]>();
    for (const a of delivered) if (!a.aborted) for (const id of a.items) deliveredTexts.set(id, [...(deliveredTexts.get(id) ?? []), a.text]);
    const out = { res, stats, deliveredTexts };
    cache.set(key, out);
    return out;
}
const row = (name: string, stand: string, which: string, s: ArmStats): string =>
    `B9 ${name.padEnd(2)} ${stand.padEnd(6)} ${which.padEnd(16)} dispatches ${String(s.dispatches).padStart(2)} supersedes ${String(s.supersedes).padStart(2)} delivered ${String(s.delivered).padStart(2)} multi-item ${String(s.multiItem).padStart(2)} `
    + `complete-merges ${s.completeMerges} no-answer [${s.noAnswer.join(',')}] doubles [${s.doubles.join(',')}] waits n=${s.waits.length} p50=${pct(s.waits, .5)} max=${pct(s.waits, 1)} oracle ${s.oracleUses} (${s.oracleItems} items) rescued ${s.rescued} sealed ${s.sealedCount}`;

describe.skipIf(!present)('B9 REPLAY gate: the recorded runs N, Q1, Q2, R6, BEFORE vs AFTER, three VAD stand-ins', () => {
    it('prints the table (verbatim lines start with "B9 ")', () => {
        const lines: string[] = [];
        for (const name of Object.keys(NAMES)) {
            for (const stand of STANDINS) {
                for (const which of ['BEFORE', 'AFTER-revive-on', 'AFTER-revive-off'] as const) lines.push(row(name, stand, which, arm(name, stand, which).stats));
            }
        }
        console.log(lines.join('\n'));
        expect(lines).toHaveLength(36);
    });

    describe('calibration (must hold first, else the run is VOID)', () => {
        it.each([['Q1', 48], ['Q2', 49], ['R6', 49]] as const)('%s: BEFORE (logged) reproduces the recorded mapping exactly: %i dispatches, 0 supersedes, and the recorded item losses', (name, dispatches) => {
            const { stats } = arm(name, 'logged', 'BEFORE');
            expect(stats.dispatches).toBe(dispatches);
            expect(stats.supersedes).toBe(0);
            const recorded = recordedDecisionItems(loaded[name].ev, loaded[name].items);
            expect(recorded.filter((d) => d.kind === 'dispatch')).toHaveLength(dispatches);
            expect(recorded.filter((d) => d.kind === 'supersede')).toHaveLength(0);
            if (name === 'Q1') expect(stats.noAnswer).toEqual(['RH19']);       // the loss the rescue exists for
            else expect(stats.noAnswer).toEqual([]);
        });

        it('N: BEFORE reproduces >= 12 of the 16 recorded supersedes and >= 10 of the 15 multi-item answers under at least one stand-in, else N is VOID', () => {
            const recorded = recordedDecisionItems(loaded.N.ev, loaded.N.items);
            const lines: string[] = [];
            let calibrated = false;
            for (const stand of STANDINS) {
                const r = reproduced(recorded, arm('N', stand, 'BEFORE').res.decisions);
                const ok = r.supersedes >= 12 && r.multi >= 10;
                calibrated ||= ok;
                lines.push(`B9 N calibration ${stand.padEnd(6)}: supersedes reproduced ${r.supersedes}/${r.recordedSupersedes}, multi-item answers reproduced ${r.multi}/${r.recordedMulti} -> ${ok ? 'holds' : 'does not hold'}`);
            }
            lines.push(`B9 N calibration verdict: ${calibrated ? 'CALIBRATED' : 'VOID (no stand-in reproduces the recorded merges)'}`);
            console.log(lines.join('\n'));
            expect(recorded.filter((d) => d.kind === 'supersede')).toHaveLength(16);   // the recorded facts the calibration is measured against
            expect(recorded.filter((d) => d.items.length > 1)).toHaveLength(15);
        });
    });

    describe('PASS rules, AFTER, on the calibrated clean runs Q1 / Q2 / R6, under EVERY stand-in (spec 6.1: "every stand-in"; review I2)', () => {
        // Accepted residual (controller ruling 2026-11-11 on the review's section B): under a STUCK VAD (a voice the new turn cannot see,
        // spec 8.1 / bundle-3) Q2's RH16 head is a complete question and seals, so one 3.3 s question is answered in two parts. Today the head
        // is superseded invisibly (1.2 s, before any token), so on this cell today's behaviour is better. Everything else must hold, so any
        // OTHER new double, loss or split under any stand-in fails here. Recorded in the pass record and SPEC section 7.
        const ALLOWED_NEW_DOUBLES: Record<string, string[]> = { 'Q2|stuck': ['RH16'] };
        describe.each(['Q1', 'Q2', 'R6'])('%s', (name) => describe.each(STANDINS)('%s', (stand) => {
            const before = () => arm(name, stand, 'BEFORE').stats;
            it.each(['AFTER-revive-on', 'AFTER-revive-off'] as const)('%s', (which) => {
                const a = arm(name, stand, which);
                const allowed = ALLOWED_NEW_DOUBLES[`${name}|${stand}`] ?? [];
                expect(a.stats.completeMerges).toBe(0);
                expect(a.stats.noAnswer.filter((id) => !before().noAnswer.includes(id))).toEqual([]);   // no item undelivered that BEFORE delivered
                expect(a.stats.doubles.filter((id) => !before().doubles.includes(id))).toEqual(allowed);  // no new item with > 1 delivered answer, but the allowlisted
                expect(a.stats.doubles.length).toBeLessThanOrEqual(before().doubles.length + allowed.length);
                if (name === 'Q1') {
                    expect(a.deliveredTexts.get('RH19')).toHaveLength(1);                                  // RH19 delivered once, from its own finals (every stand-in)
                    expect(scriptCoverage('Real time, serverless or batch transform for a model called 2,000 times a day with a two second slot', a.deliveredTexts.get('RH19')![0])).toBeGreaterThanOrEqual(0.8);
                    expect(a.res.rescued + a.res.outcomes.filter((o) => o.o.outcome === 'revived').length).toBeGreaterThan(0);
                }
                for (const id of MULTI_PART) {
                    const texts = a.deliveredTexts.get(id) ?? [];
                    expect(texts, `${name} ${stand} ${id}`).toHaveLength(1);                              // exactly one delivered answer ...
                    const script = loaded[name].items.find((i) => i.id === id)?.q ?? '';
                    expect(scriptCoverage(script, texts[0]), `${name} ${stand} ${id} coverage`).toBeGreaterThanOrEqual(0.8);   // ... covering >= 0.8 of its script words
                }
            });
        }));
    });

    describe('the verdict under EVERY stand-in (a verdict holds only under all three)', () => {
        it('prints each rule per run, stand-in and revive arm', () => {
            const lines: string[] = [];
            let failures = 0;
            for (const name of ['Q1', 'Q2', 'R6']) {
                for (const stand of STANDINS) {
                    const before = arm(name, stand, 'BEFORE').stats;
                    for (const which of ['AFTER-revive-on', 'AFTER-revive-off'] as const) {
                        const a = arm(name, stand, which);
                        const broken: string[] = [];
                        if (a.stats.completeMerges !== 0) broken.push(`complete-question merges ${a.stats.completeMerges}`);
                        const lost = a.stats.noAnswer.filter((id) => !before.noAnswer.includes(id));
                        if (lost.length) broken.push(`undelivered that BEFORE delivered [${lost}]`);
                        const newDoubles = a.stats.doubles.filter((id) => !before.doubles.includes(id));
                        if (newDoubles.length) broken.push(`new doubles [${newDoubles}]`);
                        if (name === 'Q1' && (a.deliveredTexts.get('RH19') ?? []).length !== 1) broken.push(`RH19 delivered ${(a.deliveredTexts.get('RH19') ?? []).length}x`);
                        for (const id of MULTI_PART) {
                            const texts = a.deliveredTexts.get(id) ?? [];
                            const script = loaded[name].items.find((i) => i.id === id)?.q ?? '';
                            if (texts.length !== 1 || scriptCoverage(script, texts[0]) < 0.8) broken.push(`${id} in ${texts.length} answers`);
                        }
                        if (a.res.oracle.items.length > 3) broken.push(`oracle decided ${a.res.oracle.items.length} items (> 3: run VOID under this stand-in)`);
                        if (broken.length) failures++;
                        lines.push(`B9 verdict ${name} ${stand.padEnd(6)} ${which.padEnd(16)} ${broken.length ? 'FAIL: ' + broken.join('; ') : 'PASS'}`);
                    }
                }
            }
            // N: supersedes <= 4, all with incomplete heads (only meaningful where N calibrates)
            for (const stand of STANDINS) for (const which of ['AFTER-revive-on', 'AFTER-revive-off'] as const) {
                const a = arm('N', stand, which);
                lines.push(`B9 verdict N  ${stand.padEnd(6)} ${which.padEnd(16)} supersedes ${a.stats.supersedes} (limit 4), complete-question heads ${a.stats.completeMerges} (limit 0), oracle items ${a.res.oracle.items.length} (limit 3)`);
            }
            lines.push(`B9 verdict summary: ${failures} of 18 clean-run cells fail a rule`);
            console.log(lines.join('\n'));
            expect(lines.length).toBeGreaterThan(18);
            // review I2: exactly the accepted residual may fail, in both revive arms, and nothing else
            const failed = lines.filter((l) => l.startsWith('B9 verdict Q') && l.includes('FAIL:')).map((l) => l.replace(/\s+/g, ' '));
            expect(failed).toEqual([
                'B9 verdict Q2 stuck AFTER-revive-on FAIL: new doubles [RH16]',
                'B9 verdict Q2 stuck AFTER-revive-off FAIL: new doubles [RH16]',
            ]);
        });
    });

    describe('stretched-pause synthetic (inner sentence pause 1.5 s and 2.5 s, VAD off in the pause)', () => {
        // The recorded slow regime: Q1's own first-visible delays and answer durations at their p90 (the run's Gemini overload).
        const slowRegime = (): ItemTiming => {
            const rec = (loaded.Q1.ev.recorded ?? []).filter((r) => r.kind === 'dispatch' && r.endAt !== null);
            const p90 = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(0.9 * (a.length - 1))];
            return { delayMs: p90(rec.map((r) => (r.firstVisibleAt ?? r.endAt!) - r.at)), durMs: p90(rec.map((r) => r.endAt! - r.at)) };
        };
        const cases: Array<[string, string, number]> = [];
        for (const name of ['Q1', 'Q2', 'R6']) for (const id of MULTI_PART) for (const pause of [1500, 2500]) cases.push([name, id, pause]);

        const runStretch = (name: string, id: string, pause: number, engine: 'today' | 'queue', timing?: (ids: string[]) => ItemTiming) => {
            const L = loaded[name];
            const s = stretchItem(L.ev, L.items, id, pause);
            if (!s) return null;
            const res = replayRun(s.ev, s.items, { revive: true, seal: true, rescue: true, vadStandIn: 'logged', voice: s.voice });
            const t = timing ?? L.timing;
            const delivered = (engine === 'queue' ? deliverQueue(res.decisions, t) : deliverToday(res.decisions, t)).filter((a) => !a.aborted);
            return { s, res, delivered };
        };

        it('prints one line per run, item and pause', () => {
            const lines: string[] = [];
            for (const [name, id, pause] of cases) {
                const r = runStretch(name, id, pause, 'queue');
                lines.push(r ? `B9 stretch ${name} ${id} pause ${pause}: dispatches ${r.res.decisions.filter((d) => d.kind === 'dispatch').length} supersedes ${r.res.decisions.filter((d) => d.kind === 'supersede').length} delivered ${r.delivered.length} ${r.delivered.map((a) => `[${a.startAt}-${a.endAt}]`).join('')} oracle ${r.res.oracle.uses} parts ${JSON.stringify(r.s.parts.map((p) => p.length))}`
                    : `B9 stretch ${name} ${id} pause ${pause}: no second part in the recorded finals`);
            }
            console.log(lines.join('\n'));
            expect(lines).toHaveLength(cases.length);
        });

        it.each(cases.filter(([, id]) => ['RH09', 'RH17', 'RH18'].includes(id)))('%s %s pause %i: ONE delivered answer (a lead-in / a statement first is merged, not split)', (name, id, pause) => {
            const r = runStretch(name, id, pause, 'queue');
            if (!r) return;   // the recorded finals of that run hold no second sentence part
            expect(r.delivered, `${name} ${id}`).toHaveLength(1);
        });

        it.each(cases.filter(([, id, pause]) => id === 'RH07' && pause === 2500))('%s %s pause %i: TWO delivered answers, in order, the second starting after the first ends', (name, _id, pause) => {
            const r = runStretch(name, 'RH07', pause, 'queue');
            expect(r).not.toBeNull();
            expect(r!.delivered).toHaveLength(2);
            const [first, second] = [...r!.delivered].sort((a, b) => a.startAt - b.startAt);
            expect(second.startAt).toBeGreaterThanOrEqual(first.endAt);
        });

        it('RH07 at 1.5 s: the head splits only when the detector positive lands before the voice resumes (gate 1.2 s + its 0.8-0.9 s latency vs a 1.5 s pause): one or two answers, never zero, never a double', () => {
            const counts: Record<string, number> = {};
            for (const name of ['Q1', 'Q2', 'R6']) {
                const r = runStretch(name, 'RH07', 1500, 'queue');
                counts[name] = r!.delivered.length;
                expect(r!.delivered.length).toBeGreaterThanOrEqual(1);
                expect(r!.delivered.length).toBeLessThanOrEqual(2);
            }
            console.log('B9 stretch RH07 pause 1500 delivered answers per run: ' + JSON.stringify(counts));
        });

        it('RH06: the recorded STT of both runs lost the first part\'s question mark (it ends in a comma), so the head is not a complete question: one answer', () => {
            for (const name of ['Q1', 'Q2']) {
                const r = runStretch(name, 'RH06', 2500, 'queue');
                expect(r, name).not.toBeNull();
                expect(r!.s.parts[0].trim().endsWith(',')).toBe(true);
                expect(r!.delivered).toHaveLength(1);
            }
        });

        it('calibration: under engine today with slow-regime delays the "both delivered" check FAILS for RH07 (the head is aborted before it shows); if it passed the delivery model would be broken and the gate VOID', () => {
            for (const name of ['Q1', 'Q2', 'R6']) {
                for (const pause of [2500]) {
                    const r = runStretch(name, 'RH07', pause, 'today', slowRegime);
                    expect(r!.res.decisions.filter((d) => d.kind === 'dispatch').length, `${name} ${pause}`).toBe(2);   // two dispatches ...
                    expect(r!.delivered, `${name} ${pause}`).toHaveLength(1);                                           // ... one delivered: the head was aborted
                }
            }
        });
    });
});
