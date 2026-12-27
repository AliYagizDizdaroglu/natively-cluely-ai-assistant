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
        expect(lines.slice(s + 1, s + 11)).toContain('void qwenMeetingStart();');
        // q4-default C8: the resources line at every meeting start is fire-and-forget (an await would put the probe on the critical path)
        expect(lines.slice(s + 1, s + 11)).toContain('void meetingResourcesLine().then((line) => console.log(line));');
        expect(count(/^void meetingResourcesLine\(\)\.then\(\(line\) => console\.log\(line\)\);$/)).toBe(1);
        expect(count(/await meetingResourcesLine/)).toBe(0);
        const e = lines.findIndex((l) => l === 'this.processingHelper.getLLMHelper().stopWarmthHeartbeat();');
        expect(lines.slice(e + 1, e + 5)).toContain('void qwenMeetingEnd();');
        expect(count(/^void qwenMeetingStart\(\);$/)).toBe(1);
        expect(count(/^void qwenMeetingEnd\(\);$/)).toBe(1);   // endMeeting (before-quit uses qwenQuitRelease)
        expect(count(/await qwenMeeting(Start|End)/)).toBe(0);
    });
});

describe('main.ts wiring: release at quit (review 5a, follow-up C2)', () => {
    it('before-quit holds the first quit for the capped release, before any other cleanup (a quit with a meeting open never reaches endMeeting)', () => {
        const q = lines.findIndex((l) => l === 'app.on("before-quit", (event) => {');
        expect(q).toBeGreaterThan(-1);
        const end = lines.findIndex((l, i) => i > q && l === '})');
        const body = lines.slice(q, end);
        const gate = body.indexOf('if (qwenQuitRelease(event, () => app.quit())) return;');
        expect(gate).toBeGreaterThan(-1);
        expect(gate).toBeLessThan(body.indexOf('appState.setQuitting(true);'));
        expect(body).not.toContain('void qwenMeetingEnd();');
        expect(count(/^void qwenMeetingEnd\(\);$/)).toBe(1);   // endMeeting only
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

describe('main.ts wiring: answer-guard drill (q4-1210 Task 4)', () => {
    it('armed once in startMeeting right after the Gemini-fail drill, with the packaged / harness gates; cleared once at endMeeting', () => {
        expect(count(/^armGuardDrill\(process\.env\.NATIVELY_DRILL_GUARD, \{ packaged: app\.isPackaged, harness: process\.env\.NATIVELY_AUTOSTART_MEETING === '1' \}\);$/)).toBe(1);
        const a = lines.findIndex((l) => l.startsWith('armGuardDrill('));
        expect(lines[a - 1]).toBe('if (process.env.NATIVELY_DRILL_GUARD) {');
        expect(lines.slice(0, a).lastIndexOf('armGeminiFailDrill(process.env.NATIVELY_DRILL_GEMINI_FAIL, { packaged: app.isPackaged, harness: process.env.NATIVELY_AUTOSTART_MEETING === \'1\', qwenOn: qwenFallbackEnabled(), breakerN: qwenBreakerN() });')).toBeGreaterThan(-1);
        expect(count(/^clearGuardDrill\(\);$/)).toBe(1);
        const c = lines.findIndex((l) => l === 'clearGeminiFailDrill();');
        expect(lines[c + 1]).toBe('clearGuardDrill();');
    });
});

describe('main.ts wiring: local llama (q4-1210 Task 8)', () => {
    it('the two startup lines sit inside the refusing try right after the qwen lines; cleanup is not awaited; the exit hook kills the server', () => {
        const i = lines.findIndex((l) => l === 'for (const line of describeQwenFallbackAtStartup()) console.log(line)');
        expect(lines[i + 1]).toBe('for (const line of describeAnswerGuardAtStartup()) console.log(line)');
        expect(lines[i + 2]).toBe('for (const line of describeLocalLlamaAtStartup()) console.log(line)');
        const catchAt = lines.findIndex((l, k) => k > i && l.startsWith('} catch (e) {'));
        const cleanup = lines.findIndex((l) => /^void llamaStartupCleanup\(\)/.test(l));
        const exitHook = lines.findIndex((l) => l === "process.on('exit', () => killLlamaSync())");
        expect(cleanup).toBeGreaterThan(catchAt);   // after the refusal: a refused start runs no cleanup
        expect(exitHook).toBeGreaterThan(-1);
        expect(lines.filter((l) => /llamaStartupCleanup\(/.test(l))).toHaveLength(1);
    });
});