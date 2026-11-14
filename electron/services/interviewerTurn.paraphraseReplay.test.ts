import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { parseRunLog, type LogEvents } from './interviewerTurn.logReplay';
import { replayRun, type RosterItem, type VadStandIn, type ReplayDecision } from './interviewerTurn.bundle2Replay';

/**
 * G2 (SPEC-live-echo-double section 6): turn-level replay with the paraphrase rule on vs off, under logged/flap/stuck.
 * D = the EF06 smoke: with the flag off a `fromLive` dispatch exists that the flag removes (the Live double of turn 44's
 * question, decided from a turn holding only the Live text); across N/Q1/Q2/R6/D no other decision changes and no roster item
 * loses its dispatch. Own describes with own presence checks (adding D to bundle2Replay's NAMES would skip that whole file).
 */
const RUNS = process.env.NATIVELY_RUNS_DIR ?? path.resolve(__dirname, '../test/golden/interview60.runs');
const NAMES: Record<string, string> = { N: '2026-11-11T00-07-51-b1-smoke', Q1: '2026-11-10T15-58-43-b1-smoke', Q2: '2026-11-09T09-02-01-b1-smoke', R6: '2026-11-04T12-59-46-b1-final', D: '2026-11-11T10-01-46-b1-smoke' };
const has = (run: string) => fs.existsSync(path.join(RUNS, run, 'natively_debug.log')) && fs.existsSync(path.join(RUNS, run, 'interview60.timeline.json'));
const STANDINS: VadStandIn[] = ['logged', 'flap', 'stuck'];
const key = (d: ReplayDecision) => `${d.at}|${d.kind}|${d.fromLive ? 'L' : 'S'}|${d.text}`;

function replay(name: string, paraphraseEcho: boolean, stand: VadStandIn) {
  const run = NAMES[name];
  const ev: LogEvents = parseRunLog(fs.readFileSync(path.join(RUNS, run, 'natively_debug.log'), 'utf8'));
  const items = (JSON.parse(fs.readFileSync(path.join(RUNS, run, 'interview60.timeline.json'), 'utf8')).items) as RosterItem[];
  return { res: replayRun(ev, items, { revive: true, seal: true, rescue: true, vadStandIn: stand, paraphraseEcho }), items };
}

describe.skipIf(!has(NAMES.D))('G2 D (EF06 smoke): the flag removes the Live double', () => {
  it.each(STANDINS)('%s: a fromLive dispatch present with the flag off is gone with it on; nothing else differs; no item loses its dispatch', (stand) => {
    const off = replay('D', false, stand).res, on = replay('D', true, stand).res;
    const offKeys = off.decisions.map(key), onKeys = on.decisions.map(key);
    const removed = off.decisions.filter((d) => !onKeys.includes(key(d)));
    const added = on.decisions.filter((d) => !offKeys.includes(key(d)));
    console.log(`G2 D ${stand} removed=${removed.map((d) => `${d.kind}/${d.fromLive ? 'live' : 'stt'}/turn${d.turnId}`).join(',')} added=${added.length} dropsOn=${JSON.stringify(on.drops)}`);
    expect(removed.some((d) => d.fromLive)).toBe(true);
    expect(removed.every((d) => d.fromLive)).toBe(true);
    expect(on.drops['late-echo-paraphrase'] ?? 0).toBeGreaterThan(0);
    expect(off.drops['late-echo-paraphrase'] ?? 0).toBe(0);
    expect(on.rescued).toBe(off.rescued);   // T6: the new reason never calls staleDrop
    const itemsOn = new Set(on.decisions.flatMap((d) => d.items)), itemsOff = new Set(off.decisions.flatMap((d) => d.items));
    for (const it of itemsOff) expect(itemsOn.has(it)).toBe(true);
  });
});

describe.each(['N', 'Q1', 'Q2', 'R6'])('G2 %s: the flag changes no decision', (name) => {
  it.skipIf(!has(NAMES[name])).each(STANDINS)('%s', (stand) => {
    const off = replay(name, false, stand).res, on = replay(name, true, stand).res;
    expect(on.decisions.map(key)).toEqual(off.decisions.map(key));
  });
});
