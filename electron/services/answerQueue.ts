/**
 * The answer queue (bundle-2 R22-R24 + Amendment A). Pure: no clock, no timers of its own, no I/O.
 *
 * At most ONE hands-free answer streams at a time. A sealed question dispatched while another turn's answer is in flight (or queued)
 * waits, and starts the moment that answer ends; it never aborts it. main.ts feeds it `suggested_answer_token` and
 * `suggested_answer_end`, and the answer-commit closures (the `live-question` broadcast, turn.answered, ... — see turnFeed.answerStart).
 *
 * Release rules, each with its recorded reason:
 * - QB2: a turn is in flight until every generation started for it has ended. Each start (the first, and every in-place supersede)
 *   adds one outstanding; every `suggested_answer_end` for the turn removes one; the queue releases at zero WHATEVER the end kind
 *   (an old generation can end completed or failed before its replacement starts; "aborted" is not a reliable marker).
 * - QB1: once an answer has emitted a token, `stallMs` without another releases the queue (the stalled stream is aborted by the next
 *   generation's own start; its late end is ignored). stallMs is a placeholder: the run logs carry no per-token times, so no inter-token
 *   gap could be derived (the answer-duration p90 is 9.9 s, the slowest answer 36.6 s, SPEC-bundle-2 section 1.5).
 * - QI3: a typed/manual question holds the queue (it aborts the hands-free answer and takes over, R24): no queued turn starts until the
 *   typed answer ends. The hold expires after typedHoldMaxMs (60 s: above the slowest answer seen, 36.6 s) so a hung typed answer cannot
 *   hold the queue forever.
 */
export type AnswerEnd = 'completed' | 'aborted' | 'failed';

export interface AnswerQueueDeps {
    now(): number;
    setTimer(fn: () => void, ms: number): unknown;
    clearTimer(handle: unknown): void;
    log(line: string): void;
    /** QB1: ms without a token, after the first, that releases the queue. 0 = no stall bound. */
    stallMs: number;
    /** QI3: a typed hold expires after this long. Absent/0 = never. */
    typedHoldMaxMs?: number;
}

export interface AnswerQueue {
    /** A turn's answer: starts now when idle, else waits. `onDrop` runs if clear() drops it before it starts (main un-marks the question). */
    submit(turnId: number, start: () => void, onDrop?: () => void): void;
    /**
     * A superseded turn. In flight: `inPlace` runs now (the engine aborts the old generation; the turn needs one more end before it releases).
     * Queued: its start becomes `fresh` (QB3: an ordinary commit with replace:false, never a rewrite of the previous turn's bubble).
     * Unknown (its answer already ended): `inPlace` is submitted.
     */
    supersede(turnId: number, starts: { inPlace: () => void; fresh: () => void }): 'running' | 'merged' | 'submitted';
    /** A `suggested_answer_token` for the turn. */
    token(turnId: number): void;
    /** A `suggested_answer_end` for the turn. */
    ended(turnId: number, kind: AnswerEnd): void;
    /** A typed/manual answer is starting: hold the queue until the returned release runs (idempotent). */
    holdTyped(): () => void;
    /** Drop every queued entry (their onDrop runs) and forget the in-flight turn. Returns the dropped turn ids. */
    clear(reason: string): number[];
    snapshot(): { inFlight: number | null; queued: number[]; typedHolds: number };
}

interface Entry { turnId: number; start: () => void; onDrop?: () => void; queuedAt: number }
interface InFlight { turnId: number; outstanding: number; stallTimer: unknown | null; lastTokenAt: number | null }

export function createAnswerQueue(deps: AnswerQueueDeps): AnswerQueue {
    let inFlight: InFlight | null = null;
    let queue: Entry[] = [];
    let typedHolds = 0;
    const typedTimers = new Map<number, unknown>();
    let nextHoldId = 1;

    const disarmStall = (f: InFlight): void => {
        if (f.stallTimer !== null) { deps.clearTimer(f.stallTimer); f.stallTimer = null; }
    };

    const begin = (e: Entry, waited: boolean): void => {
        const f: InFlight = { turnId: e.turnId, outstanding: 1, stallTimer: null, lastTokenAt: null };
        inFlight = f;
        if (waited) deps.log(`[Main] answer queue: start turn=${e.turnId} waitedMs=${deps.now() - e.queuedAt}`);
        try {
            e.start();
        } catch (err) {
            deps.log(`[Main] answer queue: start failed turn=${e.turnId}: ${(err as Error)?.message ?? String(err)}`);
            if (inFlight === f) { disarmStall(f); inFlight = null; next(); }
        }
    };

    const next = (): void => {
        if (inFlight || typedHolds > 0) return;
        const e = queue.shift();
        if (e) begin(e, true);
    };

    const release = (): void => {
        if (inFlight) disarmStall(inFlight);
        inFlight = null;
        next();
    };

    return {
        submit(turnId, start, onDrop) {
            const e: Entry = { turnId, start, onDrop, queuedAt: deps.now() };
            if (!inFlight && typedHolds === 0 && queue.length === 0) { begin(e, false); return; }
            queue.push(e);
            deps.log(`[Main] answer queue: wait turn=${turnId} behind=${inFlight ? inFlight.turnId : 'typed'}`);
        },

        supersede(turnId, starts) {
            if (inFlight && inFlight.turnId === turnId) {
                inFlight.outstanding++;
                starts.inPlace();
                return 'running';
            }
            const queued = queue.find((e) => e.turnId === turnId);
            if (queued) {
                queued.start = starts.fresh;
                deps.log(`[Main] answer queue: merged turn=${turnId}`);
                return 'merged';
            }
            this.submit(turnId, starts.inPlace);
            return 'submitted';
        },

        token(turnId) {
            const f = inFlight;
            if (!f || f.turnId !== turnId || deps.stallMs <= 0) return;
            f.lastTokenAt = deps.now();
            disarmStall(f);
            f.stallTimer = deps.setTimer(() => {
                if (inFlight !== f) return;
                f.stallTimer = null;
                deps.log(`[Main] answer queue: release reason=stall turn=${f.turnId} idleMs=${deps.now() - (f.lastTokenAt ?? deps.now())}`);
                release();
            }, deps.stallMs);
        },

        ended(turnId, _kind) {
            const f = inFlight;
            if (!f || f.turnId !== turnId) return;   // Q6: not in flight (queued, stall-released, cleared or unknown): nothing changes
            f.outstanding--;
            if (f.outstanding > 0) return;
            release();
        },

        holdTyped() {
            const id = nextHoldId++;
            typedHolds++;
            deps.log('[Main] answer queue: typed hold');
            const max = deps.typedHoldMaxMs ?? 0;
            const finish = (why: 'release' | 'expired'): void => {
                if (!typedTimers.has(id)) return;
                const h = typedTimers.get(id);
                typedTimers.delete(id);
                if (h !== null && h !== undefined) deps.clearTimer(h);
                typedHolds--;
                deps.log(why === 'release' ? '[Main] answer queue: typed release' : `[Main] answer queue: typed hold expired after ${max}ms`);
                next();
            };
            typedTimers.set(id, max > 0 ? deps.setTimer(() => finish('expired'), max) : null);
            return () => finish('release');
        },

        clear(reason) {
            const dropped = queue;
            queue = [];
            if (inFlight) disarmStall(inFlight);
            inFlight = null;
            for (const e of dropped) {
                deps.log(`[Main] answer queue: dropped turn=${e.turnId} reason=${reason}`);
                try { e.onDrop?.(); } catch { /* the drop is best-effort bookkeeping */ }
            }
            return dropped.map((e) => e.turnId);
        },

        snapshot() {
            return { inFlight: inFlight ? inFlight.turnId : null, queued: queue.map((e) => e.turnId), typedHolds };
        },
    };
}
