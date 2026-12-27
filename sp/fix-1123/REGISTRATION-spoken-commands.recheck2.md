# Re-check 2: REGISTRATION-spoken-commands.md Revision 2 (fresh Opus re-checker, 2026-11-23)

**Verdict: READY WITH FIXES.** All 8 re-check findings are closed as specified. Revision 2 adds one contradiction (a cap-VOID
"resume within the caps" has 0 calls left). Its rewritten D1 marker clause is a bar that a harmless rule would fail often
(estimated 40–60 %). Apply fixes 1–2 (about 5 lines), recompute the sha, and record it as Revision 3. Fixes 3–6 are optional
one-liners.

**Sha verified:** the file's own procedure gives `19f2d92a2629`, which matches.

## Closure of the 8 re-check findings
| # | Status |
|---|---|
| 1 tar example | Closed. The rule line, §1 "Why…", the §1 RH18 bullet, D3, both cal lists, §7 and R5 all match the fix text. The docker NO-HIT case is gone. |
| 2 short flags | Closed. The §0 text and the 5 HIT / 2 NO-HIT cases are in. |
| 3 D1 computable | Closed (verbatim). Its marker clause is noisy (finding 1 below). |
| 4 D3 per word | Closed. |
| 5 quota | Closed as specified. It creates a contradiction (finding 2). |
| 6 T2 ceiling | Closed in substance. The P0 cell's wording is garbled, and a missing C answer's effect on it is undefined (finding 3). |
| 7 holes / cut-1 layout | Closed. |
| 8 W1 pre-cut | Closed. |

## Findings

**1. Important: D1's marker clause fails a harmless rule about half the time.**
- Measured offline on the 421 arm `spoken` answers of the 11-17..11-22 finals, after stripping `__[A-Z][A-Z0-9_]*__` and
  lowercase dunders (counts and ids only; scratch `rc2.cjs`, no network). m holds on 5 answers, each on a different id:
  - `__spoken answer` on RH06, RH11 and RH19;
  - `__SMART SPOKEN AN…` on RH18;
  - `__I` on RH12.
- `CUE_HEADER` may catch some of these. It is case-insensitive, but it only matches a whole line, and I did not check where
  these markers sit in the line. That puts the residual rate at about 0.2–1.2 % per answer.
- Each arm has 192 answers, so the expected number of marker answers is λ ≈ 0.4–2.3 per arm.
- Rule-independent leaks therefore fail the "0 ids" clause with P ≈ 1 − e^(−λ) ≈ 33–90 %, about 50 % at the centre.
- They fail "T ≤ C" ≈ 25–40 % of the time.
- A one-line wording rule has no plausible way to cause marker leaks.

Fix text, replacing in D1 the sentence "**T answers with m ≤ C answers with m**, and **0 ids** where m holds for some T answer and for no C answer.":
> **T answers with m ≤ C answers with m + 2**; ids where m holds for some T answer and for no C answer are listed (no bar).

Add to §7:
> **Marker leaks are rule-independent noise** (5 of 421 recent arm answers after unknown-marker stripping), so D1's marker
> bar has slack +2 and its per-id list has no bar.

**2. Important: a cap VOID cannot be resumed "within the caps".**
- §4 Quota says that a VOID from exhausting the cap on transient errors is resumable.
- §4 "One resume" says a resume runs "for the missing calls only and within the caps".
- After a cap VOID the cap is spent, so the resume can make 0 calls.

Fix text, appended to §4 "One resume":
> A resume after a cap VOID raises that model's cap to 330 (500 − 170, keeping §5's ≥ 170 for the flight; lower it by the same
> rule if `quota-ledger-today.mjs` shows other use). Every other resume stays within 260.

**3. Minor: the P0 cell is garbled, and P0's new clause is undefined for a missing C answer.**

Fix text, replacing the P0 "Pass when" cell:
> C RE18 answers with a flag form ≥ 12 of 20, AND C RE18 strict-acceptable ≤ 15 of 20 (a missing C answer counts as
> acceptable here, as in T2's C count). Otherwise **INCONCLUSIVE**.

**4. Minor: D2 (T ≤ C, absolute) is noise-sensitive.**
- The widened detector hits 1 non-RE18 answer in 421: RH18 (docker), on 11-21 in the captured-high arm. The unwidened
  detector also hits it, so the widening does not cause this.
- Per arm that gives λ ≈ 0.45, so P(T > C) ≈ 25 % for a rule that has no effect off RE18.

Optional fix text, replacing D2's "Pass when" cell:
> T flag forms on non-RE18 answers ≤ C's + 1.

**5. Minor: cut-1 text is left over from the full design in two places.**
- §5 says "Each session grades one file of 96 answers". Under cut 1, a file holds 106 answers.
- §7's clustering note says "4 files". Under cut 1 there are 2 files, so T2's clustering is heavier.

Fix text:
- §5, appended:
  > (under cut 1: 2 files of 106, 4 sessions, at most 6).
- §7 clustering, appended:
  > Under cut 1 the 20 answers sit in 2 files, so clustering is heavier.

**6. Minor: under cut 1, it is not said what happens to an id with a dropped pair in N3.**
- The skip rule ("fewer than 3 remaining pairs") does cover it, because the id then has 1 remaining pair. A reader has to work
  that out.

Fix text, appended to §6 cut 1:
> Under N3, an id with a dropped pair is skipped and listed.

## Cut-1 scaling across all bars
Consistent, apart from the text in finding 5.

| Bars | Under cut 1 |
|---|---|
| N1: −6 of 172 → −4 of 86 | Equivalent in noise units: σ ≈ 8.5 → 6.0 gives 0.71σ → 0.67σ |
| N3: 4/4 and ≤ 1/4 → 2/2 and 0/2 | Proportional |
| N4: of 4 → of 2 | Same −1 |
| P0, T1, T2, RE18 holes | Unchanged and correctly so, because RE18 n stays 10 per arm per model (reps 2–10 as extras) |
| W1 over-150 (+1), N2 total (+2), D1 and D2 | Absolute slacks on half the answers, so relatively looser. That is not a false-FAIL risk |
| N2 "0 new wrong ids" | Roughly invariant: each id has half as many T answers that could go wrong, and half as many C answers that could cover them |

The worst-case budget under cut 1 is 88 + up to 87 (discarded partial rep 2) + 18 extras = 193, within the cap of 260.

## Not checked / not Rev 2
- N2's "0 new wrong ids" is outside Revision 2's scope. With recent wrong rates of about 0.4 % per answer, a harmless rule may
  fail it about 20–40 % of the time. §7 does not record this risk; consider adding it next to "N1 is tighter than noise".
- Whether `CUE_HEADER` strips the 11-22 lowercase `__spoken answer` leaks: I did not check where they sit in the line.
- The marker and flag base rates come from the runner chain plus unknown-marker stripping only, not the full refilter.
