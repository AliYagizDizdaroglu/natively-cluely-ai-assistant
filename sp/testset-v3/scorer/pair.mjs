// One pairing rule for answers and cues (SPEC S1). Reads a run's natively_debug.log and timeline; no model, no network. Messages carry ids and counts only.
export const JOIN_MARGIN_MS = 500;   // credit.mjs rules 1 and 2: the item counts as playing from playedAt + 500 ms
export const LATE_MS = 2500, LATE_OWN_UNDER = 0.3, ASKS_AGAIN = 0.6;   // REVIEW-2 H2, M5
/** "Nearly all" of a late turn's own words: 4 of 5, one misheard word allowed. On the nine recorded flights the late turns under the 30% line have
 *  either all their words in the item (the late tail of a question) or none (a stray answer), and 674 of 743 on-time turns reach 0.8 on their own item. */
export const OWN_WORDS = 0.8;
const DEFAULT_GATE_MS = 1200;        // the app's usual question end -> dispatch time, used when a line carries none
import { coverage, words } from './parts.mjs';
const PLACEHOLDER = /^(\[No answer \u2014 |Could you repeat that\? I want to make sure)/;
export const isPlaceholder = (t) => PLACEHOLDER.test(String(t ?? '').trim());

const json = (s) => { try { return JSON.parse(s); } catch { return null; } };

/** The log as turns. A turn = one `[Router] dispatch turn=N`; a supersede adds a generation to it (the queue allows one engine answer at a time). */
export function parseLog(text) {
    const lines = text.split(/\r?\n/);
    const stamp = (l) => { const t = Date.parse(l.slice(0, 24)); return Number.isNaN(t) ? null : t; };
    const liveText = new Map(), shownOf = new Map(), joins = new Map(), firstMs = new Map(), endedKinds = new Map();
    for (const l of lines) {
        let m;
        if ((m = /\[RouterAnswer\] (\{.*)$/.exec(l))) { const j = json(m[1]); if (j?.kind === 'live') liveText.set(j.turn, j.text); }
        else if ((m = /\[Router\] turn=(\d+) route=\S+ reason=\S+ live_first_ms=(\S+) .*?shown=(live|pipeline|appended)\S* shadow=(\S+)/.exec(l))) { shownOf.set(+m[1], m[3]); firstMs.set(+m[1], { live: m[2] === '-' ? null : +m[2], shadow: m[4] === '-' ? null : +m[4] }); }
        else if ((m = /\[Spot\] turn=(\d+) joins=(\d+)/.exec(l))) joins.set(+m[1], +m[2]);
    }
    const liveTexts = new Set(liveText.values());
    const turns = new Map(), problems = [], queued = new Map();
    let pending = null, supersede = null, open = null, gateMs = DEFAULT_GATE_MS, lastSubmit = null;
    const newGen = (at, kind, asked) => ({ at, kind, asked, cues: null, rule: null, writer: null, askedModelAt: null, image: false, end: null, full: null });
    const waited = new Set();
    const turnAsked = (q, at) => ({ question: q, submitAt: at, gateMs });
    const place = (l, n) => {
        let m;
        const at = stamp(l);
        if ((m = /\[Main\] turn: gate=(\d+)/.exec(l))) { gateMs = +m[1]; return; }
        if ((m = /\[Main\] dispatch: (answer|extend|supersede) /.exec(l))) {
            const k = l.lastIndexOf(' question="');
            const q = k >= 0 ? json(l.slice(k + ' question='.length)) : null;
            if (q === null) problems.push(`line ${n}: ${m[1]} dispatch without a question field`);
            if (m[1] === 'extend') problems.push(`line ${n}: an extend dispatch; this scorer does not handle it`);
            else if (m[1] === 'answer') { pending = turnAsked(q, at); lastSubmit = pending; }
            else supersede = turnAsked(q, at);
            gateMs = DEFAULT_GATE_MS;
            return;
        }
        if ((m = /\[Main\] turn: sealed turn=(\d+)/.exec(l)) && supersede) { superseded(+m[1]); return; }
        if ((m = /\[Main\] answer queue: start turn=(\d+)/.exec(l))) { if (!waited.has(+m[1])) problems.push(`answer queue: turn ${m[1]} started without a wait line`); return; }
        if ((m = /\[Main\] answer queue: wait turn=(\d+)/.exec(l))) { waited.add(+m[1]); if (pending) { queued.set(+m[1], pending); pending = null; } return; }
        if ((m = /\[Main\] answer queue: dropped turn=(\d+)/.exec(l))) { queued.delete(+m[1]); return; }
        if ((m = /\[Router\] dispatch turn=(\d+) at=(\d+) q_at=(\d+|\S+)/.exec(l))) {
            const id = +m[1], wait = queued.get(id), src = wait ?? pending;
            if (turns.has(id)) { problems.push(`turn ${id} dispatched twice`); return; }
            if (!src) problems.push(`turn ${id}: no dispatch line with its question`);
            const qRaw = /^\d+$/.test(m[3]) ? +m[3] : null;
            // A queued turn's dispatch line is written when the queue starts it: its own question time is the submit time less the gate.
            const q = wait ? wait.submitAt - wait.gateMs : (qRaw ?? (src ? src.submitAt - src.gateMs : null));
            const t = { turn: id, at: +m[2], q, qRaw, submitAt: src?.submitAt ?? +m[2], queued: !!wait, gens: [newGen(+m[2], 'first', src?.question ?? null)] };
            turns.set(id, t); queued.delete(id); if (!wait) pending = null;
            open = t;
            return;
        }
        if ((m = /\[IntelligenceEngine\] answer end turn=(\d+) kind=(\w+)/.exec(l))) {
            const t = turns.get(+m[1]); if (!t) { problems.push(`answer end for an unknown turn ${m[1]}`); return; }
            const live = t.gens.filter((g) => !g.end);
            // a superseded (aborted) generation ends after its replacement has started
            const g = m[2] === 'aborted' && live.length > 1 ? live[0] : live.at(-1);
            if (!g) { problems.push(`turn ${t.turn}: an answer end with no open answer`); return; }
            g.end = m[2]; g.endAt = at;
            return;
        }
        if (!open) return;
        const g = open.gens.at(-1);
        if (g.end) return;
        if ((m = /\[Answer\] cue rule: (sent|skipped)/.exec(l))) g.rule = m[1];
        else if ((m = /\[Answer\] cues: (\[.*\])$/.exec(l))) { const c = json(m[1]) ?? []; if (c.length || !g.cues) g.cues = c; }
        else if ((m = /\[Main\] answer source: (\S+)( \((?:hedge|fallback)\))?$/.exec(l))) g.writer = m[1];
        else if (/\[LLMHelper\] verbal hedge: front=/.test(l)) g.askedModelAt ??= at;
        else if (/\[IntelligenceEngine\] Temporal RAG: .*with \d+ image/.test(l)) g.image = true;
        else if ((m = /\[Answer\] full: (".*")$/.exec(l))) { const s = json(m[1]); if (s !== null && !liveTexts.has(s)) g.full = s; }
    };
    function superseded(id) {
        const s = supersede; supersede = null;
        const w = queued.get(id);
        if (w) { w.question = s.question; return; }   // QB3: still queued, so it starts as an ordinary commit with the merged question
        const t = turns.get(id);
        if (!t) { problems.push(`supersede of an unknown turn ${id}`); return; }
        t.gens.push(newGen(s.submitAt, 'supersede', s.question));
        open = t;
    }
    lines.forEach(place);
    if (supersede) problems.push('a supersede with no sealed turn line');
    if (queued.size) problems.push(`queued turns never started: ${[...queued.keys()].join(' ')}`);
    for (const t of turns.values()) {
        t.shown = shownOf.get(t.turn) ?? null;
        t.joins = joins.get(t.turn) ?? null;
        t.first = firstMs.get(t.turn) ?? { live: null, shadow: null };
        if (t.shown === 'appended') problems.push(`turn ${t.turn}: shown=appended is not handled`);
        const done = t.gens.filter((g) => g.end === 'completed');
        // a completed supersede is what the screen holds: the arbiter drops a shown Live answer for it (routerArbiter onSupersede)
        const replacedLive = done.some((g) => g.kind === 'supersede');
        const live = !replacedLive && (t.shown === 'live' || (t.shown === null && liveText.has(t.turn)));
        const last = done.at(-1) ?? null;
        t.completed = live || !!last;
        t.text = live ? (liveText.get(t.turn) ?? null) : (last?.full ?? null);
        t.hidden = live;   // the pipeline's answer and cues of a Live turn are never on screen
        t.writer = live ? '4-live' : (last?.writer ?? null);
        t.cues = (last ?? t.gens.at(-1)).cues;
        t.rule = (last ?? t.gens.at(-1)).rule;
        t.asked = (last ?? t.gens.at(-1)).asked;
        t.askedModelAt = t.gens[0].askedModelAt;
        t.failed = !t.completed && t.gens.some((g) => g.end === 'failed');
        if (t.gens.some((g) => !g.end) && !live) problems.push(`turn ${t.turn}: an answer with no end line`);
        // a completed turn with no [Answer] full line (the app logs none for a blank answer) is an empty answer, not a parse problem
    }
    // a line the app always writes is missing: the log is not the one this scorer knows
    for (const t of turns.values()) {
        if (!t.completed) continue;
        if (t.shown === null) problems.push(`turn ${t.turn}: no [Router] decision line`);
        if (t.hidden && t.text === null) problems.push(`turn ${t.turn}: shown=live with no Live text`);
        if (!t.hidden && t.writer === null) problems.push(`turn ${t.turn}: no answer source line, writer unknown`);
    }
    const piped = [...turns.values()].filter((t) => t.completed && !t.hidden);
    if (piped.length > 1 && piped.every((t) => t.text === null)) problems.push('no [Answer] full line for any answer');
    return { turns: [...turns.values()].sort((a, b) => a.turn - b.turn), problems, endedKinds };
}

/**
 * Turns -> items. Rule: the last item whose clip had started at the turn's q_at (not word overlap).
 * D06/D08 rule (credit.mjs rules 1 and 2): a follow-up with no turn of its own, answered by a supersede or a join that began while it was playing
 * or later, gets that answer — if it was asked at least 60% of it. `roster` is a Map id -> roster item. Each item ends with `answers`: [{turn, text, via}]
 * in screen order.
 * Late turn (REVIEW-2 H2): asked 2.5 s or more after the clip end and covering under 30% of that item. It belongs to the item before when it covers
 * 60% of that one (a second answer: doubled); otherwise it is an extra answer and joins no item.
 * Before that: it stays with the item (the one playing, else the one before) that has no other answer and holds nearly all of the turn's words.
 */
export function pairRun({ log, timeline, roster }) {
    const { turns, problems } = parseLog(log);
    const items = [...timeline.items].sort((a, b) => a.playedAt - b.playedAt).map((t, order) => ({
        id: t.id, order, playedAt: t.playedAt, end: t.playedAt + Math.round((t.clipSecs ?? 0) * 1000), meta: roster.get(t.id), own: [], turns: [],
    }));
    for (const i of items) if (!i.meta) problems.push(`item ${i.id} is not in the roster`);
    const unplaced = [], probe = [], stopAt = (timeline.endedMs ?? items.at(-1).end) + 60_000;
    const at = (ms) => items.filter((i) => i.playedAt <= ms).at(-1) ?? null;
    const real = (i) => i.meta && i.meta.route !== 'IGNORE';
    const extra = [], lateBack = [], lateStayed = [], late = [];
    const give = (i, t) => { t.item = i.id; i.own.push(t); i.turns.push(t); };
    for (const t of turns) {
        if (t.q === null) { unplaced.push({ turn: t.turn, why: 'no question time' }); continue; }
        if (t.q < items[0].playedAt) { probe.push(t.turn); continue; }
        if (t.q > stopAt) { unplaced.push({ turn: t.turn, why: 'asked after the end of play' }); continue; }
        if (t.asked === null) { unplaced.push({ turn: t.turn, why: 'no asked question' }); continue; }
        const i = at(t.q);
        if (t.q - i.end >= LATE_MS && i.meta && coverage(i.meta.q, t.asked) < LATE_OWN_UNDER) late.push([t, i]);
        else give(i, t);
    }
    // late turns come second: "has no other answer" needs every on-time turn placed first
    for (const [t, i] of late) {
        const before = items[i.order - 1];
        const share = (x) => (words(t.asked).size && x?.meta ? coverage(t.asked, x.meta.q) : 0);
        const home = [i, before].find((x) => share(x) >= OWN_WORDS && !x.own.some((o) => o.completed));
        if (home) { give(home, t); lateStayed.push({ turn: t.turn, playing: i.id, item: home.id, share: share(home) }); continue; }
        if (!before?.meta || coverage(before.meta.q, t.asked) < ASKS_AGAIN) { if (t.completed) extra.push({ turn: t.turn, playing: i.id }); continue; }
        lateBack.push({ turn: t.turn, playing: i.id, item: before.id, doubled: t.completed && before.own.some((x) => x.completed) });
        give(before, t);
    }
    for (const i of items) i.own.sort((x, y) => x.turn - y.turn);   // screen order
    const credits = [], replaced = [];
    const answerOf = (i, t, via) => ({ turn: t.turn, text: t.text, asked: t.asked, writer: t.writer, via, at: t.at });
    for (const i of items) i.answers = i.own.filter((t) => t.completed).map((t) => answerOf(i, t, 'own'));
    for (const t of turns) {
        if (!t.item || !t.completed) continue;
        const base = items.find((i) => i.id === t.item);
        for (const g of t.gens) {
            // rule 1 (supersede) and rule 2 (join: one answer to two items asked in one breath, filed under the first)
            const started = g.kind === 'supersede' ? g.at : t.at;
            const c = at(started - JOIN_MARGIN_MS);
            // replaced by an item that cannot take the credit (small talk, or one with its own turn): the earlier answer is gone all the same
            if (g.kind === 'supersede' && g.end === 'completed' && c && c.id !== base.id && c.meta && coverage(c.meta.q, g.asked) >= ASKS_AGAIN && (!real(c) || c.own.length || c.answers.length)) {
                replaced.push({ item: base.id, by: c.id, turn: t.turn });
                if (!real(c)) c.answeredBy = t.turn;
            }
            if (!c || c.id === base.id || !real(c) || c.own.length || c.answers.length || coverage(c.meta.q, g.asked) < ASKS_AGAIN) continue;
            if (g.kind !== 'supersede' && c.order !== base.order + 1) continue;
            c.answers.push(answerOf(c, t, g.kind === 'supersede' ? 'supersede' : 'join'));
            g.creditedTo = c.id;
            credits.push({ item: c.id, from: base.id, turn: t.turn, via: g.kind === 'supersede' ? 'supersede' : 'join' });
            // the earlier item's own words are gone from the screen: its answer was replaced by the later one's
            if (g.kind === 'supersede') replaced.push({ item: base.id, by: c.id, turn: t.turn });
        }
    }
    return { items, turns, unplaced, probe, credits, replaced, extra, lateBack, lateStayed, problems };
}
