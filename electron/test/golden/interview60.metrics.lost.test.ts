import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
// @ts-ignore — untyped ESM harness module
import { computeRunFromFiles, GATE } from './interview60.metrics.mjs';

/**
 * STT gate: a lost utterance needs >= 2 normalized content words (2026-11-26).
 * Five empty finals, each after its own partial, spaced > 12 s apart so each
 * only sees its own partial. Synthetic text only.
 */
describe('lost utterances: one-word partials are reported, not counted', () => {
    const T0 = Date.parse('2026-01-01T00:00:00.000Z');
    const iso = (ms: number) => new Date(ms).toISOString();
    const dg = (at: number, final: boolean, text: string) => `${iso(T0 + at)} [LOG] [DeepgramStreaming] Transcript event — isFinal=${final}, text="${text}"`;
    let dir = '';
    let m: any;

    beforeAll(() => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), 'i60-lost-'));
        const timeline = {
            startedAt: iso(T0 - 1000), startedMs: T0 - 1000,
            startDebug: 0, endDebug: 1e9, startDiag: 0, endDiag: 1e9,
            endedAt: iso(T0 + 200000),
            items: [{ id: 'S1', kind: 'spoken', q: 'Describe your approach to caching.', playedAt: T0, clipSecs: 0 }],
        };
        const dbgLines = [
            // one content word, never finalized -> dropped, not lost
            dg(10000, false, 'kubernetes'), dg(11000, true, ''),
            // two content words, never finalized -> lost
            dg(40000, false, 'kubernetes cluster'), dg(41000, true, ''),
            // resolved by a later non-empty final -> resolved (no change)
            dg(70000, false, 'explain the eviction policy tradeoffs'), dg(71000, true, ''), dg(73000, true, 'Explain the eviction policy tradeoffs please.'),
            // non-word partial: "uh" has 0 content words (<= 2 chars) -> dropped, not lost
            dg(100000, false, 'uh'), dg(101000, true, ''),
            // short words around one content word: still one content word -> dropped
            dg(130000, false, 'so it is kubernetes'), dg(131000, true, ''),
        ];
        fs.writeFileSync(path.join(dir, 'interview60.timeline.json'), JSON.stringify(timeline));
        fs.writeFileSync(path.join(dir, 'natively_debug.log'), dbgLines.join('\n') + '\n');
        fs.writeFileSync(path.join(dir, 'verbal-diag.log'), '');
        m = computeRunFromFiles({
            debugLog: path.join(dir, 'natively_debug.log'),
            diagLog: path.join(dir, 'verbal-diag.log'),
            timelinePath: path.join(dir, 'interview60.timeline.json'),
            answersPath: path.join(dir, 'never-written.json'),
        });
    });
    afterAll(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); });

    it('counts only the 2+ word partial as lost', () => { expect(m.lostUtterances).toBe(1); });
    it('reports the one-word and non-word partials as dropped', () => { expect(m.droppedOneWordPartials).toBe(3); });
    it('leaves the resolved count alone', () => { expect(m.resolvedEmptyFinals).toBe(1); });
    it('shows the dropped count in the gate text', () => {
        const row = GATE.find((r: any) => r.key === 'stt');
        expect(row.show(m)).toContain('3 one-word partials dropped');
    });
});
