var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// ../../../electron/services/ChipDeduper.ts
var ChipDeduper_exports = {};
__export(ChipDeduper_exports, {
  ChipDeduper: () => ChipDeduper,
  FRAME_WORDS: () => FRAME_WORDS
});
module.exports = __toCommonJS(ChipDeduper_exports);

// ../../../electron/services/jaccardSimilarity.ts
function jaccardSimilarity(a, b) {
  const tokensA = tokenize(a);
  const tokensB = tokenize(b);
  if (tokensA.size === 0 && tokensB.size === 0) return 0;
  let intersectionSize = 0;
  for (const token of tokensA) {
    if (tokensB.has(token)) intersectionSize++;
  }
  const unionSize = tokensA.size + tokensB.size - intersectionSize;
  return unionSize === 0 ? 0 : intersectionSize / unionSize;
}
function tokenize(text) {
  return new Set(
    text.toLowerCase().split(/\W+/).filter((t) => t.length > 0)
  );
}

// ../../../electron/services/questionReconcile.ts
var words = (s) => {
  const tokens = s.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  return new Set(tokens.filter((w) => w.length > 3));
};
function overlap(a, b) {
  const A = words(a), B = words(b);
  if (!A.size) return 0;
  let hit = 0;
  for (const w of A) if (B.has(w)) hit++;
  return hit / A.size;
}
function sameAnchor(a, b) {
  const na = a.toLowerCase().trim(), nb = b.toLowerCase().trim();
  if (na.length >= 3 && nb.length >= 3 && (na.includes(nb) || nb.includes(na))) return true;
  return overlap(a, b) >= 0.5 || overlap(b, a) >= 0.5;
}

// ../../../electron/services/containment.ts
function normalizeForContainment(text) {
  return text.toLowerCase().replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").replace(/\b([a-z]{1,3}) (\d+)\b/g, "$1$2").trim();
}

// ../../../electron/services/ChipDeduper.ts
function contentWords(text) {
  const tokens = text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  return new Set(tokens.filter((w) => w.length > 3));
}
function contentWordSimilar(a, b) {
  const A = contentWords(a), B = contentWords(b);
  const [S, L] = A.size <= B.size ? [A, B] : [B, A];
  if (S.size < 4) return false;
  let hit = 0;
  for (const w of S) if (L.has(w)) hit++;
  return hit / S.size >= 0.6;
}
var CROSS_DETECTOR_MS = 5e3;
var TAIL_MIN_CONTENT_WORDS = 4;
var FRAME_WORDS = /* @__PURE__ */ new Set(["would", "could", "should", "what", "when", "where", "which", "why", "whose", "your", "this", "that", "have", "does", "about", "design", "describe", "explain", "walk", "through", "tell", "give", "between", "difference", "like"]);
function contentJaccard(a, b) {
  const ta = [...a].filter((w) => !FRAME_WORDS.has(w));
  const tb = new Set([...b].filter((w) => !FRAME_WORDS.has(w)));
  let shared = 0;
  for (const w of ta) if (tb.has(w)) shared++;
  if (shared === 0) return 0;
  return shared / (ta.length + tb.size - shared);
}
var ANSWERED_RING_SIZE = 3;
var ChipDeduper = class {
  cache = [];
  /** The last ANSWERED_RING_SIZE answered entries, outliving answeredWindowMs and cacheSize; copies, so extend() updates them by id. */
  ring = [];
  nextId = 1;
  answerSeq = 0;
  windowMs;
  answeredWindowMs;
  threshold;
  cacheSize;
  now;
  constructor(opts = {}) {
    this.windowMs = opts.windowMs ?? 2e4;
    this.answeredWindowMs = opts.answeredWindowMs ?? 6e4;
    this.threshold = opts.threshold ?? 0.7;
    this.cacheSize = opts.cacheSize ?? 10;
    this.now = opts.now ?? Date.now;
  }
  /**
   * Decide whether this chip should reach the renderer. First one through for a
   * given question wins; later near-duplicates from either pipeline are
   * suppressed. Blank questions are passed through untouched and never cached —
   * caching an empty string would make everything look like a duplicate of it.
   */
  admit(candidate) {
    const text = (candidate.question ?? "").trim();
    if (!text) return { admitted: true };
    const now = this.now();
    this.cache = this.cache.filter((e) => now - e.at < (e.answered ? this.answeredWindowMs : this.windowMs));
    const match = this.findSimilar(text, candidate.anchor, candidate.source, now);
    if (match) {
      return {
        admitted: false,
        id: match.id,
        duplicateOfSource: match.source,
        duplicateOfQuestion: match.text,
        alreadyAnswered: match.answered,
        duplicateAgeMs: now - match.at
      };
    }
    const entry = { id: this.nextId++, text, source: candidate.source, at: now, anchor: candidate.anchor, answered: false, answeredSeq: 0 };
    this.cache.push(entry);
    if (this.cache.length > this.cacheSize) this.cache.shift();
    return { admitted: true, id: entry.id };
  }
  /**
   * Read-only: is this detection a re-emission of a question that was already ANSWERED and is
   * still inside answeredWindowMs? Caches nothing, admits nothing. main.ts asks it before an
   * auto-mode detection marks the open turn (F3, st25-smoke 2026-10-12: the detector re-emitted
   * "Why that one?" 20.3 s and "Do you have any questions for us?" 23.5 s after their answers,
   * and each stale mark made the small-talk statement that followed dispatchable).
   * Same rules as admit() (findSimilar, so D1's short-anchor rule applies), plus one: identical
   * text matches past windowMs even when it is short, which findSimilar's tail floor
   * (TAIL_MIN_CONTENT_WORDS) refuses for both evidence questions (1 and 2 content words).
   */
  isAnsweredDuplicate(candidate) {
    return this.answeredDuplicate(candidate) !== null;
  }
  /**
   * isAnsweredDuplicate with the reason: 'stale-mark' (inside answeredWindowMs, the latest answer) or 'late-echo'
   * (S3: a Live claim matching one of the answered ring, with the age since that answer).
   * Only the Live claim is dropped for a late echo; the same text from STT still dispatches.
   */
  answeredDuplicate(candidate) {
    const text = (candidate.question ?? "").trim();
    if (!text) return null;
    const now = this.now();
    const latest = this.cache.filter((e) => e.answered).sort((a, b) => b.answeredSeq - a.answeredSeq)[0];
    const answered = latest && now - latest.at < this.answeredWindowMs ? [latest] : [];
    if (this.findSimilar(text, candidate.anchor, candidate.source, now, answered)) return { reason: "stale-mark" };
    const norm = normalizeForContainment(text);
    if (norm.length >= 3 && answered.some((e) => normalizeForContainment(e.text) === norm)) return { reason: "stale-mark" };
    const echo = candidate.source === "live" ? this.lateEcho(text) : void 0;
    return echo ? { reason: "late-echo", ageMs: now - echo.answeredAt } : null;
  }
  /**
   * S3: the Live ear re-announces an answered question 62-76 s later (past answeredWindowMs), or one that is not the latest
   * answer. Live claims only; 4+ content words on both sides; near-exact (equal text, or Jaccard over topic words >= threshold: FRAME_WORDS do not count, so a shared frame does not match), no age limit,
   * checked against the last ANSWERED_RING_SIZE answers. A re-ask after a FAILED answer is not in the ring (unmarkAnswered).
   */
  lateEcho(text) {
    const words2 = contentWords(text);
    if (words2.size < TAIL_MIN_CONTENT_WORDS) return void 0;
    const norm = normalizeForContainment(text);
    return this.ring.find((e) => contentWords(e.text).size >= TAIL_MIN_CONTENT_WORDS && (normalizeForContainment(e.text) === norm || contentJaccard(words2, contentWords(e.text)) >= this.threshold));
  }
  reset() {
    this.cache = [];
    this.ring = [];
  }
  /** Record that the cache entry identified by admit()'s returned id has been answered. */
  markAnswered(id) {
    if (id === void 0) return;
    const entry = this.cache.find((e) => e.id === id);
    if (entry) {
      entry.answered = true;
      entry.answeredSeq = ++this.answerSeq;
      this.ring = this.ring.filter((e) => e.id !== entry.id);
      this.ring.push({ ...entry, answeredAt: this.now() });
      if (this.ring.length > ANSWERED_RING_SIZE) this.ring.shift();
    }
  }
  /**
   * The inverse of markAnswered, for an answer that FAILED (S2): the entry goes back to unanswered, so it ages out at
   * windowMs and a repeat of the question inside it is answered instead of dropped as already answered.
   */
  unmarkAnswered(id) {
    if (id === void 0) return;
    const entry = this.cache.find((e) => e.id === id);
    if (entry) {
      entry.answered = false;
      entry.answeredSeq = 0;
    }
    this.ring = this.ring.filter((e) => e.id !== id);
  }
  /**
   * The answered entry now stands for the fuller sentence it was extended to
   * (main.ts extend dispatch): a later re-fire of that sentence is a plain
   * duplicate with nothing added, not a second extension.
   */
  extend(id, question) {
    if (id === void 0) return;
    const entry = this.cache.find((e) => e.id === id);
    if (entry) entry.text = question.trim();
    const ringed = this.ring.find((e) => e.id === id);
    if (ringed) ringed.text = question.trim();
  }
  findSimilar(text, anchor, source, now, entries = this.cache) {
    const normNew = normalizeForContainment(text);
    const newContentWords = contentWords(text).size;
    for (const entry of entries) {
      if (anchor && entry.anchor && now - entry.at < this.windowMs && sameAnchor(anchor, entry.anchor)) {
        const a = anchor.toLowerCase().trim();
        const b = entry.anchor.toLowerCase().trim();
        const contained = a.length >= 3 && b.length >= 3 && (a.includes(b) || b.includes(a));
        const shortAnchor = Math.min(contentWords(anchor).size, contentWords(entry.anchor).size) < TAIL_MIN_CONTENT_WORDS;
        if (contained || !shortAnchor || now - entry.at <= CROSS_DETECTOR_MS) return entry;
      }
      if (now - entry.at >= this.windowMs && Math.min(newContentWords, contentWords(entry.text).size) < TAIL_MIN_CONTENT_WORDS) continue;
      if (entry.source !== source && now - entry.at <= CROSS_DETECTOR_MS && contentWordSimilar(text, entry.text)) {
        return entry;
      }
      const normExisting = normalizeForContainment(entry.text);
      if (normNew.length >= 3 && (normExisting.includes(normNew) || normNew.includes(normExisting))) {
        return entry;
      }
      if (jaccardSimilarity(text, entry.text) >= this.threshold) return entry;
    }
    return null;
  }
};
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  ChipDeduper,
  FRAME_WORDS
});
