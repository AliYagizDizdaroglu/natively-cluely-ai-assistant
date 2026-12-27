/**
 * The bundle-2 seam between main.ts and the pure turn machine / answer queue (SPEC-bundle-2.md R-1, R10-R12, R22-R24, Amendment A).
 * Everything here is testable without main.ts: the env flags and their startup lines, the sealed log line, the rescue call for a
 * stale-mark drop, and the answer-commit closures the queue starts. main.ts keeps only the wiring.
 */
import type { TurnDecision, InterviewerTurn } from './interviewerTurn';
import type { AnswerQueue } from './answerQueue';

type Env = Record<string, string | undefined>;

/** The verbalHedgeEnabled shape: unset, '' or '1' = on; '0' = off; anything else throws (a typo must not fly silently, on or off). */
export function switchOn(name: string, env: Env): boolean {
    const raw = env[name]?.trim();
    if (!raw || raw === '1') return true;
    if (raw === '0') return false;
    throw new Error(`${name}="${raw}" is not "1" (or unset) for on, or "0" for off; a typo must not fly silently on or off`);
}

/** The verbalHedgeTriggerMs shape: unset/'' = the default; '0' = off; a positive whole number of ms; anything else throws. */
function constantMs(name: string, dflt: number, env: Env): number {
    const raw = env[name]?.trim();
    if (!raw) return dflt;
    if (!/^\d+$/.test(raw)) throw new Error(`${name}="${raw}" is not a whole number of milliseconds (0 for off); unset it for the default`);
    return Number(raw);
}

export const TURN_SEAL_ENV = 'NATIVELY_TURN_SEAL';
export const TURN_RESCUE_ENV = 'NATIVELY_TURN_RESCUE';
/** A follow-up opens its own turn and row instead of replacing the answer (follower.ts). '0' = the old replacement. */
export const TURN_FOLLOW_ENV = 'NATIVELY_TURN_FOLLOW';
export const LATE_ECHO_PARAPHRASE_ENV = 'NATIVELY_LATE_ECHO_PARAPHRASE';
export const ANSWER_QUEUE_ENV = 'NATIVELY_ANSWER_QUEUE';
export const ANSWER_CAP_ENV = 'NATIVELY_ANSWER_CAP_MS';
export const ANSWER_STALL_ENV = 'NATIVELY_ANSWER_STALL_MS';
export const ANSWER_START_STALL_ENV = 'NATIVELY_ANSWER_START_STALL_MS';

/** First-token cap per answer (R16): 1 of 238 won-by lines took over 30 s (Q1, 31.3 s); the failure text appears only when NO token arrived. */
export const DEFAULT_ANSWER_CAP_MS = 30_000;
/**
 * Stream-stall bound (QB1): ms without a token, after the first, before the next queued answer may start. Placeholder from
 * SPEC-bundle-2.recheck2.md: the run logs carry no per-token times (see answerQueue.ts).
 */
export const DEFAULT_ANSWER_STALL_MS = 10_000;

/** I1 (review): no-first-token bound per answer, any path: the cap plus 5 s, so the capped Gemini paths always fail on their own first. */
export const DEFAULT_ANSWER_START_STALL_MS = DEFAULT_ANSWER_CAP_MS + 5_000;

export const turnSealEnabled = (env: Env = process.env): boolean => switchOn(TURN_SEAL_ENV, env);
export const turnRescueEnabled = (env: Env = process.env): boolean => switchOn(TURN_RESCUE_ENV, env);
export const turnFollowEnabled = (env: Env = process.env): boolean => switchOn(TURN_FOLLOW_ENV, env);
export const lateEchoParaphraseEnabled = (env: Env = process.env): boolean => switchOn(LATE_ECHO_PARAPHRASE_ENV, env);
export const answerQueueEnabled = (env: Env = process.env): boolean => switchOn(ANSWER_QUEUE_ENV, env);
export const answerCapMs = (env: Env = process.env): number => constantMs(ANSWER_CAP_ENV, DEFAULT_ANSWER_CAP_MS, env);
export const answerStallMs = (env: Env = process.env): number => constantMs(ANSWER_STALL_ENV, DEFAULT_ANSWER_STALL_MS, env);
export const answerStartStallMs = (env: Env = process.env): number => {
    const cap = answerCapMs(env);
    return constantMs(ANSWER_START_STALL_ENV, cap > 0 ? cap + 5_000 : DEFAULT_ANSWER_START_STALL_MS, env);
};

// Startup lines (throw, do not log, on a bad value so main can refuse to start).
export const describeTurnSealAtStartup = (env: Env = process.env): string => `[Main] turn seal: ${turnSealEnabled(env) ? 'on' : 'off'}`;
export const describeTurnFollowAtStartup = (env: Env = process.env): string => `[Main] turn follow: ${turnFollowEnabled(env) ? 'on' : 'off'}`;
export const describeTurnRescueAtStartup = (env: Env = process.env): string => `[Main] turn rescue: ${turnRescueEnabled(env) ? 'on' : 'off'}`;
export const describeLateEchoParaphraseAtStartup = (env: Env = process.env): string => `[Main] late-echo paraphrase: ${lateEchoParaphraseEnabled(env) ? 'on' : 'off'}`;
export const describeAnswerQueueAtStartup = (env: Env = process.env): string => `[Main] answer queue: ${answerQueueEnabled(env) ? 'on' : 'off'}`;
export const describeAnswerCapAtStartup = (env: Env = process.env): string => { const ms = answerCapMs(env); return `[Main] answer cap: ${ms > 0 ? ms : 'off'}`; };
export const describeAnswerStartStallAtStartup = (env: Env = process.env): string => { const ms = answerStartStallMs(env); return `[Main] answer start stall: ${ms > 0 ? ms : 'off'}`; };
export const describeAnswerStallAtStartup = (env: Env = process.env): string => { const ms = answerStallMs(env); return `[Main] answer stall: ${ms > 0 ? ms : 'off'}`; };

/** R6: the log line for a dispatch/supersede that sealed its turn; null otherwise. */
export function sealedLine(d: TurnDecision, turnId: number | null): string | null {
    if ((d.kind === 'dispatch' || d.kind === 'supersede') && d.sealed === true && turnId !== null) return `[Main] turn: sealed turn=${turnId}`;
    return null;
}

/**
 * R11 + D2: a detection main dropped as `stale-mark`, offered to the machine with the rescue flag on: a whisper positive to rescue()
 * (its text), a Live one to the stricter rescueLive() (its anchor and the ear's own words). `late-echo` drops and every other reason never
 * reach this. `revived` logs and asks main for a tick.
 */
export function staleDrop(
    turn: Pick<InterviewerTurn, 'rescue' | 'rescueLive'>,
    d: { source: 'live' | 'whisper'; question: string; anchor?: string; liveText?: string },
    rescueOn: boolean,
    now: number,
    log: (line: string) => void,
): { tick: boolean } {
    if (!rescueOn) return { tick: false };
    const live = d.source === 'live';
    if (live && !d.anchor) return { tick: false };
    const out = live ? turn.rescueLive(now, d.anchor!, d.liveText ?? d.question) : turn.rescue(now, d.question);
    if (out && out.outcome === 'revived') {
        log(`[Main] turn: revived source=${d.source}-stale shared=${out.shared ?? 0} turn=${out.turn}`);
        return { tick: true };
    }
    if (out && out.outcome === 'stored') log(`[Main] turn: stale positive stored turn=${out.turn} finals=${out.finals}`);
    return { tick: false };
}

/** D1: true = a source=live detection is a late report of an answered question (InterviewerTurn.lateReport); logged, and main drops it. */
export function lateReportDrop(
    turn: Pick<InterviewerTurn, 'lateReport'>,
    d: { source: 'live' | 'whisper'; question: string; anchor?: string; verdict: string },
    now: number,
    log: (line: string) => void,
): boolean {
    if (d.source !== 'live') return false;
    const late = turn.lateReport(now);
    if (!late) return false;
    log(`[Main] dispatch: drop source=live anchor=${JSON.stringify((d.anchor ?? d.question).slice(0, 80))} verdict=${d.verdict} reason=late-report voiceMs=${late.voiceMs} sinceAnswerMs=${late.sinceAnswerMs} question=${JSON.stringify(d.question)}`);
    return true;
}

/** The subset of main.ts's DetectionInput the commit closures read. */
export interface CommitDetection { question: string; intent: string; source: string; turnId?: number }

/** main.ts's side effects, injected. The order of the calls in answerStart is today's order in dispatchDetection / the supersede branch. */
export interface CommitDeps {
    broadcast(channel: string, payload: { question: string; intent: string; source: string; replace: boolean }): void;
    turnAnswered(turnId: number, at: number): void;
    noteAnswered(): void;
    routerAnswered(turnId: number | undefined, question: string): void;
    outcomeDispatched(turnId: number, dedupId: number): void;
    answerDetection(d: CommitDetection, opts: { replace?: boolean }): Promise<void>;
    now(): number;
    logError(message: string): void;
}

/**
 * R23: the closure the queue starts. 'fresh' is a new answer bubble (today's answer branch, minus the dedup mark, which stays at submit);
 * 'inPlace' replaces the answer already on screen for the same turn (today's supersede branch, minus the dedup extend, which stays at
 * supersede time). A queued turn's supersede uses 'fresh' (QB3), so it can never rewrite the previous turn's bubble.
 */
export function answerStart(deps: CommitDeps, d: CommitDetection, dedupId: number, mode: 'fresh' | 'inPlace'): () => void {
    return () => {
        if (mode === 'inPlace') {
            if (d.turnId != null) deps.outcomeDispatched(d.turnId, dedupId);
            deps.broadcast('live-question', { question: d.question, intent: d.intent, source: d.source, replace: true });
            void deps.answerDetection(d, { replace: true }).catch((err: any) => deps.logError(`[Main] supersede-answer failed: ${err?.message ?? err}`));
            return;
        }
        deps.broadcast('live-question', { question: d.question, intent: d.intent, source: d.source, replace: false });
        if (d.turnId != null) deps.turnAnswered(d.turnId, deps.now());   // D2: the one place an answer is committed to the screen
        deps.noteAnswered();
        deps.routerAnswered(d.turnId, d.question);
        if (d.turnId != null) deps.outcomeDispatched(d.turnId, dedupId);
        void deps.answerDetection(d, {}).catch((err: any) => deps.logError(`[Main] auto-answer failed: ${err?.message ?? err}`));
    };
}

/** R22 + QI1: a turn-keyed answer enters the queue; an untagged one (non-auto Live modes, which emit no end) or a queue-off run starts at once. */
export function commitAnswer(queue: AnswerQueue | null, turnId: number | null | undefined, start: () => void, onDrop?: () => void, replaces?: number): void {
    if (queue && turnId != null && replaces !== undefined && queue.replaceQueued(replaces, turnId, start, onDrop)) return;   // Version 2 (R4)
    if (queue && turnId != null) queue.submit(turnId, start, onDrop);
    else start();
}

/** The supersede counterpart: queue off or no turn id is today's in-place path. */
export function commitSupersede(queue: AnswerQueue | null, turnId: number | null | undefined, starts: { inPlace: () => void; fresh: () => void }): void {
    if (queue && turnId != null) queue.supersede(turnId, starts);
    else starts.inPlace();
}
