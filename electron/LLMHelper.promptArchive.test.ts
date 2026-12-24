// R1 L5: every answer route's exact prompt reaches the archive sink, with model, turn and leg; no image bytes, no key.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

vi.mock('electron', () => ({
    app: { getPath: vi.fn(() => 'C:/tmp'), getName: vi.fn(() => 'test'), on: vi.fn() },
    safeStorage: { isEncryptionAvailable: () => false, encryptString: (s: string) => Buffer.from(s), decryptString: (b: Buffer) => b.toString() },
    ipcMain: { handle: vi.fn(), on: vi.fn() },
}));
const generateContentStream = vi.fn(async (p: { model: string }) => (async function* () { yield { text: () => `${p.model}-answer` }; })());
vi.mock('@google/genai', () => ({ GoogleGenAI: vi.fn().mockImplementation(() => ({ models: { generateContentStream } })) }));

import { LLMHelper, SCREENSHOT_CHAIN_MODEL } from './LLMHelper';
import { answerContext, setPromptArchiveSink, CAPTURE_FILE } from './llm/promptCapture';
import { VERBAL_WHAT_TO_ANSWER_PROMPT } from './llm/prompts';

const KEY = 'fake-gemini-key-123';
const drain = async (g: AsyncGenerator<string>) => { for await (const _ of g) { /* drain */ } };
let lines: any[];
let images: string[][];
let dir: string;
let quiet: { mockRestore(): void };
let img: string;

beforeEach(() => {
    lines = []; images = [];
    generateContentStream.mockClear();
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'parch-'));
    img = path.join(dir, 'shot.png');
    fs.writeFileSync(img, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));
    quiet = vi.spyOn(console, 'log').mockImplementation(() => {});
    setPromptArchiveSink((l) => lines.push(l), (f) => images.push(f));
});
afterEach(() => { setPromptArchiveSink(null); quiet.mockRestore(); fs.rmSync(dir, { recursive: true, force: true }); });

const sentSystem = () => (generateContentStream.mock.calls[0][0] as any).config.systemInstruction;

describe('prompts of every answer route reach the archive', () => {
    it('behavioural / answer-now route: exact strings, model, turn and leg', async () => {
        const h = new LLMHelper(KEY);
        await answerContext.run({ turn: 5 }, () => drain(h.streamVerbalWithGeminiFlash('user text', 'system text', undefined, 'gemini-3.1-flash-lite')));
        expect(lines.length).toBeGreaterThanOrEqual(1);
        expect(lines[0]).toMatchObject({ system: sentSystem(), user: 'user text', turn: 5 });
        expect(lines[0].model).toBe((generateContentStream.mock.calls[0][0] as any).model);
        expect(lines[0].leg).toMatch(/^gemini:/);
        expect(Object.keys(lines[0]).slice(0, 4)).toEqual(['at', 'model', 'system', 'user']);
        expect(JSON.stringify(lines)).not.toContain(KEY);
    });

    it('screenshot route: the prompt and the image name, never the bytes', async () => {
        const h = new LLMHelper(KEY);
        await drain(h.streamChat('what is on screen', [img], undefined, undefined, false, SCREENSHOT_CHAIN_MODEL));
        expect(lines[0]).toMatchObject({ turn: null, images: ['shot.png'] });
        expect(lines[0].user).toContain('what is on screen');
        expect(JSON.stringify(lines)).not.toContain('iVBOR');
        expect(images).toEqual([[img]]);
    });

    it('technical route: the sink gets the leg line, the harness file is unchanged', async () => {
        const saved = process.env.NATIVELY_CAPTURE_PROMPTS;
        process.env.NATIVELY_CAPTURE_PROMPTS = '1';
        const cwd = vi.spyOn(process, 'cwd').mockReturnValue(dir);
        try {
            await drain(new LLMHelper(KEY).streamChat('how do you shard', undefined, undefined, VERBAL_WHAT_TO_ANSWER_PROMPT, false, 'gemini-3.1-flash-lite'));
        } finally {
            cwd.mockRestore();
            if (saved === undefined) delete process.env.NATIVELY_CAPTURE_PROMPTS; else process.env.NATIVELY_CAPTURE_PROMPTS = saved;
        }
        expect(fs.readFileSync(path.join(dir, CAPTURE_FILE), 'utf8').trim().split('\n')).toHaveLength(1);
        expect(lines.some((l) => l.leg?.startsWith('gemini:'))).toBe(true);
    });
});
