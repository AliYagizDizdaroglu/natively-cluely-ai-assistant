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

describe('main.ts wiring: qwen fallback startup (T21)', () => {
    it('the startup lines are logged inside the refusing try, right after the hedge line', () => {
        const i = lines.findIndex((l) => l === 'console.log(describeVerbalHedgeAtStartup())');
        expect(lines[i + 1]).toBe('for (const line of describeQwenFallbackAtStartup()) console.log(line)');
        expect(count(/describeQwenFallbackAtStartup/)).toBe(2);   // the import and the call
        // the try's catch refuses to start on a bad value
        const tryAt = lines.lastIndexOf('try {', i);
        const catchAt = lines.findIndex((l, k) => k > i && l.startsWith('} catch (e) {'));
        expect(tryAt).toBeGreaterThan(-1);
        expect(lines.slice(catchAt, catchAt + 3).join(' ')).toMatch(/refusing to start[\s\S]*app\.exit\(1\)/);
    });
});
