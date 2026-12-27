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

// electron/services/questionShape.ts
var questionShape_exports = {};
__export(questionShape_exports, {
  isDegradedTagQuestion: () => isDegradedTagQuestion,
  isFragment: () => isFragment,
  looksFragmentary: () => looksFragmentary,
  looksLikeCodingRequest: () => looksLikeCodingRequest,
  looksLikeQuestion: () => looksLikeQuestion,
  normalizeQuestionText: () => normalizeQuestionText
});
module.exports = __toCommonJS(questionShape_exports);
function isFragment(text) {
  const words = text.trim().split(/\s+/).filter(Boolean);
  return words.length < 4;
}
function normalizeQuestionText(text) {
  return text.replace(/[.…]+/g, " ").replace(/\s+/g, " ").trim();
}
var QUESTION_WORDS = /* @__PURE__ */ new Set([
  "what",
  "why",
  "how",
  "when",
  "where",
  "which",
  "who",
  "whom",
  "whose",
  "would",
  "could",
  "should",
  "can",
  "tell",
  "describe",
  "explain",
  "walk",
  "compare"
]);
var TRAILING_CLOSERS = /[")\]'’”»›]+$/;
function looksLikeQuestion(text) {
  const trimmed = normalizeQuestionText(text);
  if (!trimmed) return false;
  if (/[?？]$/.test(trimmed.replace(TRAILING_CLOSERS, ""))) return true;
  const firstToken = trimmed.split(/\s+/)[0] ?? "";
  const firstWord = firstToken.toLowerCase().replace(/[^a-z]/g, "");
  return QUESTION_WORDS.has(firstWord);
}
var FRAGMENT_CONJUNCTIONS = /^(and|so|but|or|then|because)\b/i;
var FRAGMENT_OPENERS = /* @__PURE__ */ new Set([
  "what",
  "why",
  "how",
  "when",
  "where",
  "which",
  "who",
  "whom",
  "whose",
  "can",
  "could",
  "would",
  "should",
  "do",
  "does",
  "did",
  "is",
  "are",
  "was",
  "were",
  "will",
  "have",
  "has",
  "tell",
  "walk",
  "describe",
  "explain",
  "give",
  "compare",
  "imagine",
  "suppose",
  "say",
  "let"
]);
var TERMINAL_PUNCTUATION = /[.!?？…]["'”’)\]]*$/;
var TRAILING_FUNCTION_WORDS = /* @__PURE__ */ new Set([
  "that",
  "the",
  "a",
  "an",
  "and",
  "or",
  "of",
  "for",
  "to",
  "in",
  "into",
  "on",
  "at",
  "with",
  "without",
  "from",
  "by",
  "as",
  "like",
  "than",
  "because",
  "if",
  "while",
  "your",
  "our",
  "their",
  "its",
  "my",
  "his",
  "her"
]);
function looksFragmentary(text) {
  const trimmed = text.trim();
  const words = trimmed.split(/\s+/).filter(Boolean);
  if (words.length < 4) return true;
  if (FRAGMENT_CONJUNCTIONS.test(trimmed)) return true;
  if (!TERMINAL_PUNCTUATION.test(trimmed)) {
    if (words.length <= 6) return true;
    const last = words[words.length - 1].toLowerCase().replace(/[^a-z']+/g, "");
    if (TRAILING_FUNCTION_WORDS.has(last)) return true;
  }
  if (words.length > 6) return false;
  if (/[?？]["'”’)\]]*$/.test(trimmed)) return false;
  const first = words[0].toLowerCase().replace(/^[^a-z]+/, "").replace(/[^a-z].*$/, "");
  return !FRAGMENT_OPENERS.has(first);
}
var DEGRADED_FILLER = /^(?:(?:okay|ok|alright|right|sure|so|well|yeah|yes|now|next|great|good|cool|i see|got it)\s+)+/;
var degradedBody = (text) => text.toLowerCase().replace(/[^a-z' ]/g, " ").replace(/\s+/g, " ").trim().replace(DEGRADED_FILLER, "");
var CODING_OPENER = /^(?:(?:can|could|would|will) you |please |let'?s |i(?:'d| would) like you to |i want you to )?(?:write|implement|code up)\b/;
function looksLikeCodingRequest(text) {
  return CODING_OPENER.test(degradedBody(text));
}
var DEGRADED_TAG_QUESTIONS = /* @__PURE__ */ new Set([
  "makes sense",
  "make sense",
  "sound good",
  "sounds good",
  "any questions",
  "ready",
  "you know",
  "got it",
  "clear",
  "with me",
  "you with me",
  "all good",
  "is that clear",
  "agreed",
  "correct",
  "fair",
  "understood",
  "done",
  "finished",
  "thoughts",
  "still there"
]);
function isDegradedTagQuestion(text) {
  return DEGRADED_TAG_QUESTIONS.has(degradedBody(text));
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  isDegradedTagQuestion,
  isFragment,
  looksFragmentary,
  looksLikeCodingRequest,
  looksLikeQuestion,
  normalizeQuestionText
});
