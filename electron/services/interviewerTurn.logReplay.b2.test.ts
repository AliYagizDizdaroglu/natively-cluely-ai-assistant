import { describe, it, expect } from 'vitest';
import { parseRunLog } from './interviewerTurn.logReplay';
import {
    flapSpan, voiceSamples, noiseSpans, classifyOracle, deliverToday, deliverQueue, replayRun, stretchItem,
    type RosterItem, type ReplayDecision, type ItemTiming, CLIP_TAIL_SILENCE_MS,
} from './interviewerTurn.bundle2Replay';

/**
 * bundle-2 B0 known-answer tests (SPEC-bundle-2.md K1-K6, rule 8): the replay harness answers a case whose answer is known before any
 * recorded run is trusted with it.
 */
const base = Date.parse('2026-11-11T10:00:00.000Z');
const iso = (ms: number) => new Date(base + ms).toISOString();
const line = (ms: number, text: string) => `${iso(ms)} [LOG] ${text}`;
const rel = (ev: { at: number }[]) => ev.map((e) => e.at - base);

describe('K1 parseRunLog reads a 30-line synthetic log into exactly the pinned events', () => {
    const lines = [
        line(0, '[Main] turn: vad sampleRate=48000 source=capture'),
        line(1000, '[Main] turn: deepgram speech-started vad=true'),
        line(1500, '[Main] turn: deepgram speech-started vad=false'),
        line(1600, '[Main] turn: deepgram speech-started vad=n/a'),
        line(2000, '[DeepgramStreaming] Transcript event — isFinal=true, text="What is a pod?"'),
        line(2001, '[Main] segment-final speaker=interviewer'),
        line(2100, '[DeepgramStreaming] Transcript event — isFinal=true, text="Thanks for that."'),
        line(2101, '[Main] segment-final speaker=user'),
        line(2200, '[Main] dispatch: mark source=whisper anchor="What is a pod?" verdict=match question="What is a pod?"'),
        line(2300, '[Main] dispatch: mark source=live anchor="What is a pod" verdict=paraphrase question="What is a \\"pod\\"?"'),
        line(2400, '[Main] turn: deepgram utterance-end vad=false'),
        line(2450, '[Main] turn: deepgram utterance-end vad=true'),
        line(2500, '[Main] turn: classify finals=1 question="Okay so"'),
        line(2501, '[QD-timing] detect issued'),
        line(3200, '[QD-timing] detect returned +699ms result=detected=false'),
        line(3300, '[Main] turn: gate=1250 finals=1 live=0 finished=true'),
        line(3301, '[Main] dispatch: answer source=whisper anchor="What is a pod?" verdict=match question="What is a pod?"'),
        line(3302, '[Router] dispatch turn=4 at=1 q_at=1 q_src=vad router=up ear=3.1'),
        line(5000, '[LLMHelper] verbal hedge: won by gemini-3.5-flash-lite at 1700ms; other=aborted'),
        line(6000, '[IntelligenceEngine] answer end turn=4 kind=completed'),
        line(6100, '[Main] dispatch: drop source=live anchor="x" verdict=fragment question="Why?"'),
        line(6200, '[Main] dispatch: drop source=whisper anchor="y" verdict=match reason=smalltalk question="How are you doing today?"'),
        line(6300, '[Main] dispatch: drop source=whisper anchor="z" verdict=late-final question="and then"'),
        line(6400, '[Main] dispatch: drop source=whisper anchor="What is a pod?" verdict=match reason=stale-mark question="What is a pod?"'),
        line(6500, '[Main] dispatch: drop source=live anchor="w" verdict=match reason=late-echo age=62000 question="What is a pod in k8s?"'),
        line(6600, '[Main] dispatch: drop source=live anchor="q" verdict=unverifiable duplicateOf=live answered=false question="skip me"'),
        line(7000, '[Main] turn: gate=8005 finals=2 live=1 finished=true'),
        line(7001, '[Main] dispatch: supersede source=live anchor="a" verdict=match replaces="What is a pod?" question="What is a pod? And a node?"'),
        line(7500, '[Main] turn: close reason=continuation-expired'),
        line(8000, 'not a timestamped line'),
    ];
    const ev = parseRunLog(lines.join('\n'));

    it('(a) speech-started and utterance-end samples keep the energy VAD state', () => {
        expect(ev.speechStarts!.map((s) => [s.at - base, s.vad])).toEqual([[1000, 'true'], [1500, 'false'], [1600, 'na']]);
        expect(ev.utteranceEnds!.map((s) => [s.at - base, s.vad])).toEqual([[2400, 'false'], [2450, 'true']]);
        expect(ev.voice.map((v) => [v.at - base, v.on])).toEqual([[1000, true], [2400, false]]);   // the old fields are unchanged
    });
    it('(b) a gate line yields the VAD-off instant behind it', () => {
        expect(rel(ev.gateOffs!.map((at) => ({ at })))).toEqual([3300 - 1250, 7000 - 8005]);
    });
    it('(c) the raw detection stream: every mark and every auto-branch drop, with its reason; non-auto duplicate drops are not detections', () => {
        expect(ev.raws!.map((r) => [r.at - base, r.kind, r.source, r.reason ?? null, r.text])).toEqual([
            [2200, 'mark', 'whisper', null, 'What is a pod?'],
            [2300, 'mark', 'live', null, 'What is a "pod"?'],
            [6100, 'drop', 'live', 'fragment', 'Why?'],
            [6200, 'drop', 'whisper', 'smalltalk', 'How are you doing today?'],
            [6300, 'drop', 'whisper', 'late-final', 'and then'],
            [6400, 'drop', 'whisper', 'stale-mark', 'What is a pod?'],
            [6500, 'drop', 'live', 'late-echo', 'What is a pod in k8s?'],
        ]);
        expect(ev.raws![0].anchor).toBe('What is a pod?');
    });
    it('(d) the recorded dispatches carry the first-visible proxy and the answer end', () => {
        expect(ev.recorded!.map((r) => [r.kind, r.at - base, r.finals, r.turnId, r.firstVisibleAt === null ? null : r.firstVisibleAt - base, r.endAt === null ? null : r.endAt - base, r.endKind, r.replaces ?? null])).toEqual([
            ['dispatch', 3301, 1, 4, 5000, 6000, 'completed', null],
            ['supersede', 7001, 2, 4, null, null, null, 'What is a pod?'],
        ]);
    });
    it('the old fields are unchanged: one interviewer final, one classify with its recorded verdict', () => {
        expect(ev.finals).toEqual([{ at: base + 2000, text: 'What is a pod?' }]);
        expect(ev.classifies).toEqual([{ at: base + 2500, finals: 1, verdict: 'not-a-question', returnAt: base + 3200 }]);
    });
});

describe('K2 the gate-derived VAD-off equals the dispatch time minus N', () => {
    it('a gate=1207 line at t gives an off at t - 1207, and the logged stand-in plays it as a voice-off', () => {
        const ev = parseRunLog([line(10_000, '[Main] turn: gate=1207 finals=1 live=0 finished=true')].join('\n'));
        expect(ev.gateOffs).toEqual([base + 10_000 - 1207]);
        const v = voiceSamples('logged', ev, [{ id: 'X', playedAt: base, clipSecs: 1 }], 1200);
        expect(v).toContainEqual({ at: base + 10_000 - 1207, on: false });
    });
});

describe('K3 flap', () => {
    it('a 10 s span starting at t yields on at t, t+1500, ... and off at t+1000, t+2500, ... (pinned list; the last on is cut at the span end)', () => {
        const t = 100_000;
        const s = flapSpan(t, t + 10_000);
        expect(s.filter((x) => x.on).map((x) => x.at - t)).toEqual([0, 1500, 3000, 4500, 6000, 7500, 9000]);
        expect(s.filter((x) => !x.on).map((x) => x.at - t)).toEqual([1000, 2500, 4000, 5500, 7000, 8500, 10_000]);
    });
    it('the flap stand-in toggles only inside out-of-clip spans, and the real voice follows the roster', () => {
        const items: RosterItem[] = [{ id: 'A', playedAt: base + 10_000, clipSecs: 3 }, { id: 'B', playedAt: base + 60_000, clipSecs: 3 }];
        const ev = parseRunLog([
            line(10_500, '[Main] turn: deepgram speech-started vad=true'),            // inside A: the clip's own voice
            line(30_000, '[Main] turn: deepgram speech-started vad=true'),            // machine sound
            line(32_500, '[Main] turn: deepgram utterance-end vad=true'),
        ].join('\n'));
        expect(noiseSpans(ev, items)).toEqual([{ start: base + 30_000, end: base + 32_500 }]);
        const v = voiceSamples('flap', ev, items, 1200);
        expect(v.filter((x) => x.at >= base + 30_000 && x.at <= base + 32_500).sort((a, b) => a.at - b.at).map((x) => [x.at - base - 30_000, x.on])).toEqual([[0, true], [1000, false], [1500, true], [2500, false]]);
        expect(v).toContainEqual({ at: base + 10_000, on: true });
        expect(v).toContainEqual({ at: base + 13_000 - CLIP_TAIL_SILENCE_MS, on: false });
    });
});

describe('K4 stuck', () => {
    it('turns on at the first out-of-clip speech-started and never off; before it, the real voice', () => {
        const items: RosterItem[] = [{ id: 'A', playedAt: base + 10_000, clipSecs: 3 }, { id: 'B', playedAt: base + 60_000, clipSecs: 3 }];
        const ev = parseRunLog([
            line(30_000, '[Main] turn: deepgram speech-started vad=true'),
            line(61_000, '[Main] turn: deepgram speech-started vad=true'),
        ].join('\n'));
        const v = voiceSamples('stuck', ev, items, 1200).sort((a, b) => a.at - b.at);
        expect(v[v.length - 1]).toEqual({ at: base + 30_000, on: true });
        expect(v.filter((x) => x.at > base + 30_000)).toEqual([]);      // B's real voice and every off after it are gone
        expect(v.filter((x) => x.at < base + 30_000)).toEqual([{ at: base + 10_000, on: true }, { at: base + 13_000 - CLIP_TAIL_SILENCE_MS, on: false }]);
    });
});

const dec = (turnId: number, at: number, items: string[], kind: ReplayDecision['kind'] = 'dispatch'): ReplayDecision => ({ at, kind, turnId, text: items.join(' '), sealed: true, fromLive: false, finalAts: [at], liveAts: [], items });

describe('K5 delivery', () => {
    const slow: (ids: string[]) => ItemTiming = () => ({ delayMs: 5000, durMs: 9000 });

    it('today: a dispatch is aborted exactly when a later dispatch starts before its shownAt (both sides of the edge, +-1 ms)', () => {
        const shownAt = 1000 + 5000;
        const before = deliverToday([dec(1, 1000, ['A']), dec(2, shownAt - 1, ['B'])], slow);
        expect(before.map((a) => a.aborted)).toEqual([true, false]);
        const at = deliverToday([dec(1, 1000, ['A']), dec(2, shownAt, ['B'])], slow);
        expect(at.map((a) => a.aborted)).toEqual([false, false]);
        const after = deliverToday([dec(1, 1000, ['A']), dec(2, shownAt + 1, ['B'])], slow);
        expect(after.map((a) => a.aborted)).toEqual([false, false]);
    });

    it('queue: the same pair gives two delivered answers, the second starting at the first\'s end', () => {
        const q = deliverQueue([dec(1, 1000, ['A']), dec(2, 5999, ['B'])], slow);
        expect(q.map((a) => a.aborted)).toEqual([false, false]);
        expect(q[0]).toMatchObject({ startAt: 1000, endAt: 10_000 });
        expect(q[1]).toMatchObject({ startAt: 10_000, endAt: 19_000, waitMs: 10_000 - 5999 });
    });

    it('a same-turn supersede replaces: today the head disappears, the queue restarts an in-flight turn but merges into a queued one', () => {
        const d = [dec(1, 1000, ['A']), dec(1, 3000, ['A', 'B'], 'supersede')];
        expect(deliverToday(d, slow)).toHaveLength(1);
        expect(deliverToday(d, slow)[0].items).toEqual(['A', 'B']);
        const inFlight = deliverQueue(d, slow);
        expect(inFlight).toHaveLength(1);
        expect(inFlight[0]).toMatchObject({ startAt: 3000, items: ['A', 'B'] });
        const queued = deliverQueue([dec(1, 1000, ['A']), dec(2, 2000, ['B']), dec(2, 4000, ['B', 'C'], 'supersede')], slow);
        expect(queued.map((a) => a.items)).toEqual([['A'], ['B', 'C']]);
        expect(queued[1]).toMatchObject({ startAt: 10_000, requestAt: 2000 });
    });
});

describe('K6 oracle', () => {
    const items: RosterItem[] = [{ id: 'RE01', playedAt: 1000, clipSecs: 5 }, { id: 'ST02', playedAt: 20_000, clipSecs: 5 }, { id: 'RE03', playedAt: 40_000, clipSecs: 5 }];
    const ev = parseRunLog('');
    ev.classifies = [
        { at: 2000, finals: 1, verdict: 'question', returnAt: 2600 },
        { at: 3000, finals: 1, verdict: 'not-a-question', returnAt: 3900 },
        { at: 41_000, finals: 1, verdict: null, returnAt: null },
    ];

    it('an unrecorded classify uses the nearest recorded verdict in its item window, with that verdict\'s latency', () => {
        expect(classifyOracle(ev, items, 2900)).toEqual({ verdict: 'not-a-question', basis: 'recorded-near', item: 'RE01', latencyMs: 900 });
        expect(classifyOracle(ev, items, 2100)).toEqual({ verdict: 'question', basis: 'recorded-near', item: 'RE01', latencyMs: 600 });
    });
    it('else the roster label: an ST* id is a statement, any other roster item a question; outside every item a statement', () => {
        expect(classifyOracle(ev, items, 21_000)).toMatchObject({ verdict: 'not-a-question', basis: 'label', item: 'ST02' });
        expect(classifyOracle(ev, items, 42_000)).toMatchObject({ verdict: 'question', basis: 'label', item: 'RE03' });   // the only recorded classify there has no verdict
        expect(classifyOracle(ev, items, 30_000)).toMatchObject({ verdict: 'not-a-question', basis: 'gap', item: null });
    });
    it('the counter increments once per use, and counts the distinct items decided', () => {
        const log = parseRunLog([line(0, 'x')].join('\n'));
        const run = replayRun({ ...log, finals: [{ at: 1500, text: 'Okay so what about it' }], classifies: [], speechStarts: [], utteranceEnds: [], gateOffs: [], raws: [] }, [{ id: 'RE01', playedAt: 1000, clipSecs: 2 }], { revive: false, seal: false, rescue: false, vadStandIn: 'flap' });
        expect(run.oracle.uses).toBe(1);
        expect(run.oracle.items).toEqual(['RE01']);
    });
});

describe('stretchItem', () => {
    it('shifts part 2 by pause - 1000 ms and puts the VAD off in the pause', () => {
        const items: RosterItem[] = [{ id: 'RH18', playedAt: 0, clipSecs: 5.4, q: 'Your training image is eight gigabytes. How would you approach shrinking it?' }];
        const ev = parseRunLog('');
        ev.finals = [{ at: 3030, text: 'Your training image is eight gigabytes.' }, { at: 5490, text: 'How would you approach shrinking it?' }];
        const s = stretchItem(ev, items, 'RH18', 2500)!;
        expect(s.ev.finals.map((f) => f.at)).toEqual([3030, 5490 + 1500]);
        expect(s.voice).toEqual([{ at: 0, on: true }, { at: 3030 - 700, on: false }, { at: 3030 - 700 + 2500, on: true }, { at: 5490 + 1500 - 700, on: false }]);
        // a part-1 mark (0.8 s after its final) stays put; a part-2 mark moves with part 2
        ev.raws = [{ at: 3830, kind: 'mark', source: 'whisper', text: 'Your training image is eight gigabytes.' }, { at: 5800, kind: 'mark', source: 'whisper', text: 'How would you approach shrinking it?' }];
        expect(stretchItem(ev, items, 'RH18', 2500)!.ev.raws!.map((r) => r.at)).toEqual([3830, 5800 + 1500]);
        expect(s.parts).toEqual(['Your training image is eight gigabytes.', 'How would you approach shrinking it?']);
        expect(stretchItem(ev, items, 'NOPE', 2500)).toBeNull();
    });
});
