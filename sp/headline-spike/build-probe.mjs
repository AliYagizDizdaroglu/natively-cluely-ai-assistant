// Option-1 SPIKE (throwaway): would a bold "headline" = the answer's first sentence carry the answer at a glance?
// 15 real answers: 8 pipeline (S5 baseline C rep 1, gemini-3.5-flash-lite HIGH on b1-final-r2 in-app prompts) + 7 Live router (af-B0r2).
// Writes probe.json (question, headline, rest, words) for the blind judge and the HTML mock. Text stays in this lab folder.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
const SP = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp', MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const { LIVE40 } = await import(pathToFileURL(`${MAIN}/electron/test/golden/live40.questions.mjs`).href);
const q = (id) => { const it = LIVE40.find((x) => x.id === id); return it.question ?? it.q ?? it.text; };
const pipe = JSON.parse(fs.readFileSync(`${SP}/overnight-1020/af/bench/runs/b1c1.json`, 'utf8'));
const live = JSON.parse(fs.readFileSync(`${SP}/overnight-1020/af/live-r2/runs/af-B0r2.answers.json`, 'utf8')).answers;
// first sentence: end at . ! ? followed by space + capital/backtick/digit, not after common abbreviations
export function headline(text) {
  const t = text.replace(/\s+/g, ' ').trim();
  const re = /[.!?](?=\s+[A-Z0-9`"(])/g; let m;
  while ((m = re.exec(t))) { const before = t.slice(Math.max(0, m.index - 5), m.index + 1); if (!/\b(e\.g|i\.e|vs|etc|Dr|Mr|Mrs)\.$/i.test(before)) return [t.slice(0, m.index + 1), t.slice(m.index + 1).trim()]; }
  return [t, ''];
}
const words = (s) => s.split(/\s+/).filter(Boolean).length;
const ids = Object.keys(pipe);
const pick = (pfx, n) => ids.filter((id) => id.startsWith(pfx)).slice(0, n);
const items = [];
for (const id of [...pick('RH', 4), ...pick('EF', 2), ...pick('RE', 2)]) { const [h, r] = headline(pipe[id].spoken); items.push({ id, path: 'pipeline', question: q(id), headline: h, rest: r, hw: words(h), tw: words(pipe[id].spoken) }); }
for (const id of ['RE02', 'RE05', 'RE08', 'RE10', 'RE13', 'RE16', 'RE20']) { const a = live[id]; if (!a?.text) continue; const [h, r] = headline(a.text); items.push({ id, path: 'live', question: q(id), headline: h, rest: r, hw: words(h), tw: words(a.text) }); }
fs.writeFileSync(new URL('./probe.json', import.meta.url), JSON.stringify(items, null, 1));
const hw = items.map((x) => x.hw).sort((a, b) => a - b);
console.log(`items ${items.length}; headline words p50 ${hw[hw.length >> 1]} max ${hw.at(-1)}; <=20 words ${hw.filter((x) => x <= 20).length}/${hw.length}; no-split ${items.filter((x) => !x.rest).length}`);
for (const x of items) console.log(`${x.id.padEnd(5)} ${x.path.padEnd(8)} headline ${String(x.hw).padStart(2)} / total ${x.tw}`);
