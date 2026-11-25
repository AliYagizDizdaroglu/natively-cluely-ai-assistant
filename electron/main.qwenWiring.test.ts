import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/**
 * SPEC-qwen-fallback sections 5-6: main.ts has no unit harness, so its wiring is pinned on the source text (like
 * main.bundle1Wiring.test.ts). The behaviour behind each line has its own test (qwenFallback.test.ts, qwenFallbackMeeting.test.ts).
 */
const src = fs.readFileSync(path.join(__dirname, 'main.ts'), 'utf8');
const lines = src.split('\n').map((l) => l.trim());
const count = (re: RegExp) => lines.filter((l) => re.test(l)).length;

describe('main.ts wiring: qwen fallback meeting scope (T20)', () => {
    it('startMeeting calls qwenMeetingStart (not awaited) right after the warmth heartbeat starts; endMeeting calls qwenMeetingEnd after it stops', () => {
        const s = lines.findIndex((l) => l === 'this.processingHelper.getLLMHelper().startWarmthHeartbeat();');
        expect(lines.slice(s + 1, s + 8)).toContain('void qwenMeetingStart();');
        const e = lines.findIndex((l) => l === 'this.processingHelper.getLLMHelper().stopWarmthHeartbeat();');
        expect(lines.slice(e + 1, e + 5)).toContain('void qwenMeetingEnd();');
        expect(count(/^void qwenMeetingStart\(\);$/)).toBe(1);
        expect(count(/^void qwenMeetingEnd\(\);$/)).toBe(2);   // endMeeting and before-quit
        expect(count(/await qwenMeeting(Start|End)/)).toBe(0);
    });
});

describe('main.ts wiring: release at quit (review 5a)', () => {
    it('before-quit calls qwenMeetingEnd (a quit with a meeting open never reaches endMeeting)', () => {
        const q = lines.findIndex((l) => l === 'app.on("before-quit", (event) => {');
        expect(q).toBeGreaterThan(-1);
        const end = lines.findIndex((l, i) => i > q && l === '})');
        expect(lines.slice(q, end)).toContain('void qwenMeetingEnd();');
        expect(count(/^void qwenMeetingEnd\(\);$/)).toBe(2);
    });
});

describe('main.ts wiring: Gemini-fail drill (T18)', () => {
    it('armed once in startMeeting (not inside the live-mode block), with the packaged / harness / fallback-flag gates; cleared at endMeeting', () => {
        expect(count(/^armGeminiFailDrill\(process\.env\.NATIVELY_DRILL_GEMINI_FAIL, \{ packaged: app\.isPackaged, harness: process\.env\.NATIVELY_AUTOSTART_MEETING === '1', qwenOn: qwenFallbackEnabled\(\), breakerN: qwenBreakerN\(\) \}\);$/)).toBe(1);
        const s = lines.findIndex((l) => l === 'void qwenMeetingStart();');
        expect(lines[s + 1]).toBe('// NATIVELY_DRILL_GEMINI_FAIL (harness only; refused unless the fallback is on): armed for every live mode, ordinal back to 0.');
        expect(lines[s + 2]).toBe('if (process.env.NATIVELY_DRILL_GEMINI_FAIL) {');
        expect(count(/^clearGeminiFailDrill\(\);$/)).toBe(1);
    });
});

describe('main.ts wiring: qwen fallback startup (T21)', () => {
    it('the startup lines are logged inside the refusing try, right after the hedge line', () => {
        const i = lines.findIndex((l) => l === 'console.log(describeVerbalHedgeAtStartup())');
        expect(lines[i + 1]).toBe('for (const line of describeQwenFallbackAtStartup()) console.log(line)');
        expect(count(/describeQwenFallbackAtStartup/)).toBe(2);   // the import and the call (the meeting-scope calls are pinned below)
        // the try's catch refuses to start on a bad value
        const tryAt = lines.lastIndexOf('try {', i);
        const catchAt = lines.findIndex((l, k) => k > i && l.startsWith('} catch (e) {'));
        expect(tryAt).toBeGreaterThan(-1);
        expect(lines.slice(catchAt, catchAt + 3).join(' ')).toMatch(/refusing to start[\s\S]*app\.exit\(1\)/);
    });
});
