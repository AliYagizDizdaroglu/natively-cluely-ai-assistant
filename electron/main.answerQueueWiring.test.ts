import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/**
 * main.ts cannot be imported in a test (it starts the app), so the wiring the pure seams cannot see is pinned by its source shape
 * (bundle-2 QI4): where the queue is cleared, where the commit moves, where tokens and ends are fed, the startup lines, the typed hold.
 * The behaviour behind each line is tested in answerQueue.test.ts / turnFeed.test.ts.
 */
const main = fs.readFileSync(path.resolve(__dirname, 'main.ts'), 'utf8');
const ipc = fs.readFileSync(path.resolve(__dirname, 'ipcHandlers.ts'), 'utf8');

/** The body of `name(...) {` up to the next method at the same indentation. */
function body(src: string, signature: RegExp): string {
    const m = signature.exec(src);
    expect(m, `${signature} not found`).not.toBeNull();
    const start = m!.index;
    const next = src.indexOf('\n  }\n', start);
    return src.slice(start, next + 5);
}

describe('answer queue wiring in main.ts', () => {
    it('resetTurn() clears the queue; meeting end and a Live mode that leaves auto both go through resetTurn()', () => {
        expect(body(main, /private resetTurn\(\): void \{/)).toContain("this.answerQueue?.clear('reset')");
        expect(body(main, /public setLiveMode\(/)).toMatch(/if \(next !== 'auto'\) this\.resetTurn\(\)/);
        expect(main).toMatch(/this\.googleSTT\?\.finalize\?\.\(\);\s*this\.googleSTT_User|this\.resetTurn\(\);\s*\n\s*this\.googleSTT\?\.finalize/);
    });

    it('the answer branch commits through the queue; the dedup mark stays at submit; a dropped entry un-marks', () => {
        const b = body(main, /private dispatchDetection\(d: DetectionInput\): void \{/);
        const markAt = b.indexOf('this.chipDeduper.markAnswered(verdict.id)');
        const commitAt = b.indexOf('commitAnswer(this.answerQueue, d.turnId');
        expect(markAt).toBeGreaterThan(-1);
        expect(commitAt).toBeGreaterThan(markAt);
        expect(b).toContain('this.chipDeduper.unmarkAnswered(dedupId)');
        // the six commit effects are no longer inline in the answer branch
        const tail = b.slice(markAt);
        for (const inline of ["this.broadcast('live-question'", 'this.turn.answered(', 'this.liveRouter?.noteAnswered()', 'this.routerWiring.answered(', 'this.answerOutcome.dispatched(', 'void this.answerDetection(']) {
            expect(tail, inline).not.toContain(inline);
        }
    });

    it('the supersede branch goes through commitSupersede with an in-place and a fresh start, extending the dedup entry at supersede time', () => {
        const b = body(main, /private actOnTurn\(d: TurnDecision\): void \{/);
        expect(b).toContain('commitSupersede(this.answerQueue, input.turnId');
        expect(b).toContain("answerStart(deps, input, this.turnDedupId, 'inPlace')");
        expect(b).toContain("answerStart(deps, input, this.turnDedupId, 'fresh')");
        expect(b.indexOf('this.chipDeduper.extend(')).toBeLessThan(b.indexOf('commitSupersede('));
    });

    it('tokens and ends are fed to the queue only for turn-keyed answers', () => {
        expect(main).toContain('if (turnId != null) this.answerQueue?.token(turnId)');
        expect(main).toContain('if (turnId != null) this.answerQueue?.ended(turnId, kind)');
    });

    it('a whisper stale-mark drop is offered to the rescue seam, with a tick on revive', () => {
        const b = body(main, /private dispatchDetection\(d: DetectionInput\): void \{/);
        const at = b.indexOf("dup.reason === 'stale-mark' && staleDrop(this.turn, d, this.turnRescueOn");
        expect(at).toBeGreaterThan(-1);
        expect(b.slice(at, at + 400)).toContain('this.turnTick()');
    });

    it('the turn machine gets seal and rescue from the env readers; the queue is null when NATIVELY_ANSWER_QUEUE=0', () => {
        expect(main).toMatch(/createInterviewerTurn\(turnConstantsFromEnv\(\), undefined, \{ revive: turnReviveEnabled\(\), seal: turnSealEnabled\(\), rescue: this\.turnRescueOn, split: \(\) => this\.spotter !== null \}\)/);
        expect(main).toMatch(/answerQueue: AnswerQueue \| null = answerQueueEnabled\(\)/);
    });

    it('the startup block prints every new line', () => {
        for (const fn of ['describeTurnSealAtStartup', 'describeTurnRescueAtStartup', 'describeAnswerQueueAtStartup', 'describeAnswerCapAtStartup', 'describeAnswerStallAtStartup', 'describeAnswerStartStallAtStartup', 'describeEarSilenceAtStartup']) {
            expect(main, fn).toContain(`console.log(${fn}())`);
        }
    });

    it('I1 the queue gets the no-first-token bound and the engine abort (any answer path)', () => {
        expect(main).toContain('startStallMs: answerStartStallMs(),');
        expect(main).toContain('onNoFirstToken: (turnId) => { this.intelligenceManager.abortCurrentAnswer();');
    });

    it('m4 (review) the other manual modes hold the queue like a typed question and always release it', () => {
        for (const channel of ['generate-clarify', 'generate-code-hint', 'generate-brainstorm', 'generate-follow-up', 'generate-recap', 'generate-follow-up-questions', 'submit-manual-question']) {
            const at = ipc.indexOf(`"${channel}"`);
            expect(at, channel).toBeGreaterThan(-1);
            const seg = ipc.slice(at, at + 1800);
            expect(seg, channel).toContain('appState.holdAnswerQueueForTyped()');
            expect(seg, channel).toContain('releaseQueue();');
        }
    });

    it('typed/manual answers hold the queue and always release it', () => {
        for (const channel of ['generate-what-to-say', 'answer-detected-question', 'answer-now-fast']) {
            const at = ipc.indexOf(`"${channel}"`);
            expect(at, channel).toBeGreaterThan(-1);
            const seg = ipc.slice(at, at + 2600);
            expect(seg, channel).toContain('appState.holdAnswerQueueForTyped()');
            expect(seg, channel).toContain('releaseQueue();');
        }
    });
});

describe('Live-fragment drop wiring in main.ts', () => {
    it('dispatchDetection decides the Live-fragment drop through dropsAsLiveFragment, not the old inline test', () => {
        const b = body(main, /private dispatchDetection\(d: DetectionInput\): void \{/);
        expect(b).toContain('dropsAsLiveFragment(d)');
        expect(b).not.toContain("d.source === 'live' && !d.followUp && isFragment(d.question)");
    });
});

describe('stuck-Live watchdog wiring in main.ts', () => {
    it('the dispatch case notes a detector-only question only when the turn has no Live text; the supersede case does not', () => {
        const b = body(main, /private actOnTurn\(d: TurnDecision\): void \{/);
        const dispatchAt = b.indexOf("case 'dispatch'");
        const supersedeAt = b.indexOf("case 'supersede'");
        expect(dispatchAt).toBeGreaterThan(-1);
        expect(supersedeAt).toBeGreaterThan(dispatchAt);
        const call = 'if (d.live.length === 0 && !d.follows) this.liveRouter?.noteDetectorOnlyQuestion()';
        expect(b.slice(dispatchAt, supersedeAt)).toContain(call);
        expect(b.slice(supersedeAt)).not.toContain('noteDetectorOnlyQuestion');
    });
});
