// Router-label attribution (PREREG section 8 (b), (c); C8). A `[Router] turn=N route=<easy-answer|hard|invalid> ... superseded=no|yes q_at=T` line is attributed to the timeline item whose play
// window [playedAt_i, playedAt_{i+1}) holds q_at; with several turns on one item the last non-superseded one wins. Pure parsers over log TEXT (a caller reads the file).
export function parseRouterLog(text) {
  const out = [];
  for (const line of String(text).split('\n')) {
    const m = /\[Router\][^\n]*?turn=(\d+)\s+route=(easy-answer|hard|invalid)\b[^\n]*?q_at=(\d+)/.exec(line); if (!m) continue;
    out.push({ turn: Number(m[1]), route: m[2], qAt: Number(m[3]), reason: (/reason=([\w-]+)/.exec(line) ?? [])[1] ?? null, superseded: /superseded=(?!no\b)\S+/.test(line) });   // S9: the real field is superseded=no|yes
  }
  return out;
}
// S9: F2's interview60.timeline.json is { items: [...] }; a bare array is accepted too. playedAt may be epoch ms or an ISO string.
export const normalizeTimeline = (tl) => (tl.items ?? tl).map((x) => ({ id: x.id, playedAt: typeof x.playedAt === 'number' ? x.playedAt : Date.parse(x.playedAt) }));
// [Router] -> labels: easy-answer -> 'easy', hard -> 'hard', invalid -> 'invalid'. timeline: [{id, playedAt}].
export function attributeTurns(turns, timeline) {
  const tl = timeline.slice().sort((a, b) => a.playedAt - b.playedAt), byId = {}, turnsOf = {};
  for (const t of turns) {
    let hit = null; for (let i = 0; i < tl.length; i++) { const end = i + 1 < tl.length ? tl[i + 1].playedAt : Infinity; if (t.qAt >= tl[i].playedAt && t.qAt < end) { hit = tl[i].id; break; } }
    if (hit) (turnsOf[hit] ??= []).push(t);
  }
  for (const [id, ts] of Object.entries(turnsOf)) { const live = ts.filter((t) => !t.superseded), pick = (live.length ? live : ts).at(-1); byId[id] = pick.route === 'easy-answer' ? 'easy' : pick.route; }
  return { labels: byId, turnsOf };
}
// the calibration of the attribution: the turns with reason=long-question must map to the expected ids, else (b) is "unattributable"
export function calibrateAttribution(turns, timeline, expectedIds) {
  const { turnsOf } = attributeTurns(turns, timeline), got = Object.entries(turnsOf).filter(([, ts]) => ts.some((t) => t.reason === 'long-question')).map(([id]) => id).sort(), want = [...expectedIds].sort();
  return { ok: JSON.stringify(got) === JSON.stringify(want), got, want };
}
/** The whole of label source (b): parse, attribute, calibrate. b is null (with a note) when the calibration fails. */
export function routerLabels({ logText, timeline, expected }) {
  const turns = parseRouterLog(logText), tl = normalizeTimeline(timeline), cal = calibrateAttribution(turns, tl, expected);
  if (!cal.ok) return { b: null, calibrated: false, note: `label (b) unattributable: long-question turns map to [${cal.got.join(',')}], expected [${cal.want.join(',')}]` };
  return { b: attributeTurns(turns, tl).labels, calibrated: true, note: null };
}
