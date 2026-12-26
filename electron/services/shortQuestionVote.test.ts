import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createInterviewerTurn, type TurnDecision } from './interviewerTurn';
import { RouterArbiter, type ArbiterDeps } from './routerArbiter';
import { createRouterWiring } from './routerWiring';
import { reconcileLiveQuestion, type ReconcileVerdict } from './questionReconcile';
import { pickTurnDetection, turnDispatchInput, dropsAsLiveFragment, shortQuestionVote, SHORT_Q_VOTE_MAX_AGE_MS } from './turnDispatch';
import { isSmallTalk } from './smallTalk';
import { ChipDeduper } from './ChipDeduper';

/**
 * A10 (26 Dec 2026, 6 flights): Groq declines the turn, the 3.1 ear reports the 3-word question, the parked turn closes,
 * a Live-only turn dispatches it and the fragment drop threw it away although gemini-4-live had called its tool too.
 * Real turn machine, arbiter, wiring, reconciler and drop rules, chained in main.ts's order (main.ts cannot be imported;
 * the last block pins its source). Fake clock. Invented texts.
 */
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(100_000); });
afterEach(() => { vi.useRealTimers(); });

interface Input { question: string; intent: 'verbal'; source: 'live'; anchor?: string; verdict: ReconcileVerdict; turnDispatch?: true; textFromLive?: boolean; liveText?: string }
const STT = 'What is a d a g?';   // the STT's garble of the clip: it shares no content word with the Live claim
const CLAIM = 'Define Terraform.';   // no word over 3 letters in STT: the reconciler reads it 'replaced'
const ANSWER = 'Terraform is a tool that provisions infrastructure from declarative files.';   // show_answer's text

function app(env: string | undefined = undefined) {
    const turn = createInterviewerTurn(undefined, undefined, { revive: true, seal: true, rescue: true });
    const answers: string[] = [];
    const deduper = new ChipDeduper();
    const drops: string[] = [];
    const shown: string[] = [];
    let seen: number | null = null, detection: Input | null = null, voiceOffAt: number | null = null, speaking = false;
    const deps: ArbiterDeps = {
        enabled: true, toolMode: true, now: () => Date.now(), setTimer: (fn, ms) => setTimeout(fn, ms), clearTimer: (h) => clearTimeout(h as never),
        send: (o) => { if (o.ch === 'token') shown.push(o.p.token); }, addHistory: () => {}, diag: () => {}, capture: () => {},
    };
    const arbiter = new RouterArbiter(deps);
    const wiring = createRouterWiring({ arbiter, now: () => Date.now(), speechEnd: () => turn.speechEnd(), currentTurnId: () => turn.snapshot().id, diag: () => {} });
    arbiter.setRouterUp(true, 0);
    let seq = 0;

    const sync = () => { const id = turn.snapshot().id; if (id === seen) return; wiring.turnIdentity(seen, id); seen = id; detection = null; };
    const dispatch = (d: Input) => {
        const vote = shortQuestionVote({ env, speaking, voiceOffAt, now: Date.now(), claim: d.question, spareCalls: (since) => arbiter.spareCalls(since), answered: () => deduper.answeredTexts() });
        if (dropsAsLiveFragment(d, vote)) { drops.push('fragment'); return; }
        if (isSmallTalk(d.question)) { drops.push('smalltalk'); return; }
        if (!d.turnDispatch) {
            if (deduper.answeredDuplicate({ question: d.question, source: d.source, anchor: d.anchor })) { drops.push('echo'); return; }
            if (d.source === 'live') turn.liveClaim(d.liveText ?? d.question, Date.now());
            turn.detected(d.source, Date.now(), undefined, undefined, undefined, undefined, d.liveText ?? d.question);
            sync();
            detection = pickTurnDetection(detection, d);
            tick();
            return;
        }
        const v = deduper.admit({ question: d.question, source: d.source, anchor: d.anchor });
        if (!v.admitted) { drops.push('duplicate'); return; }
        deduper.markAnswered(v.id);
        answers.push(d.question);
        const id = (d as Input & { turnId?: number }).turnId;
        turn.answerDue(id!, Date.now());
        turn.answered(id!, Date.now());
        wiring.answered(id, d.question);
    };
    const tick = () => {
        sync();
        for (let guard = 0; guard < 8; guard++) {
            const d: TurnDecision = turn.tick(Date.now());
            if (d.kind === 'idle' || d.kind === 'hold') break;
            if (d.kind === 'dispatch') dispatch(turnDispatchInput(detection ?? { question: d.text, intent: 'verbal', source: 'live', verdict: 'unverifiable' } as Input, d, turn.snapshot().id));
            if (d.kind === 'close') { detection = null; wiring.turnIdentity(seen, null); seen = null; }
        }
    };
    const run = (ms: number) => { for (let i = 0; i < ms; i += 100) { vi.advanceTimersByTime(100); tick(); } };
    return {
        answers, drops, shown, run, arbiter,
        voice(on: boolean) { speaking = on; if (!on) voiceOffAt = Date.now(); turn.speech(on, Date.now()); tick(); },
        /** The interviewer says something; Groq then says "not a question", which parks the turn. */
        declined(text = STT) {
            this.voice(true); run(1500); this.voice(false); run(300);
            turn.final(text, Date.now()); tick();
            run(600);
            const id = turn.snapshot().id!;
            turn.detected('whisper', Date.now(), 'not-a-question', id, 1, 0); tick();
        },
        /** gemini-4-live's tool call (or its spoken "hard", with call=false). */
        router(text = ANSWER, call = true) {
            const at = Date.now();
            wiring.onRouterTurn({ seq: ++seq, text, firstTextAt: at, completed: true, endKind: 'generationComplete', endedAt: at, ...(call ? { call: true as const } : {}) });
        },
        ear(claim = CLAIM, heard = STT) {
            const r = reconcileLiveQuestion(claim, [{ text: heard, at: Date.now() - 2000, final: true }]);
            dispatch({ question: r.text, intent: 'verbal', source: 'live', anchor: r.anchor ?? undefined, verdict: r.verdict, liveText: claim });
        },
    };
}

/** The recorded order: speech ends, Groq declines, 4 Live calls, the 3.1 ear reports about 3.5 s after the end. */
function a10(a: ReturnType<typeof app>, o: { call?: boolean; text?: string; claim?: string } = {}) {
    a.declined();
    a.run(500);
    if (o.call !== false) a.router(o.text);
    a.run(1500);
    a.ear(o.claim);
    a.run(12_000);
}

describe('A10: a 3-word question both Live models reported', () => {
    it('is answered once, with the Live claim', () => {
        const a = app();
        a10(a);
        expect(a.answers).toEqual([CLAIM]);
        expect(a.drops).toEqual([]);
    });

    it('NATIVELY_SHORT_Q_VOTE=0: dropped, as before', () => {
        const a = app('0');
        a10(a);
        expect(a.answers).toEqual([]);
        expect(a.drops).toEqual(['fragment']);
    });

    it('the ear alone (4 Live silent) stays dropped', () => {
        const a = app();
        a10(a, { call: false });
        expect(a.answers).toEqual([]);
        expect(a.drops).toEqual(['fragment']);
    });

    it('4 Live speaking instead of calling is no vote', () => {
        const a = app();
        a.declined(); a.run(500); a.router(ANSWER, false); a.run(1500); a.ear(); a.run(12_000);
        expect(a.answers).toEqual([]);
    });

    it('a 4 Live call for an earlier utterance does not count', () => {
        const a = app();
        a.declined(); a.run(500); a.router();   // the earlier speech's call, never answered
        a.run(1500);
        a.voice(true); a.run(1000); a.voice(false); a.run(2000);   // new speech, no call for it
        a.ear(); a.run(12_000);
        expect(a.answers).toEqual([]);
    });

    it('a call that arrived while the interviewer was still speaking does not count', () => {
        const a = app();
        a.voice(true); a.run(500); a.router(); a.run(1000); a.voice(false); a.run(2000);
        a.ear(); a.run(12_000);
        expect(a.answers).toEqual([]);
    });

    it('small talk under 4 words stays unanswered with both votes', () => {
        const a = app();
        a10(a, { claim: 'How are you?' });
        expect(a.answers).toEqual([]);
        expect(a.drops.length).toBeGreaterThan(0);
    });

    it('4 Live answered the parked speech as easy: one answer, the pipeline\'s; the unpaired Live text is never shown', () => {
        const a = app();
        a10(a);
        expect(a.answers).toEqual([CLAIM]);
        expect(a.shown).toEqual([]);
    });

    it('a call that already went to an answered turn is no vote for a later short claim', () => {
        const a = app();
        a.voice(true); a.run(1500); a.voice(false); a.run(1000);
        a.router(ANSWER);
        a.ear('What is the Terraform state file?', 'what is the terraform state file');
        a.run(3000);
        expect(a.answers).toHaveLength(1);
        a.ear('Define Terraform.', 'what is the terraform state file');   // no new speech at all
        a.run(3000);
        expect(a.answers).toHaveLength(1);
    });
});

describe('review of 9c380891', () => {
    it('R1: an answered question re-fired 25 s later, over a statement 4 Live handed off, is not answered again', () => {
        const a = app();
        a10(a);
        expect(a.answers).toEqual([CLAIM]);
        a.run(25_000);
        a.declined(); a.run(500); a.router('hard'); a.run(1500); a.ear(); a.run(12_000);
        expect(a.answers).toEqual([CLAIM]);
    });
    it('R1 guard: the re-fire stays rejected even when a fresh call names its words', () => {
        const a = app();
        a10(a);
        a.run(25_000);
        a10(a);
        expect(a.answers).toEqual([CLAIM]);
    });
    it('R2: an earlier question\'s late call, after this speech\'s voice stop, does not vote for this claim', () => {
        const a = app();
        a.declined(); a.run(500);
        a.voice(true); a.run(1000); a.voice(false); a.run(300);
        a.router('A mutex is a lock that one thread holds at a time.');   // about the earlier speech
        a.run(1500); a.ear(); a.run(12_000);
        expect(a.answers).toEqual([]);
    });
    it.each(['Can you see?', 'Shall we start?', 'Any questions?'])('R3: "%s" with a hand_off stays unanswered', (claim) => {
        const a = app();
        a10(a, { claim, text: 'hard' });
        expect(a.answers).toEqual([]);
    });
});

describe('shortQuestionVote', () => {
    const call = { at: 2000, text: ANSWER };
    const base: Parameters<typeof shortQuestionVote>[0] = { env: undefined, speaking: false, voiceOffAt: 1000, now: 3000, claim: CLAIM, spareCalls: () => [call], answered: () => [] };
    it('votes for a spare call after the voice stopped', () => expect(shortQuestionVote(base)).toBe(true));
    it.each([
        ['switched off', { env: '0' }],
        ['voice still on', { speaking: true }],
        ['no voice stop seen', { voiceOffAt: null }],
        ['no spare call', { spareCalls: () => [] }],
        ['the call has no text of the claim (hand_off)', { spareCalls: () => [{ at: 2000, text: 'hard' }] }],
        ['the call is about something else', { spareCalls: () => [{ at: 2000, text: 'A mutex is a lock.' }] }],
        ['one claim word missing', { claim: 'Define Terraform modules.' }],
        ['a claim with no topic word', { claim: 'What is it?' }],
        ['the claim was answered already', { answered: () => ['What is the Terraform state file?'] }],
        ['call too old', { now: 2001 + SHORT_Q_VOTE_MAX_AGE_MS }],
    ] as [string, Partial<typeof base>][])('%s -> no vote', (_n, over) => expect(shortQuestionVote({ ...base, ...over })).toBe(false));
    it.each(['Can you see?', 'Shall we start?', 'Any questions?', 'Are you ready?'])('procedural "%s" gets no vote even when the call names its words', (claim) => {
        expect(shortQuestionVote({ ...base, claim, spareCalls: () => [{ at: 2000, text: 'Yes, I can see it, ready to start, any questions.' }] })).toBe(false);
    });
    it('plural and apostrophe do not matter', () => expect(shortQuestionVote({ ...base, claim: "What's a mutex?", spareCalls: () => [{ at: 2000, text: 'Mutexes are locks. A mutex guards data.' }] })).toBe(true));
    it('asks the arbiter for calls since the voice stop', () => {
        const spy = vi.fn((_since: number): { at: number; text: string }[] => []);
        shortQuestionVote({ ...base, spareCalls: spy });
        expect(spy).toHaveBeenCalledWith(1000);
    });
});

describe('main.ts wiring', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'main.ts'), 'utf8');
    it('the fragment drop gets the vote, from the VAD state and the arbiter', () => {
        expect(src).toContain('if (dropsAsLiveFragment(d, vote)) {');
        expect(src).toContain("shortQuestionVote({ env: process.env.NATIVELY_SHORT_Q_VOTE, speaking: this.interviewerVad?.speaking() === true, voiceOffAt: this.lastVoiceOffAt, now: Date.now(), claim: d.question, spareCalls: (since) => this.routerArbiter.spareCalls(since), answered: () => this.chipDeduper.answeredTexts() })");
    });
});
