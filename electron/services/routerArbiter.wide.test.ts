import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { RouterArbiter, type ArbiterDeps, type Outbound, type PipelineIn } from './routerArbiter';

// Version 2 wide instruction: 4 Live answers more, so two states where its answer would hide the main one go to the main
// pipeline (review of 935d965b). wideGuards absent/false = Version 1 and NATIVELY_LIVE4_WIDE=0: decisions as before.
const Q = 10_000;
const TWO_PART = 'Why would you use a read replica and how do you size it?';
const SCREEN = 'Can you take a look at the problem on screen and explain your approach?';
const ANSWER = 'I would start with the read path and measure where the time goes first.';
const SECOND = 'For the size I would look at the peak read rate and add some headroom.';

function make(wide: boolean | undefined, question: string) {
    let now = 0;
    const timers: { at: number; fn: () => void; dead: boolean }[] = [];
    const sent: Outbound[] = [];
    const diag: string[] = [];
    const deps: ArbiterDeps = {
        enabled: true, toolMode: true, now: () => now, ...(wide === undefined ? {} : { wideGuards: () => wide }),
        setTimer: (fn, ms) => { const h = { at: now + ms, fn, dead: false }; timers.push(h); return h; },
        clearTimer: (h) => { (h as { dead: boolean }).dead = true; },
        send: (o) => { sent.push(o); }, addHistory: () => {}, diag: (l) => { diag.push(l); }, capture: () => {},
    };
    const a = new RouterArbiter(deps);
    const go = (to: number) => {
        for (;;) {
            const due = timers.filter((h) => !h.dead && h.at <= to).sort((x, y) => x.at - y.at)[0];
            if (!due) break;
            due.dead = true; now = Math.max(now, due.at); due.fn();
        }
        now = to;
    };
    go(Q - 4000);
    a.setRouterUp(true, 0);
    a.turnOpened(1, Q - 4000);
    let seq = 0;
    /** One 4 Live call, arriving whole at `at`. */
    const call = (at: number, text: string) => { go(at); a.routerTurn({ seq: ++seq, text, firstTextAt: at, completed: true, endKind: 'generationComplete', endedAt: at }); };
    const dispatch = (at = Q) => { go(at); a.turnDispatched(1, at, Q, 'vad', question); a.forward({ ch: 'token', p: { token: 'MAIN', question, confidence: 1, replace: false, turnId: 1 } } as PipelineIn); };
    const end = () => { go(Q + 3000); a.forward({ ch: 'end', turnId: 1, kind: 'completed' }); a.turnClosed(1, Q + 3000); };
    const shown = () => sent.map((o) => (o.ch === 'token' ? o.p.token : '')).join('');
    const line = () => diag.find((l) => /^\[Router\] turn=1 .*shown=(live|pipeline)/.test(l))!;
    return { go, call, dispatch, end, sent, shown, line, diag };
}

/** Each case as the calls and the dispatch around the question's end Q. */
const CASES = {
    'first half early, second answered after the dispatch': { q: TWO_PART, reason: 'two-calls', run: (h: ReturnType<typeof make>) => { h.call(Q - 900, ANSWER); h.dispatch(); h.call(Q + 300, SECOND); } },
    'spoke on the first half, second answered before the dispatch': { q: TWO_PART, reason: 'two-calls', run: (h: ReturnType<typeof make>) => { h.call(Q - 900, 'hard'); h.call(Q + 100, SECOND); h.dispatch(Q + 200); } },
    'two calls after the end, both before the dispatch': { q: TWO_PART, reason: 'two-calls', run: (h: ReturnType<typeof make>) => { h.call(Q + 50, ANSWER); h.call(Q + 100, SECOND); h.dispatch(Q + 200); } },
    'a problem on screen': { q: SCREEN, reason: 'screen', run: (h: ReturnType<typeof make>) => { h.dispatch(); h.call(Q + 300, ANSWER); } },
} as const;

describe.each(Object.entries(CASES))('wide guards: %s', (_name, c) => {
    it('wide: the main answer is shown, with its own reason', () => {
        const h = make(true, c.q);
        c.run(h); h.end();
        expect(h.shown()).toBe('MAIN');
        expect(h.line()).toContain(` reason=${c.reason} `);
        expect(h.line()).toContain('shown=pipeline');
    });

    it.each([false, undefined])('wideGuards=%s: 4 Live is shown, as before', (wide) => {
        const h = make(wide, c.q);
        c.run(h); h.end();
        expect(h.line()).toContain('shown=live');
        expect(h.shown()).not.toContain('MAIN');
    });
});

describe('wide guards: an answer already on screen', () => {
    it('is never withdrawn by a second call; all that is sent and logged is as with the switch off', () => {
        const run = (wide: boolean) => {
            const h = make(wide, TWO_PART);
            h.dispatch(); h.call(Q + 100, ANSWER);
            expect(h.shown()).toBe(ANSWER);
            h.call(Q + 900, SECOND); h.end();
            return { sent: h.sent, diag: h.diag };
        };
        expect(run(true)).toEqual(run(false));
    });
});

describe('wide guards in main.ts', () => {
    it('are on for Version 2 with the wide instruction only', () => {
        const main = readFileSync(join(__dirname, '..', 'main.ts'), 'utf8');
        expect(main).toContain("wideGuards: () => this.spotter !== null && process.env.NATIVELY_LIVE4_WIDE !== '0',");
    });
});
