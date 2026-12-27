# Review: fix/router-evict-undispatched cb8a3194 (on 20e43a8c = MAIN)

Reviewer: Opus, 2026-10-27. Read-only on the branch; mutations and the base run were done in temp detached worktrees (removed).

## Verdict: APPROVED WITH FIXES (tests only; the production change is correct)

Fixes required before merge (both are test additions to `electron/services/routerArbiter.test.ts`, inside the new describe):

```ts
it('a dispatched turn still pending holds its tokens after 60 later undispatched turns', () => {
  const h = boot(); dispatch(h, Q, 1, Q);
  for (let i = 2; i <= 61; i++) { h.a.turnOpened(i, Q + i); h.a.turnClosed(i, Q + i); }
  const before = h.sent.length;
  h.a.forward(tok(1, 'Held '));
  expect(h.sent.length).toBe(before);          // still pending: held, not sent through as "unknown"
  expect(h.a.pipelineDecided(1)).toBe(false);
});
it('the just-created turn is kept when every older turn is in flight', () => {
  const h = boot();
  for (let i = 1; i <= 50; i++) { h.a.turnOpened(i, Q); h.a.turnDispatched(i, Q, Q, 'vad'); }
  h.a.turnOpened(51, Q);
  const before = h.sent.length;
  h.a.forward(tok(51, 'x'));
  expect(h.sent.length).toBe(before);
});
```

Why: the 3 shipped tests do NOT pin the two guards the commit message claims. Mutation results (router test file, 68 tests):

| Mutant | Shipped tests | + the 2 tests above |
|---|---|---|
| old evict body (20e43a8c) | 3 fail | - |
| no `this.evict(t)` in turn() | 2 fail | - |
| evict any oldest (`x !== keep` only; drops in-flight protection) | **68 pass** | 1 fails (first) |
| drop `x !== keep` | **68 pass** | 1 fails (second) |
| the fix as committed | 68 pass | 70 pass |

## 1. States

- Undispatched open turn: only one turn is open at a time (turnIdentity closes prev before opening next), and it is among the newest. It is evictable only when it is the oldest finished turn and length > 50, i.e. only if >= 49 OLDER turns are dispatched-in-flight. Not reachable in normal operation.
- Undispatched closed turn: evicted by age once 50 newer turns exist. Its rts were already unpaired at close (turnClosed), so nothing dangles. Correct.
- Dispatched in flight (decision pending, Live streaming, pipeline not ended): never evicted. Correct; this is what keeps held output and timers consistent.
- Decided + written: evicted by age as before (same rule, now also triggered at creation). Late events for it (late end/history) go through the m-2 "unknown" path, same as the old code.
- Turn with paired router turns (r.turn): only undispatched-open turns carry paired rts with role 'pending'; once dispatched they are protected; once closed undispatched they are unpaired. So a dangling r.turn requires evicting an open undispatched turn = the pathological case above.
- Re-created turn (turn(id) after eviction): turnClosed on an evicted id re-creates an empty closed turn (harmless, gets evicted again). turnDispatched on an evicted id creates a fresh turn: no paired rts → no decider → row 2 pipeline at Q+2000; any rts paired to the old object stay role 'pending' pointing at the dead object, so their later events call maybeWriteLine on it (no-op): no Live answer, no dup/unpaired line. No double answer: pipeline tokens before the re-creation cannot exist (they follow dispatch). Worst case = Live lost + a missing diag line. Pathological only.
- Implementer's "uncertain" case: reachable only with >= 49 stuck dispatched turns. Harm when reached: the above (missing Live/line), not a double answer or wrong screen output.

## 2. Late dispatch after a not-a-question close

A turn is evicted only when it is the oldest finished turn and length > 50. With no stuck turns, retained = the newest 50, so a turn needs ~50 newer turns before eviction: at one turn per several seconds that is minutes, vs the ~1.4 s late detector yes (at that point the turn is at most 1-2 behind newest). Safe. The only route is stuck in-flight turns: a dispatched turn whose `end` never arrives. IntelligenceEngine emits exactly one suggested_answer_end per turnId from a finally (line ~278/563), and answerDetection always reaches runWhatShouldISay except via a throw before it (caught in main.ts with no end). Each such throw leaves one permanent in-flight turn (pre-existing leak, both old and new code); 49 of them in one session would be needed.

## 3. What the old code relied on

pair() scans this.turns for the turn open at F, or closed within PAIR_WINDOW_MS (2 s) before F — only the newest turns, never 50 creations back. pipelineDecided() and forward() look up by id; the fix strictly improves them (recent decided turns are no longer evicted at once). No "previous opened turn" lookup exists in the arbiter. Nothing found that depends on old undispatched turns staying.

## 4. Tests

Shipped tests discriminate the original bug (all 3 fail on the old body) and the missing creation-time trigger (2 fail), but not the in-flight guard or `keep` (see table). Add the 2 tests above. Note: test 3 passes even under "evict any oldest" because turn 500 is only 30 creations old.

## 5. "Pre-existing" claim for electron/test/golden/interview60.prompts.test.ts

CONFIRMED. On 20e43a8c and on cb8a3194 (temp worktrees, MAIN's node_modules), it fails identically at file level with 0 tests:
`Failed to resolve import "../../../dist-electron/electron/llm/promptCapture.js" from "electron/test/golden/interview60.prompts.mjs"` — it needs a build (dist-electron), which no worktree has. Unrelated to this change. Router test file on cb8a3194: 68 passed (the implementer's 77 presumably includes other router files).

## Not shown / residual

- tsc not re-run by the reviewer (implementer: 6 before/after).
- `this.rts` (Map), `this.dispatched` and `undispatchedLogged` (Sets) also grow per meeting; not in scope, untouched by the fix (small per-entry cost).
- Housekeeping: a `git worktree prune` during the review failed to delete `.git/worktrees/focused-vaughan-064f37` (Permission denied); prune only removes admin entries whose directory is already gone, so nothing live was affected.
