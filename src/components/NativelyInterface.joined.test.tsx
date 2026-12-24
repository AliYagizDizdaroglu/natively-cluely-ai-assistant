/**
 * Version 2 joined display, through the REAL NativelyInterface handlers (same harness as NativelyInterface.router.test.tsx).
 * The snapshot was written on the code before the change: without joinsTurn the drawing must not move.
 */
import React from 'react';
import { render, act, cleanup } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import NativelyInterface from './NativelyInterface';

type Cb = (...args: any[]) => void;
let cbs: Record<string, Cb[]>;
let copied: string[];

beforeEach(() => {
    cbs = {};
    copied = [];
    let clock = 1_000;
    vi.spyOn(Date, 'now').mockImplementation(() => ++clock);   // distinct row ids, stable metrics
    vi.spyOn(performance, 'now').mockReturnValue(5_000);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t: string) => { copied.push(t); } } });
    const api = new Proxy({ getKeybinds: async (): Promise<unknown[]> => [] } as Record<string, unknown>, {
        get(target, prop: string) {
            if (prop in target) return target[prop];
            if (/^on[A-Z]/.test(prop)) {
                return (cb: Cb) => { (cbs[prop] ??= []).push(cb); return () => { cbs[prop] = (cbs[prop] ?? []).filter((c) => c !== cb); }; };
            }
            return vi.fn().mockResolvedValue(undefined);
        },
        has: () => true,
    });
    (window as any).electronAPI = api;
    (window as any).matchMedia ??= (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false });
    (globalThis as any).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
    (Element.prototype as any).scrollIntoView ??= () => {};
});

afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    delete (window as any).electronAPI;
});

const fire = (name: string, ...args: any[]) => act(() => { for (const cb of cbs[name] ?? []) cb(...args); });
const ask = (question: string, extra: Record<string, unknown> = {}) => fire('onLiveQuestion', { question, intent: 'verbal', ...extra });
const tok = (turnId: number, token: string) => fire('onIntelligenceSuggestedAnswerToken', { question: 'q', confidence: 1, replace: false, turnId, origin: 'pipeline', token });
const fin = (turnId: number, answer: string) => fire('onIntelligenceSuggestedAnswer', { question: 'q', confidence: 1, replace: false, turnId, origin: 'pipeline', answer });
const src = (turnId: number) => fire('onIntelligenceSuggestedAnswerSource', 'Gemini Flash 3.1', turnId);
const answer = (turnId: number, text: string) => { src(turnId); tok(turnId, text); fin(turnId, text); };
/** The live path: a Live answer, then its "(full answer)". */
const liveAnswer = (turnId: number, text: string) => {
    fire('onIntelligenceSuggestedAnswerSource', 'gemini-4-live', turnId);
    fire('onIntelligenceSuggestedAnswerToken', { question: 'q', confidence: 1, replace: false, turnId, origin: 'live', token: text });
    fire('onIntelligenceSuggestedAnswer', { question: 'q', confidence: 1, replace: false, turnId, origin: 'live', answer: text });
};
const text = () => document.body.textContent ?? '';
const dividers = () => Array.from(document.querySelectorAll<HTMLElement>('[data-joined="true"]'));
const rows = () => document.querySelector('[data-answer-body]')!.closest('.overflow-y-auto')!;
const bars = () => Array.from(document.querySelectorAll('div')).filter((d) => d.children.length === 0 && /TTFT|tok$| tok /.test(d.textContent ?? '')).map((d) => d.textContent ?? '');

describe('NativelyInterface: joined questions', () => {
    it('without joinsTurn the drawing is what it was', () => {
        render(<NativelyInterface />);
        ask('first question'); answer(1, 'First answer.');
        ask('second question'); answer(2, 'Second answer.');
        ask('second question, corrected', { replace: true });
        expect(rows().innerHTML).toMatchSnapshot();
        expect(dividers()).toHaveLength(0);
    });

    it.each([['plain path', answer], ['Live path', liveAnswer]] as const)('%s: two joined turns show both questions and both answers in order', (_name, first) => {
        render(<NativelyInterface />);
        ask('first question'); first(1, 'First answer.');
        ask('second question', { joinsTurn: 1 }); answer(2, 'Second answer.');
        expect(dividers()).toHaveLength(1);
        expect(dividers()[0].textContent).toBe('second question');   // no prefix
        const t = text();
        const at = ['first question', 'First answer.', 'second question', 'Second answer.'].map((s) => t.indexOf(s));
        expect(at.every((i) => i >= 0)).toBe(true);
        expect([...at].sort((a, b) => a - b)).toEqual(at);
    });

    it('the second answer streams under the divider, copies and shows its usage alone', async () => {
        render(<NativelyInterface />);
        ask('first question'); answer(1, 'First answer.');
        ask('second question', { joinsTurn: 1 }); src(2); tok(2, 'Second ');
        expect(text()).toContain('Second ');
        tok(2, 'answer.');
        expect(text()).toContain('Second answer.');
        expect(text().split('First answer.')).toHaveLength(2);
        fin(2, 'Second answer.');
        const copy = Array.from(document.querySelectorAll<HTMLButtonElement>('button[title="Copy to clipboard"]'));
        expect(copy).toHaveLength(2);
        await act(async () => { copy[1].click(); });
        expect(copied).toEqual(['Second answer.']);
        expect(bars()).toHaveLength(2);
    });

    it('a correction of the second question changes only the divider', () => {
        render(<NativelyInterface />);
        ask('first question'); answer(1, 'First answer.');
        ask('second question', { joinsTurn: 1 });
        ask('second question, corrected', { replace: true, joinsTurn: 1 });
        expect(dividers().map((d) => d.textContent)).toEqual(['second question, corrected']);
        expect(text()).toContain('first question');
        expect(text()).toContain('First answer.');
    });

    it('a "(full answer)" of turn 1 that arrives after question 2 is drawn under answer 1', () => {
        render(<NativelyInterface />);
        ask('first question'); liveAnswer(1, 'First answer.');
        ask('second question', { joinsTurn: 1 }); src(2); tok(2, 'Second ');
        const meta = { question: 'q', confidence: 1, replace: false, turnId: 1, origin: 'pipeline', append: true, label: '(full answer)' };
        fire('onIntelligenceSuggestedAnswerToken', { ...meta, token: 'Full first.' });
        fire('onIntelligenceSuggestedAnswer', { ...meta, answer: 'Full first.' });
        tok(2, 'answer.');
        fin(2, 'Second answer.');
        const t = text();
        const at = ['First answer.', 'Full first.', 'second question', 'Second answer.'].map((x) => t.indexOf(x));
        expect(at.every((i) => i >= 0)).toBe(true);
        expect([...at].sort((a, b) => a - b)).toEqual(at);
        expect(t.split('Second answer.')).toHaveLength(2);
    });
});
