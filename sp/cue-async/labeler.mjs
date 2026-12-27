// Async labeler over NC answers (reps 1,2): gemini-3.5-flash-lite thinking low. Key via env only, header, never printed. Stops on first error.
import fs from 'node:fs';
const KEY = process.env.GEMINI_API_KEY; if (!KEY) { console.error('GEMINI_API_KEY not set'); process.exit(2); }
const CA = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/cue-async';
const MODEL = 'gemini-3.5-flash-lite';
const SYSTEM = `You label a finished interview answer with glance cues for the candidate's screen.
Output ONLY a cue block in this exact form, nothing else:
1| <key phrase for the first part the question names, at most 5 words>
2| <the next part, in the order asked>
Rules:
- At most 3 lines, each at most 5 words. The first line is the answer itself in the fewest words that carry it. A one-part question gets exactly one line. Add a line only for another part the QUESTION names; when it names more than 3 parts, group them so every part is covered in 3 lines.
- Each line carries the specific thing the ANSWER says for that part: the number, the named service, the mechanism, the trade-off. Never a generic label. Never add anything the answer does not say.
- They are cues, not questions. Never address the listener.`;
const out = []; const ms = [];
for (const rep of [1, 2]) {
  const s = JSON.parse(fs.readFileSync(`${CA}/runs/caN${rep}.json`, 'utf8'));
  for (const id of Object.keys(s)) {
    const t0 = performance.now();
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': KEY },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: SYSTEM }] }, contents: [{ role: 'user', parts: [{ text: `QUESTION: ${s[id].q}\nANSWER: ${s[id].spoken}` }] }],
        generationConfig: { temperature: 0.4, thinkingConfig: { thinkingLevel: 'low' } } }) });
    const t = Math.round(performance.now() - t0);
    const j = await r.json();
    if (!r.ok) { console.log(`${id} rep${rep}: HTTP ${r.status} ${j?.error?.status ?? ''}; stopping`); fs.writeFileSync(`${CA}/labeler.json`, JSON.stringify(out, null, 1)); process.exit(1); }
    const text = (j.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('').trim();
    const cues = text.split('\n').map((l) => l.trim()).filter((l) => /^\d\|/.test(l));
    out.push({ id, rep, cues, ms: t }); ms.push(t);
  }
}
fs.writeFileSync(`${CA}/labeler.json`, JSON.stringify(out, null, 1));
console.log('labeler calls', out.length, 'malformed', out.filter((x) => !x.cues.length).length);
