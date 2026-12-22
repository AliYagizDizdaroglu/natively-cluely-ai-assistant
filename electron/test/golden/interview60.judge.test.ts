import { describe, it, expect } from 'vitest';
import { RUBRIC, exportParts, graderPromptVersion, keepClaimed, mergeVerdicts, pairAnswers, pairsFromAnswers, questionForGrader, summarizeVerdicts, verdictOf } from './interview60.judge.mjs';
import { summarizeJudge } from './interview60.metrics.mjs';

const t = (s: string) => Date.parse(`2026-09-04T08:00:${s}Z`);
const timeline = {
    startedAt: '2026-09-04T08:00:00.000Z', endedAt: '2026-09-04T09:00:00.000Z',
    items: [
        { id: 'W01', kind: 'spoken', level: 'easy', topic: 'Docker', q: 'What is the difference between a Docker image and a container?', playedAt: t('10.000'), clipSecs: 4 },
        { id: 'W02', kind: 'spoken', level: 'easy', topic: 'Docker', q: 'Why do Docker layers matter for build times?', playedAt: t('40.000'), clipSecs: 3 },
        { id: 'C01', kind: 'cue', level: 'easy', topic: 'coding', q: 'Look at the problem on screen and walk me through it.', playedAt: t('50.000'), clipSecs: 3 },
    ],
};
const dbg = [
    '2026-09-04T08:00:16.000Z [LOG] [Main] dispatch: answer source=live anchor="What is the difference between a docker image and a container?" verdict=match',
    '2026-09-04T08:00:19.500Z [LOG] [Answer] full: "An image is the read-only blueprint; a container is a running instance of it."',
    '2026-09-04T08:00:45.000Z [LOG] [Main] dispatch: answer source=whisper anchor="Why do docker layers matter for build times?" verdict=match',
    // This answer never completed (stream failed) — no [Answer] full line follows before the next dispatch.
    '2026-09-04T08:00:55.000Z [LOG] [Main] dispatch: answer source=live anchor="Look at the problem on screen and walk me through it." verdict=match',
    '2026-09-04T08:00:58.000Z [LOG] [Answer] full: "I would start with a hash map."',
].join('\n');

describe('pairAnswers', () => {
    it('gives the grader the on-screen problem for a screenshot cue and the parent for a chained follow-up (2026-09-08 roster)', () => {
        const chained = {
            ...timeline,
            items: [
                { id: 'C01', kind: 'screenshot', level: 'easy', topic: 'coding', problem: 'PY4', q: 'Now take a look at this problem on screen and walk me through how you would solve it.', playedAt: t('10.000'), clipSecs: 4 },
                { id: 'C01F1', kind: 'spoken', level: 'followup', topic: 'coding', chain: 'C01', q: 'What is the time complexity of what you just wrote, and can you do better?', playedAt: t('40.000'), clipSecs: 3 },
                { id: 'L01', kind: 'spoken', level: 'long', topic: 'SageMaker', q: 'Walk me through the training pipeline for a nightly recommendation model.', playedAt: t('70.000'), clipSecs: 5 },
                { id: 'L01F1', kind: 'spoken', level: 'followup', topic: 'SageMaker', chain: 'L01', q: 'What happens when the nightly training job finishes late?', playedAt: t('100.000'), clipSecs: 3 },
            ],
        };
        const log = [
            '2026-09-04T08:00:16.000Z [LOG] [Main] dispatch: answer source=live anchor="Take a look at this problem on screen and walk me through how you would solve it." verdict=match',
            '2026-09-04T08:00:19.000Z [LOG] [Answer] full: "Count with a hash map, then a heap of size k."',
            '2026-09-04T08:00:45.000Z [LOG] [Main] dispatch: answer source=live anchor="What is the time complexity of what you just wrote, and can you do better?" verdict=match',
            '2026-09-04T08:00:48.000Z [LOG] [Answer] full: "O(n log k); bucket sort gets O(n)."',
            '2026-09-04T08:01:17.000Z [LOG] [Main] dispatch: answer source=live anchor="Walk me through the training pipeline for a nightly recommendation model." verdict=match',
            '2026-09-04T08:01:20.000Z [LOG] [Answer] full: "Ingest, validate, train, evaluate, register."',
            '2026-09-04T08:01:45.000Z [LOG] [Main] dispatch: answer source=live anchor="What happens when the nightly training job finishes late?" verdict=match',
            '2026-09-04T08:01:48.000Z [LOG] [Answer] full: "Serve yesterday\'s model and alert."',
        ].join('\n');
        const pairs = pairAnswers(log, chained);
        expect(pairs.map((p) => p.id)).toEqual(['C01', 'C01F1', 'L01', 'L01F1']);
        // The cue: the problem text rides along, so the grader knows what was on screen.
        expect(pairs[0].question).toContain('[On screen: LeetCode 347 Top K Frequent Elements.');
        // A follow-up on the cue: the SAME problem, named as the thing that was on screen.
        expect(pairs[1].question).toBe(`${chained.items[1].q} [Follow-up on the problem that was on screen: ${pairs[0].question.slice(pairs[0].question.indexOf('LeetCode'), -1)}]`);
        // Control: a long question with no chain gets no suffix at all.
        expect(pairs[2].question).toBe(chained.items[2].q);
        // A follow-up on a spoken question: the parent's text.
        expect(pairs[3].question).toBe(`${chained.items[3].q} [Follow-up to: ${chained.items[2].q}]`);
        expect(pairs[3].level).toBe('followup');
    });

    it('pairs each answer dispatch with the full answer that follows it, claimed to the scripted item', () => {
        const pairs = pairAnswers(dbg, timeline);
        expect(pairs.map((p) => [p.id, p.answer !== null])).toEqual([
            ['W01', true],
            ['W02', false], // dispatched, never delivered — graded as missing, not skipped
            ['C01', true],
        ]);
        expect(pairs[0].question).toBe('What is the difference between a Docker image and a container?');
        expect(pairs[0].heard).toBe('What is the difference between a docker image and a container?');
        expect(pairs[0].answer).toBe('An image is the read-only blueprint; a container is a running instance of it.');
        expect(pairs[0].kind).toBe('spoken');
        expect(pairs[2].kind).toBe('cue');
    });

    it('an extend dispatch (the fuller sentence of an answered head) appends its answer to the head pair instead of making a second pair', () => {
        // The extend is dispatched while the head is still streaming, so its own full
        // line is the second one after it — the head keeps the first.
        const extended = [
            '2026-09-04T08:00:16.000Z [LOG] [Main] dispatch: answer source=whisper anchor="What is the difference between a docker image" verdict=match',
            '2026-09-04T08:00:16.400Z [LOG] [Main] dispatch: extend source=live anchor="What is the difference between a docker image and a container, and when does it matter?" verdict=match extends="What is the difference between a docker image" question="What is the difference between a docker image and a container, and when does it matter?"',
            '2026-09-04T08:00:19.500Z [LOG] [Answer] full: "An image is the read-only blueprint."',
            '2026-09-04T08:00:22.000Z [LOG] [Answer] full: "A container is a running instance of it; it matters when you scale."',
        ].join('\n');
        const pairs = pairAnswers(extended, timeline);
        expect(pairs.map((p) => p.id)).toEqual(['W01']);
        expect(pairs[0].answer).toBe('An image is the read-only blueprint.\n\nA container is a running instance of it; it matters when you scale.');
        expect(pairs[0].extended).toBe(true);
        expect(pairs[0].heardExtended).toBe('What is the difference between a docker image and a container, and when does it matter?');
    });

    it('a supersede dispatch (a continuation that replaces the answer already given) REPLACES the head pair\'s answer instead of appending', () => {
        const superseded = [
            '2026-09-04T08:00:16.000Z [LOG] [Main] dispatch: answer source=whisper anchor="What is the difference between a docker image" verdict=match',
            '2026-09-04T08:00:19.500Z [LOG] [Answer] full: "An image is the read-only blueprint."',
            '2026-09-04T08:00:22.000Z [LOG] [Main] dispatch: supersede source=whisper anchor="What is the difference between a docker image and a container, and when does it matter?" verdict=match replaces="What is the difference between a docker image" question="What is the difference between a docker image and a container, and when does it matter?"',
            '2026-09-04T08:00:25.000Z [LOG] [Answer] full: "A container is a running instance of an image; it matters once you need more than one."',
        ].join('\n');
        const pairs = pairAnswers(superseded, timeline);
        expect(pairs.map((p) => p.id)).toEqual(['W01']);
        // Replaced, not appended: the head's answer is the SECOND full line only.
        expect(pairs[0].answer).toBe('A container is a running instance of an image; it matters once you need more than one.');
        expect(pairs[0].superseded).toBe(true);
        expect(pairs[0].heardSuperseded).toBe('What is the difference between a docker image and a container, and when does it matter?');
        // The extend branch above stays live and untouched by this one.
        expect(pairs[0].extended).toBe(false);
        expect(pairs[0].heardExtended).toBe(null);
    });

    it('claims an anchor with no content words by time — the tail of a question STT split in two — instead of dropping it', () => {
        // M27 in the 2026-09-04 hour: Deepgram's final was "And when would you not?", every word a stop word.
        const split = [
            '2026-09-04T08:00:44.000Z [LOG] [Main] dispatch: answer source=whisper anchor="And when would you not?" verdict=match',
            '2026-09-04T08:00:46.000Z [LOG] [Answer] full: "I would not use it for a single service."',
        ].join('\n');
        const pairs = pairAnswers(split, timeline);
        expect(pairs.map((p) => p.id)).toEqual(['W02']); // W02 played at 40 s; W01 ended long before
        // An anchor WITH content words that matches nothing: inside a play window the window fallback claims it (ACCEPTED RISK of the fallback: noise there is indistinguishable from a mishearing); outside any window it stays unclaimed.
        const noise = '2026-09-04T08:00:44.000Z [LOG] [Main] dispatch: answer source=whisper anchor="Configure the printer driver settings" verdict=match';
        expect(pairAnswers(noise, timeline).map((p) => [p.id, p.attribution])).toEqual([["W02", "window"]]);
        expect(pairAnswers(noise.replace("08:00:44", "08:00:30"), timeline).map((p) => p.id)).toEqual(["?"]);
    });

    it('claims an answer anchored on a Live paraphrase by the question= it dispatched (h40b R07F: the anchor is the paraphrase\'s first 80 chars and shares no content word with the played text)', () => {
        const at = (iso: string) => Date.parse(iso);
        const tl = { ...timeline, items: [
            { id: 'R07', kind: 'spoken', level: 'verbal', topic: 'queues', q: 'Two workers pick up the same job from a queue. How do you stop that happening?', playedAt: at('2026-09-04T08:00:00.000Z'), clipSecs: 6 },
            { id: 'R07F', kind: 'spoken', level: 'followup', topic: 'queues', chain: 'R07', q: 'And if the worker that claimed it crashes halfway?', playedAt: at('2026-09-04T08:01:30.000Z'), clipSecs: 3 },
        ] };
        const log = [
            '2026-09-04T08:01:40.000Z [LOG] [Main] dispatch: answer source=live anchor="In the scenario where two workers are picking up jobs from a queue, what happens" verdict=paraphrase question="In the scenario where two workers are picking up jobs from a queue, what happens if the worker that claimed a job crashes halfway through processing it?"',
            '2026-09-04T08:01:44.000Z [LOG] [Answer] full: "I rely on the visibility timeout and an idempotent handler."',
        ].join('\n');
        const pairs = pairAnswers(log, tl);
        expect(pairs.map((p) => p.id)).toEqual(['R07F']);
        expect(pairs[0].question).toBe(`${tl.items[1].q} [Follow-up to: ${tl.items[0].q}]`);
        expect(pairs[0].heard).toBe('In the scenario where two workers are picking up jobs from a queue, what happens');
        // Without a question= field the same anchor stays unclaimed, as before (R07's own window ended at 66 s).
        expect(pairAnswers(log.replace(/ question="[^"]*"/, ''), tl).map((p) => p.id)).toEqual(['?']);
    });
    it('exports questionForGrader for the blind-pairs builders: a chained follow-up carries its parent', () => {
        const items = [{ id: 'P', q: 'Parent question?' }, { id: 'F', chain: 'P', q: 'Follow-up?' }] as any[];
        expect(questionForGrader(items[1], items)).toBe('Follow-up? [Follow-up to: Parent question?]');
        expect(questionForGrader(items[0], items)).toBe('Parent question?');
    });

    it('does not let an unverified Live question= claim a real item — the after8 fabrication (fix round 1, I1: a paraphrase is checked against the interviewer STT before dispatch; an unverifiable question= is not, and is exactly where a fabrication lives)', () => {
        const tl = { ...timeline, items: [
            { id: 'M11', kind: 'spoken', level: 'medium', topic: 'Kubernetes', q: 'How do you manage GPU resources across multiple teams sharing one cluster?', playedAt: Date.parse('2026-09-07T07:36:12.968Z'), clipSecs: 5.3545 },
        ] };
        // Real after8 line (2026-09-07T07:36:26.044Z): Live invented a question 13 s after M11
        // played. The 80-char anchor overlaps M11.q in one word ("multiple") — below threshold, so
        // this must stay unclaimed. The full question= shares "multiple" and "cluster" with M11.q —
        // enough to clear the threshold if scored — but verdict=unverifiable means that text was
        // never checked against the interviewer's own STT, unlike a paraphrase.
        const log = [
            '2026-09-07T07:36:26.044Z [LOG] [Main] dispatch: answer source=live anchor="How would you approach deploying multiple versions of the same model in one clus" verdict=unverifiable question="How would you approach deploying multiple versions of the same model in one cluster?"',
            '2026-09-07T07:36:28.000Z [LOG] [Answer] full: "You would use namespaces and resource quotas per team."',
        ].join('\n');
        expect(pairAnswers(log, tl).map((p) => p.id)).toEqual(['?']);
    });

    describe('play-window fallback (r2 turn:30: "detect it" heard as "detective" left EF05 unclaimed)', () => {
        const line = (iso: string, anchor: string, verdict = 'match') => `${iso} [LOG] [Main] dispatch: answer source=whisper anchor="${anchor}" verdict=${verdict}\n`;
        it('claims a misheard dispatch inside exactly one play window and records method=window', () => {
            const pairs = pairAnswers(line('2026-09-04T08:00:15.000Z', 'How would you detective?'), timeline);
            expect(pairs.map((p) => [p.id, p.attribution])).toEqual([['W01', 'window']]);
        });
        it('a dispatch matched by words keeps its id and records method=words', () => {
            expect(pairAnswers(dbg, timeline).map((p) => p.attribution)).toEqual(['words', 'words', 'words']);
        });
        it('a dispatch in no play window stays unclaimed', () => {
            const pairs = pairAnswers(line('2026-09-04T08:00:30.000Z', 'How would you detective?'), timeline);
            expect(pairs.map((p) => [p.id, p.attribution])).toEqual([['?', null]]);
        });
        it('a dispatch inside two overlapping play windows stays unclaimed', () => {
            const tl = { ...timeline, items: [...timeline.items, { id: 'W03', kind: 'spoken', level: 'easy', topic: 'x', q: 'Unrelated zebra question?', playedAt: t('12.000'), clipSecs: 4 }] };
            expect(pairAnswers(line('2026-09-04T08:00:15.000Z', 'How would you detective?'), tl).map((p) => p.id)).toEqual(['?']);
        });
        it('skips an item already claimed by words in the same run (no doubles)', () => {
            const log = line('2026-09-04T08:00:41.000Z', 'Why do docker layers matter for build times?') + line('2026-09-04T08:00:44.000Z', 'How would you detective?');
            expect(pairAnswers(log, timeline).map((p) => [p.id, p.attribution])).toEqual([['W02', 'words'], ['?', null]]);
        });
        it('keepClaimed logs every dropped unclaimed dispatch instead of dropping silently', () => {
            const pairs = pairAnswers(line('2026-09-04T08:00:30.000Z', 'How would you detective?'), timeline);
            const lines: string[] = [];
            expect(keepClaimed(pairs, (s: string) => lines.push(s))).toEqual([]);
            expect(lines).toEqual(['JUDGE dropped unclaimed dispatch 2026-09-04T08:00:30.000Z']);
        });
        it('an unverifiable (unchecked Live) dispatch is never claimed by window', () => {
            expect(pairAnswers(line('2026-09-04T08:00:15.000Z', 'How would you detective?', 'unverifiable'), timeline).map((p) => p.id)).toEqual(['?']);
        });
    });
});

describe('verdictOf', () => {
    it('is wrong when correctness or on-topic is 0, acceptable only when both are 2 and delivery is usable', () => {
        expect(verdictOf({ correctness: 0, on_topic: 2, delivery: 2 })).toBe('wrong');
        expect(verdictOf({ correctness: 2, on_topic: 0, delivery: 2 })).toBe('wrong');
        expect(verdictOf({ correctness: 2, on_topic: 2, delivery: 1 })).toBe('acceptable');
        expect(verdictOf({ correctness: 2, on_topic: 2, delivery: 0 })).toBe('weak');
        expect(verdictOf({ correctness: 1, on_topic: 2, delivery: 2 })).toBe('weak');
        expect(verdictOf({ correctness: 2, on_topic: 1, delivery: 2 })).toBe('weak');
    });
});

describe('summarizeVerdicts', () => {
    it('counts spoken items only, treats an undelivered answer as wrong, and reports the judge model', () => {
        const judged = {
            model: 'claude-opus-5',
            items: {
                W01: { kind: 'spoken', verdict: 'acceptable', correctness: 2, on_topic: 2, delivery: 2 },
                W02: { kind: 'spoken', verdict: 'wrong', reason: 'no answer was delivered' },
                W03: { kind: 'spoken', verdict: 'weak', correctness: 1, on_topic: 2, delivery: 2 },
                C01: { kind: 'cue', verdict: 'acceptable', correctness: 2, on_topic: 2, delivery: 2 },
            },
        };
        expect(summarizeVerdicts(judged)).toEqual({ model: 'claude-opus-5', n: 3, acceptable: 1, weak: 1, wrong: 1, errors: 0 });
    });
});

describe('mergeVerdicts (graded outside the script — the no-key route)', () => {
    it('keys a doubled item with a suffix, applies verdictOf, marks an undelivered answer wrong and a missing or malformed verdict as an error', () => {
        // A second W01 dispatch inside W01's window: the same item answered twice.
        const dbg2 = dbg + '\n' + [
            '2026-09-04T08:01:00.000Z [LOG] [Main] dispatch: answer source=whisper anchor="Difference between a docker image and a container" verdict=match',
            '2026-09-04T08:01:03.000Z [LOG] [Answer] full: "Images are immutable templates and containers are their running instances."',
        ].join('\n');
        const pairs = pairAnswers(dbg2, timeline);
        expect(pairs.map((p) => p.id)).toEqual(['W01', 'W02', 'C01', 'W01']);

        const merged = mergeVerdicts(pairs, {
            W01: { correctness: 2, on_topic: 2, delivery: 2, reason: 'clear and correct' },
            'W01#2': { correctness: 3, on_topic: 2, delivery: 2, reason: 'out of range' },
            // C01 has no verdict at all
        }, 'claude-opus-5');
        expect(merged.model).toBe('claude-opus-5');
        expect(Object.keys(merged.items)).toEqual(['W01', 'W02', 'C01', 'W01#2']);
        expect(merged.items.W01).toMatchObject({ kind: 'spoken', verdict: 'acceptable', correctness: 2, on_topic: 2, delivery: 2, reason: 'clear and correct' });
        expect(merged.items.W02).toMatchObject({ verdict: 'wrong', reason: 'no answer was delivered' });
        expect(merged.items.C01).toMatchObject({ kind: 'cue', verdict: 'error', reason: 'no verdict' });
        expect(merged.items['W01#2']).toMatchObject({ verdict: 'error', reason: 'verdict correctness=3' });
        expect(summarizeVerdicts(merged)).toEqual({ model: 'claude-opus-5', n: 3, acceptable: 1, weak: 0, wrong: 1, errors: 1 });
    });

    it('stamps the grader-prompt version, so two judge files are only compared when the instrument matches', () => {
        // The wording of the grading prompt IS the instrument: after8's identical answers
        // scored 50 under one wording and 46 under another (2026-09-08). Without a stamp
        // there is no way to tell which files are comparable.
        const merged = mergeVerdicts(pairAnswers(dbg, timeline), {
            W01: { correctness: 2, on_topic: 2, delivery: 2, reason: 'ok' },
        }, 'claude-opus-5', 'a1b2c3d4e5f6');
        expect(merged.graderPrompt).toBe('a1b2c3d4e5f6');
        // Absent when the caller does not supply one — a pre-freeze file, explicitly marked.
        expect(mergeVerdicts(pairAnswers(dbg, timeline), {}, 'claude-opus-5').graderPrompt).toBeNull();
    });

    it('records the model that graded the verdicts, so the pass names its grader instead of a default label', () => {
        // The grading agents' "opus" alias moved from claude-opus-5 to claude-opus-5-5 between two
        // passes (2026-09-22 → 09-24) and the same answers lost 4-7 of 39 acceptable, while every
        // judge file still said claude-opus-5: this merge wrote JUDGE_MODEL whoever graded.
        const merged = mergeVerdicts(pairAnswers(dbg, timeline), {
            W01: { correctness: 2, on_topic: 2, delivery: 2, reason: 'ok' },
        }, 'claude-opus-5-5', 'a1b2c3d4e5f6');
        expect(merged.graderModel).toBe('claude-opus-5-5');
        expect(merged.model).toBe('claude-opus-5-5');
    });

    it('refuses to merge without the grader model, or with an alias that names no version', () => {
        const pairs = pairAnswers(dbg, timeline);
        const verdicts = { W01: { correctness: 2, on_topic: 2, delivery: 2, reason: 'ok' } };
        expect(() => mergeVerdicts(pairs, verdicts)).toThrow(/--model/);
        expect(() => mergeVerdicts(pairs, verdicts, 'opus')).toThrow(/--model/);
    });

    it('sends the operator to the grading agent\'s transcript for the model, and never offers an id to copy', () => {
        // A literal id in the message is what the next alias move would copy onto the record.
        let message = '';
        try { mergeVerdicts(pairAnswers(dbg, timeline), {}, 'opus'); } catch (e) { message = String((e as Error).message); }
        expect(message).toMatch(/transcript/);
        expect(message).not.toMatch(/claude-[a-z]+-\d/);
    });

    it('keeps each item id and roster level, so the summary can report long questions and follow-ups beside the base roster', () => {
        // Without these two fields the merged file cannot be split by level, and every
        // long question and follow-up silently lands in the base count instead — which
        // is what happened to the after9 arms (2026-09-08).
        const tl = {
            ...timeline,
            items: [
                { id: 'L01', kind: 'spoken', level: 'long', topic: 'SageMaker', q: 'Walk me through the training pipeline for a nightly recommendation model.', playedAt: t('10.000'), clipSecs: 4 },
                { id: 'L01F1', kind: 'spoken', level: 'followup', topic: 'SageMaker', chain: 'L01', q: 'What happens when that job finishes late?', playedAt: t('40.000'), clipSecs: 3 },
            ],
        };
        const log = [
            '2026-09-04T08:00:16.000Z [LOG] [Main] dispatch: answer source=live anchor="Walk me through the training pipeline for a nightly recommendation model." verdict=match',
            '2026-09-04T08:00:19.000Z [LOG] [Answer] full: "Ingest, validate, train, evaluate, register."',
            '2026-09-04T08:00:45.000Z [LOG] [Main] dispatch: answer source=live anchor="What happens when that job finishes late?" verdict=match',
            '2026-09-04T08:00:48.000Z [LOG] [Answer] full: "Serve yesterday\'s model and alert."',
        ].join('\n');
        const merged = mergeVerdicts(pairAnswers(log, tl), {
            L01: { correctness: 2, on_topic: 2, delivery: 2, reason: 'covers the pipeline' },
            L01F1: { correctness: 1, on_topic: 2, delivery: 2, reason: 'vague on the alert path' },
        }, 'claude-opus-5');
        expect(merged.items.L01).toMatchObject({ id: 'L01', level: 'long', verdict: 'acceptable' });
        expect(merged.items.L01F1).toMatchObject({ id: 'L01F1', level: 'followup', verdict: 'weak' });
        // The base roster count excludes both, which is what keeps it comparable across flights.
        expect(summarizeJudge(merged)).toMatchObject({
            n: 0,
            long: { n: 1, acceptable: 1, weak: 0, wrong: 0 },
            followup: { n: 1, acceptable: 0, weak: 1, wrong: 0 },
        });
    });
});

describe('pairsFromAnswers (an answer-only pass arm, for the model comparison)', () => {
    it('maps answered items to spoken pairs carrying the arm model and leaves transient errors out', () => {
        const store = {
            W01: { id: 'W01', level: 'easy', topic: 'Docker', q: 'What is a Docker image?', model: 'gemma-4-31b-it', spoken: 'An image is a read-only template.', words: 6, ttft: 900 },
            W02: { id: 'W02', level: 'easy', topic: 'Docker', q: 'Why do layers matter?', model: 'gemma-4-31b-it', transientError: 'HTTP 429' },
        };
        const pairs = pairsFromAnswers(store);
        expect(pairs).toHaveLength(1);
        expect(pairs[0]).toMatchObject({ id: 'W01', kind: 'spoken', question: 'What is a Docker image?', heard: 'What is a Docker image?', answer: 'An image is a read-only template.', model: 'gemma-4-31b-it', source: 'answers-pass' });
        // A transient item is absent from the pairs, so the merge never scores it as wrong.
        expect(Object.keys(mergeVerdicts(pairs, { W01: { correctness: 2, on_topic: 2, delivery: 2, reason: 'ok' } }, 'claude-opus-5').items)).toEqual(['W01']);
    });
});

describe('graderPromptVersion (the comparability stamp)', () => {
    it('covers the RUBRIC too, not just the prompt file — a rubric edit must move the stamp', () => {
        // The instrument is BOTH halves: the grader prompt the agent reads, and the RUBRIC the
        // pairs file carries and that prompt tells it to follow literally. Hashing only the
        // file lets a rubric edit ship judge files stamped identically to files graded under
        // the old scoring — the silent re-baseline the prompt file's own header forbids.
        expect(graderPromptVersion('delivery 0 = unspeakable text'))
            .not.toBe(graderPromptVersion('delivery 0 = unspeakable text, or far too long'));
        expect(graderPromptVersion()).toBe(graderPromptVersion(RUBRIC));
    });
});

describe('pairAnswers with the answer queue (a queued turn waits for the one in flight)', () => {
    const d = (iso: string, anchor: string) => `${iso} [LOG] [Main] dispatch: answer source=whisper anchor="${anchor}" verdict=match`;
    const l = (iso: string, rest: string) => `${iso} [LOG] ${rest}`;
    const D1 = d('2026-09-04T08:00:16.000Z', 'What is the difference between a docker image and a container?');
    const D2 = d('2026-09-04T08:00:45.000Z', 'Why do docker layers matter for build times?');

    it('gives a late full to the turn that was in flight, not to the queued dispatch that cut its window', () => {
        const log = [
            D1,
            D2,
            l('2026-09-04T08:00:45.001Z', '[Main] answer queue: wait turn=2 behind=1'),
            l('2026-09-04T08:00:46.500Z', '[Answer] full: "first answer, late"'),
            l('2026-09-04T08:00:46.502Z', '[Main] answer queue: start turn=2 waitedMs=1500'),
            l('2026-09-04T08:00:46.510Z', '[Answer] full: "second answer"'),
        ].join('\n');
        expect(pairAnswers(log, timeline).map((p) => [p.id, p.answer])).toEqual([['W01', 'first answer, late'], ['W02', 'second answer']]);
    });

    it('a wait that is dropped takes no full and does not cut its predecessor window', () => {
        const log = [
            D1,
            D2,
            l('2026-09-04T08:00:45.001Z', '[Main] answer queue: wait turn=2 behind=1'),
            l('2026-09-04T08:00:46.000Z', '[Answer] full: "first answer, late"'),
            l('2026-09-04T08:00:46.100Z', '[Main] answer queue: dropped turn=2 reason=superseded'),
        ].join('\n');
        expect(pairAnswers(log, timeline).map((p) => [p.id, p.answer])).toEqual([['W01', 'first answer, late'], ['W02', null]]);
    });

    it('orders by log position when the predecessor full, its end and the next start share one timestamp', () => {
        const T = '2026-09-04T08:00:46.500Z';
        const log = [
            D1, D2,
            l('2026-09-04T08:00:45.001Z', '[Main] answer queue: wait turn=2 behind=1'),
            l(T, '[Answer] full: "first answer, late"'),
            l(T, '[IntelligenceEngine] answer end turn=1 kind=completed'),
            l(T, '[Main] answer queue: start turn=2 waitedMs=1500'),
            l(T, '[Answer] full: "second answer"'),
        ].join('\n');
        expect(pairAnswers(log, timeline).map((p) => [p.id, p.answer])).toEqual([['W01', 'first answer, late'], ['W02', 'second answer']]);
    });

    it('counts the 60 s cap from the queue start, not from the dispatch', () => {
        const log = [
            D1, D2,
            l('2026-09-04T08:00:45.001Z', '[Main] answer queue: wait turn=2 behind=1'),
            l('2026-09-04T08:00:46.000Z', '[Answer] full: "first answer, late"'),
            l('2026-09-04T08:01:25.000Z', '[Main] answer queue: start turn=2 waitedMs=40000'),
            l('2026-09-04T08:01:55.000Z', '[Answer] full: "second answer"'),
        ].join('\n');
        expect(pairAnswers(log, timeline).map((p) => [p.id, p.answer])).toEqual([['W01', 'first answer, late'], ['W02', 'second answer']]);
    });

    it('does not take a start of the same turn that comes after a dropped line', () => {
        const log = [
            D1, D2,
            l('2026-09-04T08:00:45.001Z', '[Main] answer queue: wait turn=2 behind=1'),
            l('2026-09-04T08:00:46.000Z', '[Main] answer queue: dropped turn=2 reason=superseded'),
            l('2026-09-04T08:00:47.000Z', '[Main] answer queue: start turn=2 waitedMs=2000'),
            l('2026-09-04T08:00:48.000Z', '[Answer] full: "stray"'),
        ].join('\n');
        expect(pairAnswers(log, timeline).map((p) => [p.id, p.answer])).toEqual([['W01', 'stray'], ['W02', null]]);
    });

    it('chains two consecutive waits (three dispatches)', () => {
        const D3 = d('2026-09-04T08:00:55.000Z', 'Look at the problem on screen and walk me through it.');
        const log = [
            D1, D2,
            l('2026-09-04T08:00:45.001Z', '[Main] answer queue: wait turn=2 behind=1'),
            D3,
            l('2026-09-04T08:00:55.001Z', '[Main] answer queue: wait turn=3 behind=2'),
            l('2026-09-04T08:00:56.000Z', '[Answer] full: "a1"'),
            l('2026-09-04T08:00:56.001Z', '[Main] answer queue: start turn=2 waitedMs=11000'),
            l('2026-09-04T08:00:57.000Z', '[Answer] full: "a2"'),
            l('2026-09-04T08:00:57.001Z', '[Main] answer queue: start turn=3 waitedMs=2000'),
            l('2026-09-04T08:00:58.000Z', '[Answer] full: "a3"'),
        ].join('\n');
        expect(pairAnswers(log, timeline).map((p) => [p.id, p.answer])).toEqual([['W01', 'a1'], ['W02', 'a2'], ['C01', 'a3']]);
    });

    it('without any queue line the pairing is the old one (a full after the next dispatch goes to the next)', () => {
        const log = [D1, D2, l('2026-09-04T08:00:46.000Z', '[Answer] full: "only"')].join('\n');
        expect(pairAnswers(log, timeline).map((p) => [p.id, p.answer])).toEqual([['W01', null], ['W02', 'only']]);
    });
});

describe('answeredBy (SPEC-qwen-fallback 4.3; T22 judge part, T23)', () => {
    const l = (iso: string, rest: string) => `${iso} [LOG] ${rest}`;
    const D = (iso: string, anchor: string) => l(iso, `[Main] dispatch: answer source=whisper anchor="${anchor}" verdict=match`);
    const HEAD = (iso: string, m = 'gemini-3.5-flash-lite') => l(iso, `[Main] answer source: ${m}`);
    const SRC = (iso: string, m: string, kind: 'hedge' | 'fallback' = 'hedge') => l(iso, `[Main] answer source: ${m} (${kind})`);
    const FULL = (iso: string, text: string) => l(iso, `[Answer] full: ${JSON.stringify(text)}`);
    const W01 = 'What is the difference between a docker image and a container?';
    const by = (log: string[]) => pairAnswers(log.join('\n'), timeline).map((p: any) => [p.id, p.answeredBy ?? null, p.answeredByExtended ?? null]);

    it('plain pair: the (hedge) writer, never the head label', () => {
        expect(by([
            D('2026-09-04T08:00:16.000Z', W01), HEAD('2026-09-04T08:00:16.100Z'),
            SRC('2026-09-04T08:00:18.000Z', 'gemini-3.1-flash-lite'), FULL('2026-09-04T08:00:19.500Z', 'An image is a blueprint.'),
        ])).toEqual([['W01', 'gemini-3.1-flash-lite', null]]);
        expect(by([
            D('2026-09-04T08:00:16.000Z', W01), HEAD('2026-09-04T08:00:16.100Z'),
            SRC('2026-09-04T08:00:18.000Z', 'qwen-local'), FULL('2026-09-04T08:00:19.500Z', 'An image is a blueprint.'),
        ])).toEqual([['W01', 'qwen-local', null]]);
    });

    it('a head label alone gives null, and a line before the dispatch or after the full is not read', () => {
        expect(by([
            SRC('2026-09-04T08:00:10.000Z', 'gemini-3.1-flash-lite'),
            D('2026-09-04T08:00:16.000Z', W01), HEAD('2026-09-04T08:00:16.100Z'),
            FULL('2026-09-04T08:00:19.500Z', 'An image is a blueprint.'),
            SRC('2026-09-04T08:00:20.000Z', 'qwen-local'),
        ])).toEqual([['W01', null, null]]);
    });

    it('mid-answer re-ask: the (fallback) line after the (hedge) one is the writer (Q3)', () => {
        expect(by([
            D('2026-09-04T08:00:16.000Z', W01), HEAD('2026-09-04T08:00:16.100Z'),
            SRC('2026-09-04T08:00:17.000Z', 'gemini-3.5-flash-lite'),
            SRC('2026-09-04T08:00:18.000Z', 'gemini-3.1-flash-lite', 'fallback'),
            FULL('2026-09-04T08:00:19.500Z', 'An image is a blueprint.'),
        ])).toEqual([['W01', 'gemini-3.1-flash-lite', null]]);
    });

    it('a redirect that fails after its (fallback) line ends in the no-answer sentinel: null', () => {
        expect(by([
            D('2026-09-04T08:00:16.000Z', W01), HEAD('2026-09-04T08:00:16.100Z'),
            SRC('2026-09-04T08:00:17.000Z', 'gemini-3.1-flash-lite', 'fallback'),
            FULL('2026-09-04T08:00:19.500Z', '[No answer — the model did not answer]'),
        ])).toEqual([['W01', null, null]]);
    });

    it('the engine placeholder answer gives null, even after a (hedge) line', () => {
        expect(by([
            D('2026-09-04T08:00:16.000Z', W01), HEAD('2026-09-04T08:00:16.100Z'),
            SRC('2026-09-04T08:00:17.000Z', 'gemini-3.5-flash-lite'),
            FULL('2026-09-04T08:00:19.500Z', 'Could you repeat that? I want to make sure I address your question properly.'),
        ])).toEqual([['W01', null, null]]);
    });

    it('superseded pair: the last line after the supersede dispatch and before the superseding full line', () => {
        expect(by([
            D('2026-09-04T08:00:16.000Z', W01), HEAD('2026-09-04T08:00:16.100Z'),
            SRC('2026-09-04T08:00:17.000Z', 'gemini-3.5-flash-lite'),
            FULL('2026-09-04T08:00:19.500Z', 'An image is the read-only blueprint.'),
            l('2026-09-04T08:00:22.000Z', '[Main] dispatch: supersede source=whisper anchor="What is the difference between a docker image and a container, and when does it matter?" verdict=match replaces="What is the difference between a docker image" question="What is the difference between a docker image and a container, and when does it matter?"'),
            HEAD('2026-09-04T08:00:22.100Z'),
            SRC('2026-09-04T08:00:23.000Z', 'qwen-local'),
            FULL('2026-09-04T08:00:25.000Z', 'A container is a running instance.'),
        ])).toEqual([['W01', 'qwen-local', null]]);
        // The superseding answer wrote nothing visible (no line after the dispatch): null, not the head's writer.
        expect(by([
            D('2026-09-04T08:00:16.000Z', W01), HEAD('2026-09-04T08:00:16.100Z'),
            SRC('2026-09-04T08:00:17.000Z', 'gemini-3.5-flash-lite'),
            FULL('2026-09-04T08:00:19.500Z', 'An image is the read-only blueprint.'),
            l('2026-09-04T08:00:22.000Z', '[Main] dispatch: supersede source=whisper anchor="What is the difference between a docker image and a container, and when does it matter?" verdict=match replaces="What is the difference between a docker image" question="What is the difference between a docker image and a container, and when does it matter?"'),
            FULL('2026-09-04T08:00:25.000Z', 'A container is a running instance.'),
        ])).toEqual([['W01', null, null]]);
    });

    it('extended pair: the head keeps its writer; answeredByExtended is the line after the extend dispatch only (a lower bound)', () => {
        const EXT = l('2026-09-04T08:00:18.400Z', '[Main] dispatch: extend source=live anchor="What is the difference between a docker image and a container, and when does it matter?" verdict=match extends="What is the difference between a docker image" question="What is the difference between a docker image and a container, and when does it matter?"');
        expect(by([
            D('2026-09-04T08:00:16.000Z', W01), HEAD('2026-09-04T08:00:16.100Z'),
            SRC('2026-09-04T08:00:17.000Z', 'gemini-3.5-flash-lite'),
            EXT,
            FULL('2026-09-04T08:00:19.500Z', 'An image is the read-only blueprint.'),
            SRC('2026-09-04T08:00:20.000Z', 'qwen-local'),
            FULL('2026-09-04T08:00:22.000Z', 'A container is a running instance.'),
        ])).toEqual([['W01', 'gemini-3.5-flash-lite', 'qwen-local']]);
        // An extend whose own answer logged no source line gets null, never the head's line.
        expect(by([
            D('2026-09-04T08:00:16.000Z', W01), HEAD('2026-09-04T08:00:16.100Z'),
            SRC('2026-09-04T08:00:17.000Z', 'gemini-3.5-flash-lite'),
            EXT,
            FULL('2026-09-04T08:00:19.500Z', 'An image is the read-only blueprint.'),
            FULL('2026-09-04T08:00:22.000Z', 'A container is a running instance.'),
        ])).toEqual([['W01', 'gemini-3.5-flash-lite', null]]);
    });

    it('blindness: --export items carry no answeredBy/answeredByExtended; the sidecar has them per key; the merged judge file has them (T23)', () => {
        const log = [
            D('2026-09-04T08:00:16.000Z', W01), HEAD('2026-09-04T08:00:16.100Z'),
            SRC('2026-09-04T08:00:17.000Z', 'qwen-local'), FULL('2026-09-04T08:00:19.500Z', 'An image is a blueprint.'),
            D('2026-09-04T08:00:45.000Z', 'Why do docker layers matter for build times?'), // never delivered
            D('2026-09-04T08:01:00.000Z', 'Difference between a docker image and a container'), HEAD('2026-09-04T08:01:00.100Z'),
            SRC('2026-09-04T08:01:01.000Z', 'gemini-3.1-flash-lite'), FULL('2026-09-04T08:01:03.000Z', 'Images are templates.'),
        ].join('\n');
        const pairs = pairAnswers(log, timeline);
        const { toGrade, sidecar } = exportParts(pairs);
        expect(toGrade.map((x: any) => x.key)).toEqual(['W01', 'W01#2']);
        for (const g of toGrade) {
            expect('answeredBy' in g).toBe(false);
            expect('answeredByExtended' in g).toBe(false);
            expect(JSON.stringify(g)).not.toContain('qwen-local');
            expect(JSON.stringify(g)).not.toContain('gemini-3.1-flash-lite');
        }
        expect(sidecar).toEqual({
            W01: { answeredBy: 'qwen-local', answeredByExtended: null },
            W02: { answeredBy: null, answeredByExtended: null },
            'W01#2': { answeredBy: 'gemini-3.1-flash-lite', answeredByExtended: null },
        });
        const merged = mergeVerdicts(pairs, {
            W01: { correctness: 2, on_topic: 2, delivery: 2, reason: 'ok' },
            'W01#2': { correctness: 2, on_topic: 2, delivery: 2, reason: 'ok' },
        }, 'claude-opus-5');
        expect(merged.items.W01).toMatchObject({ answeredBy: 'qwen-local', answeredByExtended: null });
        expect(merged.items['W01#2']).toMatchObject({ answeredBy: 'gemini-3.1-flash-lite' });
        expect(merged.items.W02).toMatchObject({ verdict: 'wrong', answeredBy: null });
    });
});

describe('answeredBy: Live-router answers (final review finding 5)', () => {
    const l = (iso: string, rest: string) => `${iso} [LOG] ${rest}`;
    const D = (iso: string, anchor: string) => l(iso, `[Main] dispatch: answer source=whisper anchor="${anchor}" verdict=match`);
    const W01 = 'What is the difference between a docker image and a container?';
    const cap = (iso: string, kind: string, text: string) => l(iso, `[RouterAnswer] ${JSON.stringify({ turn: 1, kind, text, words: 5, firstMs: 10, endMs: 20, q_src: 'vad', superseded: false })}`);
    const by = (log: string[]) => pairAnswers(log.join('\n'), timeline).map((p: any) => p.answeredBy ?? null);

    it('a Live-shown answer is gemini-3.8-live even when a (hedge) line landed before its full line (1 of 24 on the 11-25 flight)', () => {
        expect(by([
            D('2026-09-04T08:00:16.000Z', W01),
            l('2026-09-04T08:00:16.100Z', '[Main] answer source: gemini-3.5-flash-lite'),
            l('2026-09-04T08:00:17.000Z', '[Main] answer source: gemini-3.5-flash-lite (hedge)'),
            l('2026-09-04T08:00:17.500Z', '[Answer] full: "An image is a blueprint."'),
            cap('2026-09-04T08:00:17.502Z', 'live', 'An image is a blueprint.'),
        ])).toEqual(['gemini-3.8-live']);
    });

    it('a Live-shown answer with no hedge line at all is gemini-3.8-live, not null', () => {
        expect(by([
            D('2026-09-04T08:00:16.000Z', W01),
            l('2026-09-04T08:00:17.500Z', '[Answer] full: "An image is a blueprint."'),
            cap('2026-09-04T08:00:17.502Z', 'live', 'An image is a blueprint.'),
        ])).toEqual(['gemini-3.8-live']);
    });

    it('a run on gemini-4-live labels its Live-shown answers gemini-4-live; the flag line of a later app start resets it', () => {
        const shown = [
            D('2026-09-04T08:00:16.000Z', W01),
            l('2026-09-04T08:00:17.500Z', '[Answer] full: "An image is a blueprint."'),
            cap('2026-09-04T08:00:17.502Z', 'live', 'An image is a blueprint.'),
        ];
        const started = [l('2026-09-04T08:00:00.000Z', '[Router] flag NATIVELY_LIVE_ROUTER=on'), l('2026-09-04T08:00:00.001Z', '[Main] live router model: gemini-4-live (env)')];
        expect(by([...started, ...shown])).toEqual(['gemini-4-live']);
        expect(by([...started, l('2026-09-04T08:00:10.000Z', '[Router] flag NATIVELY_LIVE_ROUTER=on'), ...shown])).toEqual(['gemini-3.8-live']);
    });

    it('a pipeline-shown answer keeps its hedge writer when only a shadow capture or a Live capture of OTHER text exists', () => {
        expect(by([
            D('2026-09-04T08:00:16.000Z', W01),
            l('2026-09-04T08:00:17.000Z', '[Main] answer source: qwen-local (hedge)'),
            cap('2026-09-04T08:00:17.200Z', 'live', 'The live text that was not shown.'),
            l('2026-09-04T08:00:17.500Z', '[Answer] full: "An image is a blueprint."'),
            cap('2026-09-04T08:00:17.502Z', 'shadow', 'An image is a blueprint.'),
        ])).toEqual(['qwen-local']);
    });

    it('a Live capture from BEFORE the dispatch does not credit a later answer with the same text', () => {
        expect(by([
            cap('2026-09-04T08:00:10.000Z', 'live', 'An image is a blueprint.'),
            D('2026-09-04T08:00:16.000Z', W01),
            l('2026-09-04T08:00:17.000Z', '[Main] answer source: qwen-local (hedge)'),
            l('2026-09-04T08:00:17.500Z', '[Answer] full: "An image is a blueprint."'),
        ])).toEqual(['qwen-local']);
    });
});
