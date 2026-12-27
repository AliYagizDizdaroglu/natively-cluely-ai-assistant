# A1 harness implementation report

Status: done, test first (new test file failed to load before the code; 1 of 20 failed once on a test bug, fixed). `npm test`: before 180/180, after 199/199 (0 fail, 0 skipped). Full output: out/a1-npm-test.txt.

## Files changed
- config.mjs: added GGUF_TEMPLATE (path of gguf-template.txt).
- lib/probe-checks.mjs: new p0({ ref, errors, heldOpen, props, expectedPrefix }) per A1.1 (reference hash FA5C7FB06AB489F8 first, per-V line:col parse, criteria a/b/c, heldOpen reports (a) as "not applied", PASS/FAIL/unverified; /props sha recorded only as propsSha; the snippet is never returned).
- lib/clients.mjs: keeps decoded error text (errText) and raw body (errBody) per result: HTTP via JSON.parse(body).error.message, SSE `data:` j.error.message, SSE `error:` line message. Both are NON-ENUMERABLE (never in JSON.stringify, spreads or records), never printed.
- probe.mjs: p0 moved to after P1's final attempt, on that attempt's V bodies, heldOpen = (P1 verdict held-open); joint early stop kept; raw V bodies saved to records/P1-V/<V>.body.txt; new optional dep templateRef (default reads GGUF_TEMPLATE); PROBE-RESULT.md P0 row shows reference sha, /props sha (recorded only), heldOpen note, per-V line/col ok/FAIL.
- test/p0-a1.test.mjs (new, 20 tests); test/probe-checks.test.mjs (old sha-compare P0 test removed, superseded); test/probe.test.mjs and test/fix1a.test.mjs (dropped the fake templateShaPrefix; stub errors have no line:col so P0 is now 'unverified' there).

## Tests added (20)
Fixture sanity; real errors pass x3 (L111/C28, L100/C24, L106/C28); line +/-1 fail x6; col+1 fail (c); V-a read as V-b fail (a); V-a/V-c swap fail x2; different-raise-text template fail; no line:col unverified (+ mixed parsed/unparsed); real ref hash ok; one-byte-edited ref FAIL; line-96 held-open PASS with (a) "not applied", flag off FAIL, held-open still fails on shifted line; /props only recorded; report has no snippet; client HTTP/SSE data/SSE error: decoding; probe order: attempt-1 bad + attempt-2 good = PASS and goes on, attempt-1 ok + attempt-2 shifted = STOP at P0, held-open generic = unverified and OK, held-open + line-96 V-b = PASS; raw V bodies saved equal the final attempt's.

## Concerns / not done
- Fixtures come from out/llama.err.log (as in a1-calib.cjs); the try-3 saved bodies do not exist yet, so no replay test of them.
- Old clients.test asserts error text is not serialized: still true only because the fields are non-enumerable (a deliberate design choice).
- Saved V body files contain server error text (template excerpt); they are not printed.
- Not exercised: a real llama-server; the real SSE shape of an `error:` line (assumed JSON after the prefix; message read from j.error.message or j.message).
- Pre-existing unused imports of templateSha left in two tests (surgical).

## Fix round 1 (REVIEW-A1-IMPL.md)
Status: done. p0-a1.test.mjs 23/23; full `npm test` 202/202 (was 199), 0 fail, 0 skipped (out/a1-npm-test-r1.txt).
- B1: three tests added (mixed two-parsed-V every-vs-some; empty snippet (b) FAIL; line-31 `item.get(` held-open fixture (c) FAIL with a, b holding).
  Mutants, each against the same test file: `vs.some` -> killed by "mixed" test; no `seg.length > 0` -> killed by "empty snippet"; no `raise_exception` prefix check -> killed by "(c) prefix". Real code restored, 23/23.
- m1: earlyStop now lists both P0 and P1 reasons when both stop (probe.mjs). No dedicated test for the two-reason message.
- m2: SSE `error: {"error":{"code":500,"message":"boom"}}` shape test added (fake-llama sseRawError 'nested').
- m3: test #18 comment fixed. m6: unused templateSha imports removed from probe.test.mjs and fix1a.test.mjs.
- m4 not touched (out/probe left for the coordinator to archive); m5 stays open until try 3.
