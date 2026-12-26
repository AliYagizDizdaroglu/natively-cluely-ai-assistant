/** Overlay auto-scroll toggle: a compact button in the input chrome row, same key + 'storage' event as Settings. */
import React from 'react';
import { render, act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import NativelyInterface from './NativelyInterface';

// The width transition is driven by hand: keep its onUpdate so a test can tick one frame.
const frames = vi.hoisted(() => ({ onUpdate: null as null | (() => void) }));
vi.mock('framer-motion', async (importOriginal) => ({
    ...(await importOriginal<typeof import('framer-motion')>()),
    animate: (_v: unknown, _t: unknown, opts: { onUpdate?: () => void }) => { frames.onUpdate = opts?.onUpdate ?? null; return { stop() {} }; },
}));

type Cb = (...args: any[]) => void;
let cbs: Record<string, Cb[]>;
let scrollSpy: ReturnType<typeof vi.fn>;
const KEY = 'natively_auto_scroll';

beforeEach(() => {
    cbs = {};
    localStorage.clear();
    const api = new Proxy({ getKeybinds: vi.fn().mockResolvedValue([]) } as Record<string, unknown>, {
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
    scrollSpy = vi.fn();
    (Element.prototype as any).scrollIntoView = scrollSpy;
});

afterEach(() => {
    cleanup();
    delete (window as any).electronAPI;
});

const fire = (name: string, ...args: any[]) => act(() => { for (const cb of cbs[name] ?? []) cb(...args); });
const btn = () => screen.getByRole('button', { name: 'Auto-scroll' });

describe('overlay auto-scroll toggle', () => {
    it('renders with aria-pressed matching the stored value', () => {
        localStorage.setItem(KEY, 'true');
        const { unmount } = render(<NativelyInterface />);
        expect(btn().getAttribute('aria-pressed')).toBe('true');
        expect(btn().getAttribute('title')).toBe('Auto-scroll on');
        unmount();
        localStorage.setItem(KEY, 'false');
        render(<NativelyInterface />);
        expect(btn().getAttribute('aria-pressed')).toBe('false');
        expect(btn().getAttribute('title')).toBe('Auto-scroll off');
    });

    it('clicking flips aria-pressed, persists the key and fires the storage event Settings listens to', () => {
        localStorage.setItem(KEY, 'false');
        render(<NativelyInterface />);
        const seen = vi.fn();
        window.addEventListener('storage', seen);
        fireEvent.click(btn());
        expect(btn().getAttribute('aria-pressed')).toBe('true');
        expect(localStorage.getItem(KEY)).toBe('true');
        expect(seen).toHaveBeenCalledTimes(1);
        fireEvent.click(btn());
        expect(btn().getAttribute('aria-pressed')).toBe('false');
        expect(localStorage.getItem(KEY)).toBe('false');
        window.removeEventListener('storage', seen);
    });

    it('off: a new message does not scroll; toggling on jumps to the newest once', () => {
        localStorage.setItem(KEY, 'false');
        render(<NativelyInterface />);
        fire('onLiveQuestion', { question: 'a question', intent: 'verbal' });
        expect(scrollSpy).not.toHaveBeenCalled();
        fireEvent.click(btn());
        expect(scrollSpy).toHaveBeenCalledTimes(1);
        fireEvent.click(btn());
        expect(scrollSpy).toHaveBeenCalledTimes(1);
    });
});

// jsdom has no layout: one fake geometry for the scroll container; the newest row starts at `rowTop` (content px).
describe('overlay auto-scroll: follow, pause, "New answer below"', () => {
    let height: number, view: number, rowTop: number, tops: WeakMap<Element, number>;
    const isBox = (el: Element) => el.classList.contains('overflow-y-auto') && el.classList.contains('space-y-3');
    const box = () => Array.from(document.querySelectorAll('.overflow-y-auto')).filter(isBox).pop() as HTMLDivElement;
    const max = () => Math.max(0, height - view);
    const originalRect = Element.prototype.getBoundingClientRect;
    const saved = ['scrollTop', 'scrollHeight', 'clientHeight'].map((p) => [p, Object.getOwnPropertyDescriptor(Element.prototype, p)] as const);

    beforeEach(() => {
        height = 1000; view = 300; rowTop = 0; tops = new WeakMap(); frames.onUpdate = null;
        Object.defineProperties(Element.prototype, {
            scrollHeight: { configurable: true, get() { return isBox(this) ? height : 0; } },
            clientHeight: { configurable: true, get() { return isBox(this) ? view : 0; } },
            scrollTop: {
                configurable: true,
                get() {
                    const v = Math.min(tops.get(this) ?? 0, isBox(this) ? max() : 0);
                    tops.set(this, v);
                    return v;
                },
                set(v: number) { tops.set(this, Math.max(0, Math.min(v, max()))); },
            },
        });
        Element.prototype.getBoundingClientRect = function (this: Element) {
            const rect = (top: number, h: number) => ({ top, bottom: top + h, height: h, left: 0, right: 0, width: 0, x: 0, y: top, toJSON() {} }) as DOMRect;
            if (isBox(this)) return rect(0, view);
            if (this.parentElement && isBox(this.parentElement)) return rect(rowTop - box().scrollTop, 100);
            return rect(0, 0);
        };
        scrollSpy.mockImplementation(() => { const b = box(); if (b) b.scrollTop = max(); });
    });

    afterEach(() => {
        Element.prototype.getBoundingClientRect = originalRect;
        for (const [p, d] of saved) d ? Object.defineProperty(Element.prototype, p, d) : delete (Element.prototype as any)[p];
        vi.useRealTimers();
    });

    const token = (t = 'word ') => fire('onIntelligenceSuggestedAnswerToken', { token: t });
    const finish = () => fire('onIntelligenceSuggestedAnswer', { answer: 'done' });
    const userScroll = (top: number) => { box().scrollTop = top; fireEvent.scroll(box()); };
    const grow = (by = 200) => { height += by; token(); };
    const below = () => screen.queryByRole('button', { name: 'New answer below' });
    const start = (on: boolean) => {
        localStorage.setItem(KEY, String(on));
        render(<NativelyInterface />);
        token();
    };
    /** Finish the current answer, then start a new one whose top is at `top` (content px). */
    const newAnswer = (top = height, by = 200) => { finish(); rowTop = top; height += by; token('next '); };

    it('on: follows growing text', () => {
        start(true);
        grow();
        expect(box().scrollTop).toBe(max());
        fireEvent.scroll(box());
        grow();
        expect(box().scrollTop).toBe(max());
    });

    it('on: scrolling up pauses at once, even by less than the tolerance', () => {
        start(true);
        grow();
        const at = max() - 10;
        userScroll(at);
        grow();
        expect(box().scrollTop).toBe(at);
    });

    it('on: a gentle 30px scroll up survives small token growth', () => {
        start(true);
        grow();
        const at = max() - 30;
        userScroll(at);
        for (let i = 0; i < 4; i++) grow(5);
        expect(box().scrollTop).toBe(at);
    });

    it('on: repeated 4px touchpad scrolls are not undone by the tokens between them', () => {
        start(true);
        grow();
        const from = box().scrollTop;
        for (let i = 0; i < 40; i++) { userScroll(box().scrollTop - 4); grow(5); }
        expect(box().scrollTop).toBe(from - 160);
    });

    it('on: paused, then content shrinking until the view is at the bottom follows again', () => {
        start(true);
        grow();
        userScroll(100);
        height = view + 100;
        fireEvent.scroll(box());
        grow();
        expect(box().scrollTop).toBe(max());
    });

    it('on: a token that lands before the scroll event does not yank the reader back', () => {
        start(true);
        grow();
        box().scrollTop = 100;
        grow();
        expect(box().scrollTop).toBe(100);
    });

    it('on: returning to within 40px of the bottom resumes; 41px does not', () => {
        start(true);
        grow();
        userScroll(100);
        userScroll(max() - 41);
        const at = box().scrollTop;
        grow();
        expect(box().scrollTop).toBe(at);
        userScroll(max() - 40);
        grow();
        expect(box().scrollTop).toBe(max());
    });

    it('on: a late scroll event after the text grew, or content shrinking, is not the user', () => {
        start(true);
        grow();
        height += 500;
        fireEvent.scroll(box());
        token();
        expect(box().scrollTop).toBe(max());
        height -= 400;
        fireEvent.scroll(box());
        grow();
        expect(box().scrollTop).toBe(max());
    });

    it('on: a new meeting follows again even if the last one was left paused', () => {
        start(true);
        grow();
        userScroll(100);
        fire('onSessionReset');
        token();
        grow();
        expect(box().scrollTop).toBe(max());
    });

    it('off: a new meeting takes the button away', () => {
        start(false);
        newAnswer();
        expect(below()).not.toBeNull();
        fire('onSessionReset');
        expect(below()).toBeNull();
    });

    it('turning the toggle on jumps to the bottom and follows', () => {
        start(false);
        grow();
        expect(box().scrollTop).toBe(0);
        fireEvent.click(btn());
        expect(box().scrollTop).toBe(max());
        grow();
        expect(box().scrollTop).toBe(max());
    });

    it('a remounted scroll area (overlay collapsed and reopened) is not read as the user scrolling up', async () => {
        start(true);
        grow();
        fireEvent.scroll(box());
        const old = box();
        fire('onToggleExpand');
        await waitFor(() => expect(old.isConnected).toBe(false), { timeout: 4000 });
        fire('onToggleExpand');
        expect(box()).not.toBe(old);
        grow();
        expect(box().scrollTop).toBe(max());
    });

    it('the own message still jumps into view when sent, with the toggle off', () => {
        vi.useFakeTimers();
        start(false);
        grow();
        const input = document.querySelector('input[type="text"]') as HTMLInputElement;
        fireEvent.change(input, { target: { value: 'hello' } });
        scrollSpy.mockClear();
        fireEvent.keyDown(input, { key: 'Enter' });
        act(() => { vi.advanceTimersByTime(60); });
        expect(scrollSpy).toHaveBeenCalledTimes(1);
        expect(scrollSpy).toHaveBeenCalledWith({ behavior: 'smooth' });
        expect(box().scrollTop).toBe(max());
    });

    it('off: a new answer below offers the button; the view stays; a click jumps there', () => {
        start(false);
        grow();
        userScroll(max());
        const at = box().scrollTop;
        expect(below()).toBeNull();
        newAnswer();
        expect(box().scrollTop).toBe(at);
        expect(below()).not.toBeNull();
        expect(below()!.className).toContain('no-drag');
        fireEvent.click(below()!);
        expect(box().scrollTop).toBe(max());
        expect(below()).toBeNull();
        grow();
        expect(below()).toBeNull();
        expect(box().scrollTop).toBeLessThan(max());
    });

    it('the button goes away when the user scrolls to the bottom, not before', () => {
        start(false);
        newAnswer();
        userScroll(max() - 100);
        expect(below()).not.toBeNull();
        userScroll(max() - 30);
        expect(below()).toBeNull();
    });

    it('no button when the answer starts in view, when nothing overflows, or for the same answer growing', () => {
        start(false);
        userScroll(max());
        newAnswer(box().scrollTop + 100);
        expect(below()).toBeNull();
        grow(600);
        expect(below()).toBeNull();
        cleanup();
        height = 250; rowTop = 0;
        start(false);
        newAnswer(270, 0);
        expect(below()).toBeNull();
    });

    it('a dismissed button does not return while the same answer grows', () => {
        start(false);
        newAnswer();
        userScroll(max());
        expect(below()).toBeNull();
        userScroll(0);
        grow();
        expect(below()).toBeNull();
    });

    it('on but paused: the button shows, and clicking it resumes following', () => {
        start(true);
        grow();
        userScroll(100);
        newAnswer();
        expect(box().scrollTop).toBe(100);
        fireEvent.click(below()!);
        grow();
        expect(box().scrollTop).toBe(max());
    });

    it('the button adds no layout height', () => {
        start(false);
        newAnswer();
        const frame = below()!.parentElement!;
        expect(frame.className).toContain('h-0');
        expect(below()!.className).toContain('absolute');
    });

    it('the code-width transition pins the bottom only while following', async () => {
        for (const on of [true, false]) {
            start(on);
            height = 1000;
            box().scrollTop = max();
            fireEvent.scroll(box());
            token('```js\nx\n```');
            rowTop = box().scrollTop;
            await act(() => new Promise((r) => setTimeout(r, 250)));
            expect(frames.onUpdate).not.toBeNull();
            const at = box().scrollTop;
            height += 200;
            act(() => frames.onUpdate!());
            expect(box().scrollTop).toBe(on ? max() : at);
            cleanup();
            frames.onUpdate = null;
        }
    });
});
