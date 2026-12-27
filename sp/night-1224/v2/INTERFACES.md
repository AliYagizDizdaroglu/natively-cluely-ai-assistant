# Shared names and shapes (Version 2)
Given once; briefs refer here. If the code forces a change, report it: the session updates this file.

## From task 1 (`electron/audio/LiveRouterSession.ts`, committed as 4f554274; its export wins if it differs)
```ts
interface SpotEvent { gen: number; id: string; kind: 'question'|'no'; type?: 'behavioral'|'verbal_technical'|'coding_heavy'; easy?: boolean; at: number }  // event 'spot'
interface SpotVoidEvent { gen: number; id: string; at: number }                                    // event 'spotVoid': a "no" was withdrawn
interface RouterSessionEvent { gen: number; at: number; why: 'up'|'swap'|'promoted'|'closed' }     // event 'session'
interface SpotAdvice { gen: number; id: string; status: string; relation: string; at: number }     // log writer only
interface SpotOpts { logAdvice(a: SpotAdvice): void; enabled?: () => boolean }                     // RouterSessionOpts.spot
refresh(reason: 'silent' | 'version' | 'spoken'): void   // 'spoken' is asked by the session itself when it speaks
```
No calls are emitted while a session speaks aloud (round 3: its first speech emits one `spot` {kind:'question', id:'spoken-<seq>', easy:false, no type}, unless a question call came since the last voice stop), and a session opened with the Version 1 instruction emits no `spot`.

## `electron/services/pipelineVersion.ts` (T2)
```ts
export type PipelineVersion = 1 | 2;
export type PipelineFallback = 'saved-invalid' | 'router-off' | 'router-model' | 'revive-off';
export interface PipelineChoice { version: PipelineVersion; source: 'env'|'setting'|'default'; fallback?: PipelineFallback }
export interface PipelineCan { routerOn: boolean; toolModeRouter: boolean; reviveOn: boolean }
export function resolvePipelineVersion(envRaw: string|undefined, saved: unknown, can: PipelineCan): PipelineChoice;  // throws on a bad or impossible env value
export function describePipeline(c: PipelineChoice): string;   // "[Main] pipeline version: ..."
export interface PipelineStatus extends PipelineChoice { spotterDown?: true }   // down = 2 min without 4 Live (T6 sets it)
```
AppState (main.ts, T2): `getPipelineStatus(): PipelineStatus`, `setPipelineVersion(v: PipelineVersion): PipelineStatus` (saves, resolves, broadcasts; the env value wins). T6 applies it.
IPC: `pipeline:get`, `pipeline:set`; broadcast `pipeline-status`. Preload: `getPipelineStatus()`, `setPipelineVersion(v)`, `onPipelineStatus(cb)`. `onLiveQuestion` data gains `joinsTurn?: number` (T2 types it, T6 sends it, T7 draws it).

## Turn machine (T3), new method on `InterviewerTurn`
```ts
export type SpottedMark = 'marked' | 'already' | 'dispatched' | 'gone';
markSpotted(turnId: number, at: number): SpottedMark;
```
`marked`: open, undispatched turn with that id, now detected, "no" cancelled. `already`: it was detected, nothing changed. `dispatched`, `gone` (closed, replaced, closing): nothing changed. Which call belongs to which turn is the spotter's job, not the machine's.

## `electron/services/spotter.ts` (T4)
```ts
export type SpotIntent = 'verbal' | 'coding' | 'behavioral';
export const RULE5_ACTIVE = false;      // shadow (ruling 25 Dec): turn on by evidence only
export interface SpotterDeps {
  now(): number; setTimer(fn: () => void, ms: number): unknown; clearTimer(h: unknown): void;
  markSpotted(turnId: number, at: number): SpottedMark;
  /** After every 'marked'. intent null = no type given. main sets the detection and ticks. */
  onMarked(turnId: number, by: '4l' | 'groq', intent: SpotIntent | null): void;
  /** One request, own ~3 s limit. null = none: 429, timeout, error, no key, detection muted. Never rejects. */
  askGroq(text: string): Promise<DetectionResponse | null>;
  noEasyAnswer(turnId: number): void;   // RouterArbiter
  reopen(): void;                       // session.refresh('silent')
  log(line: string): void;
}
export interface Spotter {
  voice(active: boolean, at: number): void;               // our detector's transitions
  words(at: number): void;                                // a non-empty interviewer interim
  final(turnId: number, text: string, at: number): void;  // a 'joined' final; turnId = the turn it is in now
  turnIs(prev: number | null, next: number | null, at: number): void;
  ruleNo(turnId: number, at: number): void;               // the machine really declined it
  marked(turnId: number, by: 'rule' | '3.1', at: number): void;
  dispatched(turnId: number, at: number): void;           // dispatch AND supersede
  answered(turnId: number, at: number): void;             // answer committed (turn.answerDue)
  answerFailed(turnId: number, at: number): void;
  session(e: RouterSessionEvent): void; spot(e: SpotEvent): void; spotVoid(e: SpotVoidEvent): void;
  report31(verdict: ReconcileVerdict, at: number): 'pass' | 'ignore';   // always 'pass' while RULE5_ACTIVE is false
  joinsTurn(turnId: number): number | undefined;          // the previous ANSWERED turn it is joined to
  reset(): void;                                          // meeting end, mode change, back to Version 1
}
export function createSpotter(deps: SpotterDeps): Spotter;
```
Type map: `coding_heavy` = coding, `verbal_technical` = verbal, `behavioral` = behavioral.

## Other additions
- `QuestionDetector.setClient(c: IDetectionClient)` (T4). `IntelligenceManager.setDetectorGroq(on: boolean)`: on = today's client object itself, off = a client that returns null. `IntelligenceManager.askGroqOnce(text): Promise<DetectionResponse|null>` = `SpotterDeps.askGroq`.
- `RouterArbiter.noEasyAnswer(turnId: number): void` (T4).
- `CommitDetection.joinsTurn?: number`, and the same optional key on `CommitDeps.broadcast`'s payload (T7). `DetectionInput.joinsTurn?: number` in main.ts (T6).
- `applyLiveQuestion(prev, question, replace, newId, joinsTurn?)`; `AnswerMessage.joined?: true` (T7).
- `DrillKind` gains `'router-mute'` (T6).

## Who may touch what, and when
| Task | Owns | Needs first |
|---|---|---|
| T1 | `audio/LiveRouterSession.ts`, `audio/routerInstruction.ts` + tests | - |
| T2 | `services/pipelineVersion.ts`, `services/SettingsManager.ts`, `archive/setupInfo.ts`, `ipcHandlers.ts`, `preload.ts`, `src/types/electron.d.ts`, `SettingsPopup.tsx`, `ui/LiveModeToggle.tsx`, **`main.ts` until its commit** | - |
| T3 | `services/interviewerTurn.ts` | - |
| T4 | `services/spotter.ts`, `services/QuestionDetector.ts`, `IntelligenceManager.ts`, `services/routerArbiter.ts` | T1's exported types |
| T7 | `services/turnFeed.ts`, `src/lib/answerMessages.ts`, `NativelyInterface.tsx` | T2's type commit (for tsc only) |
| T6 | **`main.ts` after T2**, `services/faultDrill.ts`, new wiring tests | T1, T2, T3, T4, T7 |
| T10 | `services/interviewerTurn.logReplay.ts`, new replay test, scripts in `v2/replay/` | T3, T4; g1's log for its last part |

**Group A, together:** T2, T3, T4, T7 (T1 is committed). **Group B, together:** T6 and T10. No file is in two tasks of one group.
