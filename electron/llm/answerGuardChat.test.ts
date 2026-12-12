import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { guardChatStream, guardChatText, chatNoAnswer, type ChatPath } from './answerGuardChat';
import { ANSWER_GUARD_ENV } from './answerGuard';
import { NO_ANSWER_SENTINEL } from './WhatToAnswerLLM';

/**
 * q4-1212 T2: the answer guard on the typed and screenshot answers (gemini-chat-stream, gemini-chat, analyze-image-file).
 * Nothing real is called: the streams are injected. vitest.setup.ts pins the guard OFF for the suite, so this file turns it on and restores it.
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
const META = 'The user is asking about caching.\n\nCaching stores results so a repeat call is fast.';
const METAS_ONLY = 'The user is asking about caching.';
const ERR = '{"error": {"code": 503, "message": "overloaded"}}';

describe.each<ChatPath>(['typed', 'screenshot'])('guardChatStream, path=%s', (p) => {
    it('a clean answer passes byte-identical, split three ways', async () => {
        for (const split of [[CLEAN], [CLEAN.slice(0, 7), CLEAN.slice(7)], [CLEAN.slice(0, 3), CLEAN.slice(3, 60), CLEAN.slice(60)]]) {
            const { out, log } = await run(p, ...split);
            expect(out.join('')).toBe(CLEAN);
            expect(log).toHaveLength(1);
            expect(log[0]).toMatch(new RegExp(`^guard: pass held=\\d+c \\d+ms path=${p}$`));
        }
    });
    it('a meta head is stripped and the rest streams', async () => {
        const { out, log } = await run(p, META.slice(0, 10), META.slice(10));
        expect(out.join('')).toBe('Caching stores results so a repeat call is fast.');
        expect(log).toEqual([expect.stringMatching(new RegExp(`^guard: trip kind=meta_subject head=\\d+c held=\\d+ms action=strip path=${p}$`))]);
    });
    it('a final trip (nothing left) shows the no-answer message, not an empty bubble', async () => {
        const { out, log } = await run(p, METAS_ONLY);
        expect(out).toEqual([chatNoAnswer('meta_subject')]);
        expect(out[0]).toBe(`${NO_ANSWER_SENTINEL}answer guard: meta_subject — ask again]`);
        expect(log).toEqual([expect.stringMatching(new RegExp(`action=final path=${p}$`))]);
    });
    it('an error object is a final trip too', async () => {
        const { out } = await run(p, ERR);
        expect(out).toEqual([chatNoAnswer('error_object')]);
    });
    it('the guard off (NATIVELY_ANSWER_GUARD=0) passes a meta head unchanged and logs nothing', async () => {
        process.env[ANSWER_GUARD_ENV] = '0';
        const { out, log } = await run(p, META.slice(0, 10), META.slice(10));
        expect(out).toEqual([META.slice(0, 10), META.slice(10)]);
        expect(log).toEqual([]);
    });
    it('model-source sentinels reach the consumer and do not make the guard decide early', async () => {
        const { out } = await run(p, '__model_source:gemini-3.5-flash-lite__', 'The user is asking about caching.\n\n', 'Real answer.');
        expect(out.join('')).toBe('__model_source:gemini-3.5-flash-lite__Real answer.');
    });
    it('an error from the source still propagates', async () => {
        async function* boom(): AsyncGenerator<string> { yield 'Fine so far. '; throw new Error('socket closed'); }
        const got: string[] = [];
        await expect((async () => { for await (const t of guardChatStream(boom(), p, () => {})) got.push(t); })()).rejects.toThrow('socket closed');
        expect(got.join('')).toBe('Fine so far. ');
    });
});

describe.each<ChatPath>(['typed', 'screenshot'])('guardChatText (gemini-chat, analyze-image-file), path=%s', (p) => {
    it('clean text is returned identical', async () => {
        expect(await guardChatText(CLEAN, p, () => {})).toBe(CLEAN);
    });
    it('a meta head is stripped', async () => {
        expect(await guardChatText(META, p, () => {})).toBe('Caching stores results so a repeat call is fast.');
    });
    it('a final trip returns the no-answer message', async () => {
        expect(await guardChatText(METAS_ONLY, p, () => {})).toBe(chatNoAnswer('meta_subject'));
        expect(await guardChatText(ERR, p, () => {})).toBe(chatNoAnswer('error_object'));
    });
    it('guard off returns the meta head unchanged', async () => {
        process.env[ANSWER_GUARD_ENV] = '0';
        expect(await guardChatText(META, p, () => {})).toBe(META);
    });
    it('empty text stays empty (the handler has its own empty message)', async () => {
        expect(await guardChatText('', p, () => {})).toBe('');
    });
});

/**
 * ipcHandlers.ts registers every handler against the Electron runtime and has no unit harness (see ipcHandlers.typedPrompt.test.ts), so the
 * wiring is pinned in the source text: each of the three paths must name the guard, and with the right path label.
 */
describe('the handlers are wired to the guard', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'ipcHandlers.ts'), 'utf8');
    const block = (start: string, end: string): string => {
        const a = src.indexOf(start), b = src.indexOf(end, a + 1);
        expect(a).toBeGreaterThan(-1);
        expect(b).toBeGreaterThan(a);
        return src.slice(a, b);
    };
    const analyze = block('safeHandle("analyze-image-file"', 'safeHandle("gemini-chat"');
    const chat = block('safeHandle("gemini-chat",', 'let _chatStreamId');
    const stream = block('safeHandle("gemini-chat-stream"', 'safeHandle("quit-app"');

    it('analyze-image-file guards its text as a screenshot answer', () => {
        expect(analyze).toMatch(/guardChatText\([^)]*'screenshot'\)/);
    });
    it('gemini-chat guards its text, screenshot when images are attached', () => {
        expect(chat).toMatch(/guardChatText\([\s\S]*imagePaths\?\.length \? 'screenshot' : 'typed'\)/);
    });
    it('gemini-chat-stream wraps the one stream the loop reads, before the loop', () => {
        const wrap = stream.indexOf("guardChatStream(stream!, imagePaths?.length ? 'screenshot' : 'typed')");
        expect(wrap).toBeGreaterThan(-1);
        expect(wrap).toBeLessThan(stream.indexOf('for await (const token of stream!)'));
        expect(stream.match(/guardChatStream\(/g)).toHaveLength(1);
    });
});
