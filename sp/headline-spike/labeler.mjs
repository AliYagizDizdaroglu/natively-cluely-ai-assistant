// Option-1 step 2, prototype A2 (THROWAWAY spike): an ASYNC cue labeler. The answer is shown as soon as it exists; a fast model
// then writes cue lines FOR that answer (the app's own [CUES FIRST] rules, applied to finished text). Answer text and its
// latency are untouched; we measure the labeler's latency and output. Calls gemini-3.1-flash-lite (thinking LOW) 15 times.
// Key: GEMINI_API_KEY from `node --env-file=<MAIN .env>`, sent as a header, never printed.
//   node --env-file=<MAIN>/.env labeler.mjs
import fs from 'node:fs';
const KEY = process.env.GEMINI_API_KEY;
if (!KEY) { console.error('GEMINI_API_KEY is not set (run with --env-file)'); process.exit(2); }
const MODEL = process.env.LABEL_MODEL ?? 'gemini-3.1-flash-lite';
const P = JSON.parse(fs.readFileSync(new URL('./probe.json', import.meta.url), 'utf8'));
const SYSTEM = `You label a finished interview answer with glance cues for the candidate's screen.
Output ONLY a cue block in this exact form, nothing else:
1| <key phrase for the first part the question names, at most 5 words>
2| <the next part, in the order asked>
Rules:
- At most 3 lines, each at most 5 words. The first line is the answer itself in the fewest words that carry it. A one-part question gets exactly one line. Add a line only for another part the QUESTION names; when it names more than 3 parts, group them so every part is covered in 3 lines.
- Each line carries the specific thing the ANSWER says for that part: the number, the named service, the mechanism, the trade-off. Never a generic label. Never add anything the answer does not say.
- They are cues, not questions. Never address the listener.`;
const out = [];
for (const x of P) {
  const answer = `${x.headline} ${x.rest}`.trim();
  const t0 = performance.now();
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': KEY },
    body: JSON.stringify({ systemInstruction: { parts: [{ text: SYSTEM }] }, contents: [{ role: 'user', parts: [{ text: `QUESTION: ${x.question}\nANSWER: ${answer}` }] }],
      generationConfig: { temperature: 0.4, thinkingConfig: { thinkingLevel: 'low' } } }) });
  const ms = Math.round(performance.now() - t0);
  const j = await r.json();
  if (!r.ok) { console.log(`${x.id} ${x.path}: HTTP ${r.status} ${j?.error?.status ?? ''}`); out.push({ ...x, cues: null, ms, err: r.status }); continue; }
  const text = (j.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('').trim();
  const cues = text.split('\n').map((l) => l.trim()).filter((l) => /^\d\|/.test(l));
  out.push({ ...x, cues, ms });
  console.log(`${x.id.padEnd(5)} ${x.path.padEnd(8)} ${ms} ms  ${cues.length} cue(s)`);
}
fs.writeFileSync(new URL('./labeler.json', import.meta.url), JSON.stringify(out, null, 1));
const ms = out.map((x) => x.ms).sort((a, b) => a - b);
console.log(`labeler latency p50 ${ms[ms.length >> 1]} ms, max ${ms.at(-1)} ms; cue lines total ${out.reduce((a, x) => a + (x.cues?.length ?? 0), 0)}; malformed ${out.filter((x) => !x.cues?.length).length}`);
