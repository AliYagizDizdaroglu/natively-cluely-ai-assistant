import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { guardChatStream, guardChatText, type ChatPath } from './answerGuardChat';
import { ANSWER_GUARD_ENV, guardAnswerHead, type GuardCtl } from './answerGuard';

/**
 * q4-1212 T2 (+ fix round 1): the answer guard on the typed and screenshot answers (gemini-chat-stream, gemini-chat, analyze-image-file,
 * and the code hint, brainstorm and follow-up refine streams). Nothing real is called: the streams are injected. vitest.setup.ts pins the
 * guard OFF for the suite, so this file turns it on and restores it.
 *
 * Controller ruling: the patterns were calibrated on spoken answers only, and a typed answer may legitimately start "The interviewer asked...".
 * So on these paths: meta_subject is observed (logged, never held, never changed); a "Thinking..." head is stripped; an error object is never
 * shown as the whole answer's head... and a final trip (nothing left) passes the ORIGINAL text, never a no-answer message.
 */
const saved = process.env[ANSWER_GUARD_ENV];
beforeEach(() => { process.env[ANSWER_GUARD_ENV] = '1'; });
afterEach(() => { if (saved === undefined) delete process.env[ANSWER_GUARD_ENV]; else process.env[ANSWER_GUARD_ENV] = saved; });

async function* gen(...chunks: string[]): AsyncGenerator<string> { for (const c of chunks) yield c; }
async function run(p: ChatPath, ...chunks: string[]): Promise<{ out: string[]; log: string[] }> {
    const log: string[] = [];
    const out: string[] = [];
    for await (const t of guardChatStream(gen(...chunks), p, (l) => log.push(l))) out.push(t);
    return { out, log };
}

const CLEAN = 'Caching stores results so a repeat call is fast.\n\nIt trades memory for time, and it needs an eviction rule.';
const SUBJECT = 'The interviewer asked about your experience with distributed systems, and you led the migration.';   // a recall answer
const SUBJECT_PLAN = 'The user is asking about caching.\n\nCaching stores results so a repeat call is fast.';
const THINK = 'Thinking...\n\nCaching stores results so a repeat call is fast.';
const THINK_ONLY = 'Thinking... the question is about caching, so I will explain it.';
const ERR = '{"error": {"code": 503, "message": "overloaded"}}';
const FENCED = '```json\n{"error": {"code": 503, "message": "overloaded"}}\n```\n\nThat is what an overloaded response looks like.';

describe.each<ChatPath>(['typed', 'screenshot'])('guardChatStream, path=%s', (p) => {
    it('a clean answer passes byte-identical, split three ways', async () => {
        for (const split of [[CLEAN], [CLEAN.slice(0, 7), CLEAN.slice(7)], [CLEAN.slice(0, 3), CLEAN.slice(3, 60), CLEAN.slice(60)]]) {
            const { out, log } = await run(p, ...split);
            expect(out.join('')).toBe(CLEAN);
            expect(log).toHaveLength(1);
            expect(log[0]).toMatch(new RegExp(`^guard: pass held=\\d+c \\d+ms path=${p}$`));
        }
    });
    it('rule 1: a meta_subject answer passes byte-identical, logged action=observe', async () => {
        for (const text of [SUBJECT, SUBJECT_PLAN]) {
            const { out, log } = await run(p, text.slice(0, 12), text.slice(12));
            expect(out.join('')).toBe(text);
            expect(log.filter((l) => l.includes('kind='))).toEqual([`guard: trip kind=meta_subject action=observe path=${p}`]);
        }
    });
    it('rule 5: a meta_subject head is not held: chunk 1 reaches the consumer before chunk 2 is pulled', async () => {
        let pulled = 0;
        async function* src(): AsyncGenerator<string> { for (const c of ['The interviewer ', 'asked about databases.']) { pulled++; yield c; } }
        const it = guardChatStream(src(), p, () => {});
        const first = await it.next();
        expect(first.value).toBe('The interviewer ');
        expect(pulled).toBe(1);
        for await (const _ of it) { /* drain */ }
    });
    it('rule 2: a thinking head is stripped and the rest streams', async () => {
        const { out, log } = await run(p, THINK.slice(0, 6), THINK.slice(6));
        expect(out.join('')).toBe('Caching stores results so a repeat call is fast.');
        expect(log).toEqual([expect.stringMatching(new RegExp(`^guard: trip kind=meta_thinking head=\\d+c held=\\d+ms action=strip path=${p}$`))]);
    });
    it('rule 3: a json fence that opens with {"error": is content and passes byte-identical', async () => {
        const { out, log } = await run(p, FENCED.slice(0, 4), FENCED.slice(4, 30), FENCED.slice(30));
        expect(out.join('')).toBe(FENCED);
        expect(log.filter((l) => l.includes('trip'))).toEqual([]);
    });
    it('rule 3 (review m6): a fence after leading whitespace or a newline is content too, with no false trip', async () => {
        for (const text of ['\n' + FENCED, '  ' + FENCED]) {
            const { out, log } = await run(p, text.slice(0, 5), text.slice(5));
            expect(out.join('')).toBe(text);
            expect(log.filter((l) => l.includes('trip'))).toEqual([]);
        }
    });
    it('rule 4: a final trip passes the ORIGINAL text, logged final-passthrough (thinking with nothing left)', async () => {
        const { out, log } = await run(p, THINK_ONLY.slice(0, 9), THINK_ONLY.slice(9));
        expect(out.join('')).toBe(THINK_ONLY);
        expect(log).toEqual([expect.stringMatching(new RegExp(`action=final-passthrough path=${p}$`))]);
    });
    it('rule 3+4: an error object that is the whole head is not shown as a no-answer: the original passes and the rest of the stream follows', async () => {
        const { out, log } = await run(p, ERR.slice(0, 10), ERR.slice(10), ' and more text that came later');
        expect(out.join('')).toBe(`${ERR} and more text that came later`);
        expect(log).toEqual([expect.stringMatching(new RegExp(`^guard: trip kind=error_object head=\\d+c held=\\d+ms action=final-passthrough path=${p}$`))]);
    });
    it('the no-answer message is gone from these paths', async () => {
        for (const text of [THINK_ONLY, ERR, SUBJECT, 'The user is asking about caching.']) {
            const { out } = await run(p, text);
            expect(out.join('')).not.toContain('[No answer');
        }
    });
    it('the guard off (NATIVELY_ANSWER_GUARD=0) passes everything unchanged and logs nothing', async () => {
        process.env[ANSWER_GUARD_ENV] = '0';
        const { out, log } = await run(p, THINK.slice(0, 6), THINK.slice(6));
        expect(out).toEqual([THINK.slice(0, 6), THINK.slice(6)]);
        expect(log).toEqual([]);
    });
    it('model-source sentinels reach the consumer and do not make the guard decide early', async () => {
        const { out } = await run(p, '__model_source:gemini-3.5-flash-lite__', 'Thinking...\n\n', 'Real answer.');
        expect(out.join('')).toBe('__model_source:gemini-3.5-flash-lite__Real answer.');
    });
    it('an error from the source still propagates', async () => {
        async function* boom(): AsyncGenerator<string> { yield 'Fine so far. '; throw new Error('socket closed'); }
        const got: string[] = [];
        await expect((async () => { for await (const t of guardChatStream(boom(), p, () => {})) got.push(t); })()).rejects.toThrow('socket closed');
        expect(got.join('')).toBe('Fine so far. ');
    });
    it('a consumer that stops early closes the source', async () => {
        let closed = false;
        async function* src(): AsyncGenerator<string> { try { yield 'Clean start of an answer. '; yield 'more '; yield 'more'; } finally { closed = true; } }
        for await (const _ of guardChatStream(src(), p, () => {})) break;
        expect(closed).toBe(true);
    });
});

describe.each<ChatPath>(['typed', 'screenshot'])('guardChatText (gemini-chat, analyze-image-file), path=%s', (p) => {
    it('clean text is returned identical', async () => {
        expect(await guardChatText(CLEAN, p, () => {})).toBe(CLEAN);
    });
    it('a meta_subject answer is returned identical and observed', async () => {
        const log: string[] = [];
        expect(await guardChatText(SUBJECT_PLAN, p, (l) => log.push(l))).toBe(SUBJECT_PLAN);
        expect(log.filter((l) => l.includes('action=observe'))).toHaveLength(1);
    });
    it('a thinking head is stripped', async () => {
        expect(await guardChatText(THINK, p, () => {})).toBe('Caching stores results so a repeat call is fast.');
    });
    it('a final trip returns the original text', async () => {
        expect(await guardChatText(THINK_ONLY, p, () => {})).toBe(THINK_ONLY);
        expect(await guardChatText(ERR, p, () => {})).toBe(ERR);
    });
    it('a fenced json error is returned identical', async () => {
        expect(await guardChatText(FENCED, p, () => {})).toBe(FENCED);
    });
    it('guard off returns the text unchanged', async () => {
        process.env[ANSWER_GUARD_ENV] = '0';
        expect(await guardChatText(THINK, p, () => {})).toBe(THINK);
    });
    it('empty text stays empty (the handler has its own empty message)', async () => {
        expect(await guardChatText('', p, () => {})).toBe('');
    });
});

describe('the core options leave the spoken path as it was', () => {
    // Defaults: no options -> the held/strip/trip behaviour of the spoken path (the existing answerGuard.test.ts stays untouched and green).
    const ctl = (): GuardCtl => ({ mode: () => 'strip' });
    const drain = async (...chunks: string[]) => { let o = ''; for await (const t of guardAnswerHead(gen(...chunks), ctl())) o += t; return o; };
    it('without options a meta_subject head is still stripped, and a fenced error still trips', async () => {
        expect(await drain(SUBJECT_PLAN)).toBe('Caching stores results so a repeat call is fast.');
        await expect(drain(FENCED)).rejects.toThrow(/error_object/);
    });
});

/**
 * ipcHandlers.ts and IntelligenceEngine.ts register against the Electron runtime and have no unit harness (see ipcHandlers.typedPrompt.test.ts),
 * so the wiring is pinned in the source text: each path must name the guard, with the right path label.
 */
describe('the handlers are wired to the guard', () => {
    const read = (f: string) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
    const ipc = read('ipcHandlers.ts');
    const engine = read('IntelligenceEngine.ts');
    const block = (src: string, start: string, end: string): string => {
        const a = src.indexOf(start), b = src.indexOf(end, a + 1);
        expect(a).toBeGreaterThan(-1);
        expect(b).toBeGreaterThan(a);
        return src.slice(a, b);
    };
    it('analyze-image-file guards its text as a screenshot answer', () => {
        expect(block(ipc, 'safeHandle("analyze-image-file"', 'safeHandle("gemini-chat"')).toMatch(/guardChatText\([^)]*'screenshot'\)/);
    });
    it('gemini-chat guards its text, screenshot when images are attached', () => {
        expect(block(ipc, 'safeHandle("gemini-chat",', 'let _chatStreamId')).toMatch(/guardChatText\([\s\S]*imagePaths\?\.length \? 'screenshot' : 'typed'\)/);
    });
    it('gemini-chat-stream wraps the one stream the loop reads, before the loop', () => {
        const stream = block(ipc, 'safeHandle("gemini-chat-stream"', 'safeHandle("quit-app"');
        const wrap = stream.indexOf("guardChatStream(stream!, imagePaths?.length ? 'screenshot' : 'typed')");
        expect(wrap).toBeGreaterThan(-1);
        expect(wrap).toBeLessThan(stream.indexOf('for await (const token of stream!)'));
        expect(stream.match(/guardChatStream\(/g)).toHaveLength(1);
    });
    it('code hint and brainstorm wrap their stream as a screenshot answer, follow-up refine as a typed one', () => {
        expect(block(engine, 'async runCodeHint', 'for await (const token of stream)')).toMatch(/guardChatStream\(\s*this\.codeHintLLM\.generateStream\([\s\S]*?\),\s*'screenshot'\s*\)/);
        const followUp = block(engine, 'const stream = guardChatStream(this.followUpLLM', 'for await (const token of stream)');
        expect(block(engine, 'async runBrainstorm', 'for await (const token of stream)')).toMatch(/guardChatStream\(this\.brainstormLLM\.generateStream\(context, imagePaths\), 'screenshot'\)/);
        expect(followUp).toMatch(/guardChatStream\(/);
        expect(followUp).toMatch(/'typed'\s*\)/);
    });
});
