// Mutation check: unwire the guard from one handler at a time, run the T2 tests, restore. usage: node mutate.mjs <wt dir>
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
const wt = process.argv[2];
const file = path.join(wt, 'electron', 'ipcHandlers.ts');
const orig = fs.readFileSync(file, 'utf8');
const muts = {
    'gemini-chat-stream unwired': ["stream = guardChatStream(stream!, imagePaths?.length ? 'screenshot' : 'typed');", 'stream = stream!;'],
    'gemini-chat unwired': ["const result = await guardChatText(await appState.processingHelper.getLLMHelper().chatWithGemini(message, imagePaths, context, options?.skipSystemPrompt), imagePaths?.length ? 'screenshot' : 'typed');", 'const result = await appState.processingHelper.getLLMHelper().chatWithGemini(message, imagePaths, context, options?.skipSystemPrompt);'],
    'analyze-image-file unwired': ["return { ...result, text: await guardChatText(result.text, 'screenshot') }", 'return result'],
};
try {
    for (const [name, [a, b]] of Object.entries(muts)) {
        const norm = orig.replace(/\r\n/g, '\n');
        if (norm.split(a).length !== 2) throw new Error('mutation target not found once: ' + name);
        fs.writeFileSync(file, norm.replace(a, () => b));
        const r = spawnSync('npx', ['vitest', 'run', 'electron/llm/answerGuardChat.test.ts', 'electron/ipcHandlers.typedGuard.test.ts'], { cwd: wt, encoding: 'utf8', shell: true });
        const out = (r.stdout || '') + (r.stderr || '');
        const fails = [...new Set(out.split('\n').filter((l) => /FAIL|Tests /.test(l)).map((l) => l.replace(/\x1b\[[0-9;]*m/g, '').trim()))];
        console.log('== ' + name + '\n' + fails.join('\n'));
    }
} finally { fs.writeFileSync(file, orig); }
console.log('restored:', fs.readFileSync(file, 'utf8') === orig);
