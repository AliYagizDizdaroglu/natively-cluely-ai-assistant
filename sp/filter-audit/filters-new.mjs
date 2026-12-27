// ../../../natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-linefilter/electron/llm/streamTaps.ts
var ANSWER_RESTART = "__answer_restart__";

// ../../../natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-linefilter/electron/llm/verbalStreamFilter.ts
async function* filterCodeFences(source) {
  const CARRY_LEN = 3;
  let carry = "";
  let suppressing = false;
  for await (const chunk of source) {
    const combined = carry + chunk;
    let output = "";
    let i = 0;
    while (i < combined.length - CARRY_LEN) {
      if (!suppressing && combined.startsWith("```", i)) {
        suppressing = true;
        i += 3;
        while (i < combined.length && combined[i] !== "\n") i++;
        continue;
      }
      if (suppressing && combined.startsWith("```", i)) {
        suppressing = false;
        i += 3;
        console.warn("[verbalStreamFilter] filterCodeFences: code fence suppressed on verbal path \u2014 check intent classifier");
        continue;
      }
      if (!suppressing && combined[i] !== "`") output += combined[i];
      i++;
    }
    carry = combined.slice(Math.max(0, combined.length - CARRY_LEN));
    if (output) yield output;
  }
  if (carry && !suppressing) {
    const cleaned = carry.replace(/`/g, "");
    if (cleaned) yield cleaned;
  }
}
var SENTINEL = "__MORE__";
function extractSuggestions(text) {
  const i = text.indexOf(SENTINEL);
  if (i === -1) return { answer: text, suggestions: [] };
  if (text.slice(0, i).trim() !== "") {
    return { answer: text.slice(0, i).replace(/\s+$/, ""), suggestions: offersIn(text.slice(i + SENTINEL.length).split("\n")) };
  }
  const lines = text.slice(i + SENTINEL.length).split("\n");
  const suggestions = [];
  let k = 0;
  for (; k < lines.length; k++) {
    const t = lines[k].trim();
    if (t === "") continue;
    const m = t.match(CUE_LINE);
    if (!m) break;
    const s = suggestionOf(m);
    if (s) suggestions.push(s);
  }
  if (k === lines.length) return { answer: "", suggestions };
  const rest = extractSuggestions(lines.slice(k).join("\n"));
  return { answer: rest.answer, suggestions: suggestions.concat(rest.suggestions) };
}
async function* stripSuggestionBlock(source, onSuggestions) {
  let phase = "answer";
  let pending = "";
  let tail = "";
  let spoke = false;
  let named = false;
  const leading = [];
  for await (const chunk of source) {
    if (phase === "tail") {
      tail += chunk;
      continue;
    }
    pending += chunk;
    for (; ; ) {
      if (phase === "answer") {
        const at = pending.indexOf(SENTINEL);
        if (at === -1) {
          const keep = longestSentinelPrefixSuffix(pending);
          const emit = pending.slice(0, pending.length - keep);
          if (emit) {
            if (emit.trim()) spoke = true;
            yield emit;
          }
          pending = pending.slice(pending.length - keep);
          break;
        }
        const before = pending.slice(0, at);
        if (before) {
          if (before.trim()) spoke = true;
          yield before;
        }
        pending = pending.slice(at + SENTINEL.length);
        if (spoke) {
          phase = "tail";
          tail = pending;
          pending = "";
          break;
        }
        phase = "lead";
        if (!named) {
          named = true;
          console.warn("[verbalStreamFilter] stripSuggestionBlock: offers block before the spoken answer (shown after it)");
        }
      }
      let nl;
      let closed = false;
      while ((nl = pending.indexOf("\n")) !== -1) {
        const t = pending.slice(0, nl).trim();
        if (t === "") {
          pending = pending.slice(nl + 1);
          continue;
        }
        const m = t.match(CUE_LINE);
        if (!m) {
          closed = true;
          break;
        }
        const s = suggestionOf(m);
        if (s) leading.push(s);
        pending = pending.slice(nl + 1);
      }
      if (!closed) {
        const head = pending.trim();
        if (head !== "" && !CUE_LINE_PREFIX.test(head)) closed = true;
      }
      if (!closed) break;
      phase = "answer";
    }
  }
  if (phase === "answer" && pending) yield pending;
  if (phase === "lead") {
    const m = pending.trim().match(CUE_LINE);
    if (m) {
      const s = suggestionOf(m);
      if (s) leading.push(s);
    } else if (pending.trim()) yield pending;
  }
  onSuggestions?.(leading.concat(phase === "tail" ? offersIn(tail.split("\n")) : []));
}
function longestSentinelPrefixSuffix(s) {
  const max = Math.min(SENTINEL.length - 1, s.length);
  for (let n = max; n > 0; n--) {
    if (s.endsWith(SENTINEL.slice(0, n))) return n;
  }
  return 0;
}
var CUES_SENTINEL = "__CUES__";
var CUE_LINE = /^(\d+)\s*\|\s*(.+)$/;
var CUE_LINE_PREFIX = /^\d+\s*(\|\s*.*)?$/;
var cuePhrase = (m) => m[2].trim().replace(/^["'`]|["'`]$/g, "");
var suggestionOf = (m) => {
  const label = cuePhrase(m);
  return label ? { n: Number(m[1]), label } : null;
};
var offersIn = (lines) => {
  const offers = [];
  for (const raw of lines) {
    const m = raw.trim().match(CUE_LINE);
    if (!m) continue;
    const s = suggestionOf(m);
    if (s) offers.push(s);
  }
  return offers;
};
var CUE_HEADER = /^__ *[A-Za-z][A-Za-z0-9_ ]*? *__:?$/;
var CUE_HEADER_PREFIX = /^(_|__ *([A-Za-z][A-Za-z0-9_ ]*:?)?)$/;
var isCueHeader = (t) => {
  if (!CUE_HEADER.test(t)) return false;
  const name = t.replace(/[\s:]/g, "").toUpperCase();
  return name !== "__MORE__" && name !== CUES_SENTINEL;
};
function extractCues(text) {
  const lines = text.split("\n");
  let i = 0;
  while (i < lines.length && lines[i].trim() === "") i++;
  if (i === lines.length) return { cues: [], prose: text };
  const first = lines[i].trimStart();
  if (!first.startsWith(CUES_SENTINEL)) return { cues: [], prose: text };
  lines[i] = first.slice(CUES_SENTINEL.length);
  const cues = [];
  for (; i < lines.length; i++) {
    const t = lines[i].trim();
    if (t === "" || t === CUES_SENTINEL) continue;
    const m = t.match(CUE_LINE);
    if (!m) break;
    const phrase = cuePhrase(m);
    if (phrase) cues.push(phrase);
  }
  if (i < lines.length && isCueHeader(lines[i].trim())) i++;
  return { cues, prose: lines.slice(i).join("\n") };
}
async function* stripCueBlock(source, onCues) {
  let phase = "prefix";
  let pending = "";
  const cues = [];
  let reported = false;
  const report = () => {
    if (reported) return;
    reported = true;
    onCues?.(cues.slice());
  };
  for await (const chunk of source) {
    if (phase === "prose") {
      yield chunk;
      continue;
    }
    pending += chunk;
    if (phase === "prefix") {
      const lead = pending.replace(/^\s+/, "");
      if (lead.startsWith(CUES_SENTINEL)) {
        phase = "block";
        pending = lead.slice(CUES_SENTINEL.length);
      } else if (CUES_SENTINEL.startsWith(lead)) {
        continue;
      } else {
        phase = "prose";
        report();
        yield pending;
        pending = "";
        continue;
      }
    }
    let nl;
    while ((nl = pending.indexOf("\n")) !== -1) {
      const t = pending.slice(0, nl).trim();
      if (t === "" || t === CUES_SENTINEL) {
        pending = pending.slice(nl + 1);
        continue;
      }
      const m = t.match(CUE_LINE);
      if (m) {
        const phrase = cuePhrase(m);
        if (phrase) cues.push(phrase);
        pending = pending.slice(nl + 1);
        continue;
      }
      phase = "prose";
      report();
      const rest = isCueHeader(t) ? pending.slice(nl + 1) : pending;
      if (rest) yield rest;
      pending = "";
      break;
    }
    if (phase === "block") {
      const head = pending.trim();
      if (head !== "" && !CUE_LINE_PREFIX.test(head) && !CUES_SENTINEL.startsWith(head) && !CUE_HEADER_PREFIX.test(head)) {
        phase = "prose";
        report();
        yield pending;
        pending = "";
      }
    }
  }
  if (phase === "prefix") {
    report();
    if (pending) yield pending;
    return;
  }
  if (phase === "block") {
    const m = pending.trim().match(CUE_LINE);
    if (m) {
      const phrase = cuePhrase(m);
      if (phrase) cues.push(phrase);
      pending = "";
    } else if (pending.trim() === CUES_SENTINEL) pending = "";
    else if (isCueHeader(pending.trim())) pending = "";
    report();
    if (pending.trim()) yield pending;
  }
}
function cleanNotation(s) {
  return s.replace(/\\(?:text|mathrm|mathit|operatorname)\{([^}]*)\}/g, "$1").replace(/\$(\d[\d,]*(?:\.\d+)?|\\[A-Za-z]+(?:\{[^{}]*\})*)\$/g, "$1").replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, "$1 over $2").replace(/`+/g, "").replace(/\*\*/g, "").replace(/\*(?=\S)|(?<=\S)\*/g, "").replace(/\$(?=[^\d\s])|\$(?=\d+(?:\.\d+)?\s*(?:\^|\/(?:\s|\()|\\%))|(?<=\S)\$/g, "").replace(/\\(?=[A-Za-z(){}[\]%])/g, "");
}
var DANGLING_CUE_WORDS = /* @__PURE__ */ new Set(["and", "or", "but", "with", "like", "of", "for", "to", "the", "an", "via", "by", "from", "as", "vs", "&", "w/"]);
var isDanglingCueWord = (w) => {
  const raw = w.toLowerCase();
  return DANGLING_CUE_WORDS.has(raw) || DANGLING_CUE_WORDS.has(raw.replace(/[^a-z]+$/, ""));
};
function trimCues(raw, maxLines, maxWords) {
  const cut = [];
  const cleaned = [];
  const cues = raw.slice(0, maxLines).map((line) => {
    const clean = cleanNotation(line).trim();
    if (clean !== line) cleaned.push(line);
    const words = clean.match(/\S+/g) ?? [];
    if (words.length <= maxWords) return clean;
    cut.push(line);
    const kept = words.slice(0, maxWords);
    while (kept.length > 0 && isDanglingCueWord(kept[kept.length - 1])) kept.pop();
    return kept.join(" ");
  });
  return { cues, rawLines: raw.length, dropped: raw.slice(maxLines), cut, cleaned };
}
async function* stripSpokenNotation(source) {
  let carry = "";
  let decided = false;
  let passthrough = false;
  let lastOut = "";
  const closingDelimiterFirst = (s) => /^(?:\$|\*(?!\*))/.test(s) && /\S/.test(lastOut) ? s.slice(1) : s;
  for await (const chunk of source) {
    if (!decided) {
      const probe = (carry + chunk).trimStart();
      if (probe === "" || probe === "{") {
        carry += chunk;
        continue;
      }
      decided = true;
      passthrough = probe.startsWith('{"');
      if (passthrough) {
        yield carry + chunk;
        carry = "";
        continue;
      }
    }
    if (passthrough) {
      yield chunk;
      continue;
    }
    let s = carry + chunk;
    carry = "";
    const held = s.match(/(\*\*|[*\\]|\$\\[A-Za-z]*(?:\{[^{}]{0,40}\}?)*\$?|\$(?:(?<!\$(?:\d[\d,]*(?:\.\d+)?|\\[A-Za-z]+(?:\{[^{}]*\})*)\$)|(?=\$))(?:\d[\d,]*)?(?:\.\d*)?\$?\s*[/^\\]?\s*|\\frac\{[^{}]{0,40}\}(?:\{[^{}]{0,40})?|\\[a-z]*(?:\{[^}]{0,40})?)$/);
    if (held) {
      carry = held[0];
      s = s.slice(0, -carry.length);
    }
    if (s) {
      const out = cleanNotation(closingDelimiterFirst(s));
      if (out) {
        lastOut = out.slice(-1);
        yield out;
      }
    }
  }
  if (carry) {
    const out = passthrough ? carry : cleanNotation(closingDelimiterFirst(carry));
    if (out) yield out;
  }
}
var SENTINEL_CHUNK = /^__model_source:[^_]*__$/;
var SENTENCE_END = /[.!?]["'”’)\]]*(?=\s)/;
var TRAILING_TERMINATOR = /[.!?]["'”’)\]]*$/;
var countWords = (s) => (s.match(/\S+/g) ?? []).length;
async function* cutAtWordBudget(source, opts) {
  const { limit, floor } = opts;
  let emitted = 0;
  let inWord = false;
  const track = (s) => {
    let n = 0;
    for (const ch of s) {
      const space = /\s/.test(ch);
      if (!space && !inWord) n++;
      inWord = !space;
    }
    return n;
  };
  const fitToCeiling = (s, room) => {
    let n = 0;
    let wasIn = inWord;
    for (let i = 0; i < s.length; i++) {
      const space = /\s/.test(s[i]);
      if (!space && !wasIn) {
        if (n === room) return s.slice(0, i);
        n++;
      }
      wasIn = !space;
    }
    return s;
  };
  let mode = "stream";
  let carry = "";
  let cut = false;
  const finish = () => {
    opts.onDone?.({ words: emitted, cut, allowance: emitted > limit });
  };
  const ceiling = opts.ceiling ?? 2 * limit;
  let decided = false;
  let payload = false;
  let probe = "";
  for await (let chunk of source) {
    if (SENTINEL_CHUNK.test(chunk)) {
      yield chunk;
      continue;
    }
    if (chunk === ANSWER_RESTART) {
      emitted = 0;
      inWord = false;
      mode = "stream";
      carry = "";
      decided = false;
      payload = false;
      probe = "";
      yield chunk;
      continue;
    }
    if (!decided) {
      const head = (probe += chunk).trimStart();
      if (head === "" || head === "{") continue;
      decided = true;
      payload = head.startsWith('{"');
      chunk = probe;
    }
    if (payload) {
      yield chunk;
      continue;
    }
    let text = carry + chunk;
    carry = "";
    while (text.length > 0) {
      const m = SENTENCE_END.exec(text);
      if (mode === "stream") {
        if (!m) {
          const hold = TRAILING_TERMINATOR.exec(text);
          const keep = hold ? hold.index : text.length;
          if (keep > 0) {
            const piece = text.slice(0, keep);
            const fitted = fitToCeiling(piece, ceiling - emitted);
            emitted += track(fitted);
            if (fitted) yield fitted;
            if (fitted.length < piece.length) {
              cut = true;
              finish();
              return;
            }
          }
          carry = text.slice(keep);
          text = "";
        } else {
          const end = m.index + m[0].length;
          const piece = text.slice(0, end);
          const fitted = fitToCeiling(piece, ceiling - emitted);
          emitted += track(fitted);
          if (fitted) yield fitted;
          if (fitted.length < piece.length) {
            cut = true;
            finish();
            return;
          }
          text = text.slice(end);
          if (emitted >= floor) mode = "buffer";
        }
      } else {
        if (!m) {
          if (emitted + countWords(text) > ceiling) {
            cut = true;
            finish();
            return;
          }
          carry = text;
          text = "";
          break;
        }
        const end = m.index + m[0].length;
        const sentence = text.slice(0, end);
        if (emitted + countWords(sentence) > limit) {
          cut = true;
          finish();
          return;
        }
        emitted += track(sentence);
        yield sentence;
        text = text.slice(end);
      }
    }
  }
  if (!decided && probe) {
    emitted += track(probe);
    yield probe;
  }
  if (carry) {
    if (mode === "stream") {
      const fitted = fitToCeiling(carry, ceiling - emitted);
      emitted += track(fitted);
      if (fitted) yield fitted;
      if (fitted.length < carry.length) cut = true;
    } else if (emitted + countWords(carry) <= limit) {
      emitted += track(carry);
      yield carry;
    } else if (carry.trim()) {
      cut = true;
    }
  }
  finish();
}
var SPOKEN_WORD_GUARD = { limit: 200, floor: 120, ceiling: 200 };

// ../../../natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-linefilter/electron/llm/unknownMarkerFilter.ts
var KNOWN = /* @__PURE__ */ new Set(["MORE", "CUES"]);
var UNKNOWN = /__([A-Z][A-Z0-9_]*)__/g;
var PARTIAL_TAIL = /(?:__[A-Z][A-Z0-9_]*_?|__|_)$/;
function createUnknownMarkerStripper() {
  let buf = "";
  const strip = (s) => s.replace(UNKNOWN, (m, w) => KNOWN.has(w) ? m : "");
  return {
    push(s) {
      buf = strip(buf + s);
      const m = PARTIAL_TAIL.exec(buf);
      if (!m) {
        const out2 = buf;
        buf = "";
        return out2;
      }
      const out = buf.slice(0, m.index);
      buf = buf.slice(m.index);
      return out;
    },
    flush() {
      const out = strip(buf);
      buf = "";
      return out;
    }
  };
}
async function* stripUnknownMarkers(src) {
  const s = createUnknownMarkerStripper();
  for await (const t of src) {
    const out = s.push(t);
    if (out) yield out;
  }
  const tail = s.flush();
  if (tail) yield tail;
}
export {
  SPOKEN_WORD_GUARD,
  cutAtWordBudget,
  extractCues,
  extractSuggestions,
  filterCodeFences,
  stripCueBlock,
  stripSpokenNotation,
  stripSuggestionBlock,
  stripUnknownMarkers,
  trimCues
};
