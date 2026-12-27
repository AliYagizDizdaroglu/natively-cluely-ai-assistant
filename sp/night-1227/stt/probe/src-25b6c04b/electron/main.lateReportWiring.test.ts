import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/** D1: main.ts wires the late-report drop between the duplicate check and the mark, and tells the turn about interviewer interims. */
const src = fs.readFileSync(path.resolve(__dirname, 'main.ts'), 'utf8').replace(/\r\n/g, '\n');

describe('main.ts late-report wiring', () => {
    it('lateReportDrop runs after answeredDuplicate and before the claim touches the turn', () => {
        const dup = src.indexOf('this.chipDeduper.answeredDuplicate(');
        const late = src.indexOf('if (lateReportDrop(this.turn, d, now, (line) => console.log(line))) return;');
        const claim = src.indexOf('this.turn.liveClaim(');
        expect(dup).toBeGreaterThan(0);
        expect(late).toBeGreaterThan(dup);
        expect(claim).toBeGreaterThan(late);
    });

    it('a non-empty interviewer interim reaches the turn', () => {
        expect(src).toMatch(/if \(!segment\.isFinal && speaker === 'interviewer' && segment\.text\.trim\(\)\) this\.turn\.interim\(\);/);
    });
});

describe('main.ts late-report wiring: the answer due mark (F1)', () => {
    it('set where the answer is committed (answer branch and supersede)', () => {
        const due = 'if (d.turnId != null) this.turn.answerDue(d.turnId, Date.now());';
        expect(src.indexOf(due)).toBeGreaterThan(0);
        expect(src.indexOf(due)).toBeLessThan(src.indexOf('commitAnswer(this.answerQueue, d.turnId'));
        const sup = 'if (input.turnId != null) this.turn.answerDue(input.turnId, Date.now());';
        expect(src.indexOf(sup)).toBeGreaterThan(0);
        expect(src.indexOf(sup)).toBeLessThan(src.indexOf('commitSupersede(this.answerQueue'));
    });

    it('taken back wherever the deduper is un-marked', () => {
        const unmarks = src.match(/this\.chipDeduper\.unmarkAnswered\(\w+\);\n\s*(?:if \(\w+(?:\.turnId)? != null\) )?this\.turn\.answerFailed\((?:d\.)?turnId, Date\.now\(\)\);/g) ?? [];
        expect(unmarks).toHaveLength((src.match(/this\.chipDeduper\.unmarkAnswered\(/g) ?? []).length);
    });
    it('an answer aborted for no first token counts as failed, so a re-report of its question is not a late one', () => {
        expect(src).toMatch(/onNoFirstToken: \(turnId\) => \{ this\.intelligenceManager\.abortCurrentAnswer\(\); this\.turn\.answerFailed\(turnId, Date\.now\(\)\); \},/);
    });
});
