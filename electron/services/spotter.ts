/**
 * Version 2: every decision about 4 Live's calls, Groq, the shadow rule on 3.1 and the joined display (design v2 sections 1, 3, 4).
 * No clock and no I/O of its own: everything arrives through SpotterDeps. Its log lines carry ids, times and types only.
 */
import type { SpottedMark } from './interviewerTurn';
import type { ReconcileVerdict } from './questionReconcile';
import type { DetectionResponse } from '../llm/prompts/questionDetection';
import type { RouterSessionEvent, SpotEvent, SpotVoidEvent } from '../audio/LiveRouterSession';

export type SpotIntent = 'verbal' | 'coding' | 'behavioral';
export const RULE5_ACTIVE = false;      // shadow (ruling 25 Dec): turn on by evidence only

export interface SpotterDeps {
    now(): number;
    setTimer(fn: () => void, ms: number): unknown;
    clearTimer(h: unknown): void;
    markSpotted(turnId: number, at: number): SpottedMark;
    /** After every 'marked'. intent null = no type given. main sets the detection and ticks. */
    onMarked(turnId: number, by: '4l' | 'groq', intent: SpotIntent | null): void;
    /** One request, own ~3 s limit. null = none: 429, timeout, error, no key, detection muted. Never rejects. */
    askGroq(text: string): Promise<DetectionResponse | null>;
    noEasyAnswer(turnId: number): void;
    reopen(): void;
    /** Noise: 4 Live heard the end. main sends the Finalize of a voice stop and gives the machine a stop at `at`; it ticks later, not inside. */
    assumeStop(at: number): void;
    /** New words after an assumed stop, the detector still hearing: main gives the machine the voice again. */
    resume(at: number): void;
    log(line: string): void;
}

export interface Spotter {
    /** false: main does not pass this transition to the turn machine (it belongs to an assumed stop). */
    voice(active: boolean, at: number): boolean;
    words(at: number): void;
    final(turnId: number, text: string, at: number): void;
    turnIs(prev: number | null, next: number | null, at: number): void;
    ruleNo(turnId: number, at: number): void;
    /** 'follow': a follower turn needs no mark (the machine's own), so it counts as the first one and as a "yes" against 4 Live's "no". */
    marked(turnId: number, by: 'rule' | '3.1' | 'follow', at: number): void;
    /** A queued follower `turnId` gave its place to `next`: `next` is joined where it was, and it is passed over from now on. */
    takesPlace(turnId: number, next: number): void;
    /** A follower that sends nothing: dispatched, and passed over by joinsTurn. */
    skipped(turnId: number, at: number): void;
    dispatched(turnId: number, at: number): void;
    answered(turnId: number, at: number): void;
    answerFailed(turnId: number, at: number): void;
    session(e: RouterSessionEvent): void;
    spot(e: SpotEvent): void;
    spotVoid(e: SpotVoidEvent): void;
    /** Deepgram sends nothing, so no words will end an assumed stop: the voice comes back once that stop's turn is done. */
    sttMuted(): void;
    report31(verdict: ReconcileVerdict, at: number): 'pass' | 'ignore';
    joinsTurn(turnId: number): number | undefined;
    reset(): void;
}

const BIND_MS = 600;           // lab a1, 25 Dec 2026: earliest 0.712 s, n=11 noisy (clean lines 1.0-1.3 s)
const STALE_STOP_MS = 3000;    // a "no" this long after a stop, with voice since, is not about it: the slowest lab call took 1.82 s
const GROQ_WAIT_MS = 2000;     // same source
const GROQ_MIN_CONFIDENCE = 0.6;   // the detector's own checks (QuestionDetector.ts:324-336)
const GROQ_MIN_WORDS = 3;
const KEEP_CALL_MS = 30_000;   // 3.1's reports can come 20-25 s late (interviewerTurn.ts:254)
const RECENT_MS = 30_000;      // rule 5 looks this far back for a doubtful turn
const DEAF_AFTER_MS = 3000;
const DEAF_TURNS = 2;
const DEAF_MIN_WORDS = 4;
const DEAF_PAUSE_MS = 120_000;
const JOIN_GAP_MS = 5000;      // split questions paused 1.2-3.0 s; 2 of 544 real pauses passed 3 s (design v2 section 3)
const HISTORY_MS = 60_000;
// Assumed stop (smoke v2s item C01, 25 Dec 2026). Google ends a turn after 800 ms of silence, so a call is ~1.0-1.3 s after the end.
// 600, not 1000: the gate (1200) must not end before the Finalize's final. Finalize -> final, 113 in 12 logs of 24-25 Dec 2026:
// p50 195, p90 252, max 365 ms. Not under BIND_MS.
const ASSUMED_BACK_MS = 600;
const FINAL_OWNS_MS = 3000;    // a call this soon after a final, with nothing heard since, is about that final
const ASSUMED_OPEN_MS = 3000;  // a turn that opens this long after such a call is still its turn
const ANSWERED_WORDS_MS = 1000;   // interims this soon after the call, before any final, are old audio (Finalize answered in 0.17 s)

const INTENT: Record<NonNullable<SpotEvent['type']>, SpotIntent> = { coding_heavy: 'coding', verbal_technical: 'verbal', behavioral: 'behavioral' };
const wordCount = (s: string): number => s.trim().split(/\s+/).filter(Boolean).length;

/** One stretch of voice. Its stop is one utterance, and 4 Live's calls are stored on it. */
interface Voice { start: number; stop: number | null; question: boolean; no: Set<string>; resumed?: true }
type Stopped = Voice & { stop: number };

interface Turn {
    id: number;
    from: number;                    // the previous turn's dispatch, or its close: this turn's voice is after it
    at: number;                      // last touched, for dropping old records
    finals: string[];
    wordsAt: number | null;
    wordsFrom: number | null;        // the first words, interim or final
    finalAt: number | null;          // the turn has used up voice as far as this
    declined: boolean;               // the text rule's "no" still describes the text
    declinedAt: number | null;       // the last "no" from the rule or Groq
    dispatchedAt: number | null;
    closedAt: number | null;
    answered: boolean;
    failedAt: number | null;
    first: 'rule' | '4l' | 'groq' | '3.1' | 'follow' | null;
    ruleYes: boolean;
    follower: boolean;
    skipped: boolean;
    disagreed: boolean;
    groqAsked: boolean;
    groqNoFinals: number | null;     // Groq said "no" to this many finals
    live31: number;
    deafJudged: boolean;
    joins: { turn: number | undefined } | null;
}

interface Kept { key: string; stop: number | null; at: number; intent: SpotIntent | null; assumed: boolean }
/** An assumed stop with no new words since. `heard`: what our detector says now; `done`: its turn was dispatched or closed; `mute`: Deepgram will send no words. */
interface Assumed { at: number; turnId: number | null; heard: boolean; stopped: boolean; final: boolean; done: boolean; mute?: true }

export function createSpotter(deps: SpotterDeps): Spotter {
    let voices: Voice[] = [];
    let turns = new Map<number, Turn>();
    let current: number | null = null;
    let boundary = -Infinity;                     // the latest dispatch, or close of an undispatched turn
    let sessions: RouterSessionEvent[] = [];
    let calls = new Map<string, Voice>();         // "no" calls, for spotVoid
    let kept: Kept[] = [];
    let assumed: Assumed | null = null;
    let heardAt = -Infinity;                      // the last words, whatever turn they are for
    let lastFinalAt = -Infinity;
    let newWordsAt: number | null = null;         // the first words since the last dispatch
    let timer: unknown = null;
    let generation = 0;                           // reset() drops Groq answers still on their way
    let groqCount = 0;
    let disagreeCount = 0;
    let lastCallAt = -Infinity;
    let deafStreak = 0;
    let deafPause = DEAF_PAUSE_MS;
    let deafPausedUntil = -Infinity;

    const log = (line: string): void => deps.log(`[Spot] ${line}`);
    /** Nothing here may throw into main. The error's name only: a message could quote text. */
    const safely = <T>(fn: () => T, fallback: T): T => {
        try { return fn(); } catch (e: any) { log(`error ${e?.name ?? 'unknown'}`); return fallback; }
    };

    const record = (id: number, at: number): Turn => {
        let t = turns.get(id);
        if (!t) {
            t = { id, from: boundary, at, finals: [], wordsAt: null, wordsFrom: null, finalAt: null, declined: false, declinedAt: null, dispatchedAt: null, closedAt: null, answered: false, failedAt: null, first: null, ruleYes: false, follower: false, skipped: false, disagreed: false, groqAsked: false, groqNoFinals: null, live31: 0, deafJudged: false, joins: null };
            turns.set(id, t);
        }
        t.at = at;
        return t;
    };
    const currentTurn = (): Turn | null => (current === null ? null : turns.get(current) ?? null);

    // ---------------------------------------------------------------- voice

    const speaking = (): boolean => voices.at(-1)?.stop === null;
    const end = (t: Turn): number => t.dispatchedAt ?? t.closedAt ?? Infinity;
    const own = (t: Turn): Voice[] => voices.filter((v) => (v.stop === null || v.stop > t.from) && v.start < end(t));
    const firstVoice = (t: Turn): number | null => { const v = own(t)[0]; return v ? Math.max(v.start, t.from) : null; };
    const lastStopOf = (t: Turn): Stopped | null => {
        for (let i = voices.length - 1; i >= 0; i--) {
            const v = voices[i];
            if (v.stop !== null && v.stop > t.from && v.stop <= end(t)) return v as Stopped;
        }
        return null;
    };
    const voiceSince = (at: number): boolean => voices.some((v) => v.stop === null || v.stop > at);
    /** 4 Live's "no" to turn `t`'s utterance `v`: not withdrawn, no "question" beside it, and the turn did not go on. */
    const validNo = (t: Turn, v: Voice | null): boolean =>
        v !== null && v.no.size > 0 && !v.question && !voices.some((w) => w !== v && w.start >= v.stop! && w.start < end(t));

    /** One session heard the turn from its first voice to its last stop. */
    const heardWhole = (t: Turn): boolean => {
        const first = firstVoice(t), stop = lastStopOf(t)?.stop;
        if (first === null || stop === undefined) return false;
        const before = sessions.filter((e) => e.at <= first).at(-1);
        return !!before && before.why !== 'closed' && !sessions.some((e) => e.at > first && e.at <= stop);
    };

    // ---------------------------------------------------------------- marks

    const disagree = (t: Turn): void => {
        if (!(t.ruleYes || t.follower) || t.disagreed || !validNo(t, lastStopOf(t))) return;
        t.disagreed = true;
        if (t.ruleYes) log(`disagree turn=${t.id} rule=yes 4l=no n=${++disagreeCount}`);   // a follower's "no" is not the rule's
        deps.noEasyAnswer(t.id);
    };

    /** The machine's answer to marking `t`; on 'marked' main is told, after our own state is complete. */
    const mark = (t: Turn, by: '4l' | 'groq', intent: SpotIntent | null, onResult?: (r: SpottedMark) => void): void => {
        const result = deps.markSpotted(t.id, deps.now());
        if (result === 'marked') t.first ??= by;
        onResult?.(result);
        if (result === 'marked') deps.onMarked(t.id, by, intent);
    };

    const callLine = (kind: SpotEvent['kind'], key: string, turn: number | null, after: number | null, used: 'yes' | 'no' | 'kept', why: string): void =>
        log(`call=${kind} id=${key} turn=${turn ?? '-'} afterStopMs=${after ?? '-'} used=${used} why=${why}`);

    /** A question while our detector says "speaking" and it has no stop that 4 Live can have heard. */
    const assumable = (at: number): boolean => {
        const now = voices.at(-1);
        if (!now || now.stop !== null) return false;
        const stop = voices.at(-2)?.stop ?? null;
        return now.resumed === true || stop === null || at - stop > STALE_STOP_MS;   // a younger stop is the one 4 Live heard
    };

    /** The stretch already stopped: its own stop says nothing new, and noise does not hold the turn before its dispatch. */
    const over = (a: Assumed, at: number): boolean => a.done || (a.turnId === null && at - a.at > ASSUMED_OPEN_MS);

    /** The assumed stop is finished with: the voice is on again if the detector still hears. */
    const resume = (at: number): void => {
        const heard = assumed!.heard;
        assumed = null;
        if (heard) { voices.push({ start: at, stop: null, question: false, no: new Set(), resumed: true }); deps.resume(at); }
    };

    const assumeStop = (key: string, at: number): void => {
        const stop = at - ASSUMED_BACK_MS;
        voices.at(-1)!.stop = stop;
        assumed = { at, turnId: current, heard: true, stopped: false, final: false, done: currentTurn()?.dispatchedAt != null };
        log(`assumed-stop turn=${current ?? '-'} id=${key}`);
        deps.assumeStop(stop);
    };

    /** `v`: the latest stop at least BIND_MS before the call, if there is one. `cut`: it is the stop just assumed. */
    const question = (key: string, v: Stopped | null, at: number, intent: SpotIntent | null, cut: boolean): void => {
        const t = currentTurn();
        const open = t && t.dispatchedAt === null ? t : null;
        const mine = open ? lastStopOf(open) : null;
        // No stop of this turn, or only one from before its words: the detector is stuck on "speaking" (ruling 25 Dec).
        const noStop = !cut && open !== null && (mine === null || (open.wordsFrom !== null && mine.stop < open.wordsFrom));
        const after = v && !noStop && !cut ? at - v.stop : null;
        const keep = (why: string): void => { kept.push({ key, stop: v?.stop ?? null, at, intent, assumed: cut }); callLine('question', key, null, after, 'kept', why); };
        const give = (to: Turn, why: string | null): void => mark(to, '4l', intent, (r) => {
            if (r === 'gone') keep('no-turn');
            else callLine('question', key, to.id, after, r === 'dispatched' ? 'no' : 'yes', r === 'dispatched' ? 'answered' : why ?? r);
        });
        if (open && noStop) {
            if (open.finals.length === 0) { keep('no-stop'); return; }
            if (mine) mine.question = true;
            give(open, 'no-stop');
            return;
        }
        if (!v) {
            if (open) callLine('question', key, null, null, 'no', 'no-stop');   // the turn's own stop is under BIND_MS old
            else keep('no-stop');
            return;
        }
        v.question = true;
        // The user spoke, the turn closed, noise opened the next one: no words are pending, so the call is the closed turn's.
        if (cut && heardAt <= lastFinalAt && at - lastFinalAt < FINAL_OWNS_MS && !open?.finals.length) { callLine('question', key, null, after, 'no', 'answered'); return; }
        if (open && (cut || v.stop > open.from)) { give(open, cut ? 'assumed-stop' : null); return; }
        const covering = [...turns.values()].find((x) => x.dispatchedAt !== null && x.from < v.stop && v.stop <= x.dispatchedAt);
        if (covering && !voiceSince(covering.dispatchedAt!)) callLine('question', key, covering.id, after, 'no', 'answered');
        // Noise hides where the voice began: with no words since the last dispatch, or words under 1 s old, a late call is about it.
        else if (cut && (newWordsAt === null || at - newWordsAt < ANSWERED_WORDS_MS)) callLine('question', key, null, after, 'no', 'answered');
        else keep(covering || t ? 'follow-up' : 'no-turn');
    };

    /** Rule 3: a kept call goes to the turn whose own last stop it could belong to, by time only. */
    const placeKept = (): void => {
        for (const k of [...kept]) {
            const t = currentTurn();
            if (!t || t.dispatchedAt !== null) return;
            const stop = lastStopOf(t)?.stop;
            if (stop === undefined || stop > k.at - BIND_MS || !kept.includes(k)) continue;
            mark(t, '4l', k.intent, (r) => {
                if (r !== 'marked' && r !== 'already') return;
                kept = kept.filter((x) => x !== k);
                callLine('question', k.key, t.id, k.at - stop, 'yes', 'kept-placed');
                if (!k.assumed) return;
                if (assumed) assumed.turnId = t.id;
                deps.assumeStop(k.stop!);   // the turn opened after the call: it has not had the stop yet
            });
        }
    };

    // ---------------------------------------------------------------- Groq

    /** When the current turn's one Groq request is due, or null. */
    const groqDue = (): { t: Turn; at: number; why: 'no-call' | 'not-whole' } | null => {
        const t = currentTurn();
        if (!t || t.groqAsked || t.first !== null || t.dispatchedAt !== null || t.finals.length === 0) return null;
        // Noise holds the detector at "speaking": the machine never asks the text rule then, so the words clock it.
        // A voice that came back after those words gets the same 2 s to bring its own: the turn has only one request.
        if (speaking()) return { t, at: Math.max(t.wordsAt!, voices.at(-1)!.start) + GROQ_WAIT_MS, why: 'no-call' };
        if (!t.declined) return null;
        const v = lastStopOf(t);
        if (!v) return { t, at: t.wordsAt! + GROQ_WAIT_MS, why: 'no-call' };
        if (!heardWhole(t)) return { t, at: deps.now(), why: 'not-whole' };
        return v.question || v.no.size > 0 ? null : { t, at: v.stop + GROQ_WAIT_MS, why: 'no-call' };
    };

    const ask = (t: Turn, why: string): void => {
        t.groqAsked = true;
        const n = ++groqCount, asked = deps.now(), gen = generation, seen = t.finals.length;
        const answer = (r: DetectionResponse | null): void => safely(() => {
            if (gen !== generation) return;
            const yes = !!r && r.detected && r.confidence >= GROQ_MIN_CONFIDENCE && wordCount(r.question) >= GROQ_MIN_WORDS;
            log(`groq asked turn=${t.id} why=${why} result=${r === null ? 'none' : yes ? 'question' : 'no'} ms=${deps.now() - asked} n=${n}`);
            if (yes) mark(t, 'groq', r!.intent);
            else if (r) { t.groqNoFinals = seen; t.declinedAt = deps.now(); }
        }, undefined);
        deps.askGroq(t.finals.join(' ')).then(answer, () => answer(null));
    };

    // ---------------------------------------------------------------- deaf session

    const sessionUp = (): boolean => sessions.length > 0 && sessions.at(-1)!.why !== 'closed';

    /** When turn `t` can be judged: 3 s after its last stop, once, and not while it is still being spoken. */
    const deafDue = (t: Turn): number | null => {
        if (t.deafJudged || wordCount(t.finals.join(' ')) < DEAF_MIN_WORDS) return null;
        if (speaking() && t.id === current && t.dispatchedAt === null) return null;
        const v = lastStopOf(t);
        return v ? v.stop + DEAF_AFTER_MS : null;
    };

    const judgeDeaf = (t: Turn): void => {
        t.deafJudged = true;
        const first = firstVoice(t);
        if (!sessionUp() || first === null || lastCallAt >= first) return;
        if (++deafStreak < DEAF_TURNS || deps.now() < deafPausedUntil) return;
        deafStreak = 0;
        deafPausedUntil = deps.now() + deafPause;
        deafPause *= 2;
        deps.reopen();
    };

    // ---------------------------------------------------------------- the one timer

    const prune = (): void => {
        const cutoff = deps.now() - HISTORY_MS;
        const answered = [...turns.values()].filter((t) => t.answered).reduce<Turn | null>((a, b) => (a && a.id > b.id ? a : b), null);
        const joinFrom = (answered && lastStopOf(answered)?.stop) ?? Infinity;   // joinsTurn still needs these
        for (const t of turns.values()) {
            if (t.at < cutoff && t.id !== current && t !== answered && t.id < (answered?.id ?? Infinity)) turns.delete(t.id);
        }
        voices = voices.filter((v) => v.stop === null || v.stop >= cutoff || v.stop >= joinFrom);
        for (const [key, v] of calls) if (!voices.includes(v)) calls.delete(key);
        while (sessions.length > 1 && sessions[1].at < cutoff) sessions.shift();
    };

    /** Does everything that is due, then arms the timer for the next. Safe to re-enter: state changes before each call out. */
    const pump = (): void => {
        const now = deps.now();
        // Words already waiting in a new turn: the voice would hold them, so it comes back after that turn's dispatch.
        if (assumed?.mute && over(assumed, now) && currentTurn()?.dispatchedAt !== null) resume(now);
        const life = (k: Kept): number => (k.assumed ? ASSUMED_OPEN_MS : KEEP_CALL_MS);
        for (const k of kept.filter((x) => now - x.at >= life(x))) callLine('question', k.key, null, k.stop === null ? null : k.at - k.stop, 'no', 'expired');
        kept = kept.filter((x) => now - x.at < life(x));
        const due = groqDue();
        if (due && due.at <= now) ask(due.t, due.why);
        for (const t of [...turns.values()]) {
            const at = deafDue(t);
            if (at !== null && at <= now) judgeDeaf(t);
        }
        prune();

        if (timer !== null) { deps.clearTimer(timer); timer = null; }
        const next = [...kept.map((k) => k.at + life(k)), groqDue()?.at, ...[...turns.values()].map(deafDue)]
            .filter((at): at is number => typeof at === 'number' && at > deps.now());
        if (next.length) timer = deps.setTimer(() => { timer = null; safely(pump, undefined); }, Math.min(...next) - deps.now());
    };

    /** Every input: change the state, then pump. */
    const input = (fn: () => void): void => safely(() => { fn(); pump(); }, undefined);

    const dispatch = (t: Turn, at: number): void => {
        if (t.dispatchedAt === null) log(`turn=${t.id} first=${t.first ?? '-'} live31=${t.live31}`);
        t.dispatchedAt = at;
        t.at = at;
        if (assumed?.turnId === t.id) assumed.done = true;
        boundary = Math.max(boundary, at);
        newWordsAt = null;
        kept = kept.filter((k) => (k.stop ?? k.at) > at);
    };

    /** Why rule 5 does not apply to a 3.1 report about turn `t`, or null when it would. */
    const keep31 = (t: Turn, verdict: ReconcileVerdict, at: number): string | null => {
        if (verdict !== 'replaced' && verdict !== 'unverifiable') return 'supported';
        if (t.dispatchedAt !== null || !(t.declined || t.groqNoFinals === t.finals.length)) return 'not-declined';
        if (!heardWhole(t)) return 'not-whole';
        if (!validNo(t, lastStopOf(t))) return 'no-valid-no';
        const recent = [...turns.values()].filter((x) => x !== t);
        if (recent.some((x) => x.declinedAt !== null && at - x.declinedAt <= RECENT_MS && x.first === null && !validNo(x, lastStopOf(x)))) return 'other-declined';
        if ([...turns.values()].some((x) => x.failedAt !== null && at - x.failedAt <= RECENT_MS)) return 'answer-failed';
        if (kept.some((k) => at - k.at < KEEP_CALL_MS)) return 'call-unplaced';
        return null;
    };

    return {
        voice: (active, at) => safely(() => {
            let pass = true;
            input(() => {
                if (assumed) {
                    assumed.heard = active;
                    if (active && over(assumed, at)) assumed = null;
                    else { if (!active) assumed.stopped = true; pass = false; return; }
                }
                if (active) { if (!speaking()) voices.push({ start: at, stop: null, question: false, no: new Set() }); return; }
                if (speaking()) voices.at(-1)!.stop = at;
                else voices.push({ start: at, stop: at, question: false, no: new Set() });   // its start was not seen; the stop is real
                placeKept();
            });
            return pass;
        }, true),

        words: (at) => input(() => {
            // Real words after an assumed stop: a new utterance, with the voice on again if the detector still hears.
            if (assumed && (assumed.final || at - assumed.at >= ANSWERED_WORDS_MS)) resume(at);
            heardAt = at; newWordsAt ??= at;
            const t = currentTurn();
            if (t) { t.wordsAt = at; t.wordsFrom ??= at; t.at = at; }
        }),

        final: (turnId, text, at) => input(() => {
            const t = record(turnId, at);
            t.finals.push(text);
            heardAt = at; lastFinalAt = at; newWordsAt ??= at;
            t.wordsAt = at;
            t.wordsFrom ??= at;
            t.finalAt = at;
            t.declined = false;       // grown: the machine asks the rule again
            if (assumed) assumed.final = true;   // the Finalize's answer: words from here on are new
            placeKept();
        }),

        turnIs: (prev, next, at) => input(() => {
            const p = prev === null || prev === next ? undefined : turns.get(prev);
            if (p) {
                if (p.dispatchedAt === null) p.closedAt = at;
                if (assumed?.turnId === p.id) assumed.done = true;
                // Not the close: the user talking can close a turn before the next one's final has arrived.
                boundary = Math.max(boundary, p.finalAt ?? -Infinity);
            }
            current = next;
            if (assumed && assumed.turnId === null && next !== null && at - assumed.at <= ASSUMED_OPEN_MS) assumed.turnId = next;
            if (next !== null) record(next, at);
            placeKept();
        }),

        ruleNo: (turnId, at) => input(() => {
            const t = turns.get(turnId);
            if (t) { t.declined = true; t.declinedAt = at; }
        }),

        marked: (turnId, by, _at) => input(() => {
            const t = turns.get(turnId);
            if (!t) return;
            t.first ??= by;
            if (by === 'rule') t.ruleYes = true;
            if (by === 'follow') t.follower = true;
            if (by !== '3.1') disagree(t);
        }),

        dispatched: (turnId, at) => input(() => { const t = turns.get(turnId); if (t) dispatch(t, at); }),

        takesPlace: (turnId, next) => input(() => {
            const t = turns.get(turnId), n = turns.get(next);
            if (!t || !n) return;
            t.skipped = true;
            n.joins = t.joins;
        }),

        skipped: (turnId, at) => input(() => {
            const t = turns.get(turnId);
            if (!t) return;
            t.skipped = true;
            dispatch(t, at);
        }),

        answered: (turnId, _at) => input(() => { const t = turns.get(turnId); if (t) t.answered = true; }),

        answerFailed: (turnId, at) => input(() => { const t = turns.get(turnId); if (t) { t.answered = false; t.failedAt = at; } }),

        session: (e) => input(() => { sessions.push(e); }),

        spot: (e) => input(() => {
            const key = `${e.gen}:${e.id}`;
            lastCallAt = Math.max(lastCallAt, e.at);
            deafStreak = 0; deafPause = DEAF_PAUSE_MS; deafPausedUntil = -Infinity;
            const cut = e.kind === 'question' && assumable(e.at);
            if (cut) assumeStop(key, e.at);
            const v = [...voices].reverse().find((x): x is Stopped => x.stop !== null && x.stop <= e.at - BIND_MS);
            if (e.kind === 'question') { question(key, v ?? null, e.at, e.type ? INTENT[e.type] : null, cut); return; }
            const open = currentTurn();
            const stale = v && e.at - v.stop > STALE_STOP_MS && voiceSince(v.stop) && !(open && open.dispatchedAt === null && v.stop > open.from);
            if (!v || stale) { callLine('no', key, null, null, 'no', 'no-stop'); return; }
            v.no.add(key);
            calls.set(key, v);
            const t = [...turns.values()].reverse().find((x) => v.stop > x.from && v.stop <= end(x));
            callLine('no', key, t?.id ?? null, e.at - v.stop, 'yes', 'stored');
            if (t) disagree(t);
        }),

        spotVoid: (e) => input(() => {
            const key = `${e.gen}:${e.id}`;
            calls.get(key)?.no.delete(key);
            calls.delete(key);
        }),

        sttMuted: () => input(() => { if (assumed) assumed.mute = true; }),

        report31: (verdict, at) => safely<'pass' | 'ignore'>(() => {
            const t = currentTurn() ?? [...turns.values()].at(-1) ?? null;
            if (t) t.live31++;
            const why = t ? keep31(t, verdict, at) : 'no-turn';
            const ignore = why === null;
            log(`report31 ${ignore ? (RULE5_ACTIVE ? 'ignored' : 'would-ignore') : 'passed'} turn=${t?.id ?? '-'} why=${why ?? 'valid-no'}`);
            return ignore && RULE5_ACTIVE ? 'ignore' : 'pass';
        }, 'pass'),

        joinsTurn: (turnId) => safely(() => {
            const t = turns.get(turnId);
            if (!t) return undefined;
            if (t.joins) return t.joins.turn;
            const prev = [...turns.values()].filter((x) => x.id < turnId && !x.skipped && (x.finals.length > 0 || x.answered)).reduce<Turn | null>((a, b) => (a && a.id > b.id ? a : b), null);
            const from = prev?.answered ? lastStopOf(prev)?.stop : undefined;
            const to = lastStopOf(t)?.stop;
            let gap: number | null = null;
            if (from !== undefined && to !== undefined) {
                let last = from;
                gap = 0;
                for (const v of voices) {
                    if (v.stop === null || v.start <= from || v.stop > to) continue;
                    gap = Math.max(gap, v.start - last);
                    last = v.stop;
                }
            }
            t.joins = { turn: gap !== null && gap < JOIN_GAP_MS ? prev!.id : undefined };
            log(`turn=${turnId} joins=${t.joins.turn ?? '-'} gapMs=${gap ?? '-'}`);
            return t.joins.turn;
        }, undefined),

        reset: () => safely(() => {
            if (timer !== null) { deps.clearTimer(timer); timer = null; }
            generation++;
            voices = []; turns = new Map(); current = null; boundary = -Infinity; sessions = []; calls = new Map(); kept = []; assumed = null; heardAt = -Infinity; lastFinalAt = -Infinity; newWordsAt = null;
            groqCount = 0; disagreeCount = 0; lastCallAt = -Infinity;
            deafStreak = 0; deafPause = DEAF_PAUSE_MS; deafPausedUntil = -Infinity;
        }, undefined),
    };
}
