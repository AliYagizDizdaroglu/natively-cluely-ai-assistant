import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
    createCallTimings, summarizeTimings, readCallTimings, deleteCallTimings, clearCallTimings, callTimingsEnabled, fanOut, setActiveCallTimings,
    answerTimings,
} from './callTimings';
import { answerContext } from '../llm/promptCapture';

let dir: string;
let at = 0;
let logs: string[];
const make = (over: Record<string, unknown> = {}) => createCallTimings({ dir, now: () => at, log: (l) => logs.push(l), ...over });
const file = (id: string) => path.join(dir, `${id}.json`);
const read = (id: string) => JSON.parse(fs.readFileSync(file(id), 'utf8'));
const ID = '11111111-aaaa-4bbb-8ccc-000000000001';
const ID2 = '11111111-aaaa-4bbb-8ccc-000000000002';

/** One pipeline answer: voice stop, final, decision, queue start, asked, first word, end. */
function answer(t: ReturnType<typeof make>, turn: number, o: { stop: number | null; decided: number; started?: number; asked?: number; first?: number; end?: number; model?: string }) {
    at = o.decided; t.decided(turn, { voiceStoppedAt: o.stop, finalAt: o.stop === null ? null : o.stop + 100 });
    if (o.started !== undefined) { at = o.started; t.answerStarted(turn); }
    if (o.asked !== undefined) { at = o.asked; t.asked(turn); }
    if (o.first !== undefined) { at = o.first; t.shown(turn, 'pipeline', 'gemini-4-live', false); }
    if (o.model) t.writtenBy(turn, o.model);
    if (o.end !== undefined) { at = o.end; t.shown(turn, 'pipeline', 'gemini-4-live', true); }
}

beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-')); at = 0; logs = []; });
afterEach(() => { setActiveCallTimings(null); fs.rmSync(dir, { recursive: true, force: true }); });

describe('rows', () => {
    it('holds every time, the writer and the queue wait', () => {
        const t = make(); t.started(ID, 0);
        answer(t, 1, { stop: 1000, decided: 2200, started: 2500, asked: 2900, first: 4000, end: 6000, model: 'gemini-3.5-flash-lite' });
        at = 7000; t.stopped(ID, 7000);
        expect(read(ID).rows).toEqual([{
            id: 1, voiceStoppedAt: 1000, finalAt: 1100, decidedAt: 2200, startedAt: 2500, queueWaitMs: 300, askedAt: 2900,
            firstShownAt: 4000, finishedAt: 6000, writer: 'gemini-3.5-flash-lite', backup: null, qwen: null, failed: false,
        }]);
    });

    it('a missing time stays null', () => {
        const t = make(); t.started(ID, 0);
        answer(t, 1, { stop: null, decided: 2200 });
        t.stopped(ID, 3000);
        expect(read(ID).rows[0]).toMatchObject({ voiceStoppedAt: null, finalAt: null, startedAt: null, queueWaitMs: null, askedAt: null, firstShownAt: null, finishedAt: null, writer: null });
    });

    it('the first asking and the first word win; the last final wins', () => {
        const t = make(); t.started(ID, 0);
        answer(t, 1, { stop: 0, decided: 10, asked: 20, first: 30, end: 40 });
        at = 90; t.asked(1); t.shown(1, 'pipeline', 'gemini-4-live', false); t.shown(1, 'pipeline', 'gemini-4-live', true);
        t.stopped(ID, 100);
        expect(read(ID).rows[0]).toMatchObject({ askedAt: 20, firstShownAt: 30, finishedAt: 90 });
    });

    it('names the writer from who was shown first', () => {
        const t = make(); t.started(ID, 0);
        for (const [turn, origin, liveModel, model] of [[1, 'live', 'gemini-4-live', 'gemini-3.5-flash-lite'], [2, 'live', 'gemini-3.8-live', null], [3, 'pipeline', 'x', 'qwen-local'], [4, 'pipeline', 'x', 'gemini-3.1-flash-lite'], [5, 'pipeline', 'x', 'gemma-4-31b-it'], [6, 'pipeline', 'x', null]] as const) {
            at = turn; t.decided(turn, { voiceStoppedAt: null, finalAt: null });
            t.shown(turn, origin, liveModel, false);
            t.writtenBy(turn, model);
        }
        t.stopped(ID, 100);
        expect(read(ID).rows.map((r: any) => r.writer)).toEqual(['4 Live', 'other', 'qwen-local', 'gemini-3.1-flash-lite', 'other', null]);
    });

    it('records why a backup or Qwen was started, the first reason each', () => {
        const t = make(); t.started(ID, 0);
        t.decided(1, { voiceStoppedAt: null, finalAt: null });
        t.backup(1, 'trigger'); t.backup(1, 'mid-answer'); t.qwen(1, 'stall'); t.qwen(1, 'breaker');
        t.stopped(ID, 100);
        expect(read(ID).rows[0]).toMatchObject({ backup: 'trigger', qwen: 'stall' });
    });

    it('a second decision for a turn (a replacement) starts its row again', () => {
        const t = make(); t.started(ID, 0);
        answer(t, 1, { stop: 0, decided: 10, asked: 20, first: 30, end: 40 });
        answer(t, 1, { stop: 50, decided: 60 });
        t.stopped(ID, 100);
        expect(read(ID).rows).toHaveLength(1);
        expect(read(ID).rows[0]).toMatchObject({ decidedAt: 60, firstShownAt: null });
    });

    it('ignores events for a turn with no row, or no turn, or no meeting', () => {
        const t = make();
        t.decided(1, { voiceStoppedAt: null, finalAt: null });   // no meeting yet
        t.started(ID, 0);
        t.asked(7); t.asked(null); t.asked(undefined); t.shown(7, 'live', 'gemini-4-live', false);
        t.stopped(ID, 100);
        expect(fs.existsSync(file(ID))).toBe(false);   // no answered question, no file
    });
});

describe('writing', () => {
    it('writes at the autosave moment and again at the end', () => {
        const t = make({ setup: () => ({ NATIVELY_VERBAL_HEDGE: '1' }) }); t.started(ID, 5);
        t.decided(1, { voiceStoppedAt: null, finalAt: null });
        expect(fs.existsSync(file(ID))).toBe(false);
        t.autosaved!(ID);
        expect(read(ID)).toMatchObject({ schema: 1, meetingId: ID, startTimeMs: 5, setup: { NATIVELY_VERBAL_HEDGE: '1' } });
        expect(read(ID).summary.answers).toBe(1);
        t.decided(2, { voiceStoppedAt: null, finalAt: null });
        t.quitting(ID);
        expect(read(ID).rows).toHaveLength(2);
        expect(fs.readdirSync(dir)).toEqual([`${ID}.json`]);
    });

    it('a rotation writes the old meeting and starts an empty one; a discarded meeting leaves nothing', () => {
        const t = make(); t.started(ID, 0);
        t.decided(1, { voiceStoppedAt: null, finalAt: null });
        t.rotated(ID, ID2, 9);
        t.decided(2, { voiceStoppedAt: null, finalAt: null });
        t.stopped(ID2, 10);
        expect(read(ID).rows.map((r: any) => r.id)).toEqual([1]);
        expect(read(ID2).rows.map((r: any) => r.id)).toEqual([2]);
        const t2 = make(); t2.started('22222222', 0); t2.decided(3, { voiceStoppedAt: null, finalAt: null }); t2.autosaved!('22222222'); t2.discarded('22222222');
        expect(fs.existsSync(file('22222222'))).toBe(false);
    });

    it('a write failure is logged once and never thrown', () => {
        const blocked = path.join(dir, 'blocked');
        fs.writeFileSync(blocked, 'a file where the folder should be');
        const t = make({ dir: blocked }); t.started(ID, 0);
        t.decided(1, { voiceStoppedAt: null, finalAt: null });
        expect(() => { t.autosaved!(ID); t.stopped(ID, 1); }).not.toThrow();
        expect(logs.filter((l) => l.includes('[CallTimings]'))).toHaveLength(1);
    });

    it('reads and deletes by meeting id, and refuses a path', () => {
        const t = make(); t.started(ID, 0);
        t.decided(1, { voiceStoppedAt: null, finalAt: null }); t.stopped(ID, 1);
        expect(readCallTimings(dir, ID)!.answers).toBe(1);
        expect(readCallTimings(dir, ID2)).toBeNull();
        expect(readCallTimings(path.join(dir, 'sub'), `..\\${ID}`)).toBeNull();
        expect(readCallTimings(path.join(dir, 'sub'), `../${ID}`)).toBeNull();
        deleteCallTimings(dir, `../${ID}`);
        deleteCallTimings(dir, ID);
        expect(fs.existsSync(file(ID))).toBe(false);
    });

    it('clears every timing file and nothing else', () => {
        for (const f of [`${ID}.json`, `${ID2}.json.tmp`, 'notes.txt']) fs.writeFileSync(path.join(dir, f), '{}');
        clearCallTimings(dir);
        expect(fs.readdirSync(dir)).toEqual(['notes.txt']);
        expect(() => clearCallTimings(path.join(dir, 'absent'))).not.toThrow();
    });
});

describe('summary', () => {
    it('gives count, p50 and p90 per step (nearest rank), answers over 5 s, writers and the slow ones with their biggest step', () => {
        const t = make(); t.started(ID, 0);
        // total = 1000 .. 10000 in ten answers; deciding 100, asking 100, waiting the rest
        for (let i = 1; i <= 10; i++) {
            const base = i * 100_000;
            answer(t, i, { stop: base, decided: base + 100, asked: base + 200, first: base + i * 1000, end: base + i * 1000 + 500, model: 'gemini-3.5-flash-lite' });
        }
        t.stopped(ID, 1);
        const s = read(ID).summary;
        expect(s.answers).toBe(10);
        expect(s.shown).toBe(10);
        expect(s.steps.total).toEqual({ count: 10, p50: 5000, p90: 9000 });
        expect(s.steps.deciding).toEqual({ count: 10, p50: 100, p90: 100 });
        expect(s.steps.waiting).toEqual({ count: 10, p50: 4800, p90: 8800 });
        expect(s.steps.answering).toEqual({ count: 10, p50: 500, p90: 500 });
        expect(s.over5s).toBe(5);   // 6000 .. 10000; 5000 is not over
        expect(s.writers).toEqual({ 'gemini-3.5-flash-lite': 10 });
        expect(s.slow[0]).toEqual({ atMs: 600_000, totalMs: 6000, step: 'waiting', stepMs: 5800 });
        expect(s.steps.firstWord).toEqual({ count: 0, p50: null, p90: null });
        expect(s).toMatchObject({ failed: 0, neverShown: 0 });
        expect(s.slow).toHaveLength(5);
    });

    it('never counts a missing or impossible step; a Live answer has no asking or waiting', () => {
        const row = (o: object): any => ({ id: 1, voiceStoppedAt: null, finalAt: null, decidedAt: 0, startedAt: null, queueWaitMs: null, askedAt: null, firstShownAt: null, finishedAt: null, writer: null, backup: null, qwen: null, ...o });
        const s = summarizeTimings([
            row({ voiceStoppedAt: 0, decidedAt: 100, askedAt: 9000, firstShownAt: 7000, writer: '4 Live' }),
            row({ id: 2 }),
            row({ id: 3, voiceStoppedAt: 500, decidedAt: 100 }),   // decided before the voice stopped: impossible, not counted
        ] as any, 0);
        expect(s.answers).toBe(3);
        expect(s.steps.deciding).toEqual({ count: 1, p50: 100, p90: 100 });
        expect(s.shown).toBe(1);
        expect(s.steps.asking).toEqual({ count: 0, p50: null, p90: null });
        expect(s.steps.waiting.count).toBe(0);
        expect(s.steps.total).toEqual({ count: 1, p50: 7000, p90: 7000 });
        expect(s.writers).toEqual({ '4 Live': 1 });
        expect(s.steps.firstWord).toEqual({ count: 1, p50: 6900, p90: 6900 });
        expect(s.slow).toEqual([{ atMs: 0, totalMs: 7000, step: 'firstWord', stepMs: 6900 }]);
    });

    it('with no asking time, the rest after the decision is one step, not blamed on noticing', () => {
        const t = make(); t.started(ID, 1000);
        answer(t, 1, { stop: 66_000, decided: 67_300, first: 73_000 });   // a screenshot or Gemma answer: nothing was noted as asked
        t.stopped(ID, 1);
        expect(read(ID).summary.slow).toEqual([{ atMs: 65_000, totalMs: 7000, step: 'firstWord', stepMs: 5700 }]);
    });

    it('names no step when the measured steps do not add up to the total', () => {
        const row: any = { id: 1, voiceStoppedAt: 500, finalAt: null, decidedAt: 100, startedAt: null, queueWaitMs: null, askedAt: null, firstShownAt: 9000, finishedAt: null, writer: null, backup: null, qwen: null };
        expect(summarizeTimings([row] as any, 0).slow).toEqual([{ atMs: 500, totalMs: 8500, step: null, stepMs: null }]);
    });

    it('counts the answers started and never shown', () => {
        const t = make(); t.started(ID, 0);
        answer(t, 1, { stop: 0, decided: 10, started: 10 });
        answer(t, 2, { stop: 0, decided: 10 });   // dropped from the queue: never started
        answer(t, 3, { stop: 0, decided: 10, started: 10, first: 20 });
        t.stopped(ID, 1);
        expect(read(ID).summary).toMatchObject({ answers: 3, shown: 1, neverShown: 1, failed: 0 });
    });

    it('a failed answer is counted as failed, not as a shown answer; unless 4 Live was what the user saw', () => {
        const t = make(); t.started(ID, 0);
        answer(t, 1, { stop: 0, decided: 10, started: 10, asked: 20, first: 9000, end: 9100 }); t.failed(1);
        t.decided(2, { voiceStoppedAt: at, finalAt: null }); t.answerStarted(2); t.failed(2);
        t.decided(3, { voiceStoppedAt: at, finalAt: null }); t.shown(3, 'live', 'gemini-4-live', false); t.failed(3);
        t.decided(4, { voiceStoppedAt: at, finalAt: null }); t.failed(4); t.shown(4, 'live', 'gemini-4-live', false);   // the pipeline failed first, then Live was shown
        t.failed(null); t.failed(99);
        t.stopped(ID, 1);
        const s = read(ID).summary;
        expect(s).toMatchObject({ answers: 4, shown: 2, failed: 2, neverShown: 0, over5s: 0, writers: { '4 Live': 2 }, slow: [] });
        expect(s.steps.total.count).toBe(2);
        expect(s.steps.waiting.count).toBe(0);
        expect(s.steps.answering.count).toBe(0);
        expect(read(ID).rows.map((r: any) => r.failed)).toEqual([true, true, false, false]);
    });

    it('a replacement is not failed by what happened to the row before it', () => {
        const t = make(); t.started(ID, 0);
        answer(t, 1, { stop: 0, decided: 10 }); t.failed(1);
        answer(t, 1, { stop: 0, decided: 20, first: 30 });
        t.stopped(ID, 1);
        expect(read(ID).summary).toMatchObject({ failed: 0, shown: 1 });
    });
});

describe('the switch, the answer-path hooks and the fan-out', () => {
    it('is on unless "0"; a typo throws', () => {
        expect(callTimingsEnabled({})).toBe(true);
        expect(callTimingsEnabled({ NATIVELY_CALL_TIMINGS: '1' })).toBe(true);
        expect(callTimingsEnabled({ NATIVELY_CALL_TIMINGS: '0' })).toBe(false);
        expect(() => callTimingsEnabled({ NATIVELY_CALL_TIMINGS: 'off' })).toThrow();
    });

    it('the hooks take the turn from the answer context, and do nothing without a recorder or a turn', () => {
        expect(() => answerTimings().asked()).not.toThrow();
        const t = make(); setActiveCallTimings(t); t.started(ID, 0);
        t.decided(4, { voiceStoppedAt: null, finalAt: null });
        answerTimings().asked();   // no context
        at = 50;
        const bound = answerContext.run({ turn: 4 }, () => answerTimings());
        bound.asked(); bound.backup('front-error'); bound.qwen('both-failed');   // outside the context: the turn was taken at entry
        t.stopped(ID, 1);
        expect(read(ID).rows[0]).toMatchObject({ askedAt: 50, backup: 'front-error', qwen: 'both-failed' });
    });

    it('one listener failing does not stop the next', () => {
        const seen: string[] = [];
        const boom = () => { throw new Error('x'); };
        const l = fanOut([
            { started: boom, rotated: boom, stopped: boom, discarded: boom, saved: boom, quitting: boom, autosaved: boom },
            { started: () => seen.push('started'), rotated: () => seen.push('rotated'), stopped: () => seen.push('stopped'), discarded: () => seen.push('discarded'), saved: () => seen.push('saved'), quitting: () => seen.push('quitting') },
        ], (m) => logs.push(m));
        l.started('a', 0); l.rotated('a', 'b', 0); l.stopped('a', 0); l.discarded('a'); l.saved('a'); l.quitting('a'); l.autosaved!('a');
        expect(seen).toEqual(['started', 'rotated', 'stopped', 'discarded', 'saved', 'quitting']);
        expect(logs.length).toBeGreaterThan(0);
    });
});
