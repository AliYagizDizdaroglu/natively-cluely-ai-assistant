# Morning report (2026-12-19 night): Qwen4 default

**Verdict: the code is built and reviewed (MERGEABLE: yes). The flip is BLOCKED by memory: you need to pick a fix.**

## 1. Memory probe P0: FAIL
Setup: Chrome + NVIDIA Broadcast with eye contact, no app.

| measure | before (12-14 plan figure) | tonight |
|---|---|---|
| commit used | gate allowed <= 35,705 MB | 36,901 MB (61.4% of 60,117) |
| gate (used + 18,400 vs 90%) | pass needed | 55,301 vs 54,105: FAIL by 1,196 MB |
| VRAM free | needs 13,900 | 15,243 MiB: OK |

- **Root cause:** a 20.7 GB `per_layer_token_embd` table stays in CPU memory and reserves ~16.4 GB commit, while only ~2.8 GB of it is used.
- **7 llama-server variants tested** (table in LEDGER.md). None removes the reservation.
  - mmap modes: free RAM dropped to 57-441 MB and 1 request died.
  - `--cache-ram 0`: saves 0.3-0.7 GB only.
- **Your options:**
  - **(a) Recommended by the Opus review:** set the pagefile to custom, ~38 GB initial with a maximum of 64 GB or more, then reboot. Expected peak ~80%; it is a disk cost only.
  - (b) Re-base the gate on the auto-growing pagefile.
  - (c) Requantize the table (needs a quality test).
  - (d) Fewer Chrome tabs (Chrome uses 9.5 GB).
- Keep the 90% ceiling (review).

## 2. Code: feat/q4-default (worktree C:\Users\sotka\natively-wt\q4-default)
- **Commits:**
  - 2228e914: Qwen4 is the default backup; Qwen3.8 on Ollama is the fallback; a per-meeting resources line.
  - 34f6ae6f: fixes for the review's R1 (Qwen3.8 left loaded beside llama) and R2 (end then quit skipped the release).
- **Tests:**

  | gate | before | after |
  |---|---|---|
  | vitest (pass / skipped / failed) | 3,074 / 10 / 0 | 3,111 / 10 / 0 (+37, each new test seen red first) |
  | root tsc | 0 errors | 0 errors |
  | electron tsc | 6 known errors | the same 6 |

- **Reviews:** plan review REVIEW-r1.md; code review CODE-REVIEW.md, re-check "MERGEABLE: yes". Parked nits: R4, R5, plus one VRAM-allowed co-load until the meeting ends.
- **Not merged or pushed.** Nothing ran live (no app, real llama-server or Ollama load). The 12-test gap to MAIN's 3,086 is interview60.prompts, which needs dist-electron in that worktree.

## 3. Still to do (in order)
1. You: pick a memory option (a)-(d).
2. Re-run P0 with the app running, then the probe P1-P6, then one flight with the flag unset (plan §6-7).
3. Your call: merge and push (the fork is public).
4. Router bench and Helium trial: not started. Weekly Claude usage reached 92%, so I stopped launching agents; it resets Mon 21 Dec 16:00 TR.

## 4. Reminders
- Set `"defaultMode": "bypassPermissions"` (under `permissions`) in C:\Users\sotka\.claude\settings.json.
- Rotate the leaked Google key (it is in public history in natively_debug.log.1).
- NVIDIA Broadcast is still running: I started it, and I left it open.
