// Throwaway spike: can cues come from the QUESTION alone (started in parallel with the Live answer) instead of from the finished answer?
// 20 Live EASY answers (af-B0r2), 2 labeler calls each (question-only Q, after-answer A), gemini-3.5-flash-lite LOW, 3 s apart.
// Key via node --env-file (header, never printed). Writes parallel.json; prints ids/counts/ms only.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
const KEY = process.env.GEMINI_API_KEY; if (!KEY) { console.error('no key'); process.exit(2); }
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const { LIVE40 } = await import(pathToFileURL(`${MAIN}/electron/test/golden/live40.questions.mjs`).href);
const live = JSON.parse(fs.readFileSync('C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/overnight-1020/af/live-r2/runs/af-B0r2.answers.json', 'utf8')).answers;
const RULES = `- At most 3 lines, each at most 5 words. The first line is the answer itself in the fewest words that carry it. A one-part question gets exactly one line. Add a line only for another part the QUESTION names.
- Each line carries the specific thing to say for that part: the number, the named service, the mechanism, the trade-off. Never a generic label. For a comparison, start each line with the side it is about.
- They are cues, not questions. Never address the listener.`;
const SYS = {
  Q: `You write glance cues for a candidate answering an interview question out loud. Output ONLY lines of the form "1| ..." "2| ...".\n${RULES}`,
  A: `You label a finished interview answer with glance cues for the candidate's screen. Output ONLY lines of the form "1| ..." "2| ...".\n${RULES}\n- Never add anything the answer does not say.`,
};
const items = LIVE40.filter((x) => live[x.id]?.text && live[x.id].route === 'EASY' && live[x.id].class === 'E').map((x) => ({ id: x.id, question: x.question ?? x.q ?? x.text, answer: live[x.id].text.trim() }));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function label(sys, user) {
  const t0 = performance.now();
  const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent', { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': KEY },
    body: JSON.stringify({ systemInstruction: { parts: [{ text: sys }] }, contents: [{ role: 'user', parts: [{ text: user }] }], generationConfig: { temperature: 0.4, thinkingConfig: { thinkingLevel: 'low' } } }) });
  const ms = Math.round(performance.now() - t0), j = await r.json();
  if (!r.ok) return { ms, err: `${r.status} ${j?.error?.status ?? ''}` };
  return { ms, cues: (j.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('').split('\n').map((l) => l.trim()).filter((l) => /^\d\|/.test(l)) };
}
const out = [];
for (const it of items) {
  const q = await label(SYS.Q, `QUESTION: ${it.question}`); await sleep(3000);
  const a = await label(SYS.A, `QUESTION: ${it.question}\nANSWER: ${it.answer}`); await sleep(3000);
  out.push({ ...it, q, a });
  console.log(`${it.id.padEnd(5)} Q ${q.err ?? q.ms + ' ms ' + q.cues.length + ' cue(s)'} | A ${a.err ?? a.ms + ' ms ' + a.cues.length + ' cue(s)'}`);
  if (q.err?.startsWith('429') || a.err?.startsWith('429')) { console.log('429: stopping'); break; }
}
fs.writeFileSync(new URL('./parallel.json', import.meta.url), JSON.stringify(out, null, 1));
const p = (arr, f) => { const s = arr.filter(Number.isFinite).sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(f * s.length))] : null; };
for (const k of ['q', 'a']) { const ms = out.map((x) => x[k].ms).filter((m, i) => !out[i][k].err); console.log(`${k === 'q' ? 'question-only' : 'after-answer'}: n ${ms.length} p50 ${p(ms, .5)} ms p90 ${p(ms, .9)} ms`); }
