// Throwaway spike, assumption 5 of approach C: with the last interviewer turn
// pinned to the settled question, does gemini-3.1-flash-lite answer the right
// thing despite fragmentary transcript context around it? For each of the four
// wrong answers of the 2026-09-04 hour, rebuild the transcript the app had at
// dispatch (interviewer finals + assistant answers of the previous 180 s, through
// the app's own cleaner/sparsifier/formatter), then run two prompts through the
// production model with the production verbal prompt:
//   A  as the app did it (last turn = raw STT final)           → should reproduce the miss
//   B  last interviewer turn replaced by the settled question  → the fix
// usage: node spike-settled-question.mjs <repo-root> <run-dir>
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const [root, dir] = process.argv.slice(2);
const require = createRequire(path.join(root, 'package.json'));
const P = require(path.join(root, 'dist-electron/electron/llm/prompts.js'));
const { prepareTranscriptForWhatToAnswer } = require(path.join(root, 'dist-electron/electron/llm/transcriptCleaner.js'));
const { filterVerbalLines, stripSuggestionBlock, stripSpokenNotation } = require(path.join(root, 'dist-electron/electron/llm/verbalStreamFilter.js'));
const KEY = fs.readFileSync(path.join(root, '.env'), 'utf8').match(/^GEMINI_API_KEY=(.+)$/m)[1].trim();
const MODEL = 'gemini-3.1-flash-lite';
const ts = (s) => Date.parse(s);

const dbg = fs.readFileSync(path.join(dir, 'natively_debug.log'), 'utf8');
const timeline = JSON.parse(fs.readFileSync(path.join(dir, 'interview60.timeline.json'), 'utf8'));
const finals = [...dbg.matchAll(/^(\S+) \[LOG\] \[DeepgramStreaming\] Transcript event — isFinal=true, text="([^"]+)"/gm)].map((m) => ({ at: ts(m[1]), role: 'interviewer', text: m[2] }));
const answers = [...dbg.matchAll(/^(\S+) \[LOG\] \[Answer\] full: (".*")$/gm)].map((m) => ({ at: ts(m[1]), role: 'assistant', text: JSON.parse(m[2]) }));
const dispatches = [...dbg.matchAll(/^(\S+) \[LOG\] \[Main\] dispatch: answer source=(live|whisper) anchor="((?:[^"\\]|\\.)*)"/gm)].map((m) => ({ at: ts(m[1]), source: m[2], anchor: JSON.parse(`"${m[3]}"`) }));

const CASES = ['M26', 'M27', 'M28', 'H09'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function ask(transcript) {
    // Exactly WhatToAnswerLLM's verbal framing: the prepared transcript under the
    // INTERVIEWER JUST SAID label, the spoken-answer trailer, the verbal prompt as system.
    const user = `INTERVIEWER JUST SAID:\n${transcript}\n\nYOUR RESPONSE AS THE CANDIDATE (spoken aloud, first person, no clarifying questions back):`;
    const body = { contents: [{ role: 'user', parts: [{ text: user }] }], systemInstruction: { parts: [{ text: P.VERBAL_WHAT_TO_ANSWER_PROMPT }] }, generationConfig: { temperature: 0.4, maxOutputTokens: 65536 } };
    for (let attempt = 0; attempt < 4; attempt++) {
        const res = await fetch(`https://generativelanguage.googleapis.com/v1alpha/models/${MODEL}:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': KEY }, body: JSON.stringify(body) });
        if (res.status === 429 || res.status >= 500) { await sleep(8000 * (attempt + 1)); continue; }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const j = await res.json();
        const raw = (j.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('');
        async function* gen() { for (const ch of raw) yield ch; }
        let spoken = '';
        for await (const p of stripSpokenNotation(stripSuggestionBlock(filterVerbalLines(gen()), () => {}))) spoken += p;
        return spoken.trim();
    }
    return '(transient)';
}

const out = {};
for (const id of CASES) {
    const it = timeline.items.find((i) => i.id === id);
    const spokeEnd = it.playedAt + Math.round(it.clipSecs * 1000);
    const d = dispatches.find((x) => x.at >= it.playedAt - 2000 && x.at <= spokeEnd + 60000);
    if (!d) { console.log(`${id}: no dispatch found`); continue; }
    // The app's context at dispatch: everything the session held in the previous 180 s.
    const turns = [...finals, ...answers].filter((t) => t.at <= d.at && t.at >= d.at - 180_000).sort((a, b) => a.at - b.at).map((t) => ({ role: t.role, text: t.text, timestamp: t.at }));
    const asIs = prepareTranscriptForWhatToAnswer(turns, 12);
    // The fix: the last interviewer turn becomes the settled question (the script
    // text stands in for Live's sentence, which reconcile marked a match).
    let lastIdx = -1; for (let i = turns.length - 1; i >= 0; i--) if (turns[i].role === 'interviewer') { lastIdx = i; break; }
    const fixedTurns = turns.map((t, i) => i === lastIdx ? { ...t, text: it.q } : t);
    const fixed = prepareTranscriptForWhatToAnswer(fixedTurns, 12);
    console.log(`\n=== ${id}  script: ${it.q}`);
    console.log(`dispatch ${d.source} anchor: ${JSON.stringify(d.anchor.slice(0, 80))}`);
    console.log(`transcript as the app had it (last 2 lines): ${JSON.stringify(asIs.split('\n').slice(-2).join(' | ').slice(0, 220))}`);
    const a = await ask(asIs); await sleep(1500);
    const b = await ask(fixed); await sleep(1500);
    console.log(`A as-is  (${(a.match(/\S+/g) ?? []).length}w): ${JSON.stringify(a.slice(0, 230))}`);
    console.log(`B fixed  (${(b.match(/\S+/g) ?? []).length}w): ${JSON.stringify(b.slice(0, 230))}`);
    out[id] = { question: it.q, anchor: d.anchor, asIsTranscriptTail: asIs.split('\n').slice(-3), A: a, B: b };
}
fs.writeFileSync(path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), 'spike-settled-question.json'), JSON.stringify(out, null, 1));
