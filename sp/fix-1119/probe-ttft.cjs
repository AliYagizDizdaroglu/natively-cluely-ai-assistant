'use strict';
// fix-1119 diagnosis of probe-reask's technical FAIL: is 3.1-lite LOW slower than 8 s to its first token on the EXACT technical request?
// Captures the first (3.5-lite) request's params through the BUILT WhatToAnswerLLM + LLMHelper, then sends that same request to
// gemini-3.1-flash-lite with the thinking level the re-ask uses (LOW), N times, timing first text chunk. Counts only: never key or text.
// $env:ELECTRON_RUN_AS_NODE='1'; & "$MAIN\node_modules\electron\dist\electron.exe" probe-ttft.cjs "<built checkout>" "$MAIN" technical|behavioral N
const path = require('path'), fs = require('fs'), Module = require('module'), { pathToFileURL } = require('url');
const [ROOT, MAIN, ROUTE = 'technical', N = '2'] = process.argv.slice(2);
const APPDATA = path.join(__dirname, 'probe-appdata'); fs.mkdirSync(APPDATA, { recursive: true });
const load = Module._load;
Module._load = function (req, ...rest) {
  if (req === 'electron') return {
    app: { getPath: () => APPDATA, getName: () => 'natively-probe', getVersion: () => '0.0.0', isPackaged: false, on() {}, whenReady: () => Promise.resolve() },
    safeStorage: { isEncryptionAvailable: () => false, encryptString: (s) => Buffer.from(s), decryptString: (b) => b.toString() },
    ipcMain: { handle() {}, on() {} }, BrowserWindow: class {},
  };
  return load.call(this, req, ...rest);
};
process.env.NATIVELY_VERBAL_HEDGE_TRIGGER_MS = '20000';
(async () => {
  const { resolveEnvKey } = await import(pathToFileURL(path.join(MAIN, 'electron/test/golden/interview60.lib.mjs')).href);
  const key = resolveEnvKey('GEMINI_API_KEY', process.env, MAIN);
  if (!key) { console.log('BLOCKED: GEMINI_API_KEY not found'); process.exit(2); }
  const built = (p) => require(path.join(ROOT, 'dist-electron/electron', p));
  const { LLMHelper } = built('LLMHelper.js');
  const { WhatToAnswerLLM } = built('llm/WhatToAnswerLLM.js');
  const helper = new LLMHelper(key);
  const models = helper.client.models;
  const real = models.generateContentStream.bind(models);
  let captured = null;
  models.generateContentStream = async (params) => { captured = params; throw new Error('captured (probe)'); };   // no call spent on capture
  const keep = { log: console.log, warn: console.warn, error: console.error };
  console.log = console.warn = console.error = () => {};
  const intent = ROUTE === 'technical' ? { intent: 'general', confidence: 1, answerShape: '' } : { intent: 'behavioral', confidence: 1, answerShape: '' };
  const question = ROUTE === 'technical' ? "What's the difference between a Docker image and a container?" : 'Tell me about a time you disagreed with a teammate and how you resolved it.';
  try { for await (const _ of new WhatToAnswerLLM(helper).generateStream(question, undefined, intent, undefined, false, undefined, undefined, () => {}, undefined, new AbortController().signal)) { /* drain */ } } catch {}
  Object.assign(console, keep);
  if (!captured) { console.log('BLOCKED: no request captured'); process.exit(2); }
  const sys = JSON.stringify(captured.config?.systemInstruction ?? '').length;
  const thinking = JSON.stringify(captured.config?.thinkingConfig ?? null);
  console.log(JSON.stringify({ route: ROUTE, capturedModel: captured.model, sysChars: sys, contentsChars: JSON.stringify(captured.contents).length, capturedThinking: thinking }));
  for (let i = 0; i < Number(N); i++) {
    const p = { ...captured, model: 'gemini-3.1-flash-lite', config: { ...captured.config, thinkingConfig: { ...(captured.config?.thinkingConfig || {}), thinkingLevel: 'LOW' } } };
    const t0 = Date.now(); let first = null, chunks = 0, chars = 0, err = null;
    try {
      const s = await real(p);
      for await (const c of s) { const t = typeof c.text === 'function' ? c.text() : c.text; if (typeof t === 'string' && t.length) { chunks++; chars += t.length; if (first === null) first = Date.now() - t0; } }
    } catch (e) { err = String(e && e.message).slice(0, 120); }
    console.log(JSON.stringify({ call: i + 1, model: p.model, thinking: JSON.stringify(p.config.thinkingConfig), firstTextMs: first, totalMs: Date.now() - t0, chunks, chars, err }));
  }
  process.exit(0);
})().catch((e) => { console.log('PROBE ERROR ' + (e && e.message)); process.exit(3); });
