'use strict';
// fix-1119 A live seam: the BUILT WhatToAnswerLLM + LLMHelper, the real Gemini SDK, the hedge winner's real stream cut mid-answer.
// PowerShell: $env:ELECTRON_RUN_AS_NODE='1'; & "$MAIN\node_modules\electron\dist\electron.exe" probe-reask.cjs "<built checkout>" "$MAIN" behavioral|technical
// Prints counts only: never the key, never answer text.
const path = require('path'), fs = require('fs'), Module = require('module'), { pathToFileURL } = require('url');
const [ROOT, MAIN, ROUTE = 'behavioral'] = process.argv.slice(2);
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
process.env.NATIVELY_VERBAL_HEDGE_TRIGGER_MS = '20000';   // the front wins alone: the cut stream is the winner
const RESTART = '__answer_restart__';
(async () => {
  const { resolveEnvKey } = await import(pathToFileURL(path.join(MAIN, 'electron/test/golden/interview60.lib.mjs')).href);
  const key = resolveEnvKey('GEMINI_API_KEY', process.env, MAIN);
  if (!key) { console.log('BLOCKED: GEMINI_API_KEY not found'); process.exit(2); }
  const built = (p) => require(path.join(ROOT, 'dist-electron/electron', p));
  const { LLMHelper } = built('LLMHelper.js');
  const { WhatToAnswerLLM } = built('llm/WhatToAnswerLLM.js');
  const postFix = built('llm/streamTaps.js').ANSWER_RESTART === RESTART;
  const helper = new LLMHelper(key);
  const models = helper.client.models;
  const real = models.generateContentStream.bind(models);
  const asked = []; let armed = true; let cutAt = 0;
  models.generateContentStream = async (params) => {
    asked.push(params.model);
    const stream = await real(params);
    if (!armed) return stream;
    armed = false;   // only the first request — the winner — is cut
    return (async function* () {
      let chars = 0;
      for await (const c of stream) {
        yield c;
        const t = typeof c.text === 'function' ? c.text() : c.text;
        chars += typeof t === 'string' ? t.length : 0;
        if (chars >= 200) { cutAt = chars; throw new Error('Incomplete JSON segment at the end (forced by probe)'); }
      }
    })();
  };
  const logs = []; const keep = { log: console.log, warn: console.warn, error: console.error };
  console.log = console.warn = console.error = (...a) => logs.push(a.map(String).join(' '));
  const intent = ROUTE === 'technical' ? { intent: 'general', confidence: 1, answerShape: '' } : { intent: 'behavioral', confidence: 1, answerShape: '' };
  const question = ROUTE === 'technical' ? "What's the difference between a Docker image and a container?" : 'Tell me about a time you disagreed with a teammate and how you resolved it.';
  const out = []; const cueCalls = []; const t0 = Date.now();
  try {
    // 10th argument: the generation's answer signal (review C1: only callers that carry one are re-asked)
    for await (const c of new WhatToAnswerLLM(helper).generateStream(question, undefined, intent, undefined, false, undefined, undefined, (c) => cueCalls.push(c.length), undefined, new AbortController().signal)) out.push(c);
  } catch (e) { logs.push('THREW ' + (e && e.message)); }
  Object.assign(console, keep);
  const at = out.indexOf(RESTART);
  const text = (cs) => cs.join('').replace(/__model_source:[^_]*__/g, '');
  const words = (s) => (s.match(/\S+/g) || []).length;
  const after = at < 0 ? '' : text(out.slice(at + 1));
  const r = {
    route: ROUTE, postFix, asked, cutAt, ms: Date.now() - t0,
    restarts: out.filter((c) => c === RESTART).length,
    wordsBefore: words(at < 0 ? text(out) : text(out.slice(0, at))), wordsAfter: words(after),
    afterEndsSentence: /[.!?]["')\]]?\s*$/.test(after), cueCalls,
    reaskLine: logs.some((l) => /verbal re-ask: \S+ died mid-answer .*restarted the answer, first token at \d+ms/.test(l)),
    streamFailed: logs.some((l) => l.includes('Stream failed')), noAnswerText: out.some((c) => c.includes('[No answer')),
  };
  r.reaskLines = logs.filter((l) => l.includes('verbal re-ask')).map((l) => l.slice(0, 260));   // model names, ms, error messages: no answer text
  r.valid =r.cutAt > 0 && r.wordsBefore > 0;   // the reader had seen words when the stream died
  r.pass = r.valid && r.restarts === 1 && r.wordsAfter >= 20 && r.afterEndsSentence && r.reaskLine && !r.streamFailed && !r.noAnswerText
    && asked.length === 2 && asked[0] !== asked[1];
  console.log(JSON.stringify(r));
  process.exit(r.pass ? 0 : 1);
})().catch((e) => { console.log('PROBE ERROR ' + (e && e.message)); process.exit(3); });
