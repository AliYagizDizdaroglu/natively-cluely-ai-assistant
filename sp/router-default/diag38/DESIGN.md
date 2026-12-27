# diag38: post-hoc 3.8 Flash diagnostic for router-default-r1

Written before any grade exists. LAB = `natively-lab\sp\router-default`. Status: REPORTED ONLY, never a bar; it cannot change the
flight's verdict (the scorer never reads anything under `diag38\`).

Question it answers: for the answers the flight got wrong or weak, is the cause a pipeline defect or the lite-model ceiling?

## Per selected item: two full 3.8 Flash answers (`gemini-3.8-flash`, default thinking, temperature 0.4, same runner and filter chain as the h40b sidecar)

- **A** = the exact `{system, user}` the app captured for that item, found by CONTENT in `<run>\interview60.prompts.json`: the capture whose last
  `[INTERVIEWER]` line matches the item's roster question (overlap >= 0.70, highest wins, ties refused). The file's own id keys are not trusted:
  `pairCapturesToDispatches` mis-keyed 17 of 42 on r1. An item with no matching capture runs B only.
- **B** = a clean prompt. System = A's system, unchanged. User = A's user with exactly four edits: the PREVIOUS RESPONSES block removed, the
  EARLIER QUESTION block removed, the THE LIVE LISTENER HEARD block removed, and the transcript replaced by the roster text: for a main
  `[<label>]: <q>`; for a follow-up (`chain` = parent id) `[<label>]: <parent q>` then `[<label>]: <q>`. `<label>` is read from A's own
  transcript first line. Everything else (profile CONTEXT, intent and shape, trailer) stays. The question text comes from
  `live40.questions.mjs`, never from the transcript. If A's user turn does not have the expected shape B is refused for that item (it is reported
  as unbuildable and takes no requests), never guessed.

## Reading (per item, from the two blind grades)

right = correctness 2 AND on_topic 2 (the registered `acceptable`, applied to the single grade); wrong = anything else.

| A | B | Meaning |
|--|--|--|
| wrong | right | pipeline defect |
| right | right | lite-model ceiling |
| wrong | wrong | beyond 3.8 Flash too |
| right | wrong | noise |

The report also marks whether a "wrong" had correctness 0 (hard wrong) or only weak. One sample per cell: a table row is an observation, not an estimate.

Live-shown items (review I2): the weak answer was the Live text, not the pipeline's, so the A/B row is not a verdict on the pipeline. Such an item is labelled from its pipeline shadow
(`S`) grade: S acceptable -> "Live-answer weakness; pipeline S acceptable" (no pipeline-defect / ceiling reading); S also wrong or weak, ungraded, or missing -> the table row, tagged "Live-shown; ...".
A B-only item reads on B alone ("A unavailable: no capture; B only: 3.8 right/wrong").

Bare-source items (the answer shown was acceptable; only a bare lite arm, a clean prompt on a lite model, failed): never read as a pipeline defect or a lite-model ceiling. Row text
"bare-arm weakness (no shown answer failed)" plus: B right -> "3.8 right on the clean prompt: the lite model, not the prompt, was the limit" (and "the app prompt also hurt 3.8" when A is wrong);
B wrong -> "hard beyond the lite model too" (and "the app prompt did better" when A is right). They rank after every shown weak or wrong answer (source first).

A capture that belongs to another question (review B1) is not an A: see Selection.

## Selection (from the graded run; `diag38.mjs --select <runDir>`)

Items are roster ids; one id appears once however many answers of it failed. Candidates are answers that are graded and not acceptable (a captured-high verdict on a mis-keyed id is dropped first, see 0):

0. Capture matching (review B1, round 2). The app stores captures under a key that can belong to another turn (a dispatch with no capture of its own takes the next turn's), so captures are
   matched to items by CONTENT, never by key: an item's A is the capture, among all of `prompts.json` under whatever key, whose LAST line starting `[INTERVIEWER]` matches the roster question
   (the share of the question's lowercased `[a-z]{4,}` tokens found in that line is >= `PAIR_THRESHOLD` 0.70; calibrated on run r1: 17 own-keyed captures score 0.00-0.50, every id's real capture
   0.75-1.00). The highest score wins; a tie between two different captures is refused (on r1 only 4 short questions, none of them a failing item). The run's logged prompts
   (`verbal-prompts.log`) are not read. On r1 this gives RE06 its real capture (stored under RH04), RH18 and RE18 theirs, and leaves RH09 with none. A captured-high verdict on an id whose OWN-keyed
   capture is another question is not evidence (that arm answered another question) and is dropped.
1. Source first (review I1): in-app pipeline-shown (decision `shown=pipeline`, plus appended pipeline answers), then Live-shown, then bare arms (high, low, captured-high; a bare arm counts
   only when the scorer accepted its grading provenance). An id sits under the best source it failed in.
2. Inside a source: wrong (either grader gave correctness 0) before weak (graded, no correctness 0, not acceptable); then the lowest grader correctness (sum of the two graders; a
   single-grader arm counts double); then roster order.
3. An id with no matching capture runs B only, whatever its source (in-app, Live or bare); `--plan` and `--read` say "A unavailable: no capture". Its B template is another item's capture with that
   capture's intent/shape block removed, and that capture's CONTEXT block is not this item's (stated in the plan). An ambiguous capture is refused and listed. `--plan` and `--read` list
   refused, B-only, cut and unanswered items by id with their reason.
4. At most 9 items: an item starts only while 3 requests remain (A, B and a stream-cut re-ask; 2 for a B-only item), and item k starts at 2k used requests, so 9 is the most that can start
   in the 20-request day (`MAX_ITEMS` derived from `REQUEST_CAP` and `START_NEED`). Candidates beyond the cap are listed as cut.

`selection.json` holds ids, turns, tiers and reasons only (no question or answer text).

## Requests (`--plan` prints them, `--run` makes them)

Order: item by item in selection order, A then B. One runner process per request (`GEMMA_MAX_TRIES=1`, so a 429 is recorded once, never retried),
paced at the sidecar's rule (floor 20 s, from the largest prompt, 16k input tokens a minute). An item starts only while its pending requests + 1 remain of the 20 (3 for a pair), so A and
B are never split by the cap; a stream cut spends a second request inside the runner and is counted (a cut inside the last item can still overshoot: reported, exit 1).

Quota gate (review M2). `--run` prints a quota reading first (`--quota` prints it alone): app starts and log lines naming `gemini-3.8-flash` (not the Live model) since the last 07:00Z reset, read from
the app logs of MAIN and its worktrees (log, log.1, run copies), and whether some log reaches back before the reset. It refuses on any app start, any such line, or missing coverage.
Full 3.8 Flash requests carry no per-request marker in an app log, and script calls (probes, sidecars) are invisible there, so the logs cannot prove the day is clean: `--run` also
requires `--confirm-quota-clean`, passed only after checking that no probe or sidecar used 3.8 Flash since the reset. Answers land in `diag38\answers\` (resume-safe: an id already answered is not
asked again). The run never prints question, prompt or answer text.

## Grading and unblinding

`--export` builds two pairs files in `diag38\pairs\` (the only folder the grader launcher `launch-grader-diag38.mjs` accepts) in the registered format (`{model, rubric, items}`, the judge's own RUBRIC and `questionForGrader`, so a follow-up's
parent rides in the question). Blinding: the 2N answers are split over 2 files so that no file holds both answers of one id; a seeded shuffle inside
each file; keys `q01..`; the `heard` field is the roster text for both arms; the key (key to id and arm) is written to `diag38\keyhold\`, outside the
pairs folder. Each answer gets ONE grader (single grade, `launch-grader-rd` pattern: pinned `claude-opus-5-5`, `--setting-sources project,local`,
memory-clean probe gate). `--read` joins the verdicts to the key and prints the table above. The grader launch itself is the controller's step.
