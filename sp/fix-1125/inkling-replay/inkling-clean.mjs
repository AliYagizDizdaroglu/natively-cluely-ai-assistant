// 2026-11-25: copy of grade-flight-0625/qwen-clean.mjs pointed at the Inkling pairs (same filter chain).
// 2026-11-25 06:15 flight: generated from fix-1123/grade-1123/qwen-clean.mjs by prep-grade-0625.cjs (run name, LAB, before = 11-23).
// 2026-11-23 flight: generated from fix-1122/grade-1122/qwen-clean.mjs by prep-grade-1123.cjs (run name, LAB, before = 11-22).
// 2026-11-22 flight: generated from fix-1121/grade-1121/qwen-clean.mjs by prep-grade-1122.cjs (run name, LAB, before = 11-21).
// 2026-11-21 flight: generated from fix-1119/grade-1119/qwen-clean.mjs by prep-grade-1121.cjs (run name, LAB, plain export pairs).
// 2026-11-19 reflight: copied from fix-1119/qwen-clean.mjs (run name only).
// Fix day 2026-11-19: run the 46 saved Qwen live-shadow answers (11-17 flight) through the app's own verbal filter chain,
// composed exactly as interview60.answers.mjs:201 (stripCueBlock innermost, as WhatToAnswerLLM composes it), from MAIN's
// BUILT verbalStreamFilter.js (063c7712). No model calls. Writes interview60.judge.pairs.inkling-cleaned.json into
// the run folder. Prints counts only (never answer text).
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
const PROJ = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const RUN = `${PROJ}/electron/test/golden/interview60.runs/2026-11-25T03-37-44-b1-final`;
const require = createRequire(path.join(PROJ, 'package.json'));
const { filterVerbalLines, stripSuggestionBlock, stripSpokenNotation, filterCodeFences, stripCueBlock } =
    require(path.join(PROJ, 'dist-electron/electron/llm/verbalStreamFilter.js'));
for (const f of [filterVerbalLines, stripSuggestionBlock, stripSpokenNotation, filterCodeFences, stripCueBlock]) if (typeof f !== 'function') throw new Error('built filter lacks a function');
const src = JSON.parse(fs.readFileSync(`${RUN}/interview60.judge.pairs.inkling.json`, 'utf8'));
// Stream the stored text in small pieces, the way tokens arrive (the filters are line/stream based).
async function* chunks(t) { for (let i = 0; i < t.length; i += 7) yield t.slice(i, i + 7); }
const words = (s) => (s.trim().match(/\S+/g) || []).length;
let withCues = 0, changed = 0, empty = 0; const wBefore = [], wAfter = [];
for (const it of src.items) {
    let cues = [], spoken = '';
    for await (const p of stripSpokenNotation(stripSuggestionBlock(filterVerbalLines(filterCodeFences(stripCueBlock(chunks(it.answer), (c) => { cues = c; }))), () => {}))) spoken += p;
    if (cues && cues.length) withCues++;
    if (spoken.trim() !== it.answer.trim()) changed++;
    if (!spoken.trim()) empty++;
    wBefore.push(words(it.answer)); wAfter.push(words(spoken));
    it.answer = spoken.trim(); it.source = 'inkling-cleaned';
}
const out = `${RUN}/interview60.judge.pairs.inkling-cleaned.json`;
fs.writeFileSync(out, JSON.stringify(src, null, 1));
const med = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const ticks = src.items.filter((i) => i.answer.includes('`')).length, numbered = src.items.filter((i) => /^\s*\d+[.)]\s/m.test(i.answer)).length;
console.log(`items ${src.items.length} | cue block parsed ${withCues} | text changed ${changed} | empty after ${empty} | words p50 ${med(wBefore)} -> ${med(wAfter)} | left with backticks ${ticks} | left with numbered lines ${numbered}`);
console.log('wrote', out);
