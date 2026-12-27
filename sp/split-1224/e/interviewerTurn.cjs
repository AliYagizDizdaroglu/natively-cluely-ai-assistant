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

// electron/services/interviewerTurn.ts
var interviewerTurn_exports = {};
__export(interviewerTurn_exports, {
  DEFAULT_TURN_CONSTANTS: () => DEFAULT_TURN_CONSTANTS,
  TURN_REVIVE_ENV: () => TURN_REVIVE_ENV,
  completeQuestion: () => completeQuestion,
  createInterviewerTurn: () => createInterviewerTurn,
  describeTurnReviveAtStartup: () => describeTurnReviveAtStartup,
  liveRescueShared: () => liveRescueShared,
  ownQuestionCue: () => ownQuestionCue,
  readsFinished: () => readsFinished,
  turnConstantsFromEnv: () => turnConstantsFromEnv,
  turnReviveEnabled: () => turnReviveEnabled
});
module.exports = __toCommonJS(interviewerTurn_exports);

// electron/services/questionReconcile.ts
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

// electron/services/ChipDeduper.ts
var FRAME_WORDS = /* @__PURE__ */ new Set(["would", "could", "should", "what", "when", "where", "which", "why", "whose", "your", "this", "that", "have", "does", "about", "design", "describe", "explain", "walk", "through", "tell", "give", "between", "difference", "like"]);

// electron/services/turnFeed.ts
function switchOn(name, env) {
  const raw = env[name]?.trim();
  if (!raw || raw === "1") return true;
  if (raw === "0") return false;
  throw new Error(`${name}="${raw}" is not "1" (or unset) for on, or "0" for off; a typo must not fly silently on or off`);
}
var DEFAULT_ANSWER_CAP_MS = 3e4;
var DEFAULT_ANSWER_START_STALL_MS = DEFAULT_ANSWER_CAP_MS + 5e3;

// electron/services/interviewerTurn.ts
var DEFAULT_TURN_CONSTANTS = { gateMs: 1200, settleMs: 400, unfinishedHoldMs: 2500, continuationMs: 8e3, maxHoldMs: 8e3, wordlessGraceMs: 3e3 };
function turnConstantsFromEnv(env = process.env) {
  const num = (name, fallback) => {
    const v = Number(env[name]);
    return Number.isFinite(v) && v > 0 ? v : fallback;
  };
  return {
    gateMs: num("NATIVELY_TURN_GATE_MS", DEFAULT_TURN_CONSTANTS.gateMs),
    settleMs: num("NATIVELY_TURN_SETTLE_MS", DEFAULT_TURN_CONSTANTS.settleMs),
    unfinishedHoldMs: num("NATIVELY_TURN_UNFINISHED_HOLD_MS", DEFAULT_TURN_CONSTANTS.unfinishedHoldMs),
    continuationMs: num("NATIVELY_TURN_CONTINUATION_MS", DEFAULT_TURN_CONSTANTS.continuationMs),
    maxHoldMs: num("NATIVELY_TURN_MAX_HOLD_MS", DEFAULT_TURN_CONSTANTS.maxHoldMs),
    wordlessGraceMs: num("NATIVELY_TURN_WORDLESS_GRACE_MS", DEFAULT_TURN_CONSTANTS.wordlessGraceMs)
  };
}
var TURN_REVIVE_ENV = "NATIVELY_TURN_REVIVE";
function turnReviveEnabled(env = process.env) {
  return switchOn(TURN_REVIVE_ENV, env);
}
function describeTurnReviveAtStartup(env = process.env) {
  return `[Main] turn revive: ${turnReviveEnabled(env) ? "on" : "off"}`;
}
var REVIVE_FIT = 0.5;
var REVIVE_MIN_SHARED = 2;
var contentWords = (s) => {
  const tokens = s.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  return new Set(tokens.filter((w) => w.length > 3));
};
var RESCUE_WINDOW_MS = 2e4;
var RESCUE_MIN_SHARED = 2;
var RESCUE_TERMINATED = /[.!]["'”’)\]]*$/;
var OWN_QUESTION_CUE = /\?|\b(?:what|how|why|when|where|which|who|whose|can you|could you|would you|will you|do you|did you|does|is it|are you|have you|tell me|walk me|describe|explain|compare|give me|should|shall|is there|are there|can we|could we|talk me through|take me through|share|an example|any|or)\b/i;
function ownQuestionCue(finals) {
  return OWN_QUESTION_CUE.test(finals.map((f) => f.text).join(" "));
}
var topicWords = (s) => new Set([...contentWords(s)].filter((w) => !FRAME_WORDS.has(w)));
var TRAILING_CONNECTIVE = /\b(and|or|so|but|because|with|for|to|of|the|a|an|then|also|plus|versus|vs|including|like|such as|as)\s*$/i;
var TERMINATOR = /[.?!]["'”’)\]]*$/;
var words2 = (s) => s.toLowerCase().match(/[a-z0-9']+/g) ?? [];
function readsFinished(text) {
  const t = text.trim();
  const w = words2(t);
  if (w.length < 4) return false;
  if (!TERMINATOR.test(t)) return false;
  const body = t.replace(TERMINATOR, "");
  if (/,$/.test(body) || TRAILING_CONNECTIVE.test(body) && !/\?["'”’)\]]*$/.test(t)) return false;
  const sentences = t.split(/(?<=[.?!])\s+/).filter(Boolean);
  if (sentences.length === 1 && /\.$/.test(t) && w.length <= 6) return false;
  return true;
}
function completeQuestion(text) {
  return readsFinished(text) && /\?["'”’)\]]*$/.test(text.trim()) && !TRAILING_CONNECTIVE.test(text.trim().replace(TERMINATOR, ""));
}
var LATE_REPORT_VOICE_MS = 500;
var LATE_REPORT_UNANSWERED_MS = 3e4;
var LIVE_RESCUE_MIN_WORDS = 3;
var LIVE_RESCUE_MIN_OWN = 0.6;
var LIVE_RESCUE_MAX_ANSWERED = 0.5;
function liveRescueShared(finals, anchor, answered) {
  const quoted = [...topicWords(anchor)];
  if (quoted.length < LIVE_RESCUE_MIN_WORDS) return null;
  const countIn = (text) => {
    const set = topicWords(text);
    return quoted.filter((w) => set.has(w)).length;
  };
  const own = countIn(finals.map((f) => f.text).join(" "));
  if (own / quoted.length < LIVE_RESCUE_MIN_OWN) return null;
  if (answered.some((a) => countIn(a) / quoted.length >= LIVE_RESCUE_MAX_ANSWERED)) return null;
  return own;
}
function rescueShared(finals, text) {
  if (RESCUE_TERMINATED.test(finals[finals.length - 1].text.trim())) return null;
  if (!ownQuestionCue(finals)) return null;
  const mine = topicWords(finals.map((f) => f.text).join(" "));
  let shared = 0;
  for (const w of topicWords(text)) if (mine.has(w)) shared++;
  return shared < RESCUE_MIN_SHARED ? null : shared;
}
function createInterviewerTurn(c = DEFAULT_TURN_CONSTANTS, finished = readsFinished, opts = {}) {
  const revive = opts.revive === true;
  const sealOn = opts.seal === true;
  const rescueOn = opts.rescue === true;
  let turn = null;
  let lastDeclined = null;
  let inherit = null;
  let nextTurnId = 1;
  let lastClosed = null;
  let vadEverSeen = false;
  let voicedMs = 0;
  let voiceOnAt = null;
  let voicedAtDispatch = 0;
  let wordsSinceDispatch = false;
  let unansweredAt = null;
  const noteClosed = (t, at) => {
    if (t.answerDueAt === null && t.finals.some((f) => f.text)) unansweredAt = at;
  };
  const voicedUpTo = (at) => voicedMs + (voiceOnAt === null ? 0 : Math.max(0, at - voiceOnAt));
  let dispatchedText = "";
  let answeredText = "";
  const markDispatch = (at) => {
    voicedAtDispatch = voicedUpTo(at);
    wordsSinceDispatch = false;
  };
  const close = (t, closedAt) => {
    noteClosed(t, closedAt);
    lastClosed = {
      id: t.id,
      closedAt,
      answeredAt: t.dispatched ? t.answeredAt : null,
      sealed: false,
      voiceAfterDispatch: t.voiceOnsAfterDispatch.some((v) => v <= closedAt),
      answerDueAt: t.answerDueAt,
      text: t.dispatched?.text ?? ""
    };
    turn = null;
  };
  const closeDeclined = (t, closedAt) => {
    lastDeclined = t;
    close(t, closedAt);
  };
  const sealClose = (t, now) => {
    const dispatchedAt = t.dispatched.at;
    noteClosed(t, now);
    lastClosed = {
      id: t.id,
      closedAt: t.sealedAt,
      answeredAt: t.answeredAt,
      sealed: true,
      voiceAfterDispatch: t.voiceOnsAfterDispatch.some((v) => v <= now),
      answerDueAt: t.answerDueAt,
      text: t.dispatched.text
    };
    inherit = t.vadSeen && (t.speaking || t.lastSpeechAt > dispatchedAt) ? { speaking: t.speaking, lastSpeechAt: t.lastSpeechAt > dispatchedAt ? t.lastSpeechAt : -Infinity } : null;
    turn = null;
  };
  const applyInherit = (t) => {
    if (inherit) {
      t.vadSeen = true;
      t.openedByVoice ||= inherit.speaking;
      t.speaking = inherit.speaking;
      t.lastSpeechAt = inherit.lastSpeechAt;
    }
    inherit = null;
  };
  const sealed = (t) => sealOn && t !== null && t.sealedAt !== null;
  const open = (at) => {
    if (!turn) {
      turn = {
        id: nextTurnId++,
        startedAt: at,
        finals: [],
        live: [],
        speaking: false,
        vadSeen: false,
        lastSpeechAt: -Infinity,
        lastFinalAt: -Infinity,
        detected: false,
        detectedAt: null,
        classifyAsked: false,
        notAQuestion: false,
        declined: null,
        candidateAt: null,
        dispatched: null,
        pendingAfterDispatch: false,
        answeredAt: null,
        voiceOnsAfterDispatch: [],
        sealedAt: null,
        verdictAt: null,
        stalePositive: null,
        openedByVoice: false,
        answerDueAt: null
      };
    }
    return turn;
  };
  const reviveDeclined = (at, gate, claim) => {
    const parked = turn !== null && turn.declined !== null;
    const src = parked ? turn : lastDeclined;
    if (!src || src.finals.length === 0) return;
    const verdictAt = parked ? src.declined.at : src.verdictAt;
    if (verdictAt === null || at - verdictAt > RESCUE_WINDOW_MS) return;
    const shared = gate(src.finals);
    if (shared === null) return;
    const joined = src.finals.map((f) => f.text).join(" ");
    if (!parked) {
      if (turn && turn.finals.length > 0) return;
      const speaking = turn?.speaking ?? false;
      turn = { ...src, declined: null, notAQuestion: false, candidateAt: null, classifyAsked: true, speaking };
      lastDeclined = null;
    }
    const t = turn;
    t.declined = null;
    t.detected = true;
    t.detectedAt = at;
    return { outcome: "revived", score: overlap(claim, joined), finals: t.finals.length, turn: t.id, shared };
  };
  const effectiveStopAt = (t, now) => now - t.lastSpeechAt < c.wordlessGraceMs ? t.lastSpeechAt : -Infinity;
  const declinedStaleSince = (t, now) => Math.max(t.declined.at, t.lastFinalAt, effectiveStopAt(t, now));
  const reopenIfStale = (at) => {
    if (turn && turn.dispatched) {
      const staleSince = Math.max(turn.dispatched.at, turn.lastFinalAt, effectiveStopAt(turn, at));
      if (at - staleSince >= c.continuationMs) close(turn, staleSince + c.continuationMs);
    } else if (turn && turn.declined) {
      const staleSince = declinedStaleSince(turn, at);
      if (at - staleSince >= c.continuationMs) closeDeclined(turn, staleSince + c.continuationMs);
    }
  };
  const textOf = (t) => {
    if (t.finals.length > 0) return { text: t.finals.map((f) => f.text).join(" "), fromLive: false };
    if (t.live.length > 0) return { text: t.live.join(" "), fromLive: true };
    return { text: "", fromLive: false };
  };
  const silenceMs = (t, now) => now - t.lastSpeechAt;
  const settled = (t, now) => t.finals.length === 0 || now - t.lastFinalAt >= c.settleMs;
  const quiet = (t, now) => !t.speaking && silenceMs(t, now) >= c.gateMs && settled(t, now);
  const failSafeAt = (t) => t.detectedAt === null ? null : Math.max(t.detectedAt, t.lastFinalAt, t.lastSpeechAt) + c.maxHoldMs;
  const holdReason = (t, now) => {
    if (t.speaking) return "speaking";
    if (silenceMs(t, now) < c.gateMs) return "gate";
    if (!settled(t, now)) return "settle";
    return "unfinished";
  };
  return {
    speech(active, at) {
      vadEverSeen = true;
      if (active) voiceOnAt ??= at;
      else if (voiceOnAt !== null) {
        voicedMs += Math.max(0, at - voiceOnAt);
        voiceOnAt = null;
      }
      if (!turn && !active) return;
      const opens = turn === null;
      const t = open(at);
      if (opens) t.openedByVoice = true;
      t.vadSeen = true;
      t.speaking = active;
      if (!active) t.lastSpeechAt = at;
      else if (t.dispatched && at > t.dispatched.at) t.voiceOnsAfterDispatch.push(at);
    },
    final(text, at, prov) {
      reopenIfStale(at);
      if (text.trim()) wordsSinceDispatch = true;
      if (sealed(turn)) sealClose(turn, at);
      const lc = lastClosed;
      if (lc && prov && prov.onsetAt !== void 0 && prov.textSinceAt !== void 0 && prov.onsetAt < lc.closedAt && (lc.answeredAt !== null || lc.sealed) && !lc.voiceAfterDispatch && prov.textSinceAt < lc.closedAt) {
        inherit = null;
        return "absorbed";
      }
      const t = open(at);
      applyInherit(t);
      t.finals.push({ text: text.trim(), at });
      t.lastFinalAt = at;
      if (!t.vadSeen) t.lastSpeechAt = at;
      if (t.dispatched) t.pendingAfterDispatch = true;
      if (t.declined) {
        t.declined = null;
        t.classifyAsked = false;
      }
      return "joined";
    },
    answered(turnId, at) {
      if (turn && turn.id === turnId) {
        turn.answeredAt = at;
        turn.answerDueAt = at;
        answeredText = turn.dispatched?.text ?? answeredText;
      } else if (lastClosed && lastClosed.id === turnId) {
        lastClosed.answeredAt = at;
        lastClosed.answerDueAt = at;
        answeredText = lastClosed.text;
      }
    },
    answerDue(turnId, at) {
      if (turn && turn.id === turnId) turn.answerDueAt = at;
    },
    answerFailed(turnId, at) {
      if (turn && turn.id === turnId) turn.answerDueAt = null;
      else if (lastClosed && lastClosed.id === turnId) lastClosed.answerDueAt = null;
      unansweredAt = at;
    },
    voiceHeard(at) {
      if (turn && turn.dispatched && at > turn.dispatched.at) turn.voiceOnsAfterDispatch.push(at);
    },
    liveClaim(text, at) {
      reopenIfStale(at);
      if (sealed(turn)) {
        if (sameAnchor(text, turn.dispatched.text)) return;
        sealClose(turn, at);
      }
      const t = open(at);
      applyInherit(t);
      t.live.push(text.trim());
      if (!t.vadSeen) t.lastSpeechAt = at;
    },
    detected(source, at, verdict, forTurn, forFinals, forLive, text) {
      if (forTurn !== void 0 && (!turn || turn.id !== forTurn)) return;
      if (verdict === "not-a-question" && forTurn !== void 0 && turn && (forFinals !== void 0 && turn.finals.length > forFinals || forLive !== void 0 && turn.live.length > forLive || turn.detected)) {
        turn.classifyAsked = false;
        return;
      }
      reopenIfStale(at);
      if (forTurn === void 0 && sealed(turn)) {
        if (text !== void 0 && sameAnchor(text, turn.dispatched.text)) return;
        sealClose(turn, at);
      }
      let t = open(at);
      applyInherit(t);
      if (verdict === "not-a-question") t.verdictAt = at;
      if (revive && verdict === "not-a-question") {
        const sp = rescueOn ? t.stalePositive : null;
        t.stalePositive = null;
        if (sp && at - sp.at <= RESCUE_WINDOW_MS) {
          const shared = rescueShared(t.finals, sp.text);
          if (shared !== null) {
            t.detected = true;
            t.detectedAt = at;
            return { outcome: "revived", score: overlap(sp.text, t.finals.map((f) => f.text).join(" ")), finals: t.finals.length, turn: t.id, shared, ageMs: at - sp.at };
          }
        }
        t.declined = { at };
        return { outcome: "declined", finals: t.finals.length, turn: t.id };
      }
      let revived;
      let steppedAside;
      if (t.declined) {
        const joined = t.finals.map((f) => f.text).join(" ");
        const claim = text ?? (source === "live" ? t.live[t.live.length - 1] : void 0);
        const score = claim === void 0 || t.finals.length === 0 ? 0 : overlap(claim, joined);
        const shared = claim === void 0 ? 0 : Math.round(score * contentWords(claim).size);
        if (score >= REVIVE_FIT && shared >= REVIVE_MIN_SHARED) {
          t.declined = null;
          revived = { outcome: "revived", score, finals: t.finals.length, turn: t.id };
        } else {
          const carried = source === "live" && claim !== void 0 && t.live[t.live.length - 1] === claim.trim() ? t.live.pop() : void 0;
          const wasSpeaking = t.speaking;
          const steppedFrom = t.id;
          close(t, at);
          t = open(at);
          if (wasSpeaking) {
            t.speaking = true;
            t.vadSeen = true;
          }
          if (carried !== void 0) {
            t.live.push(carried);
            if (!t.vadSeen) t.lastSpeechAt = at;
          }
          steppedAside = { outcome: "stepped-aside", turn: steppedFrom };
        }
      }
      t.detected = true;
      t.detectedAt = at;
      if (verdict === "not-a-question") t.notAQuestion = true;
      return revived ?? steppedAside;
    },
    candidateSpoke(at) {
      if (!turn) return;
      turn.candidateAt = at;
    },
    rescue(at, text) {
      if (!rescueOn) return;
      reopenIfStale(at);
      if (turn && !turn.declined && !turn.detected && turn.finals.length > 0) {
        turn.stalePositive = { at, text };
        return { outcome: "stored", turn: turn.id, finals: turn.finals.length };
      }
      return reviveDeclined(at, (finals) => rescueShared(finals, text), text);
    },
    rescueLive(at, anchor, said) {
      if (!rescueOn) return;
      reopenIfStale(at);
      if (turn && !turn.declined && turn.live.length > 0) return;
      const answered = [dispatchedText, answeredText];
      return reviveDeclined(at, (finals) => liveRescueShared(finals, said, answered) === null ? null : liveRescueShared(finals, anchor, answered), anchor);
    },
    interim() {
      wordsSinceDispatch = true;
    },
    lateReport(at) {
      reopenIfStale(at);
      if (!vadEverSeen || wordsSinceDispatch) return null;
      if (unansweredAt !== null && at - unansweredAt <= LATE_REPORT_UNANSWERED_MS) return null;
      if (turn && (turn.openedByVoice || turn.finals.some((f) => f.text))) return null;
      const answeredAt = lastClosed?.answerDueAt ?? null;
      if (answeredAt === null) return null;
      const voiceMs = voicedUpTo(at) - voicedAtDispatch;
      return voiceMs < LATE_REPORT_VOICE_MS ? { voiceMs, sinceAnswerMs: at - answeredAt } : null;
    },
    tick(now) {
      if (!turn) return { kind: "idle" };
      const t = turn;
      if (t.candidateAt !== null) {
        close(t, now);
        return { kind: "close", reason: "candidate" };
      }
      if (t.notAQuestion) {
        closeDeclined(t, now);
        return { kind: "close", reason: "not-a-question" };
      }
      if (t.declined) {
        if (!t.speaking && now - declinedStaleSince(t, now) >= c.continuationMs) {
          closeDeclined(t, now);
          return { kind: "close", reason: "not-a-question" };
        }
        return { kind: "hold", reason: t.speaking ? "speaking" : "undetected" };
      }
      if (t.dispatched) {
        if (t.pendingAfterDispatch) {
          if (quiet(t, now) || now >= Math.max(t.lastFinalAt, t.lastSpeechAt) + c.maxHoldMs) {
            const { text: text2, fromLive: fromLive2 } = textOf(t);
            const replaces = t.dispatched.text;
            t.dispatched = { at: now, text: text2 };
            if (!fromLive2) markDispatch(now);
            dispatchedText = text2;
            t.pendingAfterDispatch = false;
            const seals = sealOn && completeQuestion(text2);
            if (seals) t.sealedAt = now;
            return { kind: "supersede", text: text2, live: [...t.live], replaces, finals: t.finals.length, fromLive: fromLive2, ...seals ? { sealed: true } : {} };
          }
          return { kind: "hold", reason: holdReason(t, now) };
        }
        if (!t.speaking && now - Math.max(effectiveStopAt(t, now), t.dispatched.at) >= c.continuationMs) {
          close(t, now);
          return { kind: "close", reason: "continuation-expired" };
        }
        return { kind: "idle" };
      }
      const hasText = t.finals.length > 0 || t.live.length > 0;
      if (!hasText) {
        const fs2 = failSafeAt(t);
        if (fs2 !== null && now >= fs2) {
          close(t, now);
          return { kind: "close", reason: "nothing-heard" };
        }
        return { kind: "hold", reason: t.speaking ? "speaking" : "undetected" };
      }
      if (!t.detected) {
        if (quiet(t, now) && !t.classifyAsked) {
          t.classifyAsked = true;
          const { text: text2 } = textOf(t);
          return { kind: "classify", text: text2, finals: t.finals.length, live: t.live.length, turn: t.id };
        }
        return { kind: "hold", reason: "undetected" };
      }
      const { text, fromLive } = textOf(t);
      const isFinished = finished(text);
      const atGate = t.finals.length > 0 && quiet(t, now) && isFinished;
      const unfinishedHoldElapsed = !t.speaking && silenceMs(t, now) >= c.gateMs + c.unfinishedHoldMs && settled(t, now);
      const fs = failSafeAt(t);
      const failSafe = fs !== null && now >= fs;
      if (atGate || unfinishedHoldElapsed || failSafe) {
        t.dispatched = { at: now, text };
        if (!fromLive) markDispatch(now);
        dispatchedText = text;
        const seals = sealOn && completeQuestion(text);
        if (seals) t.sealedAt = now;
        return { kind: "dispatch", text, live: [...t.live], finished: isFinished, gateMs: c.gateMs, finals: t.finals.length, fromLive, ...seals ? { sealed: true } : {} };
      }
      return { kind: "hold", reason: holdReason(t, now) };
    },
    nextTimerAt(now) {
      if (!turn) return null;
      const t = turn;
      if (t.candidateAt !== null || t.notAQuestion) return now;
      const candidates = [];
      if (!t.speaking && (!t.dispatched || t.pendingAfterDispatch)) {
        candidates.push(t.lastSpeechAt + c.gateMs);
        candidates.push(t.lastSpeechAt + c.gateMs + c.unfinishedHoldMs);
      }
      if (t.finals.length > 0) candidates.push(t.lastFinalAt + c.settleMs);
      if (!t.dispatched) {
        const fs = failSafeAt(t);
        if (fs !== null) candidates.push(fs);
      }
      if (t.declined) {
        candidates.push(t.declined.at + c.continuationMs);
        if (t.finals.length > 0) candidates.push(t.lastFinalAt + c.continuationMs);
        if (t.lastSpeechAt > -Infinity) {
          candidates.push(t.lastSpeechAt + c.continuationMs);
          candidates.push(t.lastSpeechAt + c.wordlessGraceMs);
        }
      }
      if (t.dispatched && t.pendingAfterDispatch) candidates.push(Math.max(t.lastFinalAt, t.lastSpeechAt) + c.maxHoldMs);
      if (t.dispatched && !t.pendingAfterDispatch) {
        candidates.push(t.dispatched.at + c.continuationMs);
        if (t.lastSpeechAt > t.dispatched.at) candidates.push(t.lastSpeechAt + c.wordlessGraceMs);
      }
      const future = candidates.filter((at) => at > now);
      return future.length > 0 ? Math.min(...future) : null;
    },
    reset() {
      turn = null;
      lastClosed = null;
      lastDeclined = null;
      inherit = null;
      vadEverSeen = false;
      voicedMs = 0;
      voiceOnAt = null;
      unansweredAt = null;
      markDispatch(0);
      dispatchedText = "";
      answeredText = "";
    },
    speechEnd() {
      if (!turn || turn.lastSpeechAt === -Infinity) return null;
      return { at: turn.lastSpeechAt, src: turn.vadSeen ? "vad" : "final" };
    },
    snapshot() {
      if (!turn) return { open: false, finals: 0, live: 0, detected: false, dispatched: false, speaking: false, id: null };
      return {
        open: true,
        finals: turn.finals.length,
        live: turn.live.length,
        detected: turn.detected,
        dispatched: turn.dispatched !== null,
        speaking: turn.speaking,
        id: turn.id
      };
    }
  };
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  DEFAULT_TURN_CONSTANTS,
  TURN_REVIVE_ENV,
  completeQuestion,
  createInterviewerTurn,
  describeTurnReviveAtStartup,
  liveRescueShared,
  ownQuestionCue,
  readsFinished,
  turnConstantsFromEnv,
  turnReviveEnabled
});
