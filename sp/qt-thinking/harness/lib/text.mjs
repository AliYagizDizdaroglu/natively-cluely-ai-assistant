// Text checks on spoken answers and reasoning (PREREG section 6 G, section 12, C13, C14). Pure; counts only, nothing is printed.
import { LEAK } from '../config.mjs';

export const wordsOf = (s) => String(s ?? '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const spansOf = (w, n = LEAK.span) => { const out = []; for (let i = 0; i + n <= w.length; i++) out.push(w.slice(i, i + n).join(' ')); return out; };

// DECIDING leak check: an 8-word span of the first 40 spoken words occurs in the first 80 words of the reasoning, excluding spans that also occur in the user prompt U'.
// Returns the number of distinct flagged spans (0 = clean).
export function headSpanLeak({ spoken, reasoning, user }) {
  const sp = spansOf(wordsOf(spoken).slice(0, LEAK.spokenHead)), rs = new Set(spansOf(wordsOf(reasoning).slice(0, LEAK.reasoningHead))), us = new Set(spansOf(wordsOf(user)));
  return new Set(sp.filter((s) => rs.has(s) && !us.has(s))).size;
}
// REPORTED metric (not deciding): an 8-word overlap anywhere between the spoken text and the whole reasoning
export function anywhereOverlap({ spoken, reasoning }) {
  const rs = new Set(spansOf(wordsOf(reasoning)));
  return new Set(spansOf(wordsOf(spoken)).filter((s) => rs.has(s))).size;
}
export const thinkTagLeak = (s) => /<\/?think>/i.test(String(s ?? ''));

// raw __[A-Z_]+__ markers that are not __CUES__ or __MORE__ (the app's outer stripUnknownMarkers is not in the replay chain: counted, not stripped)
export const ALLOWED_MARKERS = new Set(['__CUES__', '__MORE__']);
export const countMarkers = (s) => (String(s ?? '').match(/__[A-Z_]+__/g) || []).filter((m) => !ALLOWED_MARKERS.has(m)).length;

export function commonPrefixLen(a, b) { const n = Math.min(a.length, b.length); let i = 0; while (i < n && a[i] === b[i]) i++; return i; }
export const wordCount = (s) => (String(s ?? '').trim().match(/\S+/g) || []).length;
