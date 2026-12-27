// ../../../../../natively-cluely-ai-assistant/.claude/worktrees/eq-build/electron/llm/earlierQuestionGate.ts
var INTERJECTION = /^(?:(?:yes|no|ok|okay|alright|right|sure|great|good|fine|well|hmm|mm|yeah|so)\b[,.!]?\s*)+/i;
function firstSegment(q) {
  const m = q.match(/^[^.:;?!,—]*/);
  return (m ? m[0] : q).trim();
}
var CALLBACK = /\b(going back to|go back to|back to (the|your|that|what)|coming back to|to come back to|returning to|you (mentioned|said|described|talked about|proposed|suggested|outlined|brought up|discussed)|as (you|we) (said|discussed|mentioned)|we (discussed|talked about|covered)|earlier (you|question|answer|design|approach|solution)|(mentioned|said|discussed|described|asked|talked about) earlier|previously|a (moment|minute|few minutes|while) ago|from earlier|earlier on)\b/i;
var REFERENCE = /\b(your|that|the previous|the earlier|the last|the first|the original) (answer|approach|design|solution|function|query|queries|code|implementation|pipeline|service|limiter|cache|schema|architecture|system|plan|example|gateway|endpoint|adapter|batcher|runner|manifest|manifests|response|strategy|recommendation|estimate|configuration|policy|migration|rollout|contract|budget|index|table|tables|job|test|tests|version|number|numbers|figure|figures|calculation|logic|setup|design task)\b/i;
var LEADING = /^(and|but|so|then|also|what about|how about|what if|and if|but if|if instead|now without|now with|now that|without the|without a|without using|instead of the|instead of that|same question|in that case|otherwise|one more|follow[- ]?up|what breaks|what fails|what goes wrong|what would break|what could go wrong|what would change|what changes|what else|what more|anything else|what would you (add|change|do differently|remove|drop|keep))\b/i;
var CONSTRAINT = /\b(while|still|and still|but still|yet still|without (losing|breaking|violating))\s+(preserv|keep|maintain|retain|respect|honou?r|satisfy|meet)\w*\s+(the|that|those|its|their|our|my)\b[^.?!]{0,60}?\b(rule|rules|constraint|constraints|requirement|requirements|guarantee|guarantees|invariant|invariants|property|properties|semantics|ordering|order|behaviou?r|contract|budget|limit|limits|tie|ties|target|targets|sla|slo|slos|deadline|latency)\b/i;
var THAT_NOT = /\b(so|such|given|now|provided|assuming|except|in|the fact|means|ensure|ensures|assume|note|say|says|know|think|require|requires|argue) that\b/gi;
var THAT_PRE = /\b(is|was|are|were|does|did|do|would|could|should|will|can|might|may|has|have|had|if|when|while|where|because|unless|until|once|whether|about|with|for|to|of|on|from|at|than|and|or|but|then|extend|make|handle|change|run|test|scale|deploy|shard|secure|monitor|cache|retry|resume|restart|version|index|store|serve|call|use|keep|move|split|merge|swap|replace|rewrite|debug|fix|break|build|write|implement|design|prove|verify|validate|check|reduce|improve|optimize|tune|simplify|generalize|adapt|port|migrate|convert|apply|reuse|repeat|redo|explain|describe|justify|defend|like|beyond|after|before|without|against) that\b/i;
var THIS_NOT = /\bthis (case|scenario|situation|question|problem|example|interview|role|company|context|setup|task|exercise|round)\b/i;
var SHORT_WORDS = 3;
var CONSTRAINT_MAX_WORDS = 25;
var wordsOf = (q) => (q.match(/[A-Za-z0-9']+/g) ?? []).length;
function gate(question) {
  const raw = (question ?? "").trim();
  if (!raw) return { fires: false, cue: "none" };
  const q = raw.replace(INTERJECTION, "").trim() || raw;
  if (CALLBACK.test(q)) return { fires: true, cue: "callback" };
  if (REFERENCE.test(q)) return { fires: true, cue: "reference" };
  if (LEADING.test(q)) return { fires: true, cue: "leading" };
  if (wordsOf(q) <= CONSTRAINT_MAX_WORDS && CONSTRAINT.test(q)) return { fires: true, cue: "constraint" };
  const seg = firstSegment(q);
  const segl = ` ${seg.toLowerCase().replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ")} `;
  for (const p of ["it", "they", "them", "those", "these"]) if (segl.includes(` ${p} `)) return { fires: true, cue: "pronoun" };
  if (segl.includes(" this ") && !THIS_NOT.test(seg)) return { fires: true, cue: "pronoun" };
  const segThat = seg.replace(THAT_NOT, " ");
  if (THAT_PRE.test(segThat) || /^that\b/i.test(segThat)) return { fires: true, cue: "pronoun" };
  if (/\b(the same|such a|such an)\b/i.test(seg)) return { fires: true, cue: "pronoun" };
  if (wordsOf(q) <= SHORT_WORDS) return { fires: true, cue: "short" };
  return { fires: false, cue: "none" };
}

// ../../../../../natively-cluely-ai-assistant/.claude/worktrees/eq-build/electron/services/questionReconcile.ts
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

// ../../../../../natively-cluely-ai-assistant/.claude/worktrees/eq-build/electron/llm/earlierQuestion.ts
var EARLIER_QUESTION_ENV = "NATIVELY_EARLIER_QUESTION";
var LEDGER_DEPTH = 3;
var PARENT_MAX_CHARS = 450;
var CLIP_HEAD = 150;
var CLIP_TAIL = 299;
var LABEL = "EARLIER QUESTION (asked earlier; context only, do not answer it again; answer only the question under INTERVIEWER JUST SAID):";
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
var norm = (t) => t.toLowerCase().replace(/\s+/g, " ").trim();
function recordAsked(ledger, { text, turnId = null, seq, enabled = true }) {
  if (!enabled || typeof text !== "string" || !text.trim()) return ledger;
  const rest = turnId != null ? ledger.filter((e) => e.turnId !== turnId) : ledger;
  return [...rest, { text, turnId, seq }].slice(-LEDGER_DEPTH);
}
var INTERVIEWER_LINE = /^\[INTERVIEWER\]:\s*(.*)$/;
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
    const cue = gate(question).cue;
    if (turnId == null) return silent("no-turn", cue);
    if (supersede) return silent("supersede", cue);
    if (cue === "none") return silent("no-cue", cue);
    const parent = ledger.length ? ledger[ledger.length - 1].text : null;
    if (typeof parent !== "string" || !parent.trim()) return silent("no-parent", cue);
    const np = norm(parent), nq = norm(question);
    if (np.length >= 3 && nq.includes(np)) return silent("parent-in-pinned", cue);
    if (promptLines.some((l) => sameAnchor(l, parent))) return silent("parent-in-prompt", cue);
    return { block: formatBlock(parent), cue, why: "", parent };
  } catch {
    return silent("error");
  }
}
export {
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
};
