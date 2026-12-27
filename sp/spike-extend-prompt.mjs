// SPIKE (throwaway): what should the second answer of an "extend" say?
// For each after8 extend (head question answered, fuller sentence arrives), replay the
// app's verbal prompt shape with the head answer as the candidate's own prior turn and the
// full sentence pinned last, under two ANSWER SHAPE texts:
//   control   : the app's default shape ("Respond naturally based on context...")
//   extension : "you already answered the first part — say only what the added part asks"
// Same model, temperature, system prompt and filter chain as interview60.answers.mjs.
// Key read in-process from .env, never printed.
// usage: node spike-extend-prompt.mjs <repo-root> <runDir> <outFile> [reps]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const [root, runDir, outFile, repsArg] = process.argv.slice(2);
const REPS = Number(repsArg ?? 3);
const require = createRequire(path.join(root, 'package.json'));
const P = require(path.join(root, 'dist-electron/electron/llm/prompts.js'));
const { filterVerbalLines, stripSuggestionBlock, stripSpokenNotation } = require(path.join(root, 'dist-electron/electron/llm/verbalStreamFilter.js'));
const KEY = fs.readFileSync(path.join(root, '.env'), 'utf8').match(/^GEMINI_API_KEY=(.+)$/m)[1].trim();
const MODEL = 'gemini-3.1-flash-lite';
const words = (s) => (s.trim().match(/\S+/g) || []).length;
const lower = (s) => s.toLowerCase().trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const CONTROL_SHAPE = 'Respond naturally based on context. Keep it conversational and direct.';
const EXTENSION_SHAPE = (head) => `You have ALREADY answered the first part of this question aloud ("${head}"). Say only what the added part of the fuller question asks, in at most two sentences and under 30 words. Do not repeat, summarise or reintroduce your earlier answer; start directly with the new point.`;

// The six extends of the run: head (answered) and full (the sentence that extended it).
const log = fs.readFileSync(path.join(runDir, 'natively_debug.log'), 'utf8');
const EXT = /\[Main\] dispatch: extend source=\w+ anchor="(?:[^"\\]|\\.)*" verdict=\w+ extends="((?:[^"\\]|\\.)*)" question="((?:[^"\\]|\\.)*)"/g;
const unq = (s) => JSON.parse('"' + s + '"');
const extendsList = [...log.matchAll(EXT)].map((m) => ({ head: unq(m[1]), full: unq(m[2]) }));
const pairs = JSON.parse(fs.readFileSync(path.join(runDir, 'interview60.judge.pairs.json'), 'utf8')).items;
const spokenPairs = pairs.filter((p) => p.kind === 'spoken');
const cases = extendsList.map((e) => {
  const idx = spokenPairs.findIndex((p) => p.extended && lower(p.question).startsWith(lower(e.head).slice(0, 25)));
  const p = spokenPairs[idx];
  const [headAnswer] = p.answer.split('\n\n');
  const prev = spokenPairs.slice(Math.max(0, idx - 5), idx);
  return { key: p.key, head: e.head, full: e.full, headAnswer, prev: prev.map((q) => ({ q: q.question, a: q.answer.split('\n\n')[0] })) };
});
console.log('cases', cases.map((c) => c.key).join(','));

function buildMessage(c, shape) {
  const intentBlock = `<intent_and_shape>\nDETECTED INTENT: general\nANSWER SHAPE: ${shape}\n</intent_and_shape>`;
  const turns = [];
  for (const q of c.prev) { turns.push(`[INTERVIEWER]: ${lower(q.q)}`); turns.push(`[ASSISTANT]: ${lower(q.a)}`); }
  turns.push(`[INTERVIEWER]: ${lower(c.head)}`);
  turns.push(`[ASSISTANT]: ${lower(c.headAnswer)}`);
  turns.push(`[INTERVIEWER]: ${lower(c.full)}`);
  const last3 = [...c.prev.map((q) => q.a), c.headAnswer].slice(-3).map((t) => (t.length > 200 ? t.substring(0, 200) + '...' : t));
  const parts = [intentBlock, `PREVIOUS RESPONSES (Avoid Repetition):\n${last3.map((r, i) => `${i + 1}. "${r}"`).join('\n')}`];
  const trailer = '\n\nYOUR RESPONSE AS THE CANDIDATE (spoken aloud, first person, no clarifying questions back):';
  return `${parts.join('\n\n')}\n\nINTERVIEWER JUST SAID:\n${turns.join('\n')}${trailer}`;
}

async function answer(message) {
  const body = { contents: [{ role: 'user', parts: [{ text: message }] }], systemInstruction: { parts: [{ text: P.VERBAL_WHAT_TO_ANSWER_PROMPT }] }, generationConfig: { temperature: 0.4, maxOutputTokens: 65536 } };
  const url = `https://generativelanguage.googleapis.com/v1alpha/models/${MODEL}:streamGenerateContent?alt=sse`;
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': KEY }, body: JSON.stringify(body) });
  if (res.status === 429 || res.status >= 500) return { transient: `HTTP ${res.status}` };
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const reader = res.body.getReader(); const dec = new TextDecoder();
  let buf = '', raw = '';
  for (;;) {
    const { value, done } = await reader.read(); if (done) break;
    buf += dec.decode(value, { stream: true });
    let i; while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line.startsWith('data:')) continue;
      let j; try { j = JSON.parse(line.slice(5).trim()); } catch { continue; }
      const piece = (j.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
      if (piece) raw += piece;
    }
  }
  async function* gen() { for (const ch of raw) yield ch; }
  let out = '';
  for await (const p of stripSpokenNotation(stripSuggestionBlock(filterVerbalLines(gen()), () => {}))) out += p;
  out = out.trim();
  return { spoken: out, words: words(out) };
}

const store = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, 'utf8')) : {};
for (const c of cases) {
  for (const cond of ['control', 'extension']) {
    for (let r = 0; r < REPS; r++) {
      const id = `${c.key}:${cond}:${r}`;
      if (store[id]?.spoken) continue;
      const msg = buildMessage(c, cond === 'control' ? CONTROL_SHAPE : EXTENSION_SHAPE(c.head));
      let res = await answer(msg);
      for (let t = 0; res.transient && t < 4; t++) { await sleep(15000 * (t + 1)); res = await answer(msg); }
      if (res.transient) { console.log(id, 'SKIP', res.transient); continue; }
      store[id] = { key: c.key, cond, rep: r, head: c.head, full: c.full, headWords: words(c.headAnswer), ...res };
      fs.writeFileSync(outFile, JSON.stringify(store, null, 1));
      console.log(id, 'words', res.words, '|', res.spoken.slice(0, 110));
      await sleep(1500);
    }
  }
}
const stat = (cond) => { const ws = Object.values(store).filter((v) => v.cond === cond).map((v) => v.words).sort((a, b) => a - b); return ws.length ? `n=${ws.length} p50=${ws[Math.floor(ws.length / 2)]} max=${ws[ws.length - 1]}` : 'n=0'; };
console.log('control  ', stat('control'));
console.log('extension', stat('extension'));
