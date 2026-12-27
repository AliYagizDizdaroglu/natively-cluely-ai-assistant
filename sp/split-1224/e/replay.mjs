// Today's app, replayed in virtual time: the recorded Deepgram messages and voice stops of one item go through the app's own boundary repair and
// interviewer-turn machine (bundled from MAIN, default switches), with the detector's plain text rule (QuestionDetector.degradedRule) as classifier.
// export replay(): { id: [{t, text, kind}] } where t is ms from the clip start and the list is what stays on screen; `all` = every send.
import fs from 'node:fs'; import { createRequire } from 'node:module'; import { man, signal, transitions } from './common.mjs';
const req = createRequire(import.meta.url), { createInterviewerTurn, DEFAULT_TURN_CONSTANTS: C } = req('./interviewerTurn.cjs'), { createBoundaryRepair } = req('./deepgramBoundaryRepair.cjs'), S = req('./questionShape.cjs');
export const rule = (raw) => { const text = S.normalizeQuestionText(raw); const coding = raw.split(/(?<=[.?!])\s+/).some(S.looksLikeCodingRequest);
  if (!S.isFragment(text)) return S.looksLikeQuestion(text) || coding; return (text.split(/\s+/).length >= 2 && coding) || (/[?？]$/.test(text) && !S.isDegradedTagQuestion(text)); };
export function replayItem(m, it, opts = {}) {
  const { a } = signal(m), BASE = 1e6, q = [];
  for (const t of transitions(a)) q.push({ t: BASE + t.seen, k: 'vad', on: t.on, at: BASE + t.at });
  for (const e of it.ev) if (e.k !== 'finalize') q.push({ ...e, t: BASE + e.t });
  q.sort((x, y) => x.t - y.t);
  const turn = createInterviewerTurn(C, undefined, { revive: true, seal: true, rescue: true }), repair = createBoundaryRepair(), screen = [], all = [];
  let onsetAt = null, changedAt = 0, last = '', now = BASE; const words = (t) => (t.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? []).join(' ');
  const tick = () => { for (let g = 0; g < 8; g++) { const d = turn.tick(now); if (d.kind === 'idle' || d.kind === 'hold') break;
    if (d.kind === 'classify') { const v = (opts.rule ?? rule)(d.text) ? 'question' : 'not-a-question'; q.push({ t: now + 300, k: 'verdict', v, d }); q.sort((x, y) => x.t - y.t); }
    else if (d.kind === 'dispatch' || d.kind === 'supersede') { const id = turn.snapshot().id, r = { t: now - BASE - it.lead, text: d.text, kind: d.kind, turn: id }; all.push(r);
      const at = d.kind === 'supersede' ? screen.findIndex((x) => x.turn === id) : -1; if (at >= 0) screen[at] = r; else screen.push(r); turn.answerDue(id, now); turn.answered(id, now); } } };
  const timers = (until) => { for (let g = 0; g < 400; g++) { const n = turn.nextTimerAt(now); if (n === null || n > until) break; now = Math.max(n, now + 1); tick(); } };
  while (q.length) { const e = q[0]; timers(e.t); if (q[0] !== e) continue; q.shift(); now = e.t;
    if (e.k === 'vad') turn.speech(e.on, e.at);
    else if (e.k === 'speech-started') turn.voiceHeard(now);
    else if (e.k === 'utterance-end') repair.clear();
    else if (e.k === 'verdict') turn.detected('whisper', now, e.v, e.d.turn, e.d.finals, e.d.live);
    else if (e.k === 'tr') {
      if (!e.text) { if (e.isFinal) { repair.clear(); onsetAt = null; last = ''; } continue; }
      let prov; const w = words(e.text);
      if (!e.isFinal) { if (onsetAt === null) onsetAt = now; if (w !== last) { changedAt = now; last = w; } } else { if (onsetAt !== null) prov = { onsetAt, textSinceAt: w === last ? changedAt : now }; onsetAt = null; last = ''; }
      const rep = repair.onTranscript(e.text, e.isFinal, now, e.speechFinal), text = rep?.text ?? e.text;
      if (!e.isFinal) turn.interim(); else turn.final(text, now, prov); }
    tick(); }
  timers(now + 15000);
  return { screen, all };
}
export function replayAll(opts = {}) { const items = []; for (let p = 0; p < 4; p++) { const f = new URL(`dg-${p}.json`, import.meta.url); if (fs.existsSync(f)) items.push(...JSON.parse(fs.readFileSync(f)).items); }
  const out = {}; for (const m of man) { const it = items.find((x) => x.id === m.id); if (it) out[m.id] = { ...replayItem(m, it, opts), it }; } return out; }
