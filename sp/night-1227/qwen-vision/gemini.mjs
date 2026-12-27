// gemini-3.1-flash-lite (LOW) on the same 26 screens, the app's request shape. Run through ../../run-with-main-env.mjs
// (key stays in process, never printed). At most 30 requests in total, resumable.
import fs from 'node:fs';
import path from 'node:path';
import * as L from './lib.mjs';
import { TASKS } from './tasks.mjs';
const KEY = process.env.GEMINI_API_KEY; if (!KEY) throw new Error('no key in env');
const P = L.prompts(), MODEL = 'gemini-3.1-flash-lite';
const reqFile = path.join(L.HERE, 'out', 'gemini.requests');
let used = fs.existsSync(reqFile) ? Number(fs.readFileSync(reqFile, 'utf8')) : 0;
const limit = Number(process.argv[2] ?? 30);
for (const t of TASKS) {
  if (L.rows('gemini.jsonl').some((r) => r.id === t.id && r.status === 'ok')) continue;
  if (used >= Math.min(30, limit)) break;
  fs.writeFileSync(reqFile, String(++used));
  const t0 = Date.now(); let text = '', first = null, status = 'ok', daily = false;
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:streamGenerateContent?alt=sse`, { method: 'POST', signal: AbortSignal.timeout(90000), headers: { 'content-type': 'application/json', 'x-goog-api-key': KEY },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: P.screenshot }] }, contents: [{ role: 'user', parts: [{ text: t.user }, { inlineData: { mimeType: 'image/jpeg', data: L.imageUri(t.id).split(',')[1] } }] }], generationConfig: { temperature: 0.4, maxOutputTokens: 65536, thinkingConfig: { thinkingLevel: 'LOW' } } }) });
    if (!res.ok) { daily = /PerDay/i.test(await res.text()); status = `HTTP_${res.status}`; }
    else {
      const dec = new TextDecoder(); let buf = '';
      for await (const c of res.body) { buf += dec.decode(c, { stream: true }); let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!l.startsWith('data:')) continue;
        for (const part of JSON.parse(l.slice(5)).candidates?.[0]?.content?.parts ?? []) if (part.text && !part.thought) { first ??= Date.now() - t0; text += part.text; } } }
    }
  } catch (e) { status = `error_${e.name}`; }
  const row = { id: t.id, status, ttft: first, total: Date.now() - t0, chars: text.length, ...L.flags(text), ...(t.judge === 'code' ? L.runCode(t, text) : {}) };
  L.record('gemini.jsonl', row, status === 'ok' ? `gemini-${t.id}` : null, text);
  console.log(t.id, status, 'ttft', first, 'total', row.total, 'pass', row.pass ?? '-', 'req', used);
  if (daily) { console.log('daily limit'); break; }
  await L.sleep(4500);
}
console.log('requests used', used);
process.exit(0);
