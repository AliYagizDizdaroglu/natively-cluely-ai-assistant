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
var earlierQuestion_exports = {};
__export(earlierQuestion_exports, {
  CLIP_HEAD: () => CLIP_HEAD,
  CLIP_TAIL: () => CLIP_TAIL,
  EARLIER_QUESTION_ENV: () => EARLIER_QUESTION_ENV,
  LABEL: () => LABEL,
  LEDGER_DEPTH: () => LEDGER_DEPTH,
  PARENT_MAX_CHARS: () => PARENT_MAX_CHARS,
  buildEarlierQuestion: () => buildEarlierQuestion,
  clip: () => clip,
  describeEarlierQuestionAtStartup: () => describeEarlierQuestionAtStartup,
  earlierQuestionEnabled: () => earlierQuestionEnabled,
  formatBlock: () => formatBlock,
  interviewerLinesBefore: () => interviewerLinesBefore,
  recordAsked: () => recordAsked
});
module.exports = __toCommonJS(earlierQuestion_exports);
var import_earlierQuestionGate = require("./earlierQuestionGate");
var import_questionReconcile = require("../services/questionReconcile");
const EARLIER_QUESTION_ENV = "NATIVELY_EARLIER_QUESTION";
const LEDGER_DEPTH = 3;
const PARENT_MAX_CHARS = 450;
const CLIP_HEAD = 150;
const CLIP_TAIL = 299;
const LABEL = "EARLIER QUESTION (asked earlier; context only, do not answer it again; answer only the question under INTERVIEWER JUST SAID):";
function earlierQuestionEnabled(env = process.env) {
  const raw = env[EARLIER_QUESTION_ENV]?.trim();
  if (!raw || raw === "0") return false;
  if (raw === "1") return true;
  throw new Error(`${EARLIER_QUESTION_ENV}="${raw}" is not 1, 0 or unset`);
}
function describeEarlierQuestionAtStartup(env = process.env) {
  const on = earlierQuestionEnabled(env);
  if (on && env.NATIVELY_FOLLOWUP_PARENT?.trim() === "1") throw new Error(`${EARLIER_QUESTION_ENV}=1 and NATIVELY_FOLLOWUP_PARENT=1 cannot both be set`);
  return on ? "earlier question: on" : "earlier question: off";
}
function clip(text) {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= PARENT_MAX_CHARS) return t;
  return `${t.slice(0, CLIP_HEAD)}\u2026${t.slice(t.length - CLIP_TAIL)}`;
}
function formatBlock(parent) {
  return `${LABEL}
- ${clip(parent)}`;
}
const norm = (t) => t.toLowerCase().replace(/\s+/g, " ").trim();
function recordAsked(ledger, { text, turnId = null, seq, enabled = true }) {
  if (!enabled || typeof text !== "string" || !text.trim()) return ledger;
  const rest = turnId != null ? ledger.filter((e) => e.turnId !== turnId) : ledger;
  return [...rest, { text, turnId, seq }].slice(-LEDGER_DEPTH);
}
const INTERVIEWER_LINE = /^\[INTERVIEWER\]:\s*(.*)$/;
function interviewerLinesBefore(preparedTranscript) {
  const texts = [];
  for (const raw of preparedTranscript.split("\n")) {
    const m = raw.trim().match(INTERVIEWER_LINE);
    if (m && m[1]) texts.push(m[1]);
  }
  return texts.slice(0, -1);
}
function buildEarlierQuestion(input) {
  const silent = (why, cue = "none") => ({ block: "", cue, why, parent: null });
  try {
    const { enabled = true, question, turnId = null, supersede = false, ledger = [], promptLines = [] } = input;
    if (!enabled) return silent("off");
    if (typeof question !== "string" || !question.trim()) return silent("no-question");
    const cue = (0, import_earlierQuestionGate.gate)(question).cue;
    if (turnId == null) return silent("no-turn", cue);
    if (supersede) return silent("supersede", cue);
    if (cue === "none") return silent("no-cue", cue);
    const parent = ledger.length ? ledger[ledger.length - 1].text : null;
    if (typeof parent !== "string" || !parent.trim()) return silent("no-parent", cue);
    const np = norm(parent), nq = norm(question);
    if (np.length >= 3 && nq.includes(np)) return silent("parent-in-pinned", cue);
    if (promptLines.some((l) => (0, import_questionReconcile.sameAnchor)(l, parent))) return silent("parent-in-prompt", cue);
    return { block: formatBlock(parent), cue, why: "", parent };
  } catch {
    return silent("error");
  }
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  CLIP_HEAD,
  CLIP_TAIL,
  EARLIER_QUESTION_ENV,
  LABEL,
  LEDGER_DEPTH,
  PARENT_MAX_CHARS,
  buildEarlierQuestion,
  clip,
  describeEarlierQuestionAtStartup,
  earlierQuestionEnabled,
  formatBlock,
  interviewerLinesBefore,
  recordAsked
});
//# sourceMappingURL=earlierQuestion.js.map
 