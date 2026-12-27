// Tiny synthetic fixtures for the lean-kit tests (no real answers). Rosters b1/h40d/s50m with 3/2/2 ids.
export const ROSTERS = {
  b1: { ids: ['A1', 'A2', 'A3'], meta: { A1: { level: 'main', topic: 't' }, A2: { level: 'main', topic: 't' }, A3: { level: 'followup', topic: 't' } } },
  h40d: { ids: ['H1', 'H2'], meta: { H1: { level: 'verbal', topic: 't' }, H2: { level: 'verbal', topic: 't' } } },
  s50m: { ids: ['S1', 'S2'], meta: { S1: { level: 'followup', topic: 't' }, S2: { level: 'followup', topic: 't' } } },
};
export const QUESTIONS = Object.fromEntries(Object.entries(ROSTERS).map(([r, v]) => [r, Object.fromEntries(v.ids.map((i) => [i, `question ${i}`]))]));
export const LV_ITEMS = [
  ...ROSTERS.b1.ids.map((id) => ({ id, roster: 'live40', scored: true, noAudio: false, q: QUESTIONS.b1[id] })),
  { id: 'AX', roster: 'live40', scored: false, noAudio: false, q: 'unscored' },
  ...ROSTERS.h40d.ids.map((id) => ({ id, roster: 'holdout40', scored: true, noAudio: false, q: QUESTIONS.h40d[id] })),
  ...ROSTERS.s50m.ids.map((id) => ({ id, roster: 'scenario50', scored: true, noAudio: false, q: QUESTIONS.s50m[id] })),
];
export const CUTOFF = '2026-12-06T08:39:32Z';
const T = Date.parse('2026-12-06T09:00:00Z');
// the four lean blocks; `holeIn` = [block, roster:id] pairs whose spoken is empty
export function makeBlocks({ holes = [] } = {}) {
  const spec = [['b1', 'Q', 1], ['b10', 'Q', 3], ['b2', 'B', 1], ['b9', 'B', 3]];
  return spec.map(([id, model, repeat], k) => ({
    header: { id, kind: 'NAT-quality', model, repeat, mode: 'NAT', status: 'complete', startedAtMs: T + k * 1000, label: `${model} r${repeat}` },
    records: Object.entries(ROSTERS).flatMap(([roster, v]) => v.ids.map((rid) => ({
      id: rid, roster, status: 'ok', spoken: holes.includes(`${id}/${roster}:${rid}`) ? '' : `answer ${model}${repeat} ${rid}`,
    }))),
  }));
}
// GEM answers keyed by id; holes = ids with empty spoken
export const makeGem = (holes = []) => Object.fromEntries(Object.values(ROSTERS).flatMap((v) => v.ids).map((id) => [id, holes.includes(id) ? { hole: 'empty' } : { spoken: `answer GEM ${id}`, ttftMs: 1 }]));   // a hole has no spoken field, as in lv-1205 arms.json

// fake judge: writes the pairs file the real judge would (only items present in the answers file)
import fs from 'node:fs';
import path from 'node:path';
export function fakeJudge({ answersFile, exportDir, tag }) {
  const store = JSON.parse(fs.readFileSync(answersFile, 'utf8'));
  fs.mkdirSync(exportDir, { recursive: true });
  fs.writeFileSync(path.join(exportDir, `interview60.judge.pairs.${tag}.json`), JSON.stringify({ model: tag, rubric: {}, items: Object.values(store).map((s) => ({ key: s.id, id: s.id, question: s.q, answer: s.spoken, model: tag })) }));
}
