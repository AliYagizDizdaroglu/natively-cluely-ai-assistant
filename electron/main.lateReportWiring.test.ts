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
