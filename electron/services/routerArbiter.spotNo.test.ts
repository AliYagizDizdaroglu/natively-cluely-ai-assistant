import { describe, it, expect } from 'vitest';
import { RouterArbiter, type ArbiterDeps, type Outbound, type PipelineIn } from './routerArbiter';

// Version 2: the text rule said yes and 4 Live "no", so no easy answer is coming; the ready answer must not wait to Q + 2000.
const Q = 10_000;
function make(routerUp = true) {
    let now = 0;
    const timers: { at: number; fn: () => void; dead: boolean }[] = [];
    const sent: Outbound[] = [];
    const diag: string[] = [];
    const deps: ArbiterDeps = {
        enabled: true, now: () => now,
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
    a.setRouterUp(routerUp, 0);
    a.turnOpened(1, Q - 4000);
    go(Q);
    const dispatch = () => a.turnDispatched(1, Q, Q, 'vad');
    const token = () => a.forward({ ch: 'token', p: { token: 'Because', question: 'Q?', confidence: 0.9, replace: false, turnId: 1 } } as PipelineIn);
    const finish = () => { a.forward({ ch: 'end', turnId: 1, kind: 'completed' }); a.turnClosed(1, now); };
    const line = () => diag.find((l) => l.startsWith('[Router] turn=1 '));
    return { a, go, dispatch, token, finish, sent, line };
}

describe('RouterArbiter.noEasyAnswer', () => {
    it('before the dispatch: decided for the pipeline at the dispatch, row 3 spot-no', () => {
        const h = make();
        h.a.noEasyAnswer(1);
        expect(h.a.pipelineDecided(1)).toBe(false);
        h.dispatch();
        expect(h.a.pipelineDecided(1)).toBe(true);
        h.token();
        expect(h.sent).toHaveLength(1);
        h.finish();
        expect(h.line()).toContain('route=hard reason=spot-no ');
    });
    it('after the dispatch: the held answer goes out at once', () => {
        const h = make();
        h.dispatch(); h.token();
        expect(h.sent).toEqual([]);
        h.go(Q + 300);
        h.a.noEasyAnswer(1);
        expect(h.sent).toHaveLength(1);
        h.finish();
        expect(h.line()).toContain('reason=spot-no ');
    });
    it('router down stays router-down', () => {
        const h = make(false);
        h.a.noEasyAnswer(1);
        h.dispatch(); h.finish();
        expect(h.line()).toContain('reason=router-down ');
    });
    it('with an easy answer waiting: unchanged', () => {
        const h = make();
        h.a.routerTurn({ seq: 1, text: 'Docker is ', firstTextAt: Q, completed: false });
        h.a.noEasyAnswer(1);
        h.dispatch();
        expect(h.a.pipelineDecided(1)).toBe(false);
        h.a.noEasyAnswer(1);
        expect(h.a.pipelineDecided(1)).toBe(false);
    });
    it('a turn already decided is unchanged', () => {
        const h = make();
        h.dispatch();
        h.go(Q + 2000);
        h.a.noEasyAnswer(1);
        h.finish();
        expect(h.line()).toContain('reason=no-router-turn ');
    });
    it('an unknown turn: no-op, no record made', () => {
        const h = make();
        h.a.noEasyAnswer(99);
        expect(h.a.pipelineDecided(99)).toBe(true);
    });
});
