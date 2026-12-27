# q4-1209 night chain — build report (Sonnet; saved by controller, the agent's write was refused)

Status: DONE_WITH_CONCERNS. Built to PREREG rev1.1 (sha C37B2050...). Tests: `node --test test/*.test.mjs` -> 186/186 pass (controller re-ran: 186 pass, 1.5 s).
Mutation check: 33 key rules broken one at a time, all caught, files restored byte-identical (night/mutations.json): S5 margins + grey zone,
rule-3 tie-breaks, eligibility edges (holes/p90/VRAM peak), S1 selection + UNSTABLE, S1-P validity, hog free-all + commit stop, grader key and
model checks, one infra retry, optional --deadline, eye contact refusing a load in S1/S2/S3.

Files (night/): config.mjs (all PREREG numbers); s0.mjs; s1.mjs, ram.mjs, hog.mjs, hog-child.mjs; fitgate.mjs; runs.mjs, ctx.mjs, guard.mjs;
export-q4.mjs, grade/run-graders.mjs; tally-q4.mjs; night.mjs (graph, markers, retry, DONE.json, events.jsonl); run-q4.mjs (real wiring);
env-q4.mjs + keepawake.mjs (the only machine-touching code).

Launch (from night/): `node run-q4.mjs` (no deadline); detached via Start-Process hidden; resume = same command (done steps skipped, no
third attempt of a run). Tally alone: `node tally-q4.mjs` -> TALLY.txt. Graders alone: `node grade/run-graders.mjs`.

Ambiguities resolved by the builder:
1. Grey zone (W 3-4 above q38) applies to eligible arms only, acceptable not required; prints `KEEP (grey zone ...)`.
2. Arm with incomplete runs = INCONCLUSIVE; only hard disqualifiers are final (hole, hang/error, VRAM overrun, W already past margin).
3. Rule-3 full tie -> lower gate VRAM peak, then g2.
4. p90/p50 harness percentile; guard fire or missing first word = +Infinity.
5. Hog not in band at 120 s -> prompts start; S1-P validity decides; invalid leg reruns once, then UNTESTED and F* = R0.
6. Tally refuses unless graded + holes = records of the complete runs (376 when all 6 complete).
7. Hog commit counter missing -> hold, never grow.
8. Eye-contact 'unknown' at a run's end does not void (only measured 'off'), as night-q2; a fit gate needs 'on' at the end.

Concerns:
- env-q4 / run-q4 only import-checked + a 9 s live RAM sampler read (4 rows, Available matched). Model load, Broadcast/Ollama start, port
  check, keep-awake, hog and grader flow never ran live: first live exercise is tonight.
- Grader model check reads `modelUsage` from the claude JSON. CONTROLLER VERIFIED 12-09: q4-1207/night-q2/grade/grading/082c19.result.json
  has modelUsage keys ["claude-opus-5-5"] -> the check is readable.
- Frozen dispatch text says "one arm" (kept verbatim per PREREG).
- Broadcast was not running at the builder's last look -> S0 starts it (~45 s); Ollama must answer or S0 restarts it once.
- A thrown error in a step is retried once as infra, so a deterministic bug runs twice before failing.
- No dry-run of the real env.
