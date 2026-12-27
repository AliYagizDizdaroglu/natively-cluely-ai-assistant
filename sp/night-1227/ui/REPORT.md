# UI look: answer timing and Deepgram backup line (v1-keep, night/n27-v1)

## How it was rendered
- Real `MeetingDetails` (with `CallTimings`) and real `NativelyInterface`, the worktree's Tailwind and `index.css`, `window.electronAPI` stubbed, headless Edge, port 5317 (stopped).
- Real timing file: `e261b894-...json`. Other states: synthetic rows through the app's own `summarizeTimings`.
- STT states: the strings from `electron/audio/sttBackup.ts`, sent as `onSttStatusChanged` events.
- Rerun: `node shoot.mjs`, then `node sheet.cjs`, `node sheet2.cjs`, `node contrast.cjs` (in this folder).

## Right
- Timing: table aligned, no horizontal overflow at 1000, 600 and 420 px; dark and light lay out the same; no file shows nothing; 40 answers and 12 slow lines fit and scroll.
- STT: amber keeps the transcript; cleared returns to the healthy look; the refused and no-transcript lines show without a click; the long refused line fits alone.

## Wrong, STT (by weight)
1. Amber line is close to invisible in light mode (contrast about 1.1:1) and weak in dark (about 2.6:1). `RollingTranscript.tsx:143` (amber-400/80) plus the bottom fade at `RollingTranscript.tsx:88`, which covers the lower half of the line (56-100% of the box, fade starts at 60%).
2. Light mode, red lines are pale too: refused about 1.9:1, "No transcript" about 1.5:1 (`:132`). Dark refused is fine (about 4.9:1).
3. Red "4 Live is supplying the words" hides the transcript, so the words it supplies are not visible (`:46`, `showText = !anyFailed`).
4. System + mic both failed: the note is cut to "Deepgram refused: check key or credi", no ellipsis, 179 px lost (`:132`, `max-w-[44%]`; `truncate` on a flex span draws no ellipsis).
5. Expanded card says "Authentication Failed: your API key is invalid or expired", while the line says "check key or credit". It does not say 4 Live is covering. The raw error is clipped at "401)" (`ChannelCard.tsx:141`, `max-h-12`). Only 401 was shot, not 402 (no credit).
6. "No transcript" alone gives no cause and nothing to do (`sttBackup.ts:103,106`).

## Wrong or confusing, timing
1. "Asking 0.0 s" and "Deciding to first word 0.0 s" (real file) read as broken. The step counts differ (9, 3, 3, 6, 9), and the steps do not add up to Total, with no explanation (`CallTimings.tsx:16,43-48`).
2. "(0 not measured)" is noise; with nothing measured the block is a table of dashes and "Over 5 s: 0 of 0 measured" (`CallTimings.tsx:43-53`).
3. "Slowest 10%" with 1 answer just repeats it (`:48`).
4. The slow list has no heading ("Over 5 s:" would explain it) (`:57-59`).
5. Model ids are raw (`gemini-3.1-flash-lite`, `qwen-local`) (`:56`).
6. Column headers are faint in light mode (`:35`, `text-tertiary`, an app-wide token).
7. Outside this feature: at 420 px "Copy full summary" wraps beside the tabs (`MeetingDetails.tsx:249`). The launcher's minimum width is 600, so users do not reach it.

## Screenshots
- `sheet-stt-light.png`, `sheet-stt-dark.png`: healthy, amber, amber with no words, refused, no transcript, cleared.
- `sheet-stt-expanded.png`: expanded cards, mic + system failed.
- `timings-real-dark.png`, `timings-real-narrow-light.png`, `sheet-timings-states.png`, `sheet-timings-light-many.png`.

## Not covered
- Not the Electron window: no real transparency or blur over a desktop (the backdrop is flat, dark `#202024` or light `#e8e8ee`).
- Contrast numbers are estimates from pixels (97th percentile of the text row), for comparison only.
- Windows display scaling other than 1.25, and overlay opacity other than the defaults (0.80 dark, 0.70 light).
