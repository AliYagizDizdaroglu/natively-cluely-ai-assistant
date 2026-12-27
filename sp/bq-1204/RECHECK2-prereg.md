# RECHECK 2 of PREREG bq-1204 revision 3 (scoped diff check, 2026-12-04)

**Verdict: FIX FIRST.** Two one-line text fixes (items 1-2), both introduced or exposed by revision 3. Items 3-6 are notes and
need no change. Once 1 and 2 are applied as worded, freeze without another check beyond a diff of those two lines.

Method: `git diff --no-index --word-diff` PREREG.r2.md -> PREREG.md (12 hunks), plus `diff` of the §3.1 block, §3.3 block and
the §1.7 simulated-rate table between r2 and r3; sim-gates.mjs read (lines 100-140) for the gate logic and percentile index.

## Scope results
- (1) RECHECK items 1-13 are all in the body text: 1 §2.1 "Voided blocks" row; 2 §3.1 paragraph after the table; 3 §1.4 "Launch-time
  cut" + kinds + §5 Time row (arithmetic re-done: 351.7 / 327.7 / 316.7 / 259.7 min -> 352 / 328 / 317 / 260; latest starts
  02:38 / 03:02 / 03:13 / 04:10 at stop-at 08:30, all correct); 4 §2.2 Percentiles row + §2.1 D,CI row; 5 §2.2 First word row +
  §3.4 Crash row; 6 §1.3, §1.4, §3, §5 (two rows), S4, §7; 7 §2.2 GPU memory + M1; 8 §3 paragraph + G1 + C1 rows; 9 §2.2 Words row
  (controller ruling: empties FAIL the budget, documented); 10 §1.7 + §3.1 "Why"; 11 §2.1 Matched repeats; 12 §3.1; 13 S4.
- (2) No unlisted change of substance. Unlisted but derived/cosmetic: Status line wording; "Total ~5.2 h" removed (item 3);
  "Block 13 is not budgeted" (item 3); §2.2 "p90 is taken over the arm's pooled first-word samples of the gate's blocks" (item 4,
  matches S3's existing "pooled"); §5 void row "kept, excluded" -> "excluded, §2.1" (item 1); §7 Broadcast bullet (item 6; row 6
  of the changes table names §1.3/§1.4/§5/S4 but not §7). The changes-table row 6 says LOAD blocks "report fps only"; the body
  says "fps, FW and decode as numbers only" (body governs; harmless).
- (3) Simulated gates: the §3.1 Q1/W1/W2/R-completeness rows and the whole §3.3 block are byte-identical to r2 (only G1 row +
  the new paragraph differ); the §1.7 rate table is byte-identical. KEEP-precedence matches the sim (verdict() tests KEEP before
  PASS). The R >= 3 rule is outside the sim's R = 3/4 range. The claim "no simulated gate changed" holds, with the percentile
  caveat in item 3.

## Items

### 1. FIX FIRST: Broadcast "idle-on" now contradicts the frozen state (new in r3)
§1.4: "Frozen: process absent in every block except 7-8".
§5 Broadcast at preflight: "stop it; if that fails, every block is recorded "Broadcast idle-on" (both models equally)".
In r2 the frozen state was the effect (OFF), so idle-on did not conflict. In r3 the state is the process, so a failed stop puts
every block 1-6, 9-14 in a state that differs from its frozen state -> §1.3 guard / §5 external VOID on every block.
**Fix (§1.4, after "Frozen: ..."):** "If the preflight stop fails (§5), the frozen state of every block except 7-8 is
"process alive (idle-on)" instead; 7-8 are unchanged."

### 2. FIX FIRST: COLD validity vs "never dropped" for hangs (new in r3)
§2.2 First word: "A real request with no first word (hang, error, timeout) gets first word = +infinity ... it is never dropped."
§2.2 FW cold: "Valid only if Bonsai prompt_n >= 90 % of the prompt's tokens; ... Invalid samples are excluded and counted."
A hung COLD request returns no timings, so its validity is undefined; the controller must choose whether it enters S2's p90 and
the ">= 35 valid samples" count (S2 can KEEP).
**Fix (§2.2 FW cold row, append):** "A request with no first word is always valid (+infinity); the validity checks apply only
to requests that returned timings."

### 3. Note: percentile index in the sim differs by one rank from the frozen nearest rank
sim-gates.mjs line 122: `bs[Math.floor(q * NBOOT)]` (0-based) = 1-based rank floor(q x n) + 1; §2.2 nearest rank =
ceil(q x n). For q x n integer (0.30 x 400, 0.95 x 400; 0.30 x 10,000, 0.95 x 10,000) the frozen rule takes the element one
rank lower: PASS marginally stricter, KEEP marginally easier, by one of 400 / 10,000 order statistics. (`bs` is a Float64Array,
so `.sort()` is numeric: no sort bug.) Effect on the §1.7 rates is below simulation noise; no rerun needed.
**Fix (optional, §1.7 one clause):** "(the sim indexes floor(q x n) + 1; the tally uses nearest rank, one rank lower; negligible)".

### 4. Note: if the Broadcast log line is not found, the night cannot SWITCH
§1.4 + §3: effect state "unknown" -> S4 UNDECIDED -> rule 2 ("every gate PASSES") can never hold -> best verdict INCONCLUSIVE.
This is mechanical and stated (§7), but it is decided before any data. **Recommendation:** the implementer's log-line search
(§1.4 "before the night") is done before the freeze and its result (found / not found) recorded in LEDGER.md with the SHA, so the
verdict ceiling is known at freeze.

### 5. Note: §1.7 "rescaled to 37.6 good/43"
The re-check found the code targets 37.7 and realises 37.58; the text now says "37.6 ... (realised 37.58)". Accepted by the
re-check as fine; no change needed.

### 6. Note: one NAT b1 hang -> S3 KEEP
With +infinity, one Bonsai hang in a non-voided NAT b1 repeat gives B deadline misses 1 > Q's 0 -> S3 KEEP, although §3.4 needs 2.
This is what RECHECK item 5 asked for and is consistent; stated so the reader is not surprised.

## Not covered
- Harness, tally and detectors still do not exist; this check covers text and the sim's gate logic only (sim not rerun).
- Edge cases not resolved by text: the Broadcast log line readable but showing OFF at block 7 start (treated as "could not
  start" -> S4 UNDECIDED is the natural reading); a re-run's time position for "latest in time first" ("takes its place" read as
  the replaced block's position).
