# Review of the A1 harness implementation (fresh Opus, 2026-12-15)

**Verdict: CHANGES** (one blocking finding: tests only, the code is correct; no code change needed in p0/clients/probe).

Read: PREREG-A1.md, REVIEW-A1.md (incl. implementer notes), harness/A1-IMPL-REPORT.md, lib/probe-checks.mjs (p0, p1Decide, stopDrop),
lib/clients.mjs, probe.mjs (P13..P1/P0, earlyStop, report row), test/p0-a1.test.mjs, fake-llama.mjs, out/llama.err.log 95-97, out/probe/PROBE-RESULT.json (try 2).
Ran: `node --test harness/test/p0-a1.test.mjs` -> 20/20 ok. Mutation run (harness copied to a temp dir, one mutant at a time, same test file):

| Mutant | Result |
|---|---|
| drop (a) / drop (b) / drop ref hash / heldOpen ignored / trigger = p1Text only / no-line:col -> pass / first `↵` segment / column 0-based | killed |
| probe: P0 fail does not stop / heldOpen always false / V bodies not saved | killed (#18 / #20 / #17) |
| client: HTTP errText = raw body / SSE `error:` line not decoded | killed (#14, #17-20 / #16) |
| **`vs.every` -> `vs.some` (mixed case)** | **SURVIVED** |
| **(b) empty S allowed (`seg.length > 0` removed)** | **SURVIVED** |
| **(c) `raise_exception` half removed (only `(` checked)** | **SURVIVED** |
| (c) `(` half removed (only the `raise_exception` prefix checked) | survived; equivalent on the real template (every `raise_exception` is followed by `(`, and the reference hash forbids another template), no test needed |

## Checks against the request
1. **p0 vs A1.1: matches.** Reference hash first (16-char prefix, bytes as read), FAIL with no parse on a wrong reference; UTF-8 split on `\n`, L-1 / C-1 indexing;
   parse `at line L, column C in source:\n<snippet>\n`, one leading/trailing `...` stripped, last `↵` segment; (a) uses p1Text plus branch
   (`...: enable_thinking=false/true`), so a V-a/V-c swap fails; held open -> (a) = "not applied", (b)+(c) still decide; mixed: only parsed Vs decide,
   PASS only if all parsed hold; none parsed = unverified; /props sha recorded only (8-char prefix), snippet never returned. Verified against the real log
   bodies: L111 C28, L100 C24, L106 C28 pass.
2. **Real-server shapes: covered.** b13016 returns template refusals as HTTP 500 even for `stream: true` V requests (try 2: `V-a/b/c-http: true`), body
   `{"error":{"code":500,"message":...}}`; the client decodes it with `JSON.parse(text).error.message` (res.text() keeps `↵` and real `\n` after JSON.parse).
   SSE `data:` with `j.error` and an `error:` line both go through `errMsg` (string error, `error.message`, or top-level `message`).
3. **Ordering/STOP: correct.** P1 attempt 1 -> rerun -> attempt 2; p0 runs once on `p1r.vs` of the final attempt, heldOpen = `d1.verdict === 'held-open'`;
   P0 fail -> earlyStop (also in stopDrop later); unverified goes on and leaves P1 on its own rev2 path (p1Final/P9), as the implementer note requires.
4. **No text leak: holds.** errText/errBody are non-enumerable (not in records, spreads, JSON); V results never enter `all`; PROBE-RESULT carries line/col/
   booleans and fixed `why` strings; run-probe prints status and stop reasons only. The raw bodies go only to records/P1-V/.
5. Missing: see blocking B1; minors below.

## Blocking
**B1. Three A1.1 rules have no test that fails without them** (the code implements them correctly; a later edit could break them silently, and A1 asks for
known-pass + known-fail per rule). Add to test/p0-a1.test.mjs:
- Mixed, two parsed Vs, one bad: `assert.equal(run({ 'V-a': real['V-a'], 'V-b': shift(real['V-b'], 1), 'V-c': null }).status, 'fail')` (kills every->some;
  the existing mixed case has only one parsed V, where some = every).
- Empty S: a fixture whose snippet line is just `......` at the real V-b position, e.g.
  `only('V-b', real['V-b'].replace(/in source:\n[^\n]*\n/, 'in source:\n......\n'))` -> `fail` with `b === false`.
- (c) prefix half: held-open fixture citing a `(` that is not after `raise_exception`, e.g. line 31 at the `(` of `item.get(` with a snippet from line 31,
  `{ heldOpen: true }` -> `fail` with `c === false` (a and b hold).
Then rerun the mutation for those three mutants (or reason it) and record it in A1-IMPL-REPORT.md.

## Minor
- m1. earlyStop names only P0 when P1 is `stop` AND P0 fails (probe.mjs line 68). Push both reasons: `[...(P0 fail ? ['P0: ...'] : []), ...(d1.verdict === 'stop' ? ['P1: ...'] : [])]`.
- m2. SSE `error:` test (#16) uses `error: {"message":"boom"}` only; add the `error: {"error":{"code":500,"message":"boom"}}` shape (errMsg handles it; untested). Not on the V path today (V refusals are HTTP 500).
- m3. Test #18 comment says attempt 1 "carries a valid position"; its fixture is `'generic failure'` (no position). Fix the comment (the test still discriminates: P0 on attempt 1 would be unverified and not STOP).
- m4. Try 3 with the default out dir writes to out/probe/, overwriting try 2's PROBE-RESULT and records (A1.4: try-2 not pooled). Archive out/probe or pass `--out` to a fresh folder.
- m5. Still open by design: replay test on the try-3 saved bodies (add after try 3); A1.2's "run report states reasoning preserve" is a report line, not harness code.
- m6. Two pre-existing unused `templateSha` imports (probe.test, fix1a.test) now orphaned by this change's removal of templateShaPrefix use; remove them (own mess).

Not shown: no real llama-server run (as instructed); the SSE `error:` line shape of b13016 is unobserved; whole `npm test` not rerun here (implementer reports 199/199).

## Re-review (round 1) (fresh Opus, 2026-12-15)

**Verdict: APPROVE** (B1 closed; minors m1-m3, m6 correct; no blocking finding).

- B1: the three tests exist (p0-a1 #9 mixed two-parsed-V, #10 empty snippet, #11 line-31 `item.get(` held-open). Re-ran the surviving mutants myself on a
  temp copy against the same test file: `vs.some` KILLED (#9), empty S allowed KILLED (#10), `raise_exception` prefix dropped KILLED (#11). The `(`-half
  mutant still survives, as expected: equivalent on the hashed real template (noted in round 0, no test needed).
- Real code: `node --test harness/test/p0-a1.test.mjs` -> pass 23, fail 0. Full suite per out/a1-npm-test-r1.txt: fail 0, skipped 0 (202 per the report; not rerun here).
- m1: probe.mjs line 68 now pushes the P0 reason and the P1 reason independently; correct. No dedicated test (acceptable: string assembly only).
- m2: fake-llama `sseRawError: 'nested'` writes `error: {"error":{"code":500,"message":"boom"}}`; the test asserts errText 'boom'. Correct.
- m3: test #18 comment now matches its fixture. m6: the unused `templateSha` imports are gone from probe.test.mjs and fix1a.test.mjs (the `templateSha` export in fake-llama.mjs is now unused; harmless, left as is).
- m4: closed by the coordinator (out/probe archived to out/probe-try2). m5 stays open until try 3 (replay test on the saved V bodies).

Not shown: no live llama-server; b13016's real streaming `error:` line shape still unobserved (V refusals use the HTTP 500 path, which is covered).
