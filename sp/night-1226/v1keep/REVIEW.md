# First review of 8668a699 (Opus, 26 Dec 2026)
**FIX FIRST.** No interviewer-speech path can replace a shown answer any more. But the repeat rule drops real, different questions that today are answered. Small fixes, tried on a temporary copy, then restored. Tree is clean at 8668a699.

## Findings
| # | Severity | Where (`electron/`) | What happens | Smallest fix |
|---|---|---|---|---|
| 1 | **High: lost question** | `services/follower.ts` `GRAMMAR` and `repeats()` | The rule ignores word order, "from/to" and "was/should/would/did". With answer 1 on screen, nothing is sent for: "...migrate from Oracle to Postgres." then "...from Postgres to Oracle." (also as "And how would you...?"); "how the release process was done" then "how it should be done". Today all three are answered. | Repeat only when own words, minus pure filler (a an the and so just also please um uh this that these those), occur in the same order in the sent text. |
| 2 | Medium: lost retry | `services/follower.ts` `followerPlan` (`follow-empty`); `interviewerTurn.ts` `answerFailed` | Answer 1 failed, then "Okay.": today it is retried, now the user is left with the failure. Not acceptable under "nothing answered today may be lost", and cheap to keep. | `answerFailed` records the turn id; `followerPlan` skips the empty rule for such a leader. |
| 3 | Medium: lost question | `main.ts`, `suggested_answer_end` handler | "On screen" means the first token. If answer 1 was cut after a few words (for example by a typed question) and the interviewer repeats it, nothing is sent. Today it is answered. | Call `answerNeverShown` for every end that is not `completed`. By reading; not tried. |
| 4 | Low: lost question | `services/follower.ts` `followerAsksNothing` | A sentence with no Latin letters or digits counts as empty (Cyrillic hand case). | Keep `\p{L}\p{N}` instead of `a-z0-9`. |
| 5 | Low: lost question | same | "Tell me about your current project." then "How is it going?" is taken as small talk. Ambiguous wording. | Accept, or leave that phrase out for followers. |
| 6 | Low: extra row | `ChipDeduper.answeredDuplicate` (latest answer only) | A detector chip of question 1 arriving after question 2 went out alone opens a turn; the next statement ("Let me check my notes...") is then answered. Not with the switch off. 0 in the 9 flights. | Accept; count it in the flight pair. |
| 7 | Low: extra row | `services/follower.ts` `merged` needs `leaderJoined` | Question 1 still queued plus a constraint = two answers; today one merged answer. | Accept (design). |

## Fixes 1 and 2, tried
- All three cases of finding 1 and the "Okay." case are answered again.
- 127 of 128 tests passed. The one failure (a repeat with "those" added) is why "this that these those" are in the filler list above; that last addition was not re-run.
- Still lost with fix 2: "Okay." said while answer 1 is still pending, and answer 1 fails later. Acceptable: the failure shows, and a spoken repeat is answered. Finding 3's fix does not cover a stream that hangs mid-answer without ending.

## Paths checked
| Path | Result |
|---|---|
| Supersede / extend | Unreachable with the switch on: a final on a dispatched turn always closes it first. Error line if ever reached |
| Queue merge | Only takes the place of an answer not started. Both drop handlers kept |
| First answer never starts | The queue's start limit (cap + 5 s) releases the second |
| 4 Live easy answer, "(full answer)" append | Addressed by turn id; a second turn cannot rewrite them (read, not run) |
| Late 3.1 report of question 1 after question 2 | Hand case: nothing opened |
| Late Groq verdict on the closed first turn | Ignored by turn id; a free chip is finding 6 |
| Manual / typed | Unchanged. Typed still cuts a streaming answer; that is the user's act |
| Model re-ask mid-answer (`restart`) | Still rewrites the bubble; existed before, not caused by the interviewer speaking |
| Stop / new meeting / mode change | Turn, sent type, shown set and queue cleared; turn ids never reused |
| Candidate speaks before the follow-up goes out | Lost, exactly as today |
| Coding, screenshot | Type kept; screen text joined, so a new screenshot is taken. The prompt still holds the transcript when the follow-up goes alone |
| `NATIVELY_TURN_FOLLOW=0` | By reading, every changed line falls back to the old one; hand cases show today's replacement. I did not repeat the builder's 18-run identity check |

## Tests
- Affected set, one worker: 860 passed, 0 failed without the run logs; 891 passed, 4 failed with them.
- The same 4 fail with the base sources, with the same assertion values (3 `reviveReplay`, 1 `paraphraseReplay`).
- 8 conditions broken, all caught: split off (18 of 18 replays fail), shown check, failed-answer memory, duplicate-check line in `main.ts`, late-final absorb, silent leader's id, Ctrl+R, finished-on-joined-text. The `main.ts` one is caught only by a source-text pin.
- `tsc`: root 0 errors, electron the 6 known ones.

## Not shown
Nothing ran live. `main.ts`, the arbiter with followers, and the React component were read, not run. The hand cases use the test copy of `main.ts`'s order. Add the finding 1-3 cases to `follower.wiring.test.ts`, then run the smoke (0, then 1) and the flight pair.
