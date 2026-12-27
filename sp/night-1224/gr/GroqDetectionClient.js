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

// electron/services/GroqDetectionClient.ts
var GroqDetectionClient_exports = {};
__export(GroqDetectionClient_exports, {
  GroqDetectionClient: () => GroqDetectionClient
});
module.exports = __toCommonJS(GroqDetectionClient_exports);

// electron/llm/prompts/questionDetection.ts
var QUESTION_DETECTION_SYSTEM_PROMPT = `You are detecting questions asked by an interviewer to a candidate in a live interview.
Identify the most recent question or prompt that requires the candidate to respond, and return it COMPLETE as asked: when the question depends on the interviewer's sentence just before it \u2014 the question starts with "and" or "so", or "it"/"that"/"this" appears anywhere in it referring back to that sentence, even inside a phrase like "fix it" or "track that down" \u2014 include that earlier sentence too, so the question stands on its own. Quote the interviewer's own words; do not shorten or rephrase.
Return ONLY a JSON object: {"detected": bool, "question": string, "intent": "verbal" | "coding" | "behavioral", "confidence": float, "difficulty": "easy" | "medium" | "hard"}.
intent="coding" if the answer requires writing code, "behavioral" if it asks for a personal experience or story (e.g. "Tell me about a time..."), otherwise "verbal".
difficulty="easy" for a definition or a one-fact recall, "medium" for explaining a mechanism or a trade-off, difficulty="hard" for designing a system, reasoning across several constraints, or a multi-part question.
Only set detected=true if the interviewer just asked something the candidate should answer. Set detected=false for filler, acknowledgements, or interviewer thinking aloud.`;
function buildDetectionUserMessage(opts) {
  return `Recent conversation (last 60s):
${opts.fullConversationContext}

Most recent interviewer turn (last 30s):
${opts.recentInterviewerTranscript}

Detect the most recent question/prompt requiring a response. Return JSON only.`;
}
function validateDetectionResponse(raw) {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw;
  if (typeof r.detected !== "boolean") return null;
  if (typeof r.question !== "string") return null;
  if (typeof r.confidence !== "number" || !Number.isFinite(r.confidence) || r.confidence < 0 || r.confidence > 1) return null;
  const validIntents = ["verbal", "coding", "behavioral"];
  const intent = typeof r.intent === "string" && validIntents.includes(r.intent) ? r.intent : "verbal";
  const hasQuestionText = r.question.trim().length > 0;
  const detected = r.detected && hasQuestionText;
  const validDifficulty = ["easy", "medium", "hard"];
  let difficulty;
  if (r.difficulty !== void 0) {
    if (typeof r.difficulty === "string" && validDifficulty.includes(r.difficulty)) difficulty = r.difficulty;
    else console.warn(`[questionDetection] ignoring difficulty=${JSON.stringify(r.difficulty)} (not easy|medium|hard)`);
  }
  return {
    detected,
    question: detected ? r.question : "",
    intent,
    confidence: r.confidence,
    ...difficulty ? { difficulty } : {}
  };
}

// electron/services/GroqDetectionClient.ts
var DETECTION_JSON_SCHEMA = {
  name: "question_detection",
  strict: true,
  schema: {
    type: "object",
    properties: {
      detected: { type: "boolean" },
      question: { type: "string" },
      intent: { type: "string", enum: ["verbal", "coding", "behavioral"] },
      confidence: { type: "number" },
      difficulty: { type: "string", enum: ["easy", "medium", "hard"] }
    },
    required: ["detected", "question", "intent", "confidence", "difficulty"],
    additionalProperties: false
  }
};
var GroqDetectionClient = class {
  getApiKey;
  timeoutMs;
  endpoint = "https://api.groq.com/openai/v1/chat/completions";
  model = process.env.NATIVELY_QUESTION_DETECTION_MODEL ?? "openai/gpt-oss-20b";
  parseErrorStreak = 0;
  constructor(opts) {
    this.getApiKey = opts.getApiKey;
    this.timeoutMs = opts.timeoutMs ?? 8e3;
  }
  async detect(input) {
    const apiKey = this.getApiKey();
    if (!apiKey) {
      console.warn("[GroqDetectionClient] No API key \u2014 detection skipped");
      return null;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    const t0 = Date.now();
    console.log(`[GroqDetectionClient] detect issued at wall=${t0}`);
    try {
      const response = await fetch(this.endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model: this.model,
          // gpt-oss models: strict json_schema (guaranteed-valid JSON) and
          // reasoning_effort "low" — the classification doesn't need medium
          // reasoning, and reasoning tokens dominate decode latency
          // (measured: 161→84 completion tokens, tail spikes halved).
          // Other models (env-override fallbacks) may reject those params,
          // so they keep plain json_object mode.
          ...this.model.startsWith("openai/gpt-oss") ? {
            response_format: { type: "json_schema", json_schema: DETECTION_JSON_SCHEMA },
            reasoning_effort: "low"
          } : { response_format: { type: "json_object" } },
          stream: false,
          temperature: 0,
          top_p: 0.9,
          messages: [
            { role: "system", content: QUESTION_DETECTION_SYSTEM_PROMPT },
            { role: "user", content: buildDetectionUserMessage(input) }
          ]
        }),
        signal: controller.signal
      });
      const t1 = Date.now();
      if (!response.ok) {
        let errBody = "";
        try {
          errBody = (await response.text()).slice(0, 400);
        } catch {
        }
        console.warn(`[GroqDetectionClient] HTTP ${response.status} after ${t1 - t0}ms model="${this.model}" body=${errBody}`);
        if (response.status === 429) {
          const retryAfter = response.headers.get("retry-after");
          console.warn(
            `[GroqDetectionClient] Rate limited (429${retryAfter ? `, retry-after=${retryAfter}s` : ""}) for model="${this.model}" \u2014 free-tier daily/per-minute quota likely exhausted. Detector will skip until it resets (or set NATIVELY_QUESTION_DETECTION_MODEL to another model).`
          );
        }
        return null;
      }
      let data;
      try {
        data = await response.json();
      } catch (e) {
        this.recordParseFailure("http-body-parse", e?.message);
        return null;
      }
      const t2 = Date.now();
      const tokens = data?.usage?.total_tokens ?? "?";
      console.log(`[GroqDetectionClient] detect ok: gen=${t1 - t0}ms body=${t2 - t1}ms total=${t2 - t0}ms tokens=${tokens}`);
      const content = data?.choices?.[0]?.message?.content;
      if (typeof content !== "string") {
        this.recordParseFailure("missing-content", "choices[0].message.content not a string");
        return null;
      }
      let parsed;
      try {
        parsed = JSON.parse(content);
      } catch (e) {
        this.recordParseFailure("json-parse", `raw=${content.slice(0, 200)}`);
        return null;
      }
      const validated = validateDetectionResponse(parsed);
      if (!validated) {
        this.recordParseFailure("schema-validate", `raw=${content.slice(0, 200)}`);
        return null;
      }
      this.parseErrorStreak = 0;
      return validated;
    } catch (e) {
      if (e?.name === "AbortError") {
        console.warn(`[GroqDetectionClient] Detection timed out after ${this.timeoutMs}ms`);
      } else {
        console.warn(`[GroqDetectionClient] Request failed: ${e?.message ?? String(e)}`);
      }
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
  recordParseFailure(mode, detail) {
    this.parseErrorStreak++;
    if (this.parseErrorStreak >= 5) {
      console.warn(
        `[GroqDetectionClient] 5+ consecutive parse/schema failures (mode=${mode}) \u2014 ${detail}`
      );
    }
  }
};
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  GroqDetectionClient
});
