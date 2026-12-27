// Synthetic log fixtures in the exact line shapes of natively_debug.log ([Router] lines, [Drill], [Main] turn: close, [Main] Starting Meeting...).
// P5r copy of P5/fixtures.mjs plus: meet(), sessConnect(), row 'row4', turn option `reason`.
// Time scheme: turn id i is dispatched at AT(i) = BASE + 20000*i, its question ended at Q(i) = AT(i) - 1200. The meeting starts at BASE.
export const BASE = 1_790_000_000_000;
export const AT = (id) => BASE + id * 20000;
export const Q = (id) => AT(id) - 1200;
const iso = (ms) => new Date(ms).toISOString();
const L = (ms, text) => ({ ms, s: `${iso(ms)} [LOG] ${text}` });

/** One dispatched turn: a dispatch line plus its decision line. row: live|appended|hard|late|norouter|marker|routerdown|row4.
 *  o: at (dispatch time override), lineAt (decision line time), words, firstMs, reason, superseded (bool). */
export function turn(id, row = 'hard', o = {}) {
  const at = o.at ?? AT(id);
  const q = o.q ?? at - 1200;
  const lineAt = o.lineAt ?? at + 4000;
  const disp = L(at, `[Router] dispatch turn=${id} at=${at} q_at=${q} q_src=vad router=up ear=3.1`);
  let route, reason, shown, firstMs, words;
  if (row === 'live') { route = 'easy-answer'; reason = '-'; shown = 'live'; firstMs = 1300; words = 28; }
  else if (row === 'appended') { route = 'invalid'; reason = 'incomplete-after-show'; shown = 'live'; firstMs = 1700; words = 7; }
  else if (row === 'row4') { route = 'invalid'; reason = 'too-short'; shown = 'pipeline'; firstMs = 1500; words = 20; }
  else if (row === 'hard') { route = 'hard'; reason = '-'; shown = 'pipeline'; firstMs = 1300; words = 1; }
  else if (row === 'late') { route = 'invalid'; reason = 'late'; shown = 'pipeline'; firstMs = 2200; words = 44; }
  else if (row === 'norouter') { route = 'invalid'; reason = 'no-router-turn'; shown = 'pipeline'; firstMs = '-'; words = '-'; }
  else if (row === 'marker') { route = 'invalid'; reason = 'marker'; shown = 'pipeline'; firstMs = 1200; words = 3; }
  else if (row === 'routerdown') { route = 'invalid'; reason = 'router-down'; shown = 'pipeline'; firstMs = '-'; words = '-'; }
  else throw new Error('bad row ' + row);
  if (o.firstMs !== undefined) firstMs = o.firstMs;
  if (o.words !== undefined) words = o.words;
  if (o.reason !== undefined) reason = o.reason;
  const dec = L(lineAt, `[Router] turn=${id} route=${route} reason=${reason} live_first_ms=${firstMs} live_words=${words} shown=${shown} shadow=3000 ear=3.1 router=up q_src=vad q_at=${q} sent=12 superseded=${o.superseded ? 'yes' : 'no'}`);
  return [disp, dec];
}
/** The meeting-start line (main.ts:1978). Every P5r fixture log needs one before its first dispatch (except the A6 error cases). */
export const meet = (ms = BASE) => [L(ms, '[Main] Starting Meeting... {"title":"autostart","source":"env"}')];
export const unpaired = (ms, words = 30, route = 'easy-answer') => [L(ms, `[Router] turn=- route=${route} reason=unpaired live_first_ms=- live_words=${words} shown=- shadow=- ear=3.1 router=up q_src=- q_at=-`)];
export const dupLine = (id, ms, words = 20, route = 'easy-answer') => [L(ms, `[Router] turn=${id} route=${route} reason=dup live_first_ms=- live_words=${words} shown=- shadow=- ear=3.1 router=up q_src=vad q_at=${Q(id)}`)];
export const sessClose = (ms, stale = 'no') => [L(ms, `[Router] session close gen=1 code=1011 reason=Internal error encountered. stale=${stale} quota=no`)];
export const sessConnect = (ms) => [L(ms, '[Router] session connect gen=2')];
export const sessUp = (ms) => [L(ms, '[Router] session up setup_ms=700')];
export const drill = (ms) => [L(ms, '[Drill] router-drop')];
export const mainClose = (ms, reason = 'not-a-question') => [L(ms, `[Main] turn: close reason=${reason}`)];
/** Noise a real log has between the lines (must be ignored). */
export const noise = (ms) => [L(ms, '[MicrophoneCapture] Emitting chunk: 1920 bytes to JS')];

export function build(...parts) {
  const all = parts.flat();
  return all.map((x, i) => ({ ...x, i })).sort((a, b) => a.ms - b.ms || a.i - b.i).map((x) => x.s).join('\n') + '\n';
}
