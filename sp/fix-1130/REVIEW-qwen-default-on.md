# Review: Qwen fallback ON by default (fix/qwen-default-on, b22bb66d..d7f99209)

Reviewer: Opus, read-only (no tests run; one throwaway node probe of a refused loopback fetch).

## Verdicts
- **Spec: PASS.** Every row of the on/off table, the shadow rule, the interview60 release rule and the startup lines match the brief.
- **Quality: CHANGES REQUESTED (minor).** The code is correct. Two test gaps against the brief (F1, F2) and one out-of-repo break that must be fixed before the next flight (F3).

## Spec check (each item)
| Brief item | Result | Where (d7f99209) |
|---|---|---|
| unset / '' / whitespace / '1' -> on; '0' (trimmed) -> off; else throw naming the var, saying "1"/unset on, "0" off | PASS | electron/llm/qwenFallback.ts `qwenFallbackEnabled` (~l.44-49): `!raw \|\| raw==='1'` -> true; `'0'` -> false; message `NATIVELY_QWEN_FALLBACK="x" is not "1"/unset (on) or "0" (off)` |
| Shadow only when fallback trimmed === '0' AND shadow '1'; never throws on a bad fallback; no import between modules | PASS | electron/llm/qwenShadow.ts `qwenShadowEnabled` (~l.34-37): `?.trim() !== '0'` -> false; still names the env as a string |
| qwenFallback.test pins the two modules agree for unset, '', '1', '0' | PASS (weakly, see F5) | qwenFallback.test.ts 'the two modules agree ...' |
| interview60.run.mjs: release unless '0'; `opts?.releaseQwen !== false` kept; `process.on('exit', appStop);` byte-identical | PASS | interview60.run.mjs:244; the exit line is outside the diff hunk (untouched) |
| describeQwenFallbackAtStartup: '0' -> `['[Main] qwen fallback: off']`; on keeps today's lines, nothing new for unset/empty | PASS | qwenFallback.ts ~l.80-86, unchanged body |
| Drill guard reported | PASS | main.ts:2129 `qwenOn: qwenFallbackEnabled()` unchanged (main.qwenWiring.test pins the line); refuses now only with '0' |
| Existing "unset means off" tests set '0' explicitly, no assertion weakened | PARTIAL (F2) | the 7 named suites were changed correctly; 19 other hedge suites still run with the default |
| No-Ollama default-ON tests: warm-up no throw, stalled Gemini still answers, breaker opens; parametrize rather than duplicate | PARTIAL (F1) | 3 tests added, each a duplicate rather than a parametrization; the breaker one never exercises a refused Qwen |

## Every reader of NATIVELY_QWEN_FALLBACK
In the repo (grep of everything except node_modules/dist/dist-electron/release/.claude; .env files carry no NATIVELY_QWEN* name):
- electron/llm/qwenFallback.ts: `qwenFallbackEnabled` (the rule), `describeQwenFallbackAtStartup`, `qwenMeetingStart`, `qwenMeetingEnd` (and through it `qwenQuitRelease`). All follow the rule.
- electron/llm/qwenShadow.ts: `qwenShadowEnabled` (own string compare, changed).
- electron/LLMHelper.ts:601 `preferredOllamaModel`, :3629 `qwenOn` (hedge, breaker, drill entry), :3661 `qwenShadowEnabled()`.
- electron/main.ts:2126 `qwenMeetingStart()`, :2129 drill guard, :2624 `qwenMeetingEnd()`, :3829 startup describe, :4101 before-quit `qwenQuitRelease`.
- electron/test/golden/interview60.run.mjs:244 (the only direct string compare; changed).
- Tests: qwenFallback, qwenShadow, qwenFallbackMeeting, qwenQuitRelease, qwenBreaker, qwenFallback.hedge, qwenDrill.hedge (pins '1'), hedgeBaseline, LLMHelper.qwenRunnerOptions, main.qwenWiring.
- Nothing in scripts/, package.json scripts, or .bat/.cmd/.ps1/.sh inside the repo.

Outside the repo (natively-lab\sp, partial grep: it timed out on the whole lab tree) — see F3:
- fix-1125\smoke\guard-qf-rows.mjs:23-25 (non-QF b1 runs must have the flag UNSET, "flies with the fallback ... absent"), :18, :27.
- fix-1125\smoke\guard-qf-cal.mjs:20-21, 34-35 (calibration expects unset and '0' to be problems).
- fix-1126\c1-release-cal.mjs:16 (regex pins the OLD release gate `=== '1'`; now fails).
- fix-1125\smoke\read-smoke-qf.mjs:220/241/579-580, make-launcher-qf*.mjs, launch-qf-*.cmd (set '1'; unaffected).

## What a user without Ollama, or without the model, now sees (default ON)
Traced from qwenFallback.ts, qwenLocal.ts, LLMHelper.streamGeminiWithHedge, main.ts. Note: OllamaManager.init() already runs unconditionally at startup (main.ts:3896), so default-ON adds no Ollama auto-start.
| Event | No Ollama (port closed) | Ollama running, model not pulled | Ollama running, model pulled, weak machine |
|---|---|---|---|
| App start | 2 lines `qwen fallback: on ...` + `qwen shadow: disabled (NATIVELY_QWEN_FALLBACK=1)` (says =1 though unset, F6). No throw. | same | same |
| Meeting start | `qwen breaker: reset`, then `qwen warm: failed fetch failed` (Node's message; the ECONNREFUSED is only in `cause`). Fire-and-forget, never throws. | `qwen warm: failed HTTP 404` (no pull is triggered) | loads 13.5 GB with keep_alive -1 for the whole meeting (F4) |
| Stalled answer (no token by 10 s) | Qwen leg starts, refused in ~40 ms (measured here: refused loopback fetch 40 ms), one `qwen leg: failed` line; Gemini legs untouched | 404 at once, same | up to 8333 ms first-token deadline, runs beside Gemini, never blocks it |
| 3 x 3.1-lite overload -> breaker OPEN 10 min, 3.5 front stalls | Qwen back refused at once -> `back started ... reason=qwen-back-dead` -> real 3.1 back starts ~immediately (LLMHelper.ts:3813) | same, 404 | real 3.1 back starts only after the 8333 ms deadline (pinned by qwenBreaker.test FR1b): answers ~8 s later than before for that window (F4) |
| Meeting end | `qwen warm: release failed fetch failed` | `release failed HTTP 404` | released |
| Every quit (even with no meeting) | quit is held (preventDefault) until the release POST fails (~40 ms), one warn line, then quit again | same (fast 404) | up to the 3 s cap |
Net: for no-Ollama and no-model users, harm is ~5 log lines per meeting + 1 per stalled answer and a ms-scale quit hold. No thrown error, no answer delay.

## Findings (by severity)

**F3 (High, outside the repo, blocks the next flight) — lab guards assume unset = off.**
natively-lab\sp\fix-1125\smoke\guard-qf-rows.mjs:23-25: every non-QF b1 smoke/flight must have NATIVELY_QWEN_FALLBACK UNSET, which now means Qwen ON. Scenario: the next plain b1 baseline flight passes its guard and flies with the Qwen leg, breaker and warm-up live, while its records call it "fallback absent"; there is no way to fly an off baseline, because the same guard rejects '0' ("is set but this is not the QF smoke"). guard-qf-cal.mjs:20-21/34-35 and fix-1126\c1-release-cal.mjs:16 (regex on the old `=== '1'` gate) now fail calibration. The implementer's report says lab scripts were not searched. Fix: non-QF kinds must set '0' (and the guard require it); update both cals.

**F1 (Medium) — the new no-Ollama breaker test does not exercise a refused Qwen.**
electron/llm/qwenBreaker.test.ts, new test after 'three 3.1 overloads ... OPEN at the 4th entry' (~l.229-238): the 4th round is `sdk: [ok3(1000)], ollama: ['refused']`. The front answers at 1000 ms, before the 2500 ms trigger, so the back (qwen-local) never starts and `'refused'` is dead input. The title says "with Qwen refused, still comes from Gemini"; it proves only that the breaker opens and a fast front still wins. If the qwen-back-dead rescue (LLMHelper.ts:3813) broke under the default, this test would still pass. The brief asked to parametrize existing '1' tests with the flag unset; FR1 ('OPEN, 3.5 stalls, the Qwen back is refused: the real 3.1 back starts at once') is the one that covers this path. Fix: run FR1 (and T9, instead of the copy in qwenFallback.hedge.test.ts) for `['1', undefined]`.

**F2 (Medium, unverified risk) — 19 hedge suites now run with the fallback and the module-level breaker live.**
Of 23 test files that hit the verbal hedge, only 4 pin the flag (qwenFallback.hedge, hedgeBaseline, qwenBreaker, qwenDrill.hedge). The others (e.g. LLMHelper.verbalHedge.test.ts, which has ≥4 3.1 '503 back' plans at l.273, 333, 408, 559 in one file with no breaker reset) now count overloads, can OPEN the shared breaker, and with an answer signal (technicalA, l.113) would start a Qwen back that calls the REAL `globalThis.fetch` to 127.0.0.1:11434. On this dev machine Ollama is running with the Qwen model, so a unit test could talk to it. The full suite passed, so no assertion broke today; whether any test actually reaches Ollama was not checked. The brief asked for "others you find" relying on off to set '0'. Fix: pin '0' in suites that are not about Qwen, or prove with a test-run log grep for `qwen leg: start` / `qwen breaker: OPEN` that none fires.

**F4 (Low, intended by the ruling; record it) — a machine that has the model pulled but can't hold it.**
qwenFallback.ts warmQwen: every meeting start loads qwen3.8-27b (13.5 GB VRAM, keep_alive -1) for the whole meeting. On a smaller GPU, Ollama spills to system RAM, about 14 GB held for the meeting. While the breaker is OPEN, a stalled 3.5 front waits up to 8.3 s for the Qwen back's deadline before the real 3.1 back starts (FR1b). Only users who pulled that exact tag can be affected, today in practice only the dev machine. Also not checked: whether that VRAM-pinned model fights the Ollama detector / safety net (llama3.1:8b, keep_alive 10m) for memory.

**F5 (Low) — the complement test passes under the old code for unset/''/'1'.**
qwenFallback.test.ts 'the two modules agree': under b22bb66d, unset gave fallback=false and shadow=true, which is also a complement. Only the '0' case (which threw before) fails the old code. The default itself is pinned by the table test, so nothing is unguarded. The agreement test alone doesn't pin it.

**F6 (Low/nit) — the startup line says `NATIVELY_QWEN_FALLBACK=1` when the variable is unset.**
qwenFallback.ts describeQwenFallbackAtStartup: `qwen shadow: disabled (NATIVELY_QWEN_FALLBACK=1)` is printed for unset/empty too. The brief said to keep today's lines, so this is compliant, but a reader of a default-run log is told a value that was never set. Leave it unless the user wants it changed; read-smoke-qf.mjs:580 pins the exact text.

**F7 (Low) — LLMHelper.ts:601 preferredOllamaModel.**
In Ollama mode, when the configured model is missing and the Qwen tag is listed, the app now picks Qwen 27B as the chat model instead of the first listed one. This is intended (the startup "Hello" would otherwise evict the pinned Qwen), and is pinned by 'flag on, configured model missing ...'. A visible change only for Ollama-mode users who have the tag.

## Tests: would the new default-ON tests fail if the default reverted to off?
- qwenFallback.test table, shadow 'only with the fallback explicitly off', startup 'unset or empty is on': yes (direct value asserts).
- qwenFallbackMeeting 'default ON, no Ollama': yes (`qwenMeetingStart({})` returns undefined, so `.resolves` fails; the breaker stays OPEN).
- qwenFallback.hedge 'default ON, no Ollama': yes (no `qwen leg: failed ... ECONNREFUSED` line when off).
- qwenBreaker 'default ON, no Ollama': yes (`open()` counts nothing when off, so `brk()` is empty). But see F1 for what it does not cover.
- Weakened assertions: none found. '0' left the "bad" list correctly, and 'off'/'false' were added. The throw regex is stricter (`/NATIVELY_QWEN_FALLBACK.*"1".*"0"/`). Every "off" test changed its env from {}/'' to '0'/' 0 ' with the same assertions.

## Gates (from the implementer's report, not re-run)
vitest: 2541 passed / 80 skipped (the brief's baseline is 2644 pass; the skip delta vs b22bb66d was not compared, so this is unexplained). tsc root clean; electron tsconfig exactly the 6 pre-existing errors.

## Not checked
I did not run the suite or any test, and did not count the skips at b22bb66d (2541+80 vs 2644). Not checked either: whether any of the 19 unpinned hedge suites reaches the real Ollama (F2); the whole natively-lab tree (the grep timed out, so only sp\fix-1125 and sp\fix-1126 hits are listed); live behaviour on a machine without Ollama (traced from code plus one 40 ms refused-fetch probe); and memory contention between a pinned Qwen and the llama3.1:8b detector.
