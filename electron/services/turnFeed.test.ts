import { describe, it, expect, vi } from 'vitest';
import {
    turnSealEnabled, turnRescueEnabled, answerQueueEnabled, answerCapMs, answerStallMs, answerStartStallMs,
    describeAnswerStartStallAtStartup,
    describeTurnSealAtStartup, describeTurnRescueAtStartup, describeAnswerQueueAtStartup, describeAnswerCapAtStartup, describeAnswerStallAtStartup,
    sealedLine, staleDrop, lateReportDrop, answerStart, commitAnswer, commitSupersede, type CommitDeps,
} from './turnFeed';
import { createAnswerQueue } from './answerQueue';
import type { TurnDecision } from './interviewerTurn';

describe('flags (R-1: switches use the verbal-hedge shape, constants the trigger shape)', () => {
    it.each([
        ['NATIVELY_TURN_SEAL', turnSealEnabled, describeTurnSealAtStartup, '[Main] turn seal: '],
        ['NATIVELY_TURN_RESCUE', turnRescueEnabled, describeTurnRescueAtStartup, '[Main] turn rescue: '],
        ['NATIVELY_ANSWER_QUEUE', answerQueueEnabled, describeAnswerQueueAtStartup, '[Main] answer queue: '],
    ] as const)('%s: unset, empty and "1" are on; "0" is off; anything else throws', (name, parse, describe_, prefix) => {
        expect(parse({})).toBe(true);
        expect(parse({ [name]: '' })).toBe(true);
        expect(parse({ [name]: ' 1 ' })).toBe(true);
        expect(parse({ [name]: '0' })).toBe(false);
        for (const junk of ['2', 'true', 'off', 'yes']) expect(() => parse({ [name]: junk })).toThrow(new RegExp(name));
        expect(describe_({})).toBe(`${prefix}on`);
        expect(describe_({ [name]: '0' })).toBe(`${prefix}off`);
        expect(() => describe_({ [name]: 'x' })).toThrow();
    });

    it.each([
        ['NATIVELY_ANSWER_CAP_MS', answerCapMs, describeAnswerCapAtStartup, '[Main] answer cap: ', 30_000],
        ['NATIVELY_ANSWER_STALL_MS', answerStallMs, describeAnswerStallAtStartup, '[Main] answer stall: ', 10_000],
        ['NATIVELY_ANSWER_START_STALL_MS', answerStartStallMs, describeAnswerStartStallAtStartup, '[Main] answer start stall: ', 35_000],
    ] as const)('%s: unset is %s; "0" is off; a positive whole number is taken; junk throws', (name, parse, describe_, prefix, dflt) => {
        expect(parse({})).toBe(dflt);
        expect(parse({ [name]: '' })).toBe(dflt);
        expect(parse({ [name]: '0' })).toBe(0);
        expect(parse({ [name]: '45000' })).toBe(45_000);
        for (const junk of ['abc', '-1', '1.5', '10s']) expect(() => parse({ [name]: junk })).toThrow(new RegExp(name));
        expect(describe_({})).toBe(`${prefix}${dflt}`);
        expect(describe_({ [name]: '0' })).toBe(`${prefix}off`);
        expect(() => describe_({ [name]: 'x' })).toThrow();
    });
});

describe('I1 the no-first-token bound follows the cap (cap + 5 s) unless set', () => {
    it('a changed cap moves the default; a cap of 0 falls back to 35 s; the explicit variable wins', () => {
        expect(answerStartStallMs({ NATIVELY_ANSWER_CAP_MS: '20000' })).toBe(25_000);
        expect(answerStartStallMs({ NATIVELY_ANSWER_CAP_MS: '0' })).toBe(35_000);
        expect(answerStartStallMs({ NATIVELY_ANSWER_CAP_MS: '20000', NATIVELY_ANSWER_START_STALL_MS: '50000' })).toBe(50_000);
    });
});

describe('sealedLine', () => {
    it('names the turn when the decision sealed it, else nothing', () => {
        const d: TurnDecision = { kind: 'dispatch', text: 'What is a pod?', live: [], finished: true, gateMs: 1200, finals: 1, fromLive: false };
        expect(sealedLine({ ...d, sealed: true }, 7)).toBe('[Main] turn: sealed turn=7');
        expect(sealedLine(d, 7)).toBeNull();
        expect(sealedLine({ kind: 'close', reason: 'candidate' }, 7)).toBeNull();
        expect(sealedLine({ ...d, sealed: true }, null)).toBeNull();
    });
});

describe('staleDrop (R11): the rescue call for a stale-mark drop', () => {
    const mkTurn = (out: unknown) => ({ rescue: vi.fn(() => out as any), rescueLive: vi.fn(() => out as any) });
    const d = (source: 'live' | 'whisper') => ({ source, question: 'How would you debug model serving latency?' });

    it('a whisper positive on: calls rescue(now, question); revived writes the line and asks for a tick', () => {
        const turn = mkTurn({ outcome: 'revived', score: 0.8, finals: 2, turn: 26, shared: 4 });
        const log = vi.fn();
        expect(staleDrop(turn, d('whisper'), true, 1234, log)).toEqual({ tick: true });
        expect(turn.rescue).toHaveBeenCalledWith(1234, 'How would you debug model serving latency?');
        expect(log).toHaveBeenCalledWith('[Main] turn: revived source=whisper-stale shared=4 turn=26');
    });

    it('D2: a Live stale-mark offers its ANCHOR to rescueLive, never to the whisper rescue', () => {
        const turn = mkTurn({ outcome: 'revived', score: 1, finals: 1, turn: 3, shared: 5 });
        const log = vi.fn();
        expect(staleDrop(turn, { ...d('live'), anchor: 'the quoted half' }, true, 9, log)).toEqual({ tick: true });
        expect(turn.rescueLive).toHaveBeenCalledWith(9, 'the quoted half', 'How would you debug model serving latency?');
        expect(turn.rescue).not.toHaveBeenCalled();
        expect(log).toHaveBeenCalledWith('[Main] turn: revived source=live-stale shared=5 turn=3');
    });

    it('D2: a Live stale-mark with no anchor, or with the flag off, offers nothing', () => {
        const turn = mkTurn({ outcome: 'revived', score: 1, finals: 1, turn: 1, shared: 9 });
        expect(staleDrop(turn, d('live'), true, 1, vi.fn())).toEqual({ tick: false });
        expect(staleDrop(turn, { ...d('live'), anchor: 'x' }, false, 1, vi.fn())).toEqual({ tick: false });
        expect(turn.rescueLive).not.toHaveBeenCalled();
        expect(turn.rescue).not.toHaveBeenCalled();
    });

    it('flag off never calls rescue', () => {
        const turn = mkTurn({ outcome: 'revived', score: 1, finals: 1, turn: 1, shared: 9 });
        expect(staleDrop(turn, d('whisper'), false, 1, vi.fn())).toEqual({ tick: false });
        expect(turn.rescue).not.toHaveBeenCalled();
    });

    it('a stored positive writes one line (ids and counts only) and asks for no tick', () => {
        const log = vi.fn();
        expect(staleDrop(mkTurn({ outcome: 'stored', turn: 7, finals: 2 }), d('whisper'), true, 1, log)).toEqual({ tick: false });
        expect(log).toHaveBeenCalledTimes(1);
        expect(log).toHaveBeenCalledWith('[Main] turn: stale positive stored turn=7 finals=2');
    });

    it('no outcome: no line, no tick', () => {
        const log = vi.fn();
        expect(staleDrop(mkTurn(undefined), d('whisper'), true, 1, log)).toEqual({ tick: false });
        expect(log).not.toHaveBeenCalled();
    });
});

/** Fake commit deps recording the order of every side effect. */
function commitRig() {
    const calls: string[] = [];
    const deps: CommitDeps = {
        broadcast: (ch, p: any) => calls.push(`broadcast ${ch} replace=${p.replace} q=${p.question}`),
        turnAnswered: (id) => calls.push(`turn.answered ${id}`),
        noteAnswered: () => calls.push('noteAnswered'),
        routerAnswered: (id) => calls.push(`router.answered ${id}`),
        outcomeDispatched: (id, dedup) => calls.push(`outcome.dispatched ${id} dedup=${dedup}`),
        answerDetection: (_d, o) => { calls.push(`answerDetection replace=${!!o?.replace}`); return Promise.resolve(); },
        now: () => 99,
        logError: (m) => calls.push(`error ${m}`),
    };
    return { calls, deps };
}
const det = (turnId?: number) => ({ question: 'What is a pod?', intent: 'verbal', source: 'whisper' as const, ...(turnId !== undefined ? { turnId } : {}) });

describe('answerStart (R23): every answer-commit side effect lives in the start closure', () => {
    it('fresh: nothing runs until the closure is called; then today\'s order', () => {
        const { calls, deps } = commitRig();
        const start = answerStart(deps, det(4), 11, 'fresh');
        expect(calls).toEqual([]);
        start();
        expect(calls).toEqual([
            'broadcast live-question replace=false q=What is a pod?',
            'turn.answered 4',
            'noteAnswered',
            'router.answered 4',
            'outcome.dispatched 4 dedup=11',
            'answerDetection replace=false',
        ]);
    });

    it('inPlace (a supersede of the answer already on screen): the old supersede branch\'s three calls', () => {
        const { calls, deps } = commitRig();
        answerStart(deps, det(4), 11, 'inPlace')();
        expect(calls).toEqual(['outcome.dispatched 4 dedup=11', 'broadcast live-question replace=true q=What is a pod?', 'answerDetection replace=true']);
    });

    it('without a turn id (non-auto Live modes) the turn-keyed effects are skipped, as today', () => {
        const { calls, deps } = commitRig();
        answerStart(deps, det(), 11, 'fresh')();
        expect(calls).toEqual(['broadcast live-question replace=false q=What is a pod?', 'noteAnswered', 'router.answered undefined', 'answerDetection replace=false']);
    });

    it('a rejected answerDetection is logged, not thrown', async () => {
        const { calls, deps } = commitRig();
        deps.answerDetection = () => Promise.reject(new Error('boom'));
        answerStart(deps, det(4), 11, 'fresh')();
        await new Promise((r) => setTimeout(r, 0));
        expect(calls.some((c) => c.startsWith('error') && c.includes('boom'))).toBe(true);
    });
});

describe('commitAnswer / commitSupersede (R22, QI1, QB3) through a real queue', () => {
    const mkQueue = () => createAnswerQueue({ now: () => 0, setTimer: () => null, clearTimer: () => {}, log: () => {}, stallMs: 0 });

    it('a queued turn\'s live-question broadcast, turn.answered and router.answered happen at its START, not at its submit', () => {
        const { calls, deps } = commitRig();
        const q = mkQueue();
        commitAnswer(q, 1, answerStart(deps, det(1), 10, 'fresh'));
        calls.length = 0;
        commitAnswer(q, 2, answerStart(deps, { ...det(2), question: 'What is a deployment?' }, 11, 'fresh'));
        expect(calls).toEqual([]);                      // submit committed nothing
        q.ended(1, 'completed');
        expect(calls[0]).toBe('broadcast live-question replace=false q=What is a deployment?');
        expect(calls).toContain('turn.answered 2');
        expect(calls).toContain('router.answered 2');
    });

    it('QI1/Q8: a null or missing turn id bypasses the queue and never calls submit', () => {
        const { calls, deps } = commitRig();
        const q = mkQueue();
        const submit = vi.spyOn(q, 'submit');
        commitAnswer(q, null, answerStart(deps, det(), 10, 'fresh'));
        commitAnswer(q, undefined, answerStart(deps, det(), 11, 'fresh'));
        expect(submit).not.toHaveBeenCalled();
        expect(calls.filter((c) => c.startsWith('answerDetection'))).toHaveLength(2);
    });

    it('NATIVELY_ANSWER_QUEUE=0 (no queue): today\'s direct path, for answers and supersedes', () => {
        const { calls, deps } = commitRig();
        commitAnswer(null, 1, answerStart(deps, det(1), 10, 'fresh'));
        commitAnswer(null, 2, answerStart(deps, det(2), 11, 'fresh'));
        expect(calls.filter((c) => c.startsWith('answerDetection'))).toHaveLength(2);   // two at once: no waiting
        calls.length = 0;
        commitSupersede(null, 2, { inPlace: answerStart(deps, det(2), 11, 'inPlace'), fresh: answerStart(deps, det(2), 11, 'fresh') });
        expect(calls).toEqual(['outcome.dispatched 2 dedup=11', 'broadcast live-question replace=true q=What is a pod?', 'answerDetection replace=true']);
    });

    it('QB3: a supersede of a QUEUED turn starts as one fresh commit with replace:false and the merged text; no replace, no early outcome.dispatched', () => {
        const { calls, deps } = commitRig();
        const q = mkQueue();
        commitAnswer(q, 1, answerStart(deps, det(1), 10, 'fresh'));
        commitAnswer(q, 2, answerStart(deps, { ...det(2), question: 'Part one?' }, 11, 'fresh'));
        calls.length = 0;
        const merged = { ...det(2), question: 'Part one? Part two?' };
        commitSupersede(q, 2, { inPlace: answerStart(deps, merged, 11, 'inPlace'), fresh: answerStart(deps, merged, 11, 'fresh') });
        expect(calls).toEqual([]);                      // nothing at supersede time
        q.ended(1, 'completed');
        expect(calls.filter((c) => c.startsWith('broadcast'))).toEqual(['broadcast live-question replace=false q=Part one? Part two?']);
        expect(calls.filter((c) => c.includes('replace=true'))).toEqual([]);
        expect(calls.filter((c) => c.startsWith('outcome.dispatched'))).toEqual(['outcome.dispatched 2 dedup=11']);
    });

    it('a dropped queued entry runs its onDrop (main un-marks the question answered)', () => {
        const { deps } = commitRig();
        const q = mkQueue();
        const unmark = vi.fn();
        commitAnswer(q, 1, answerStart(deps, det(1), 10, 'fresh'));
        commitAnswer(q, 2, answerStart(deps, det(2), 11, 'fresh'), () => unmark(11));
        q.clear('reset');
        expect(unmark).toHaveBeenCalledWith(11);
    });
});

describe('lateReportDrop (D1)', () => {
    const mkTurn = (out: unknown) => ({ lateReport: vi.fn(() => out as any) });
    const d = (source: 'live' | 'whisper') => ({ source, question: 'What is a pod?', anchor: 'What is a pod', verdict: 'unverifiable' });

    it('a late live report is dropped with one line', () => {
        const log = vi.fn();
        const turn = mkTurn({ voiceMs: 120, sinceAnswerMs: 15000 });
        expect(lateReportDrop(turn, d('live'), 7, log)).toBe(true);
        expect(turn.lateReport).toHaveBeenCalledWith(7);
        expect(log).toHaveBeenCalledWith('[Main] dispatch: drop source=live anchor="What is a pod" verdict=unverifiable reason=late-report voiceMs=120 sinceAnswerMs=15000 question="What is a pod?"');
    });

    it('a whisper detection is never asked', () => {
        const turn = mkTurn({ voiceMs: 0, sinceAnswerMs: 1 });
        expect(lateReportDrop(turn, d('whisper'), 7, vi.fn())).toBe(false);
        expect(turn.lateReport).not.toHaveBeenCalled();
    });

    it('not late: kept, no line', () => {
        const log = vi.fn();
        expect(lateReportDrop(mkTurn(null), d('live'), 7, log)).toBe(false);
        expect(log).not.toHaveBeenCalled();
    });
});

describe('answerStart: joinsTurn (Version 2 joined display)', () => {
    const payloads = (d: Parameters<typeof answerStart>[1], mode: 'fresh' | 'inPlace') => {
        const { deps } = commitRig();
        const sent: unknown[] = [];
        deps.broadcast = (_ch, p) => { sent.push(p); };
        answerStart(deps, d, 11, mode)();
        return sent;
    };
    const base = { question: 'What is a pod?', intent: 'verbal', source: 'whisper' };

    it.each(['fresh', 'inPlace'] as const)('%s: without the field the payload is today\'s, with no such key', (mode) => {
        for (const d of [det(4), { ...det(4), joinsTurn: undefined as number | undefined }]) {
            const [p] = payloads(d, mode);
            expect(p).toStrictEqual({ ...base, replace: mode === 'inPlace' });
            expect(p).not.toHaveProperty('joinsTurn');
        }
    });

    it.each(['fresh', 'inPlace'] as const)('%s: with it, the payload carries it (0 included)', (mode) => {
        for (const joinsTurn of [3, 0]) {
            expect(payloads({ ...det(4), joinsTurn }, mode)).toStrictEqual([{ ...base, replace: mode === 'inPlace', joinsTurn }]);
        }
    });
});
