import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
const wt = process.argv[2];
const T = ['electron/llm/answerGuardChat.test.ts', 'electron/ipcHandlers.typedGuard.test.ts', 'electron/llm/answerGuard.test.ts'];
const muts = [
  ['electron/ipcHandlers.ts', 'gemini-chat-stream unwired', "stream = guardChatStream(stream!, imagePaths?.length ? 'screenshot' : 'typed');", 'stream = stream!;'],
  ['electron/ipcHandlers.ts', 'gemini-chat unwired', "const result = await guardChatText(await appState.processingHelper.getLLMHelper().chatWithGemini(message, imagePaths, context, options?.skipSystemPrompt), imagePaths?.length ? 'screenshot' : 'typed');", 'const result = await appState.processingHelper.getLLMHelper().chatWithGemini(message, imagePaths, context, options?.skipSystemPrompt);'],
  ['electron/ipcHandlers.ts', 'analyze-image-file unwired', "return { ...result, text: await guardChatText(result.text, 'screenshot') }", 'return result'],
  ['electron/IntelligenceEngine.ts', 'code hint unwired', "const stream = guardChatStream(\n                this.codeHintLLM.generateStream(", "const stream = (\n                this.codeHintLLM.generateStream("],
  ['electron/IntelligenceEngine.ts', 'brainstorm unwired', "guardChatStream(this.brainstormLLM.generateStream(context, imagePaths), 'screenshot')", 'this.brainstormLLM.generateStream(context, imagePaths)'],
  ['electron/IntelligenceEngine.ts', 'follow-up unwired', "const stream = guardChatStream(this.followUpLLM.generateStream(", "const stream = (this.followUpLLM.generateStream("],
  ['electron/llm/answerGuardChat.ts', 'rule 1/5: meta_subject no longer ignored', "ignoreKinds: ['meta_subject'],", ''],
  ['electron/llm/answerGuardChat.ts', 'rule 3: fence no longer content', 'fenceIsContent: true,', ''],
  ['electron/llm/answerGuardChat.ts', 'rule 4: final trip no longer passes the original', 'if (seen) yield seen;', ''],
  ['electron/llm/answerGuardChat.ts', 'rule 2: thinking head not stripped (mode retry)', "mode: () => 'strip',", "mode: () => 'retry',"],
  ['electron/llm/answerGuard.ts', 'core: ignored subject still held', 'if (ignoreSubject && SUBJECT_TRIGGERS.includes(t)) continue;', ''],
];
for (const [rel, name, a, b] of muts) {
  const file = path.join(wt, rel);
  const orig = fs.readFileSync(file, 'utf8');
  const crlf = orig.includes('\r\n');
  const norm = orig.replace(/\r\n/g, '\n');
  try {
    if (norm.split(a).length !== 2) { console.log('== ' + name + ': TARGET NOT FOUND ONCE'); continue; }
    let m = norm.replace(a, () => b); if (crlf) m = m.replace(/\n/g, '\r\n');
    fs.writeFileSync(file, m);
    const r = spawnSync('npx', ['vitest', 'run', ...T], { cwd: wt, encoding: 'utf8', shell: true });
    const out = ((r.stdout || '') + (r.stderr || '')).replace(/\x1b\[[0-9;]*m/g, '');
    const fails = [...new Set(out.split('\n').filter((l) => /^ ?FAIL/.test(l)).map((l) => l.trim().slice(0, 150)))];
    console.log('== ' + name + ' -> ' + (out.match(/Tests\s+.*/) || [''])[0] + '\n' + fails.slice(0, 3).join('\n'));
  } finally { fs.writeFileSync(file, orig); }
}
