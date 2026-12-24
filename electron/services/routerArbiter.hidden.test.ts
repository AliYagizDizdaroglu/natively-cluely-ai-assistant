// R1 L4: router text that was not shown (pipeline chosen, dup, unpaired) is kept as a `[RouterHidden]` line.
import { describe, it, expect } from 'vitest';
import { RouterArbiter, type ArbiterDeps, type RouterTurnIn, type PipelineIn } from './routerArbiter';

const Q = 10_000;
function harness() {
  let now = 0;
  const timers: { at: number; fn: () => void; dead: boolean }[] = [];
  const hidden: string[] = [];
  const capture: string[] = [];
  const marks: unknown[][] = [];
  const answers: unknown[][] = [];
  const deps: ArbiterDeps = {
    enabled: true, now: () => now,
    setTimer: (fn, ms) => { const h = { at: now + ms, fn, dead: false }; timers.push(h); return h; },
    clearTimer: (h) => { (h as { dead: boolean }).dead = true; },
    send: () => {}, addHistory: () => {}, diag: () => {}, capture: (l) => capture.push(l),
    hidden: (l) => hidden.push(l),
    markShown: (turn, shown, past) => marks.push([turn, shown, past]),
    liveAnswer: (turn, text, question) => answers.push([turn, text, question]),
  };
  const a = new RouterArbiter(deps);
  const go = (to: number) => {
    for (const h of timers.filter((x) => !x.dead && x.at <= to).sort((x, y) => x.at - y.at)) { h.dead = true; now = h.at; h.fn(); }
    now = to;
  };
  go(Q - 4000); a.setRouterUp(true, 0); a.turnOpened(1, Q - 4000);
  const parsed = () => hidden.map((l) => { expect(l.startsWith('[RouterHidden] ')).toBe(true); return JSON.parse(l.slice('[RouterHidden] '.length)); });
  return { a, go, parsed, capture, marks, answers };
}
const rt = (seq: number, text: string, F: number, extra: Partial<RouterTurnIn> = {}): RouterTurnIn => ({ seq, text, firstTextAt: F, completed: false, ...extra });
const done = (at: number): Partial<RouterTurnIn> => ({ completed: true, endKind: 'generationComplete', endedAt: at });
const tok = (turnId: number, token: string, extra: Record<string, unknown> = {}): PipelineIn => ({ ch: 'token', p: { token, question: 'Q?', confidence: 1, replace: false, turnId, ...extra } });

describe('RouterArbiter: hidden router text', () => {
  it('pipeline chosen (hard word): the decider text is logged once, when its turn ends', () => {
    const h = harness();
    h.go(Q); h.a.turnDispatched(1, Q, Q, 'vad');
    h.go(Q + 100); h.a.routerTurn(rt(1, 'hard synthetic', Q + 100));
    expect(h.parsed()).toEqual([]);
    h.a.routerTurn(rt(1, 'hard synthetic words', Q + 100, done(Q + 300)));
    h.a.routerTurn(rt(1, 'hard synthetic words', Q + 100, done(Q + 300)));
    expect(h.parsed()).toEqual([{ turn: 1, kind: 'hidden', reason: 'pipeline', text: 'hard synthetic words' }]);
    expect(h.marks).toEqual([]);
  });

  it('pipeline chosen after the router turn already ended (long question)', () => {
    const h = harness();
    h.go(Q - 100); h.a.routerTurn(rt(1, 'alpha beta', Q - 100, done(Q - 50)));
    h.go(Q); h.a.turnDispatched(1, Q, Q, 'vad', Array(25).fill('w').join(' '));
    expect(h.parsed()).toEqual([{ turn: 1, kind: 'hidden', reason: 'pipeline', text: 'alpha beta' }]);
  });

  it('dup and unpaired router turns', () => {
    const h = harness();
    h.go(Q); h.a.turnDispatched(1, Q, Q, 'vad');
    h.go(Q + 100); h.a.routerTurn(rt(1, 'hard one', Q + 100));
    h.a.routerTurn(rt(2, 'second reply', Q + 200, done(Q + 250)));
    h.a.turnClosed(1, Q + 300);
    h.go(Q + 9000); h.a.routerTurn(rt(3, 'stray reply', Q + 9000, done(Q + 9000)));
    expect(h.parsed()).toEqual([
      { turn: 1, kind: 'hidden', reason: 'dup', text: 'second reply' },
      { turn: null, kind: 'hidden', reason: 'unpaired', text: 'stray reply' },
    ]);
  });

  it('a shown Live answer is not hidden; it is reported as shown and the pipeline one as hidden', () => {
    const h = harness();
    h.go(Q); h.a.turnDispatched(1, Q, Q, 'vad', 'Q?');
    h.a.forward(tok(1, 'pipeline text'));
    h.go(Q + 100); h.a.routerTurn(rt(1, 'Yes, I have used it for two years.', Q + 100, done(Q + 200)));
    expect(h.parsed()).toEqual([]);
    expect(h.marks).toEqual([[1, false, true]]);
    expect(h.answers).toEqual([[1, 'Yes, I have used it for two years.', 'Q?']]);
  });

  it('an appended pipeline answer is marked shown, rows already logged too', () => {
    const h = harness();
    h.go(Q); h.a.turnDispatched(1, Q, Q, 'vad', 'Q?');
    h.a.forward(tok(1, 'pipeline text'));
    h.go(Q + 100); h.a.routerTurn(rt(1, 'Yes, I have', Q + 100));
    h.go(Q + 11_000);   // the Live cap: the pipeline answer goes on screen under the Live one
    expect(h.marks).toEqual([[1, false, true], [1, true, true]]);
  });

  it('a supersede of a shown Live answer: the replacing pipeline answer is shown, the earlier one stays hidden', () => {
    const h = harness();
    h.go(Q); h.a.turnDispatched(1, Q, Q, 'vad', 'Q?');
    h.a.forward(tok(1, 'old'));
    h.go(Q + 100); h.a.routerTurn(rt(1, 'Yes, I have used it for two years.', Q + 100, done(Q + 200)));
    h.a.forward(tok(1, 'new', { replace: true }));
    expect(h.marks.at(-1)).toEqual([1, true, false]);
  });

  it('a supersede before the decision: the dropped answer is hidden, the replacing one shown', () => {
    const h = harness();
    h.go(Q); h.a.turnDispatched(1, Q, Q, 'vad', 'Q?');
    h.a.forward(tok(1, 'old'));
    h.a.forward(tok(1, 'new', { replace: true }));
    expect(h.marks).toEqual([[1, false, true], [1, true, false]]);
  });
});
