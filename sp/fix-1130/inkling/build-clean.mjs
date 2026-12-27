// fix-1126: build judge pairs from raw2.<arm>.<tag>.json and run them through the app's own built verbal filter chain (same composition as
// fix-1125/inkling-replay/inkling-clean.mjs, interview60.answers.mjs:201). Writes interview60.judge.pairs.ink2-<arm>-<tag>-cleaned.json into the
// 11-25 06:15 run folder (new name; refuses to overwrite). Prints counts only. node build-clean.mjs <arm> <tag>
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
const [ARM, TAG] = process.argv.slice(2); if (!ARM || !TAG) { console.log('usage: build-clean.mjs <arm> <tag>'); process.exit(2); }
const PROJ = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const RUN = `${PROJ}/electron/test/golden/interview60.runs/2026-11-25T03-37-44-b1-final`;
const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(PROJ, 'package.json'));
const { filterVerbalLines, stripSuggestionBlock, stripSpokenNotation, filterCodeFences, stripCueBlock } = require(path.join(PROJ, 'dist-electron/electron/llm/verbalStreamFilter.js'));
for (const f of [filterVerbalLines, stripSuggestionBlock, stripSpokenNotation, filterCodeFences, stripCueBlock]) if (typeof f !== 'function') throw new Error('built filter lacks a function');
const A = JSON.parse(fs.readFileSync(`${RUN}/interview60.judge.pairs.json`, 'utf8'));
const raw = JSON.parse(fs.readFileSync(path.join(HERE, '..', `raw3.${ARM}.${TAG}.json`), 'utf8'));
const NAME = `ink2-${ARM}-${TAG}`;
async function* chunks(t) { for (let i = 0; i < t.length; i += 7) yield t.slice(i, i + 7); }
const words = (s) => (s.trim().match(/\S+/g) || []).length;
const items = []; let withCues = 0, changed = 0, empty = 0; const wB = [], wA = [];
for (const a of A.items) {
    const r = raw[a.id]; if (!r || !r.text || !r.text.trim()) continue;
    let cues = [], spoken = '';
    for await (const p of stripSpokenNotation(stripSuggestionBlock(filterVerbalLines(filterCodeFences(stripCueBlock(chunks(r.text), (c) => { cues = c; }))), () => {}))) spoken += p;
    if (cues && cues.length) withCues++; if (spoken.trim() !== r.text.trim()) changed++; if (!spoken.trim()) empty++;
    wB.push(words(r.text)); wA.push(words(spoken));
    items.push({ key: a.key, id: a.id, kind: a.kind, level: a.level, topic: a.topic, question: a.question, heard: a.heard, source: NAME + '-cleaned', verdict: 'n/a', dispatchedAt: a.dispatchedAt, answer: spoken.trim(), model: TAG });
}
const out = `${RUN}/interview60.judge.pairs.${NAME}-cleaned.json`;
if (fs.existsSync(out)) { console.log('REFUSED: exists', out); process.exit(1); }
fs.writeFileSync(out, JSON.stringify({ model: A.model, rubric: A.rubric, items }, null, 1));
const med = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
console.log(`${NAME}: items ${items.length} of ${A.items.length} | cue block parsed ${withCues} | changed ${changed} | empty after ${empty} | words p50 ${med(wB)} -> ${med(wA)} | backticks ${items.filter((i) => i.answer.includes('`')).length}`);
