import { describe, it, expect } from 'vitest';
import { mentionsScreen } from './screenReference';
import { createInterviewerTurn, DEFAULT_TURN_CONSTANTS } from './interviewerTurn';

// after8 (2026-09-07): the three "on screen" cues were answered from the transcript
// (C02 replayed the previous Docker answer) because nothing captured the screen.
describe('mentionsScreen — the interviewer points at something on screen', () => {
    it('is true for the flight cues', () => {
        expect(mentionsScreen('Now take a look at this problem on screen and walk me through how you would solve it.')).toBe(true);
        expect(mentionsScreen('Here is another one on screen. Take a look and talk me through your approach.')).toBe(true);
        expect(mentionsScreen('Last one on screen. Walk me through it, and mention the time complexity.')).toBe(true);
        expect(mentionsScreen("Take a look at this problem on screen and talk me through your approach.")).toBe(true);
        expect(mentionsScreen('Can you solve the problem on the screen?')).toBe(true);
        expect(mentionsScreen("I've shared my screen — walk me through this code.")).toBe(true);
    });
    it('is false for spoken questions that happen to mention images, looking or problems', () => {
        expect(mentionsScreen('The same image behaves differently on your laptop and in the cluster. How do you track that down?')).toBe(false);
        expect(mentionsScreen('A SageMaker endpoint serving ten thousand requests per second has p99 latency creeping up. How do you diagnose and fix it?')).toBe(false);
        expect(mentionsScreen('What problem does infrastructure as code actually solve?')).toBe(false);
        expect(mentionsScreen('How would you look for data drift in a model that is already running in production?')).toBe(false);
        expect(mentionsScreen('')).toBe(false);
    });
});

// Flights g1, g1p1, o1 (25-26 Dec 2026), item E05: a declined "I'm going to share my screen" stays in the open turn
// and is joined to the next spoken question, which then took a screenshot. All texts here are made up.
describe('an announced screen share', () => {
    const ASIDE = "I'm going to share my screen.";
    const NEXT = 'How do you handle a rollback?';

    it('does not point the next spoken question at the screen, through the turn machine', () => {
        const turn = createInterviewerTurn(DEFAULT_TURN_CONSTANTS, undefined, { revive: true });
        turn.final(ASIDE, 1000);
        const asked = turn.tick(3000);
        expect(asked.kind).toBe('classify');
        turn.detected('whisper', 3100, 'not-a-question', turn.snapshot().id!, 1);
        turn.final(NEXT, 9000);
        turn.detected('whisper', 9100);
        const sent = turn.tick(12000);
        expect(sent.kind === 'dispatch' && sent.text).toBe(`${ASIDE} ${NEXT}`);
        expect(mentionsScreen(`${ASIDE} ${NEXT}`, {})).toBe(false);
    });
    it('is nothing by itself either', () => {
        for (const q of [ASIDE, 'Let me share my screen.', 'I will screen share in a second.']) expect(mentionsScreen(q, {})).toBe(false);
    });
    it('still counts when the words point at what is shown, or ask for code', () => {
        for (const rest of ['How would you solve this?', 'What is wrong here?', 'Take a look.', 'Write a function that reverses a list.']) {
            expect(mentionsScreen(`${ASIDE} ${rest}`, {})).toBe(true);
        }
    });
    it('leaves a request that names the screen alone', () => {
        for (const q of ['Look at the problem on the screen.', 'Look at the problem on my screen.', 'Can you share your screen?', `${ASIDE} Solve the problem on the screen.`]) {
            expect(mentionsScreen(q, {})).toBe(true);
        }
    });
    it('NATIVELY_SCREEN_ANNOUNCE=0 is the rule before', () => {
        expect(mentionsScreen(`${ASIDE} ${NEXT}`, { NATIVELY_SCREEN_ANNOUNCE: '0' })).toBe(true);
    });
});
