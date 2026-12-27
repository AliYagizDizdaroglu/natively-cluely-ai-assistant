// lv-1205 items: chain derivation and trimming (PREREG section 1: "a not-scored item whose child is scored is PLAYED (unscored) so the chain is
// intact; a not-scored leaf is not played"). Pure helpers; prep.mjs does the I/O.

// A chain = a non-follow-up item plus the follow-ups that directly follow it in the flight's timeline order.
export function deriveChains(timelineItems) {
  const chains = [];
  for (const it of timelineItems) {
    if (it.level === 'followup' && chains.length) chains.at(-1).push(it.id);
    else chains.push([it.id]);
  }
  return chains;
}
// Drop trailing not-scored items (a not-scored leaf is not played); a chain with no scored item is dropped (null).
export function trimChain(ids, scored) {
  let end = ids.length;
  while (end > 0 && !scored.has(ids[end - 1])) end--;
  if (end === 0) return null;
  return { played: ids.slice(0, end), scored: ids.slice(0, end).filter((i) => scored.has(i)) };
}
// PREREG section 1 class source.
export function classOf({ roster, item, live40Class }) {
  if (roster === 'live40') {
    if (live40Class === 'E') return 'EASY';
    if (live40Class === 'H') return 'HARD';
    if (live40Class === 'QF' || live40Class === 'AF') return 'FU';
    throw new Error(`${item.id}: unknown live40 class ${live40Class}`);
  }
  return item.level === 'followup' ? 'FU' : 'HARD';
}
export const norm = (s) => String(s).replace(/\s+/g, ' ').trim();
