/**
 * Bundle-2 B0: the whole-run replay of a recorded natively_debug.log through the turn machine, the answer queue's delivery model,
 * and the VAD stand-ins (test support, no I/O). SPEC-bundle-2.md section 6 / 6.1.
 *
 * What the log cannot say: the energy VAD was never logged. Three stand-ins (a verdict holds only under every one):
 *   logged  on at speech-started vad=true; off at speech-started vad=false, utterance-end vad=false, the gate-derived offs and a synthetic stop
 *           `gateMs` before each recorded classify.
 *   flap    real voice from the roster timeline (on at playedAt, off at playedAt + clip); in every span from an out-of-clip speech-started to the
 *           next utterance-end (or + 3 s) the voice toggles on 1000 ms / off 500 ms.
 *   stuck   as flap until the first out-of-clip speech-started, then on until the run's end.
 * Detections are re-filtered as main's dispatchDetection does (fragment, small talk, late-final chip, the deduper's stale-mark with the
 * whisper rescue). A classify the recorded run never made is answered by an oracle (nearest recorded verdict in the roster item's window,
 * else the roster label), counted per use.
 */
import { createInterviewerTurn, DEFAULT_TURN_CONSTANTS, completeQuestion, type TurnDecision, type DetectedOutcome } from './interviewerTurn';
import { ChipDeduper } from './ChipDeduper';
import { isFragment } from './questionShape';
import { isSmallTalk } from './smallTalk';
import { isLateFinalChip } from './turnDispatch';
import { staleDrop } from './turnFeed';
import type { LogEvents, RawDetection } from './interviewerTurn.logReplay';

export interface RosterItem { id: string; playedAt: number; clipSecs: number; q?: string }
export type VadStandIn = 'logged' | 'flap' | 'stuck';
export type Engine = 'today' | 'queue';
export interface ReplayOpts {
    revive: boolean; seal: boolean; rescue: boolean; vadStandIn: VadStandIn;
    /** An explicit voice track (the stretched-pause synthetic): replaces the stand-in. */
    voice?: VoiceSample[];
    /** The late-echo paraphrase rule (default on, as the app). */
    paraphraseEcho?: boolean;
}

/** A final is mapped to the roster item whose play window [playedAt, playedAt + clip + TAIL] holds it (the b2-glue2 rule). */
export const ITEM_TAIL_MS = 4000;
export function itemAt(items: RosterItem[], at: number): string | null {
    for (const it of items) if (at >= it.playedAt && at <= it.playedAt + it.clipSecs * 1000 + ITEM_TAIL_MS) return it.id;
    return null;
}

// ---- VAD stand-ins (pure) ---------------------------------------------------------------------------------------------------------

export interface VoiceSample { at: number; on: boolean }
export const FLAP_ON_MS = 1000, FLAP_OFF_MS = 500, NOISE_SPAN_FALLBACK_MS = 3000;

/** `flap` on one span: on at start, off 1000 ms later, on 500 ms after that, ... the last on-interval is cut at the span's end (an off at `end`). */
export function flapSpan(start: number, end: number): VoiceSample[] {
    const out: VoiceSample[] = [];
    for (let t = start; t < end; t += FLAP_ON_MS + FLAP_OFF_MS) {
        out.push({ at: t, on: true });
        out.push({ at: Math.min(t + FLAP_ON_MS, end), on: false });
    }
    return out;
}

/** The roster's real voice: on at playedAt, off when the clip ends. */
export function realVoice(items: RosterItem[]): VoiceSample[] {
    return items.flatMap((it) => [{ at: it.playedAt, on: true }, { at: it.playedAt + it.clipSecs * 1000 - CLIP_TAIL_SILENCE_MS, on: false }]);
}

/** Each clip ends in ~0.47 s of silence: the gate-derived VAD stops of the three clean runs sit at clip end minus 455 / 467 / 480 ms (median over 46-47 items each). */
export const CLIP_TAIL_SILENCE_MS = 470;
/** Speech-started inside a clip's play window (+ the 4 s tail S-QUIET also uses) is the clip's own voice, not machine sound. */
const inClip = (items: RosterItem[], at: number): boolean => items.some((it) => at >= it.playedAt && at <= it.playedAt + it.clipSecs * 1000 + ITEM_TAIL_MS);

/** Out-of-clip spans: each Deepgram speech-started outside every clip, to the next utterance-end (or + 3 s); overlapping spans merge. */
export function noiseSpans(ev: LogEvents, items: RosterItem[]): { start: number; end: number }[] {
    // Before the first roster clip the run plays its probe clips (not roster items): that speech is not machine sound (S-QUIET counts from the first clip).
    const roster0 = Math.min(...items.map((i) => i.playedAt));
    const starts = (ev.speechStarts ?? []).filter((s) => s.at >= roster0 && !inClip(items, s.at)).map((s) => s.at).sort((a, b) => a - b);
    const ends = (ev.utteranceEnds ?? []).map((u) => u.at).sort((a, b) => a - b);
    const spans: { start: number; end: number }[] = [];
    for (const s of starts) {
        const e = ends.find((x) => x > s);
        const end = e !== undefined && e - s <= 60_000 ? e : s + NOISE_SPAN_FALLBACK_MS;
        const last = spans[spans.length - 1];
        if (last && s <= last.end) last.end = Math.max(last.end, end); else spans.push({ start: s, end });
    }
    return spans;
}

export function voiceSamples(stand: VadStandIn, ev: LogEvents, items: RosterItem[], gateMs: number): VoiceSample[] {
    if (stand === 'logged') {
        const out: VoiceSample[] = [];
        for (const s of ev.speechStarts ?? []) { if (s.vad === 'true') out.push({ at: s.at, on: true }); else if (s.vad === 'false') out.push({ at: s.at, on: false }); }
        for (const u of ev.utteranceEnds ?? []) if (u.vad === 'false') out.push({ at: u.at, on: false });
        for (const g of ev.gateOffs ?? []) out.push({ at: g, on: false });
        for (const k of ev.classifies) out.push({ at: k.at - gateMs, on: false });
        return out;
    }
    // The probe clips before the roster have no timeline entry: their voice is the logged samples (so every stand-in sees them alike).
    const roster0 = Math.min(...items.map((i) => i.playedAt));
    const probes = voiceSamples('logged', ev, items, gateMs).filter((v) => v.at < roster0);
    const real = [...probes, ...realVoice(items)];
    if (stand === 'flap') return [...real, ...noiseSpans(ev, items).flatMap((s) => flapSpan(s.start, s.end))];
    const first = noiseSpans(ev, items)[0]?.start;
    if (first === undefined) return real;
    return [...real.filter((v) => v.at < first), { at: first, on: true }];
}

// ---- classify oracle (pure) -------------------------------------------------------------------------------------------------------

export interface OracleResult { verdict: 'question' | 'not-a-question'; basis: 'recorded-near' | 'label' | 'gap'; item: string | null; latencyMs: number }
export const DEFAULT_CLASSIFY_LATENCY_MS = 700;
/**
 * A classify the recorded run never made. The recorded detector verdict nearest in time within the same roster item's window; failing
 * that the roster label (an `ST*` id is a statement, every other roster item a question); outside every item (machine noise) a statement.
 */
export function classifyOracle(ev: LogEvents, items: RosterItem[], at: number): OracleResult {
    const id = itemAt(items, at);
    if (id === null) return { verdict: 'not-a-question', basis: 'gap', item: null, latencyMs: DEFAULT_CLASSIFY_LATENCY_MS };
    const near = ev.classifies
        .filter((k) => k.verdict !== null && k.returnAt !== null && itemAt(items, k.at) === id)
        .sort((a, b) => Math.abs(a.at - at) - Math.abs(b.at - at))[0];
    if (near) return { verdict: near.verdict!, basis: 'recorded-near', item: id, latencyMs: near.returnAt! - near.at };
    return { verdict: /^ST/.test(id) ? 'not-a-question' : 'question', basis: 'label', item: id, latencyMs: DEFAULT_CLASSIFY_LATENCY_MS };
}

// ---- the replay -------------------------------------------------------------------------------------------------------------------

export interface ReplayDecision {
    at: number; kind: 'dispatch' | 'supersede'; turnId: number; text: string; replaces?: string; sealed: boolean; fromLive: boolean;
    /** the transcript finals the turn held when it decided (their times), for the item mapping */
    finalAts: number[]; liveAts: number[]; items: string[];
}
export interface RunResult {
    decisions: ReplayDecision[];
    outcomes: { at: number; o: DetectedOutcome }[];
    closes: { at: number; reason: string }[];
    oracle: { uses: number; items: string[]; gapUses: number; basisCounts: Record<string, number> };
    drops: Record<string, number>;
    rescued: number;
    /** when each whisper-stale rescue fired (the log line `revived source=whisper-stale`) */
    rescues: number[];
}

type Static =
    | { at: number; order: 0; type: 'voice'; on: boolean }
    | { at: number; order: 1; type: 'speechStart' }
    | { at: number; order: 2; type: 'final'; text: string }
    | { at: number; order: 3; type: 'raw'; raw: RawDetection };

export function replayRun(ev: LogEvents, items: RosterItem[], opts: ReplayOpts): RunResult {
    const c = DEFAULT_TURN_CONSTANTS;
    const turn = createInterviewerTurn(c, undefined, { revive: opts.revive, seal: opts.seal, rescue: opts.rescue });
    const statics: Static[] = [];
    for (const v of opts.voice ?? voiceSamples(opts.vadStandIn, ev, items, c.gateMs)) statics.push({ at: v.at, order: 0, type: 'voice', on: v.on });
    for (const s of ev.speechStarts ?? []) statics.push({ at: s.at, order: 1, type: 'speechStart' });
    for (const f of ev.finals) statics.push({ at: f.at, order: 2, type: 'final', text: f.text });
    for (const r of ev.raws ?? []) statics.push({ at: r.at, order: 3, type: 'raw', raw: r });
    statics.sort((a, b) => a.at - b.at || a.order - b.order);

    const decisions: ReplayDecision[] = [];
    const outcomes: RunResult['outcomes'] = [];
    const closes: RunResult['closes'] = [];
    const drops: Record<string, number> = {};
    const bump = (k: string) => { drops[k] = (drops[k] ?? 0) + 1; };
    const oracle: RunResult['oracle'] = { uses: 0, items: [], gapUses: 0, basisCounts: {} };
    const finalAtsByTurn = new Map<number, number[]>();
    const liveAtsByTurn = new Map<number, number[]>();
    const dedupIdByTurn = new Map<number, number>();
    const absorbed: { text: string; at: number }[] = [];
    let rescued = 0;
    const rescues: number[] = [];
    const usedClassify = new Set<number>();
    let clock = statics[0]?.at ?? 0;
    const dedup = new ChipDeduper({ now: () => clock, paraphraseEcho: opts.paraphraseEcho });
    const pending: { at: number; verdict: 'question' | 'not-a-question'; turn: number; finals: number; live: number }[] = [];
    const push = (m: Map<number, number[]>, at: number) => { const id = turn.snapshot().id; if (id !== null) m.set(id, [...(m.get(id) ?? []), at]); };

    const settle = () => {
        for (let g = 0; g < 8; g++) {
            const d: TurnDecision = turn.tick(clock);
            if (d.kind === 'idle' || d.kind === 'hold') break;
            if (d.kind === 'classify') {
                // The recorded classify this one stands for: same finals count, nearest in time, within 300 ms or inside the same roster item
                // (a stand-in's quiet never lands exactly on the real VAD's), each recorded classify used once.
                const here = itemAt(items, clock);
                let best = -1;
                ev.classifies.forEach((k, i) => {
                    if (usedClassify.has(i) || k.finals !== d.finals) return;
                    const gap = Math.abs(k.at - clock);
                    if (!(gap <= 300 || (here !== null && itemAt(items, k.at) === here && gap <= ITEM_TAIL_MS))) return;
                    if (best < 0 || gap < Math.abs(ev.classifies[best].at - clock)) best = i;
                });
                const rec = best >= 0 ? ev.classifies[best] : undefined;
                if (rec) usedClassify.add(best);
                if (rec) { if (rec.verdict && rec.returnAt !== null) pending.push({ at: clock + Math.max(0, rec.returnAt - rec.at), verdict: rec.verdict, turn: d.turn, finals: d.finals, live: d.live }); }
                else {
                    const o = classifyOracle(ev, items, clock);
                    oracle.uses++; oracle.basisCounts[o.basis] = (oracle.basisCounts[o.basis] ?? 0) + 1;
                    if (o.item === null) oracle.gapUses++; else if (!oracle.items.includes(o.item)) oracle.items.push(o.item);
                    pending.push({ at: clock + o.latencyMs, verdict: o.verdict, turn: d.turn, finals: d.finals, live: d.live });
                }
                pending.sort((a, b) => a.at - b.at);
                continue;
            }
            if (d.kind === 'close') { closes.push({ at: clock, reason: d.reason }); continue; }
            const id = turn.snapshot().id!;
            const base = { at: clock, turnId: id, text: d.text, sealed: d.sealed === true, finalAts: [...(finalAtsByTurn.get(id) ?? [])], liveAts: [...(liveAtsByTurn.get(id) ?? [])] };
            const itemsOf = (fa: number[], la: number[]) => [...new Set([...fa, ...(fa.length ? [] : la)].map((t) => itemAt(items, t)).filter((x): x is string => x !== null))];
            if (d.kind === 'dispatch') {
                const r = dedup.admit({ question: d.text, source: d.fromLive ? 'live' : 'whisper' });
                if (r.admitted) {
                    dedup.markAnswered(r.id); dedupIdByTurn.set(id, r.id);
                    decisions.push({ ...base, kind: 'dispatch', fromLive: d.fromLive, items: itemsOf(base.finalAts, base.liveAts) });
                } else bump('dispatch-duplicate');
                continue;
            }
            // supersede: main extends the dedup entry (R21: a turn whose head never reached the answer branch is admitted like a fresh dispatch)
            const did = dedupIdByTurn.get(id);
            if (did !== undefined) { dedup.extend(did, d.text); decisions.push({ ...base, kind: 'supersede', replaces: d.replaces, fromLive: false, items: itemsOf(base.finalAts, base.liveAts) }); }
            else {
                const r = dedup.admit({ question: d.text, source: 'whisper' });
                if (r.admitted) { dedup.markAnswered(r.id); dedupIdByTurn.set(id, r.id); decisions.push({ ...base, kind: 'dispatch', fromLive: false, items: itemsOf(base.finalAts, base.liveAts) }); } else bump('dispatch-duplicate');
            }
        }
    };
    const runTimers = (until: number) => {
        for (let guard = 0; guard < 800; guard++) {
            const t = turn.nextTimerAt(clock);
            const p = pending[0]?.at;
            const next = p !== undefined && (t === null || p <= t) ? p : t;
            if (next === null || next === undefined || next > until) return;
            clock = Math.max(clock, next);
            if (p !== undefined && next === p) {
                const v = pending.shift()!;
                const o = turn.detected('whisper', clock, v.verdict, v.turn, v.finals, v.live);
                if (o) outcomes.push({ at: clock, o });
            }
            settle();
        }
    };

    /** main.ts dispatchDetection's auto branch, for one raw detection */
    const onRaw = (r: RawDetection) => {
        if (r.source === 'live' && isFragment(r.text)) { bump('fragment'); return; }
        if (isSmallTalk(r.text)) { bump('smalltalk'); return; }
        if (r.source === 'whisper' && isLateFinalChip(r.text, absorbed, clock)) { bump('late-final'); return; }
        const dup = dedup.answeredDuplicate({ question: r.text, source: r.source, anchor: r.anchor });
        if (dup) {
            bump(dup.reason);
            if (dup.reason === 'stale-mark' && staleDrop(turn, { source: r.source, question: r.text }, opts.rescue, clock, () => {}).tick) {
                rescued++; rescues.push(clock);
                outcomes.push({ at: clock, o: { outcome: 'revived', score: 0, finals: 0, turn: turn.snapshot().id ?? 0 } });
            }
            return;
        }
        if (r.source === 'live') { turn.liveClaim(r.text, clock); push(liveAtsByTurn, clock); }
        const o = turn.detected(r.source, clock, undefined, undefined, undefined, undefined, r.text);
        if (o) outcomes.push({ at: clock, o });
    };

    for (const e of statics) {
        runTimers(e.at);
        clock = Math.max(clock, e.at);
        if (e.type === 'voice') turn.speech(e.on, e.at);
        else if (e.type === 'speechStart') turn.voiceHeard(e.at);
        else if (e.type === 'final') {
            if (turn.final(e.text, e.at) === 'absorbed') absorbed.push({ text: e.text, at: e.at }); else push(finalAtsByTurn, e.at);
        } else onRaw(e.raw);
        settle();
    }
    runTimers(clock + 60_000);
    return { decisions, outcomes, closes, oracle, drops, rescued, rescues };
}

// ---- delivery model ---------------------------------------------------------------------------------------------------------------

export interface ItemTiming { delayMs: number; durMs: number }
export interface Delivered { turnId: number; items: string[]; text: string; startAt: number; endAt: number; requestAt: number; aborted: boolean; waitMs: number }

/**
 * `today`: an answer starts at its dispatch and is aborted when a later turn's dispatch starts before it showed (shownAt = start + the recorded
 * first-visible delay of the same item, else the run median). A same-turn supersede replaces the turn's answer.
 */
export function deliverToday(decisions: ReplayDecision[], timing: (items: string[]) => ItemTiming): Delivered[] {
    const answers = new Map<number, Delivered & { shownAt: number }>();
    const order: number[] = [];
    for (const d of [...decisions].sort((a, b) => a.at - b.at)) {
        for (const a of answers.values()) if (a.turnId !== d.turnId && !a.aborted && a.shownAt > d.at) a.aborted = true;
        const t = timing(d.items);
        if (!answers.has(d.turnId)) order.push(d.turnId);
        answers.set(d.turnId, { turnId: d.turnId, items: d.items, text: d.text, startAt: d.at, requestAt: d.at, endAt: d.at + t.durMs, shownAt: d.at + t.delayMs, aborted: false, waitMs: 0 });
    }
    return order.map((id) => answers.get(id)!);
}

/**
 * `queue`: answer i starts at max(its request, the previous answer's end) and ends after the recorded duration of its item. Nothing is aborted
 * across turns. A supersede of the in-flight (or finished) turn restarts it at the supersede; of a queued turn merges into the entry.
 */
export function deliverQueue(decisions: ReplayDecision[], timing: (items: string[]) => ItemTiming): Delivered[] {
    type E = { turnId: number; items: string[]; text: string; requestAt: number; dur: number };
    const entries: E[] = [];
    const schedule = (): { start: number; end: number }[] => {
        const out: { start: number; end: number }[] = [];
        let prevEnd = -Infinity;
        for (const e of entries) { const start = Math.max(e.requestAt, prevEnd); out.push({ start, end: start + e.dur }); prevEnd = start + e.dur; }
        return out;
    };
    for (const d of [...decisions].sort((a, b) => a.at - b.at)) {
        const t = timing(d.items);
        const idx = entries.findIndex((e) => e.turnId === d.turnId);
        if (idx < 0) { entries.push({ turnId: d.turnId, items: d.items, text: d.text, requestAt: d.at, dur: t.durMs }); continue; }
        const s = schedule()[idx];
        const e = entries[idx];
        e.items = d.items; e.text = d.text; e.dur = t.durMs;
        if (s.start <= d.at) e.requestAt = d.at;   // in flight or finished: restart now; still queued: merged, keeps its request time and place
    }
    const sched = schedule();
    return entries.map((e, i) => ({ turnId: e.turnId, items: e.items, text: e.text, startAt: sched[i].start, endAt: sched[i].end, requestAt: e.requestAt, aborted: false, waitMs: sched[i].start - e.requestAt }));
}

/** Per-item recorded first-visible delay and answer duration, from the run's own recorded completed dispatches; the run median stands in for an item without one. */
export function itemTimings(ev: LogEvents, items: RosterItem[]): (ids: string[]) => ItemTiming {
    const byItem = new Map<string, ItemTiming>();
    const delays: number[] = [], durs: number[] = [];
    const fin = ev.finals;
    for (const r of ev.recorded ?? []) {
        if (r.kind !== 'dispatch' || r.endAt === null || r.endKind !== 'completed') continue;
        const lastFinal = [...fin].filter((f) => f.at <= r.at).slice(-1)[0];
        const id = lastFinal ? itemAt(items, lastFinal.at) : null;
        const delayMs = (r.firstVisibleAt ?? r.endAt) - r.at, durMs = r.endAt - r.at;
        delays.push(delayMs); durs.push(durMs);
        if (id) byItem.set(id, { delayMs, durMs });
    }
    const med = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : 0; };
    const dflt: ItemTiming = { delayMs: med(delays), durMs: med(durs) };
    return (ids) => byItem.get(ids[ids.length - 1] ?? '') ?? dflt;
}

/** The recorded dispatches/supersedes mapped to roster items by time: the turn's last N finals (N from its `turn: gate=` line), as b2-glue2 does. */
export function recordedDecisionItems(ev: LogEvents, items: RosterItem[]): { kind: 'dispatch' | 'supersede'; at: number; items: string[]; replaces?: string }[] {
    return (ev.recorded ?? []).map((r) => {
        const last = ev.finals.filter((f) => f.at <= r.at).slice(-Math.max(1, r.finals));
        const ids = [...new Set(last.map((f) => itemAt(items, f.at)).filter((x): x is string => x !== null))];
        return { kind: r.kind, at: r.at, items: ids, ...(r.replaces !== undefined ? { replaces: r.replaces } : {}) };
    });
}

/** How many of the recorded supersedes (and multi-item decisions) the replay reproduces: a replay decision of the same kind covering the same item set. */
export function reproduced(recorded: ReturnType<typeof recordedDecisionItems>, replay: ReplayDecision[]): { supersedes: number; recordedSupersedes: number; multi: number; recordedMulti: number } {
    const key = (ids: string[]) => [...ids].sort().join('+');
    const rSup = new Set(replay.filter((d) => d.kind === 'supersede').map((d) => key(d.items)));
    const rMulti = new Set(replay.filter((d) => d.items.length > 1).map((d) => key(d.items)));
    const recSup = recorded.filter((d) => d.kind === 'supersede');
    const recMulti = recorded.filter((d) => d.items.length > 1);
    return {
        supersedes: recSup.filter((d) => rSup.has(key(d.items))).length, recordedSupersedes: recSup.length,
        multi: recMulti.filter((d) => rMulti.has(key(d.items))).length, recordedMulti: recMulti.length,
    };
}

// ---- the table --------------------------------------------------------------------------------------------------------------------

export interface ArmStats {
    dispatches: number; supersedes: number; delivered: number; multiItem: number; completeMerges: number; completeGlue: number;
    noAnswer: string[]; doubles: string[]; waits: number[]; oracleUses: number; oracleItems: number; rescued: number; sealedCount: number;
}
export function armStats(res: RunResult, delivered: Delivered[], items: RosterItem[]): ArmStats {
    const live = delivered.filter((a) => !a.aborted);
    const cover = new Map<string, number>();
    for (const a of live) for (const id of a.items) cover.set(id, (cover.get(id) ?? 0) + 1);
    const scriptOf = (id: string) => items.find((i) => i.id === id)?.q ?? '';
    const multi = live.filter((a) => a.items.length > 1);
    const completeGlue = multi.filter((a) => completeQuestion(scriptOf(a.items[0]))).length;   // the earlier item's script is a complete question
    return {
        dispatches: res.decisions.filter((d) => d.kind === 'dispatch').length,
        supersedes: res.decisions.filter((d) => d.kind === 'supersede').length,
        delivered: live.length,
        multiItem: multi.length,
        completeMerges: res.decisions.filter((d) => d.kind === 'supersede' && d.replaces !== undefined && completeQuestion(d.replaces)).length,
        completeGlue,
        noAnswer: items.map((i) => i.id).filter((id) => !cover.has(id)),
        doubles: [...cover.entries()].filter(([, n]) => n > 1).map(([id]) => id),
        waits: delivered.filter((a) => a.waitMs > 0).map((a) => a.waitMs),
        oracleUses: res.oracle.uses, oracleItems: res.oracle.items.length, rescued: res.rescued,
        sealedCount: res.decisions.filter((d) => d.sealed).length,
    };
}

// ---- the stretched-pause synthetic (SPEC 6.1) --------------------------------------------------------------------------------------

/** The TTS voices sentence pauses at ~1.0 s (turn constants: "sentence pauses max 1.02 s synthetic") and a final trails its voice stop by 0.7 s (median 708 ms). */
export const NATURAL_SENTENCE_PAUSE_MS = 1000, FINAL_TRAIL_MS = 700;
const SENTENCE_END = /[.?!]["'”’)\]]*$/;

export interface Stretched { ev: LogEvents; items: RosterItem[]; voice: VoiceSample[]; parts: [string, string] }
/**
 * One multi-part roster item rebuilt from its recorded finals with the inner sentence pause set to `pauseMs` and the VAD off in it.
 * Part 1 = the finals up to and including the first that ends a sentence; everything from the natural start of part 2 on is shifted by
 * pauseMs - 1000. Null when the item's finals hold no second part.
 */
export function stretchItem(ev: LogEvents, items: RosterItem[], itemId: string, pauseMs: number): Stretched | null {
    const item = items.find((i) => i.id === itemId);
    if (!item) return null;
    const finals = ev.finals.filter((f) => itemAt(items, f.at) === itemId);
    // Part 1 ends at the first final that ends a sentence (not the last); when the STT left none (RH06: "...probe," lost its question mark) the last final is part 2.
    let k = finals.findIndex((f, i) => i < finals.length - 1 && SENTENCE_END.test(f.text.trim()));
    if (k < 0 && finals.length >= 2) k = finals.length - 2;
    if (k < 0) return null;
    const voiceOff1 = finals[k].at - FINAL_TRAIL_MS;
    // Part 2's events (its finals and the marks / classifies they trigger) follow its voice, which resumes pauseMs after part 1 stopped instead of the natural 1000 ms.
    // Part 1's own mark (a detector positive ~0.8 s after its final) is not part 2's and does not move.
    const part2From = finals[k + 1].at;
    const shift = pauseMs - NATURAL_SENTENCE_PAUSE_MS;
    const mv = (at: number) => (at >= part2From ? at + shift : at);
    const lo = item.playedAt - 1000, hi = finals[finals.length - 1].at + 20_000;
    const inW = (at: number) => at >= lo && at <= hi;
    const out: LogEvents = {
        finals: finals.map((f) => ({ at: mv(f.at), text: f.text })),
        marks: [], voice: [],
        classifies: ev.classifies.filter((c) => inW(c.at)).map((c) => ({ ...c, at: mv(c.at), returnAt: c.returnAt === null ? null : mv(c.returnAt) })),
        raws: (ev.raws ?? []).filter((r) => inW(r.at)).map((r) => ({ ...r, at: mv(r.at) })),
        speechStarts: [], utteranceEnds: [], gateOffs: [], recorded: [],
    };
    const lastFinal = out.finals[out.finals.length - 1].at;
    const voice: VoiceSample[] = [
        { at: item.playedAt, on: true }, { at: voiceOff1, on: false },
        { at: voiceOff1 + pauseMs, on: true }, { at: lastFinal - FINAL_TRAIL_MS, on: false },
    ];
    const span = { id: itemId, playedAt: item.playedAt, clipSecs: (lastFinal - item.playedAt) / 1000, ...(item.q !== undefined ? { q: item.q } : {}) };
    return { ev: out, items: [span], voice, parts: [finals.slice(0, k + 1).map((f) => f.text).join(' '), finals.slice(k + 1).map((f) => f.text).join(' ')] };
}

/** The words of an item's script that a delivered answer's text carries (the >= 0.8 coverage rule). */
export function scriptCoverage(script: string, answerText: string): number {
    const w = (s: string) => s.toLowerCase().match(/[a-z0-9']+/g) ?? [];
    const want = w(script); const have = new Set(w(answerText));
    return want.length ? want.filter((x) => have.has(x)).length / want.length : 0;
}
