// fix-1121 step 1 (test first): add the Live-backtick test to routerArbiter.test.ts in the fix/b1-1121 worktree. Exact-anchor insert; refuses if
// the anchor is missing or the test is already there.
const fs = require('fs');
const F = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/agent-a8567cdd42e245818/electron/services/routerArbiter.test.ts';
let s = fs.readFileSync(F, 'utf8');
const ANCHOR = `  it('M4: Live tokens sent before any pipeline token carry question "" and confidence 1', () => {`;
if (s.includes('fix-1121: backticks')) { console.log('REFUSED: already patched'); process.exit(2); }
if (s.split(ANCHOR).length !== 2) { console.log('REFUSED: anchor count', s.split(ANCHOR).length - 1); process.exit(2); }
const eol = s.includes('\r\n') ? '\r\n' : '\n';
const TEST = [
  "  it('fix-1121: backticks in the Live text never reach the shown tokens, the final, the capture or the history', () => {",
  '    // 2026-11-21 flight RE18: Live wrote "You use the `git reset ..." and the backticks were shown and read aloud. Pipeline answers',
  '    // drop backticks in verbalStreamFilter; the Live display path did not.',
  "    const liveTicked = `You use the \\`git reset\\` command ${words(30)} and \\`git revert\\` ${words(5, 'v')}`;",
  "    const clean = liveTicked.replace(/`/g, '');",
  '    const h = boot();',
  '    dispatch(h);',
  "    h.go(Q + 800); h.a.routerTurn(rt(1, 'You use the `git ', Q + 800));",
  '    h.go(Q + 1500); h.a.routerTurn(rt(1, liveTicked, Q + 800));',
  '    h.go(Q + 2500); h.a.routerTurn(rt(1, liveTicked, Q + 800, done(Q + 2500)));',
  "    h.go(Q + 3000); h.a.forward(fin(1, 'Shadow')); h.a.forward(end(1));",
  "    const toks = h.sent.filter((o) => o.ch === 'token').map((o) => (o as { p: { token: string } }).p.token);",
  "    const finals = h.sent.filter((o) => o.ch === 'final') as { p: { answer: string; origin: string } }[];",
  '    expect(finals).toHaveLength(1);',
  "    expect(finals[0].p.origin).toBe('live');",
  '    expect(toks.join(\'\')).toBe(clean);',
  '    expect(finals[0].p.answer).toBe(clean);',
  '    expect(h.history.map((x) => x.text)).toEqual([clean]);',
  "    expect(caps(h)[0]).toMatchObject({ kind: 'live', text: clean });",
  '  });',
  '',
].join(eol);
s = s.replace(ANCHOR, TEST + eol + ANCHOR);
fs.writeFileSync(F, s);
console.log('test added; eol', JSON.stringify(eol));
