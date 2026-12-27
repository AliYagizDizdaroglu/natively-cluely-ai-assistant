import { GoogleGenAI } from "@google/genai"
import Groq from "groq-sdk"
import OpenAI from "openai"
import Anthropic from "@anthropic-ai/sdk"
import fs from "fs"
import sharp from "sharp"
import { ModelVersionManager, ModelFamily, TextModelFamily } from './services/ModelVersionManager'
import {
  HARD_SYSTEM_PROMPT, GROQ_SYSTEM_PROMPT, OPENAI_SYSTEM_PROMPT, CLAUDE_SYSTEM_PROMPT,
  UNIVERSAL_SYSTEM_PROMPT, OLLAMA_VISION_SYSTEM_PROMPT, UNIVERSAL_ANSWER_PROMPT, UNIVERSAL_WHAT_TO_ANSWER_PROMPT,
  UNIVERSAL_RECAP_PROMPT, UNIVERSAL_FOLLOWUP_PROMPT, UNIVERSAL_FOLLOW_UP_QUESTIONS_PROMPT, UNIVERSAL_ASSIST_PROMPT,
  CUSTOM_SYSTEM_PROMPT, CUSTOM_ANSWER_PROMPT, CUSTOM_WHAT_TO_ANSWER_PROMPT,
  CUSTOM_RECAP_PROMPT, CUSTOM_FOLLOWUP_PROMPT, CUSTOM_FOLLOW_UP_QUESTIONS_PROMPT, CUSTOM_ASSIST_PROMPT,
  resolveGemmaSystemPrompt,
  resolveStyleSuffix
} from "./llm/prompts"
import { userContextBlock } from "./llm/userContext"
import { keepVerbalPrompt, carriesSpokenBudget, withActiveModePrompt } from "./llm/knowledgePromptBudget"
import { capturePrompt, captureArchivePrompt, noteAnswerImages } from "./llm/promptCapture"
import { geminiThinkingLevelFromEnv, firstTokenTimeoutMs, screenshotFirstTokenTimeoutMs, dropdownThinking, thinkingLevelForModel, type GeminiThinkingLevel } from "./llm/geminiThinking"
import { verbalPrimaryModel } from "./llm/verbalPrimaryModel"
import { verbalHedgeEnabled, verbalHedgeTriggerMs } from "./llm/verbalHedge"
import { answerTimings } from "./services/callTimings"
import { abortRace, throwIfTimeout } from "./llm/AnswerTimeoutError"
import { ANSWER_RESTART } from "./llm/streamTaps"
import { answerStallMs, DEFAULT_ANSWER_STALL_MS } from "./services/turnFeed"
import { haikuShadowEnabled, runHaikuShadow, noteHaikuShadowSkipped, shadowKey } from "./llm/haikuShadow"
import { qwenShadowEnabled, runQwenShadow, noteQwenShadowSkipped } from "./llm/qwenShadow"
import {
  qwenFallbackEnabled, qwenFallbackModel, qwenRunnerOptionsFor, qwenStallMs, qwenStartMs, QWEN_START_MS, qwenTried, stallFire,
  qwenBreakerEntry, qwenBreakerSnapshot, qwenBreakerFailure, qwenBreakerNote31Result, qwenBreakerNoteWin, backupBackend,
} from "./llm/qwenFallback"
import { geminiFailDrillEnter, drilledLeg } from "./services/faultDrill"
import { drillGoogleClient } from "./services/drillOut"
import { ollamaChatStream, QwenDeadlineError, QwenTotalTimeoutError } from "./llm/qwenLocal"
import { llamaChatStream, cueRuleToUser, countLlamaTokens, llamaBusy, LlamaPreemptedError, type LlamaImage } from "./llm/llamaLocal"
import { llamaState, llamaConfig, localLlamaEnabled, llamaSeesImages, qwenScreenshotEnabled, setLlamaFixedContext, LLAMA_SAMPLING, LLAMA_VISION_CTX } from "./llm/llamaServer"
import { deepVariableReplacer, getByPath, injectImageIntoMessages } from './utils/curlUtils';
import curl2Json from "@bany/curl-to-json";
import { CustomProvider, CurlProvider } from './services/CredentialsManager';
import { exec } from 'child_process';
import { promisify } from 'util';
import axios from 'axios';
import { createProviderRateLimiters, RateLimiter } from './services/RateLimiter';
import { ProviderCooldown } from './services/providerCooldown';
const execAsync = promisify(exec);

interface OllamaResponse {
  response: string
  done: boolean
}

// Model constant for Gemini 3 Flash
export const GEMINI_FLASH_MODEL = "gemini-3.1-flash-lite"
const GEMINI_PRO_MODEL = "gemini-3.1-pro-preview"
// Verbal-path fallback: used when the primary model stalls past the first-token
// window or fails outright. Measured 2026-09-01 over 25 streamed calls: warm p50
// ~0.9s, but an unwarmed instance costs 17-27s — the same scale-to-zero cold
// start warmupGeminiFlash() exists to prevent. A fallback is by definition only
// reached when things are already going wrong, so it is warmed at startup too;
// without that it would be slowest exactly when it is needed.
export const GEMINI_FLASH_FALLBACK_MODEL = "gemini-3.5-flash-lite"
// modelOverride sentinel (not a model id): the screenshot answer chain, gemini-3.5-flash-lite (HIGH), then
// gemini-3.1-flash-lite (LOW), then gemma-4-31b-it, each tried only after the one before it failed. See streamScreenshotChain.
export const SCREENSHOT_CHAIN_MODEL = "screenshot-chain"
// The only models NATIVELY_VERBAL_PRIMARY_MODEL may name. Both are already warmed at
// startup and both have a graded band behind them, so a flight can swap the verbal
// primary between them without introducing an unmeasured model — see verbalPrimaryModel.ts.
export const VERBAL_PRIMARY_MODELS: readonly string[] = [GEMINI_FLASH_MODEL, GEMINI_FLASH_FALLBACK_MODEL]
// TTFT budget for the Gemma coding path: the total window in which Gemma may
// produce a first token (across bounded retries) before we abandon it and fall
// back to warm Gemini Flash. TEXT default 6s — with the keep-warm heartbeat a
// healthy Gemma answers well under this, so the window is mostly spent absorbing
// a transient 500 + retry (see streamWithGemmaGuarded). Tunable live (no rebuild)
// via NATIVELY_GEMMA_TTFT_MS.
function envPosNum(raw: string | undefined, fallback: number): number {
  const v = Number(raw)
  return Number.isFinite(v) && v > 0 ? v : fallback
}

// 30s (was 6s): hard interview questions — open-ended system design especially —
// legitimately take Gemma 5-12s+ to first token (measured 2026-07-28: 5.9s, 7.8s,
// 12.1s, 12.3s on scaling/deploy-safety questions). A 6s budget bailed to Flash
// mid-think and threw away the better answer. The user can always cut the wait
// short with the "Answer now with Flash Lite" button, so a long budget costs
// nothing but patience — and only when the model is genuinely still working.
const GEMMA_TTFT_MS_DEFAULT = 30_000
export function getGemmaTtftMs(): number {
  return envPosNum(process.env.NATIVELY_GEMMA_TTFT_MS, GEMMA_TTFT_MS_DEFAULT)
}

// VISION budget: image/screenshot requests get a LARGER window than text.
// MEASURED warm TTFT on gemma-4-31b-it (2026-07-05, real screenshots): 1 img 3.9s,
// 3 img 18.9s, 5 img 4.9s, 8 img 7.9s, 10 img 7.3s. Takeaway: TTFT is dominated by
// SERVER VARIANCE (~4-19s), NOT image count — 10 images is no slower than 3. So the
// budget is mostly flat (covers the ~19s slow case at any count) with only a mild
// per-image bump for payload safety: base 14s + 2s/image → 1 img=16s, 3 img=20s,
// 10 img=34s. (A steep per-image curve would waste budget — a stalled 10-image
// request would pointlessly wait ~66s before Flash.) Explicit
// NATIVELY_GEMMA_VISION_TTFT_MS still wins as a flat override; base/perImage tunable
// via NATIVELY_GEMMA_VISION_TTFT_BASE_MS / _PER_IMAGE_MS.
const GEMMA_VISION_TTFT_BASE_MS_DEFAULT = 14_000
const GEMMA_VISION_TTFT_PER_IMAGE_MS_DEFAULT = 2_000
export function getGemmaVisionTtftMs(imageCount = 1): number {
  const flat = Number(process.env.NATIVELY_GEMMA_VISION_TTFT_MS)
  if (Number.isFinite(flat) && flat > 0) return flat // explicit flat override wins
  const base = envPosNum(process.env.NATIVELY_GEMMA_VISION_TTFT_BASE_MS, GEMMA_VISION_TTFT_BASE_MS_DEFAULT)
  const perImage = envPosNum(process.env.NATIVELY_GEMMA_VISION_TTFT_PER_IMAGE_MS, GEMMA_VISION_TTFT_PER_IMAGE_MS_DEFAULT)
  // Floor at the text budget: a screenshot coding problem is at least as hard as
  // a spoken one, so it must never get LESS patience than text. (Without this
  // floor the 30s text budget would exceed the 16s single-image budget.)
  return Math.max(getGemmaTtftMs(), base + perImage * Math.max(1, imageCount))
}

// Max Gemma attempts within the TTFT budget. Transient 500s ("Internal error")
// come back fast and usually clear on retry, so retrying keeps the answer on
// Gemma instead of falling back to Flash. MULTI-image requests (2+ screenshots)
// are capped lower because every retry re-uploads ALL images — one retry is
// usually enough to clear a transient 500, and 3x N-image uploads is wasteful.
// Override via NATIVELY_GEMMA_MAX_ATTEMPTS (text/single) and
// NATIVELY_GEMMA_VISION_MAX_ATTEMPTS (multi-image cap).
const GEMMA_MAX_ATTEMPTS_DEFAULT = 3
const GEMMA_VISION_MAX_ATTEMPTS_DEFAULT = 2
export function getGemmaMaxAttempts(imageCount = 0): number {
  const cfg = Math.max(1, Math.floor(envPosNum(process.env.NATIVELY_GEMMA_MAX_ATTEMPTS, GEMMA_MAX_ATTEMPTS_DEFAULT)))
  if (imageCount >= 2) {
    const visionCap = Math.max(1, Math.floor(envPosNum(process.env.NATIVELY_GEMMA_VISION_MAX_ATTEMPTS, GEMMA_VISION_MAX_ATTEMPTS_DEFAULT)))
    return Math.min(cfg, visionCap)
  }
  return cfg
}

// Whether a Gemma error is worth retrying. Server/transient errors (5xx,
// INTERNAL, UNAVAILABLE, network) usually clear on retry; client errors (bad
// key, bad request, permission) will fail identically, so bail to Flash at once.
function isRetryableGemmaError(err: any): boolean {
  const msg = (err?.message ?? String(err)).toLowerCase()
  if (/api_key_invalid|invalid_argument|permission_denied|unauthenticated|"code":\s*4\d\d/.test(msg)) return false
  if (/internal|unavailable|overloaded|deadline|resource_exhausted|"code":\s*5\d\d|fetch failed|econnreset|etimedout|socket hang up|network/.test(msg)) return true
  return true // unknown shape — allow a retry; the budget + attempt cap bound the cost
}

// Smallest valid PNG (1x1 transparent) — used to exercise Gemma's VISION prefill
// path in a warmup without a meaningful upload. See warmupGemmaVision().
const WARMUP_TINY_PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
const GROQ_MODEL = "llama-3.3-70b-versatile"
/** No first word this long after a screenshot question: the local Qwen4 starts beside Google (user ruling 2026-12-27). */
export const QWEN_SCREENSHOT_START_MS = 8_000
/** A Qwen4 that is loading or busy is asked again this often, until this long after the question (the app's cap for a first word). */
const QWEN_SCREENSHOT_RECHECK_MS = 500
const QWEN_SCREENSHOT_WAIT_MS = 30_000
/** What the CV can add to a prompt in knowledge mode: at most 12 selected entries, not the document. An allowance, not a measurement. */
const KNOWLEDGE_CONTEXT_CHARS = 5_000
/** Ends a screen answer that a spoken question cut after its grace (LLAMA_PICTURE_GRACE_MS). */
const QWEN_CUT_SHORT_LINE = '\n\n[Cut short: the local model was needed for a spoken question]'
/** A local-server error for a log line. llamaChatStream quotes a line it cannot parse, and that line can hold answer text. */
const llamaWhyLine = (e: unknown): string => {
  const m = (e as Error)?.message ?? String(e);
  return m.startsWith('malformed') ? 'malformed server line' : m.slice(0, 160);
}
const OPENAI_MODEL = "gpt-5.4"
const CLAUDE_MODEL = "claude-sonnet-4-6"
const MAX_OUTPUT_TOKENS = 65536
const CLAUDE_MAX_OUTPUT_TOKENS = 64000

// Simple prompt for image analysis (not interview copilot - kept separate)
const IMAGE_ANALYSIS_PROMPT = `Analyze concisely. Be direct. No markdown formatting. Return plain text only.`

export class LLMHelper {
  private client: GoogleGenAI | null = null
  private groqClient: Groq | null = null
  private openaiClient: OpenAI | null = null
  private claudeClient: Anthropic | null = null
  private clientV1Beta: GoogleGenAI | null = null
  private apiKey: string | null = null
  private groqApiKey: string | null = null
  private openaiApiKey: string | null = null
  private claudeApiKey: string | null = null
  private useOllama: boolean = false
  private ollamaModel: string = "gemma4:e4b"
  private ollamaUrl: string = "http://localhost:11434"
  private ollamaStartedByApp: boolean = false;
  private geminiModel: string = GEMINI_FLASH_MODEL
  private customProvider: CustomProvider | null = null;
  private activeCurlProvider: CurlProvider | null = null;
  private groqFastTextMode: boolean = false;
  private knowledgeOrchestrator: any = null;
  private customNotes: string = '';
  private aiResponseLanguage: string = 'auto';
  private sttLanguage: string = 'english-us';
  private nativelyKey: string | null = null;

  // Rate limiters per provider to prevent 429 errors on free tiers
  private rateLimiters: ReturnType<typeof createProviderRateLimiters>;

  // Self-improving model version manager for vision analysis
  private modelVersionManager: ModelVersionManager;

  // Skips a provider for 10 min after a rate-limit failure in structured generation
  private structuredCooldown = new ProviderCooldown();

  constructor(apiKey?: string, useOllama: boolean = false, ollamaModel?: string, ollamaUrl?: string, groqApiKey?: string, openaiApiKey?: string, claudeApiKey?: string) {
    setLlamaFixedContext(() => this.spokenFixedContextChars());
    this.useOllama = useOllama

    // Initialize rate limiters
    this.rateLimiters = createProviderRateLimiters();

    // Initialize model version manager
    this.modelVersionManager = new ModelVersionManager();

    // Initialize Groq client if API key provided
    if (groqApiKey) {
      this.groqApiKey = groqApiKey
      this.groqClient = new Groq({ apiKey: groqApiKey })
      console.log(`[LLMHelper] Groq client initialized with model: ${GROQ_MODEL}`)
    }

    // Initialize OpenAI client if API key provided
    if (openaiApiKey) {
      this.openaiApiKey = openaiApiKey
      this.openaiClient = new OpenAI({ apiKey: openaiApiKey })
      console.log(`[LLMHelper] OpenAI client initialized with model: ${OPENAI_MODEL}`)
    }

    // Initialize Claude client if API key provided
    if (claudeApiKey) {
      this.claudeApiKey = claudeApiKey
      this.claudeClient = new Anthropic({ apiKey: claudeApiKey })
      console.log(`[LLMHelper] Claude client initialized with model: ${CLAUDE_MODEL}`)
    }

    if (useOllama) {
      this.ollamaUrl = ollamaUrl || "http://localhost:11434"
      this.ollamaModel = ollamaModel || "gemma:latest" // Default fallback
      // console.log(`[LLMHelper] Using Ollama with model: ${this.ollamaModel}`)

      // Auto-detect and use first available model if specified model doesn't exist
      this.initializeOllamaModel()
    } else if (apiKey) {
      this.apiKey = apiKey
      // Initialize with v1alpha API version for Gemini 3 support
      this.client = drillGoogleClient(new GoogleGenAI({
        apiKey: apiKey,
        httpOptions: { apiVersion: "v1alpha" }
      }))
      this.clientV1Beta = drillGoogleClient(new GoogleGenAI({
        apiKey: apiKey,
        httpOptions: { apiVersion: "v1beta" }
      }))
      // console.log(`[LLMHelper] Using Google Gemini 3 with model: ${this.geminiModel} (v1alpha API)`)
      if (this.currentModelId?.startsWith('gemma-')) {
        this.warmUpSafetyNet();
        this.warmupGemma().catch(() => {});
      }
    } else {
      console.warn("[LLMHelper] No API key provided. Client will be uninitialized until key is set.")
    }
  }

  public setApiKey(apiKey: string) {
    this.apiKey = apiKey;
    this.client = drillGoogleClient(new GoogleGenAI({
      apiKey: apiKey,
      httpOptions: { apiVersion: "v1alpha" }
    }))
    this.clientV1Beta = drillGoogleClient(new GoogleGenAI({
      apiKey: apiKey,
      httpOptions: { apiVersion: "v1beta" }
    }))
    console.log("[LLMHelper] Gemini API Key updated.");
    if (this.currentModelId?.startsWith('gemma-')) {
      this.warmUpSafetyNet();
      this.warmupGemma().catch(() => {});
    }
  }

  public setGroqApiKey(apiKey: string) {
    this.groqClient = new Groq({ apiKey });
    console.log("[LLMHelper] Groq API Key updated.");
  }

  public setOpenaiApiKey(apiKey: string) {
    this.openaiApiKey = apiKey;
    this.openaiClient = new OpenAI({ apiKey });
    console.log("[LLMHelper] OpenAI API Key updated.");
  }

  public setClaudeApiKey(apiKey: string) {
    this.claudeApiKey = apiKey;
    this.claudeClient = new Anthropic({ apiKey });
    console.log("[LLMHelper] Claude API Key updated.");
  }

  public setNativelyKey(key: string | null): void {
    this.nativelyKey = key || null;
    console.log(`[LLMHelper] Natively key ${key ? 'set' : 'cleared'}`);
  }

  private hasNatively(): boolean {
    return !!this.nativelyKey;
  }

  /**
   * Initialize the self-improving model version manager.
   * Should be called after all API keys are configured.
   * Triggers initial model discovery and starts background scheduler.
   */
  public async initModelVersionManager(): Promise<void> {
    this.modelVersionManager.setApiKeys({
      openai: this.openaiApiKey,
      gemini: this.apiKey,
      claude: this.claudeApiKey,
      groq: this.groqApiKey,
    });
    await this.modelVersionManager.initialize();
    console.log(this.modelVersionManager.getSummary());
  }

  /**
   * Scrub all API keys from memory to minimize exposure window.
   * Called on app quit.
   */
  public scrubKeys(): void {
    this.apiKey = null;
    this.groqApiKey = null;
    this.openaiApiKey = null;
    this.claudeApiKey = null;
    this.nativelyKey = null;
    this.client = null;
    this.groqClient = null;
    this.openaiClient = null;
    this.claudeClient = null;
    // Destroy rate limiters
    if (this.rateLimiters) {
      Object.values(this.rateLimiters).forEach(rl => rl.destroy());
    }
    // Stop model version manager background scheduler
    this.modelVersionManager.stopScheduler();
    console.log('[LLMHelper] Keys scrubbed from memory');
  }

  public setGroqFastTextMode(enabled: boolean) {
    this.groqFastTextMode = enabled;
    console.log(`[LLMHelper] Groq Fast Text Mode: ${enabled}`);
  }

  public getGroqFastTextMode(): boolean {
    return this.groqFastTextMode;
  }

  public getAiResponseLanguage(): string {
    return this.aiResponseLanguage;
  }

  // --- Model Type Checkers ---
  private isOpenAiModel(modelId: string): boolean {
    return modelId.startsWith("gpt-") || modelId.startsWith("o1-") || modelId.startsWith("o3-") || modelId.includes("openai");
  }

  private isClaudeModel(modelId: string): boolean {
    return modelId.startsWith("claude-");
  }

  /**
   * Per-model max output token ceiling. Anthropic rejects max_tokens above the model's
   * limit with a 400 invalid_request_error. claude-3.5/3.7 cap at 8K, opus-4 at 32K,
   * sonnet-4/haiku-4.5/mythos at 64K. Unknown models fall back to a safe 8192.
   */
  private getClaudeMaxOutput(modelId: string): number {
    const id = modelId.toLowerCase();
    if (id.startsWith("claude-3-5-") || id.startsWith("claude-3-7-") || id.startsWith("claude-3-haiku")) return 8192;
    if (id.startsWith("claude-opus-4-")) return 32000;
    if (id.startsWith("claude-sonnet-4-") || id.startsWith("claude-haiku-4-5") || id.startsWith("claude-mythos")) return 64000;
    return 8192;
  }

  private isGroqModel(modelId: string): boolean {
    // gemma-4+ is served by the Gemini API, not Groq
    if (/^gemma-[4-9]/.test(modelId)) return false;
    return modelId.startsWith("llama-") || modelId.startsWith("mixtral-") || modelId.startsWith("gemma-") || modelId.startsWith("meta-llama/") || modelId.startsWith("qwen/") || modelId.startsWith("qwen-");
  }

  private isGeminiModel(modelId: string): boolean {
    return modelId.startsWith("gemini-") || modelId.startsWith("gemma-") || modelId.startsWith("models/");
  }
  /** Public accessor for the currently-selected model id (drives authoritative routing). */
  public getCurrentModelId(): string {
    return this.currentModelId;
  }
  /** Public form of isGeminiModel for the IPC routing layer. */
  public isGeminiFamilyModel(modelId: string): boolean {
    return this.isGeminiModel(modelId);
  }
  // ---------------------------

  private currentModelId: string = GEMINI_FLASH_MODEL;

  public setModel(modelId: string, customProviders: (CustomProvider | CurlProvider)[] = []) {
    // Map UI short codes to internal Model IDs
    let targetModelId = modelId;
    if (modelId === 'gemini') targetModelId = GEMINI_FLASH_MODEL;
    if (modelId === 'gemini-pro') targetModelId = GEMINI_PRO_MODEL;
    if (modelId === 'claude') targetModelId = CLAUDE_MODEL;
    if (modelId === 'llama') targetModelId = GROQ_MODEL;

    if (targetModelId.startsWith('ollama-')) {
      const newModel = targetModelId.replace('ollama-', '');
      if (this.useOllama && this.ollamaModel && this.ollamaModel !== newModel) {
        this.unloadOllamaModel(this.ollamaModel);
      }
      this.useOllama = true;
      this.ollamaModel = newModel;
      this.customProvider = null;
      this.activeCurlProvider = null;
      console.log(`[LLMHelper] Switched to Ollama: ${this.ollamaModel}`);
      return;
    }

    const custom = customProviders.find(p => p.id === targetModelId);
    if (custom) {
      if (this.useOllama && this.ollamaModel) this.unloadOllamaModel(this.ollamaModel);
      this.useOllama = false;
      this.customProvider = custom;
      this.activeCurlProvider = null;
      console.log(`[LLMHelper] Switched to Custom Provider: ${custom.name}`);
      return;
    }

    // Standard Cloud Models
    if (this.useOllama && this.ollamaModel) this.unloadOllamaModel(this.ollamaModel);
    this.useOllama = false;
    this.customProvider = null;
    this.currentModelId = targetModelId;

    // Update specific model props if needed
    if (targetModelId === GEMINI_PRO_MODEL) this.geminiModel = GEMINI_PRO_MODEL;
    if (targetModelId === GEMINI_FLASH_MODEL) this.geminiModel = GEMINI_FLASH_MODEL;

    console.log(`[LLMHelper] Switched to Cloud Model: ${targetModelId}`);
    if (targetModelId.startsWith('gemma-')) {
      this.warmUpSafetyNet();
      this.warmupGemma().catch(() => {});
    }
  }

  private unloadOllamaModel(modelName: string): void {
    fetch(`${this.ollamaUrl}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: modelName, keep_alive: 0 }),
    }).catch(() => {}); // fire-and-forget; ignore errors
    console.log(`[LLMHelper] Unloaded Ollama model from GPU: ${modelName}`);
  }

  public async warmUpOllamaModel(modelName: string): Promise<void> {
    // Kick off the load — fire-and-forget, Ollama's HTTP response arrives late
    fetch(`${this.ollamaUrl}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // The fallback model's runner options must match the Qwen legs' or Ollama reloads it (qwenRunnerOptionsFor); others: {} = unchanged.
      body: JSON.stringify({ model: modelName, keep_alive: 300, ...(Object.keys(qwenRunnerOptionsFor(modelName)).length ? { options: qwenRunnerOptionsFor(modelName) } : {}) }),
    }).catch(() => {});

    // Poll /api/ps until the model appears — this matches what `ollama ps` shows
    const deadline = Date.now() + 120_000;
    while (Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 600));
      try {
        const resp = await fetch(`${this.ollamaUrl}/api/ps`);
        if (resp.ok) {
          const data = await resp.json();
          const loaded = (data.models ?? []).some(
            (m: any) => m.name === modelName || m.model === modelName || (m.name ?? '').startsWith(modelName)
          );
          if (loaded) {
            console.log(`[LLMHelper] ✅ Ollama model GPU-resident: ${modelName}`);
            return;
          }
        }
      } catch {}
    }
    throw new Error(`Ollama model ${modelName} did not load within 120s`);
  }

  public switchToCurl(provider: CurlProvider) {
    this.useOllama = false;
    this.customProvider = null;
    this.activeCurlProvider = provider;
    console.log(`[LLMHelper] Switched to cURL provider: ${provider.name}`);
  }

  private cleanJsonResponse(text: string): string {
    // Remove markdown code block syntax if present
    text = text.replace(/^```(?:json)?\n/, '').replace(/\n```$/, '');
    // Remove any leading/trailing whitespace
    text = text.trim();
    return text;
  }

  private async callOllama(prompt: string, imagePath?: string): Promise<string> {
    try {
      // Build optional images array — Ollama multimodal API accepts raw base64 strings (no data-URL prefix)
      let images: string[] | undefined;
      if (imagePath) {
        try {
          const imageData = await fs.promises.readFile(imagePath);
          images = [imageData.toString("base64")];
        } catch (e) {
          console.warn("[LLMHelper] callOllama: failed to read image, sending text only:", e);
        }
      }

      const response = await fetch(`${this.ollamaUrl}/api/generate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: this.ollamaModel,
          prompt: prompt,
          stream: false,
          ...(images ? { images } : {}),
          options: {
            temperature: 0.7,
            top_p: 0.9,
            ...qwenRunnerOptionsFor(this.ollamaModel),
          }
        }),
      })

      if (!response.ok) {
        throw new Error(`Ollama API error: ${response.status} ${response.statusText}`)
      }

      const data: OllamaResponse = await response.json()
      return data.response
    } catch (error: any) {
      // console.error("[LLMHelper] Error calling Ollama:", error)
      throw new Error(`Failed to connect to Ollama: ${error.message}. Make sure Ollama is running on ${this.ollamaUrl}`)
    }
  }

  private async checkOllamaAvailable(): Promise<boolean> {
    try {
      const response = await fetch(`${this.ollamaUrl}/api/tags`)
      return response.ok
    } catch {
      return false
    }
  }

  private safetyNetWarmupPromise: Promise<void> | null = null;

  /**
   * Public entry point so non-Gemma callers (e.g. QuestionDetector) can
   * trigger the same idempotent llama3.1:8b warmup. Returns the in-flight
   * promise so the caller can await it before its first detection if desired.
   */
  public warmUpSafetyNetPublic(): Promise<void> {
    this.warmUpSafetyNet();
    return this.safetyNetWarmupPromise ?? Promise.resolve();
  }

  private warmUpSafetyNet(): void {
    // Idempotent: collapse repeated calls (constructor, setApiKey, every Gemma
    // switch) into a single in-flight warmup. Previously each call enqueued
    // another /api/generate to llama3.1:8b — and because Ollama serializes
    // per-model requests, the QuestionDetector's detect() calls would queue
    // behind those redundant warmups and time out before getting a slot.
    if (this.safetyNetWarmupPromise) return;
    this.safetyNetWarmupPromise = (async () => {
      try {
        const available = await this.checkOllamaAvailable();
        if (!available) return;
        const models = await this.getOllamaModels();
        if (!models.includes('llama3.1:8b')) {
          console.warn('[LLMHelper] llama3.1:8b not found in Ollama — safety net unavailable');
          return;
        }
        // Mirror the real QuestionDetector workload: same endpoint (/api/chat),
        // same constrained-output mode (format: 'json'), and a system message
        // similar in size to the real detection prompt. Loading the weights is
        // not enough — JSON-mode compiles a grammar and prefill on a 500-token
        // prompt with a cold KV cache takes seconds. Without this, the first
        // real detect() paid both costs and timed out at 10s while the second
        // (warm) call returned in 2.5s.
        const warmupSystem = 'You are a JSON-only classifier. Reply with a JSON object containing a single key "ok" set to true.';
        const t0 = Date.now();
        await fetch(`${this.ollamaUrl}/api/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: 'llama3.1:8b',
            format: 'json',
            stream: false,
            options: { temperature: 0.1, top_p: 0.9 },
            // keep_alive: '10m' pins the model in VRAM and matches what
            // OllamaDetectionClient sends, so the two don't fight over Ollama's
            // unload timer.
            keep_alive: '10m',
            messages: [
              { role: 'system', content: warmupSystem },
              { role: 'user', content: 'warmup ping' },
            ],
          }),
        });
        console.log(`[LLMHelper] ✅ Safety net (llama3.1:8b) warmed up in ${Date.now() - t0}ms`);
      } catch (e: any) {
        console.warn('[LLMHelper] Safety net warm-up skipped:', e.message);
        // On failure, allow a future call to retry.
        this.safetyNetWarmupPromise = null;
      }
    })();
  }

  /** Auto-select: the first listed model, except that with the Qwen fallback on its model wins when listed (a "Hello" to any other model evicts the pinned Qwen from VRAM). */
  private preferredOllamaModel(available: string[]): string {
    const qwen = qwenFallbackModel();
    return qwenFallbackEnabled() && available.includes(qwen) ? qwen : available[0];
  }

  private async initializeOllamaModel(): Promise<void> {
    try {
      const availableModels = await this.getOllamaModels()
      if (availableModels.length === 0) {
        // console.warn("[LLMHelper] No Ollama models found")
        return
      }

      // Check if current model exists, if not use the first available
      if (!availableModels.includes(this.ollamaModel)) {
        this.ollamaModel = this.preferredOllamaModel(availableModels)
        // console.log(`[LLMHelper] Auto-selected first available model: ${this.ollamaModel}`)
      }

      // With llama-server as the local backup, no Hello: it would load this model (Qwen3.8: 13.5 GB) beside Qwen4 at every app start.
      if (localLlamaEnabled()) return

      // Test the selected model works
      await this.callOllama("Hello")
      // console.log(`[LLMHelper] Successfully initialized with model: ${this.ollamaModel}`)
    } catch (error: any) {
      // console.error(`[LLMHelper] Failed to initialize Ollama model: ${error.message}`)
      // Try to use first available model as fallback
      try {
        const models = await this.getOllamaModels()
        if (models.length > 0) {
          this.ollamaModel = this.preferredOllamaModel(models)
          // console.log(`[LLMHelper] Fallback to: ${this.ollamaModel}`)
        }
      } catch (fallbackError: any) {
        // console.error(`[LLMHelper] Fallback also failed: ${fallbackError.message}`)
      }
    }
  }

  /**
   * Generate content using Gemini 3 Flash (text reasoning)
   * Used by IntelligenceManager for mode-specific prompts
   * NOTE: Migrated from Pro to Flash for consistency
   */
  public async generateWithPro(contents: any[]): Promise<string> {
    if (!this.client) throw new Error("Gemini client not initialized")

    await this.rateLimiters.gemini.acquire();
    // console.log(`[LLMHelper] Calling ${GEMINI_FLASH_MODEL}...`)
    const response = await this.client.models.generateContent({
      model: GEMINI_PRO_MODEL,
      contents: contents,
      config: {
        maxOutputTokens: MAX_OUTPUT_TOKENS,
        temperature: 0.3,      // Lower = faster, more focused
      }
    })
    return response.text || ""
  }

  /**
   * Generate content using Gemini 3 Flash (audio + fast multimodal)
   * CRITICAL: Audio input MUST use this model, not Pro
   */
  public async generateWithFlash(contents: any[]): Promise<string> {
    if (!this.client) throw new Error("Gemini client not initialized")

    await this.rateLimiters.gemini.acquire();
    // console.log(`[LLMHelper] Calling ${GEMINI_FLASH_MODEL}...`)
    const response = await this.client.models.generateContent({
      model: GEMINI_FLASH_MODEL,
      contents: contents,
      config: {
        maxOutputTokens: MAX_OUTPUT_TOKENS,
        temperature: 0.3,      // Lower = faster, more focused
      }
    })
    return response.text || ""
  }

  /**
   * Post-process the response
   * NOTE: Truncation/clamping removed - response length is handled in prompts
   */
  private processResponse(text: string): string {
    // Basic cleaning
    let clean = this.cleanJsonResponse(text);

    // Truncation/clamping removed - prompts already handle response length
    // clean = clampResponse(clean, 3, 60);

    // Filter out fallback phrases
    const fallbackPhrases = [
      "I'm not sure",
      "It depends",
      "I can't answer",
      "I don't know"
    ];

    if (fallbackPhrases.some(phrase => clean.toLowerCase().includes(phrase.toLowerCase()))) {
      throw new Error("Filtered fallback response");
    }

    return clean;
  }

  /**
   * Retry logic with exponential backoff
   * Specifically handles 503 Service Unavailable
   */
  private async withRetry<T>(fn: () => Promise<T>, retries = 3): Promise<T> {
    let delay = 400;
    for (let i = 0; i < retries; i++) {
      try {
        return await fn();
      } catch (e: any) {
        const msg = e.message || '';
        const status = e.status ?? e.statusCode ?? 0;
        // Retryable: 503 overloaded (Gemini), 529 overloaded (Claude), 429 rate-limit (OpenAI/Claude), 500 transient
        const isRetryable = msg.includes("503") || msg.includes("overloaded")
          || status === 529 || status === 429 || status === 500
          || msg.includes("rate_limit") || msg.includes("rate limit");
        if (!isRetryable) throw e;

        console.warn(`[LLMHelper] Transient error (${status || msg.slice(0, 40)}). Retrying in ${delay}ms...`);
        await new Promise(r => setTimeout(r, delay));
        delay *= 2;
      }
    }
    throw new Error("Model busy, try again");
  }

  /**
   * Generate content using the currently selected model
   */
  private async generateContent(contents: any[], modelIdOverride?: string): Promise<string> {
    if (!this.client) throw new Error("Gemini client not initialized")

    const targetModel = modelIdOverride || this.geminiModel;
    console.log(`[LLMHelper] Calling ${targetModel}...`)

    return this.withRetry(async () => {
      // @ts-ignore
      const response = await this.client!.models.generateContent({
        model: targetModel,
        contents: contents,
        config: {
          maxOutputTokens: MAX_OUTPUT_TOKENS,
          temperature: 0.4,
        }
      });

      // Debug: log full response structure
      // console.log(`[LLMHelper] Full response:`, JSON.stringify(response, null, 2).substring(0, 500))

      const candidate = response.candidates?.[0];
      if (!candidate) {
        console.error("[LLMHelper] No candidates returned!");
        console.error("[LLMHelper] Full response:", JSON.stringify(response, null, 2).substring(0, 1000));
        return "";
      }

      if (candidate.finishReason && candidate.finishReason !== "STOP") {
        console.warn(`[LLMHelper] Generation stopped with reason: ${candidate.finishReason}`);
        console.warn(`[LLMHelper] Safety ratings:`, JSON.stringify(candidate.safetyRatings));
      }

      // Try multiple ways to access text - handle different response structures
      let text = "";

      // Method 1: Direct response.text
      if (response.text) {
        text = response.text;
      }
      // Method 2: candidate.content.parts array (check all parts)
      else if (candidate.content?.parts) {
        const parts = Array.isArray(candidate.content.parts) ? candidate.content.parts : [candidate.content.parts];
        for (const part of parts) {
          if (part?.text) {
            text += part.text;
          }
        }
      }
      // Method 3: candidate.content directly (if it's a string)
      else if (typeof candidate.content === 'string') {
        text = candidate.content;
      }

      if (!text || text.trim().length === 0) {
        console.error("[LLMHelper] Candidate found but text is empty.");
        console.error("[LLMHelper] Response structure:", JSON.stringify({
          hasResponseText: !!response.text,
          candidateFinishReason: candidate.finishReason,
          candidateContent: candidate.content,
          candidateParts: candidate.content?.parts,
        }, null, 2));

        if (candidate.finishReason === "MAX_TOKENS") {
          return "Response was truncated due to length limit. Please try a shorter question or break it into parts.";
        }

        return "";
      }

      console.log(`[LLMHelper] Extracted text length: ${text.length}`);
      return text;
    });
  }

  public async extractProblemFromImages(imagePaths: string[]) {
    try {
      const prompt = `You are a wingman. Please analyze these images and extract the following information in JSON format:\n{
  "problem_statement": "A clear statement of the problem or situation depicted in the images.",
  "context": "Relevant background or context from the images.",
  "suggested_responses": ["First possible answer or action", "Second possible answer or action", "..."],
  "reasoning": "Explanation of why these suggestions are appropriate."
}\nImportant: Return ONLY the JSON object, without any markdown formatting or code blocks.`

      const text = await this.generateWithVisionFallback(IMAGE_ANALYSIS_PROMPT, prompt, imagePaths)
      return JSON.parse(this.cleanJsonResponse(text))
    } catch (error) {
      // console.error("Error extracting problem from images:", error)
      throw error
    }
  }

  public async generateSolution(problemInfo: any) {
    const prompt = `Given this problem or situation:\n${JSON.stringify(problemInfo, null, 2)}\n\nPlease provide your response in the following JSON format:\n{
  "solution": {
    "code": "The code or main answer here.",
    "problem_statement": "Restate the problem or situation.",
    "context": "Relevant background/context.",
    "suggested_responses": ["First possible answer or action", "Second possible answer or action", "..."],
    "reasoning": "Explanation of why these suggestions are appropriate."
  }
}\nImportant: Return ONLY the JSON object, without any markdown formatting or code blocks.`

    try {
      const text = await this.generateWithVisionFallback(IMAGE_ANALYSIS_PROMPT, prompt)
      const parsed = JSON.parse(this.cleanJsonResponse(text))
      return parsed
    } catch (error) {
      throw error;
    }
  }

  /**
   * Generate a structured 4-phase "Rolling Interview Script" from screenshot(s).
   * Returns a typed Solution with: problem_identifier_script, brainstorm_script,
   * code, dry_run_script, time_complexity, space_complexity.
   */
  public async generateRollingScript(imagePaths: string[]): Promise<{
    problem_identifier_script: string;
    brainstorm_script: string;
    code: string;
    dry_run_script: string;
    time_complexity: string;
    space_complexity: string;
  }> {
    const systemPrompt = `You are an elite FAANG Senior Software Engineer taking a live technical interview.
The user has provided a screenshot of a coding problem. You must generate a highly structured "Rolling Interview Script" that the candidate can read out loud to pass the interview perfectly.

Output EXACTLY this JSON structure, and nothing else (no markdown fences around the whole response):
{
  "problem_identifier_script": "1-2 conversational sentences confirming you understand the problem and its edge cases. Start with 'So just to make sure I understand...'",
  "brainstorm_script": "3-4 conversational sentences. First, mention a naive/brute-force approach and its complexity. Then, pivot to the optimal approach, mentioning the key data structure or algorithm. End by asking the interviewer if you can proceed with the optimal approach. Keep it natural.",
  "code": "The full, production-ready, heavily-commented optimal code solution in the language shown or Python if unclear. Include all necessary imports.",
  "dry_run_script": "2-3 conversational sentences doing a quick dry-run of the code with a simple example input. E.g., 'Let\\'s trace this. If our array is [1,2], the loop starts...'",
  "time_complexity": "O(...) — brief 5-word explanation",
  "space_complexity": "O(...) — brief 5-word explanation"
}

CRITICAL RULES:
- The scripts MUST sound like a human speaking out loud in an interview. Use "I", "we", "my first thought is".
- The JSON must be perfectly valid. Escape any internal quotes with backslash.
- Do NOT wrap the JSON in markdown fences.`;

    const userPrompt = `Please analyze the coding problem shown in the screenshot(s) and generate the Rolling Interview Script JSON.`;

    try {
      const raw = await this.generateWithVisionFallback(systemPrompt, userPrompt, imagePaths);
      const cleaned = this.cleanJsonResponse(raw);

      // Primary: direct parse
      try {
        return JSON.parse(cleaned);
      } catch (_) {
        // Fallback: extract JSON block via regex
        const match = cleaned.match(/\{[\s\S]*\}/);
        if (match) return JSON.parse(match[0]);
        throw new Error('Could not extract valid JSON from LLM response');
      }
    } catch (error) {
      throw error;
    }
  }

  public async debugSolutionWithImages(problemInfo: any, currentCode: string, debugImagePaths: string[]) {
    try {
      const prompt = `You are a wingman. Given:\n1. The original problem or situation: ${JSON.stringify(problemInfo, null, 2)}\n2. The current response or approach: ${currentCode}\n3. The debug information in the provided images\n\nPlease analyze the debug information and provide feedback in this JSON format:\n{
  "solution": {
    "code": "The code or main answer here.",
    "problem_statement": "Restate the problem or situation.",
    "context": "Relevant background/context.",
    "suggested_responses": ["First possible answer or action", "Second possible answer or action", "..."],
    "reasoning": "Explanation of why these suggestions are appropriate."
  }
}\nImportant: Return ONLY the JSON object, without any markdown formatting or code blocks.`

      const text = await this.generateWithVisionFallback(IMAGE_ANALYSIS_PROMPT, prompt, debugImagePaths)
      const parsed = JSON.parse(this.cleanJsonResponse(text))
      return parsed
    } catch (error) {
      throw error
    }
  }





  /**
   * NEW: Helper to process image: resize to max 1536px and compress to JPEG 80%
   * drastically reduces token usage and upload time.
   */
  private async processImage(path: string): Promise<{ mimeType: string, data: string }> {
    try {
      const imageBuffer = await fs.promises.readFile(path);

      // Resize and compress
      const processedBuffer = await sharp(imageBuffer)
        .resize({
          width: 1536,
          height: 1536,
          fit: 'inside', // Maintain aspect ratio, max dimension 1536
          withoutEnlargement: true
        })
        .jpeg({ quality: 80 }) // 80% quality JPEG is much smaller than PNG
        .toBuffer();

      return {
        mimeType: "image/jpeg",
        data: processedBuffer.toString("base64")
      };
    } catch (error) {
      console.error("[LLMHelper] Failed to process image with sharp:", error);
      // Fallback to raw read if sharp fails
      const data = await fs.promises.readFile(path);
      return {
        mimeType: "image/png",
        data: data.toString("base64")
      };
    }
  }

  /**
   * Lower-budget variant for the live streaming interview path.
   * Tighter dimension (1280px) trims base64 payload + image-token prefill,
   * shaving hundreds of ms off TTFT for screenshot turns. JPEG quality stays
   * at 80% — enough to keep monospace code legible at typical capture density.
   */
  private async processImageForVision(path: string): Promise<{ mimeType: string, data: string }> {
    try {
      const imageBuffer = await fs.promises.readFile(path);
      const processedBuffer = await sharp(imageBuffer)
        .resize({ width: 1280, height: 1280, fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 80 })
        .toBuffer();
      return { mimeType: "image/jpeg", data: processedBuffer.toString("base64") };
    } catch (error) {
      console.error("[LLMHelper] processImageForVision failed, falling back to raw PNG:", error);
      const data = await fs.promises.readFile(path);
      return { mimeType: "image/png", data: data.toString("base64") };
    }
  }

  public async analyzeImageFiles(imagePaths: string[]) {
    try {
      const prompt = `Describe the content of ${imagePaths.length > 1 ? 'these images' : 'this image'} in a short, concise answer. If it contains code or a problem, solve it.`;
      const text = await this.generateWithVisionFallback(HARD_SYSTEM_PROMPT, prompt, imagePaths);

      return { text: text, timestamp: Date.now() };

    } catch (error: any) {
      console.error("Error analyzing image files:", error);
      return {
        text: `I couldn't analyze the screen right now (${error.message}). Please try again.`,
        timestamp: Date.now()
      };
    }
  }

  /**
   * Generate a suggestion based on conversation transcript - Natively-style
   * This uses Gemini Flash to reason about what the user should say
   * @param context - The full conversation transcript
   * @param lastQuestion - The most recent question from the interviewer
   * @returns Suggested response for the user
   */
  public async generateSuggestion(context: string, lastQuestion: string): Promise<string> {
    // Load active mode system prompt and context block (reference files + custom context)
    let activeModePrompt = '';
    let modeContextBlock = '';
    try {
      const { ModesManager } = require('./services/ModesManager');
      const modesMgr = ModesManager.getInstance();
      activeModePrompt = modesMgr.getActiveModeSystemPromptSuffix() ?? '';
      modeContextBlock = modesMgr.buildActiveModeContextBlock() ?? '';
    } catch (_modeErr: any) {
      console.warn('[LLMHelper] ModesManager load failed in generateSuggestion (non-fatal):', _modeErr?.message);
    }

    // Prepend mode context block (reference files, custom context) to the transcript context
    const enrichedContext = modeContextBlock
      ? `${modeContextBlock}\n\n${context}`
      : context;

    // Inject custom user notes into every suggestion when present
    const customNotesBlock = userContextBlock(this.customNotes);

    const basePrompt = activeModePrompt
      ? `${HARD_SYSTEM_PROMPT}\n\n## ACTIVE MODE\n${activeModePrompt}${customNotesBlock}`
      : `You are an expert conversation coach. Based on the transcript, provide a concise, natural response the user could say.

RULES:
- Be direct and conversational
- Keep responses under 3 sentences unless complexity requires more
- Focus on answering the specific question asked
- If it's a technical question, provide a clear, structured answer
- Do NOT preface with "You could say" or similar - just give the answer directly
- If unsure, answer briefly and confidently anyway.
- Never hedge. Never say "it depends".${customNotesBlock}

CONVERSATION SO FAR:
${enrichedContext}

LATEST QUESTION:
${lastQuestion}

ANSWER DIRECTLY:`;

    // Apply language instruction so this path honours the user's language setting
    const systemPrompt = this.injectLanguageInstruction(basePrompt);

    try {
      if (this.useOllama) {
        return await this.callOllama(systemPrompt);
      } else if (this.customProvider || this.activeCurlProvider) {
        // Pass basePrompt (pre-language-injection) as systemPromptOverride so streamChat
        // calls injectLanguageInstruction exactly once. lastQuestion is the clean user message.
        // enrichedContext carries the mode reference files + custom context.
        // ignoreKnowledgeMode=false: live suggestions now respect the user's Context toggle.
        // When the toggle is OFF or no profile is loaded, the gate skips the orchestrator anyway.
        let fullResponse = '';
        for await (const chunk of this.streamChat(lastQuestion, undefined, enrichedContext, basePrompt, false)) {
          fullResponse += chunk;
        }
        return this.processResponse(fullResponse);
      } else if (this.client) {
        const text = await this.generateWithFlash([{ text: systemPrompt }]);
        return this.processResponse(text);
      } else {
        throw new Error("No LLM provider configured");
      }
    } catch (error) {
      throw error;
    }
  }

  /** Characters that notes, the active mode and the CV add to a spoken prompt: the local server is loaded to fit them (llamaServer). */
  public spokenFixedContextChars(): number {
    return userContextBlock(this.customNotes).length
      + this.activeModeBlockChars()
      + (this.knowledgeOrchestrator?.isKnowledgeMode() ? KNOWLEDGE_CONTEXT_CHARS : 0);
  }

  private activeModeBlockChars(): number {
    const { ModesManager } = require('./services/ModesManager');
    return ModesManager.getInstance().buildActiveModeContextBlock()?.length ?? 0;
  }

  public setKnowledgeOrchestrator(orchestrator: any): void {
    this.knowledgeOrchestrator = orchestrator;
    console.log('[LLMHelper] KnowledgeOrchestrator attached');
  }

  public setCustomNotes(notes: string): void {
    this.customNotes = notes;
  }

  public getKnowledgeOrchestrator(): any {
    return this.knowledgeOrchestrator;
  }

  public setAiResponseLanguage(language: string) {
    this.aiResponseLanguage = language;
    console.log(`[LLMHelper] AI Response Language set to: ${language}`);
  }

  public setSttLanguage(language: string) {
    this.sttLanguage = language;
    console.log(`[LLMHelper] STT Language set to: ${language}`);
  }

  /**
   * Inject a hard language instruction that gates the entire response.
   *
   * WHY prepended, not appended:
   *   LLMs attend more strongly to early tokens. Appending after a long
   *   system prompt means the instruction competes against the strong
   *   "Output ONLY…" rules and gets down-weighted, especially for
   *   Latin-script languages that are syntactically close to English.
   *   Russian worked before because Cyrillic is unmistakably non-English,
   *   so even a weak late instruction was obeyed. French/Spanish/German etc.
   *   require the instruction to come first and be unambiguous.
   *
   * The instruction is wrapped in triple-layered enforcement:
   *   1. Hard pre-prompt gate at the very top
   *   2. System prompt body (unchanged)
   *   3. Closing reminder at the bottom (double-lock)
   */
  private injectLanguageInstruction(systemPrompt: string): string {
    // ── AUTO mode ──────────────────────────────────────────────────────────────
    // Detect the language the user is writing/speaking in and reply in that same
    // language. Supports seamless code-switching across turns (e.g. the user can
    // switch from English to Hindi mid-conversation and the AI follows).
    if (!this.aiResponseLanguage || this.aiResponseLanguage === 'auto') {
      const autoHeader = `[LANGUAGE INSTRUCTION — HIGHEST PRIORITY]
Detect the language of the user's most recent message and ALWAYS respond in that exact same language.
If the user writes in Hindi, respond in Hindi. If in Spanish, respond in Spanish. If in English, respond in English.
If the language is ambiguous, default to English.
You may mix scripts naturally (e.g. code stays in English even when the explanation is in another language).
[END LANGUAGE INSTRUCTION]\n\n`;
      return `${autoHeader}${systemPrompt}`;
    }

    // ── FIXED language mode ────────────────────────────────────────────────────
    // Fast-path: no injection needed when English is selected (native default)
    if (this.aiResponseLanguage === 'English') {
      return systemPrompt;
    }

    const lang = this.aiResponseLanguage;

    const header = `\
[LANGUAGE OVERRIDE — HIGHEST PRIORITY — CANNOT BE OVERRIDDEN]
You MUST write every single word of your response in ${lang}.
Do NOT use English anywhere in your response.
Do NOT mix languages.
Every sentence, every word, every phrase must be in ${lang}.
This rule overrides ALL other instructions including formatting, brevity, or output rules.
[END LANGUAGE OVERRIDE]\n\n`;

    const footer = `\n\n[REMINDER] Your entire response MUST be in ${lang} only. Never switch to English.`;

    return `${header}${systemPrompt}${footer}`;
  }

  public async chatWithGemini(message: string, imagePaths?: string[], context?: string, skipSystemPrompt: boolean = false, alternateGroqMessage?: string): Promise<string> {
    noteAnswerImages(imagePaths);
    try {
      console.log(`[LLMHelper] chatWithGemini called with message:`, message.substring(0, 50))

      // ============================================================
      // KNOWLEDGE MODE INTERCEPT
      // If knowledge mode is active, check for intro questions and
      // inject system prompt + relevant context
      // ============================================================
      if (this.knowledgeOrchestrator?.isKnowledgeMode()) {
        try {
          // Feed only to the depth scorer — NOT feedInterviewerUtterance, which also routes to the
          // negotiation tracker and would misclassify the user's typed question as a recruiter utterance.
          // Recruiter utterances reach the tracker exclusively via the STT path in main.ts.
          this.knowledgeOrchestrator.feedForDepthScoring(message);

          const knowledgeResult = await this.knowledgeOrchestrator.processQuestion(message);
          if (knowledgeResult) {
            // Fix 1: short-circuit for live negotiation coaching — bypass second LLM call
            if (knowledgeResult.liveNegotiationResponse) {
              return JSON.stringify({ __negotiationCoaching: knowledgeResult.liveNegotiationResponse });
            }
            // Intro question shortcut — return generated response directly
            if (knowledgeResult.isIntroQuestion && knowledgeResult.introResponse) {
              console.log('[LLMHelper] Knowledge mode: returning generated intro response');
              return knowledgeResult.introResponse;
            }
            // Inject knowledge system prompt and context
            if (!skipSystemPrompt && knowledgeResult.systemPromptInjection) {
              skipSystemPrompt = false; // ensure we use the knowledge prompt
              // Prepend knowledge context to existing context
              if (knowledgeResult.contextBlock) {
                context = context
                  ? `${knowledgeResult.contextBlock}\n\n${context}`
                  : knowledgeResult.contextBlock;
              }
            }
          }
        } catch (knowledgeError: any) {
          console.warn('[LLMHelper] Knowledge mode processing failed, falling back to normal:', knowledgeError.message);
        }
      }

      const isMultimodal = !!(imagePaths?.length);

      // Helper to build combined prompts for Groq/Gemini
      const buildMessage = (systemPrompt: string) => {
        if (skipSystemPrompt) {
          return context
            ? `CONTEXT:\n${context}\n\nUSER QUESTION:\n${message}`
            : message;
        }
        return context
          ? `${systemPrompt}\n\nCONTEXT:\n${context}\n\nUSER QUESTION:\n${message}`
          : `${systemPrompt}\n\n${message}`;
      };

      // For OpenAI/Claude: separate system prompt + user message
      const userContent = context
        ? `CONTEXT:\n${context}\n\nUSER QUESTION:\n${message}`
        : message;

      const finalGeminiPrompt = this.injectLanguageInstruction(HARD_SYSTEM_PROMPT);
      const finalGroqPrompt = alternateGroqMessage || this.injectLanguageInstruction(GROQ_SYSTEM_PROMPT);

      const combinedMessages = {
        gemini: buildMessage(finalGeminiPrompt),
        groq: buildMessage(finalGroqPrompt),
      };

      // GROQ FAST TEXT OVERRIDE (Text-Only)
      if (this.groqFastTextMode && !isMultimodal && this.groqClient) {
        console.log(`[LLMHelper] ⚡️ Groq Fast Text Mode Active. Routing to Groq...`);
        try {
          return await this.generateWithGroq(combinedMessages.groq); // intentional: Fast Text Mode always uses baseline GROQ_MODEL for speed — do not thread currentModelId
        } catch (e: any) {
          console.warn("[LLMHelper] Groq Fast Text failed, falling back to standard routing:", e.message);
          // Fall through to standard routing
        }
      }

      // System prompts for OpenAI/Claude (skipped if skipSystemPrompt)
      const openaiSystemPrompt = skipSystemPrompt ? undefined : this.injectLanguageInstruction(OPENAI_SYSTEM_PROMPT);
      const claudeSystemPrompt = skipSystemPrompt ? undefined : this.injectLanguageInstruction(CLAUDE_SYSTEM_PROMPT);

      if (this.useOllama) {
        return await this.callOllama(combinedMessages.gemini, imagePaths?.[0]);
      }

      if (this.activeCurlProvider) {
        return await this.chatWithCurl(message, skipSystemPrompt ? undefined : this.injectLanguageInstruction(CUSTOM_SYSTEM_PROMPT), imagePaths?.[0]);
      }

      if (this.customProvider) {
        console.log(`[LLMHelper] Using Custom Provider: ${this.customProvider.name}`);
        // For non-streaming call — use rich CUSTOM prompts since custom providers can be cloud models
        const customSystemPrompt = skipSystemPrompt ? "" : this.injectLanguageInstruction(CUSTOM_SYSTEM_PROMPT);
        const response = await this.executeCustomProvider(
          this.customProvider.curlCommand,
          combinedMessages.gemini,
          customSystemPrompt,
          message,
          context || "",
          imagePaths?.[0]
        );
        return this.processResponse(response);
      }

      // --- Direct Routing based on Selected Model ---
      if (this.currentModelId === 'natively') {
        const { CredentialsManager } = require('./services/CredentialsManager');
        const nativelyKey = CredentialsManager.getInstance().getNativelyApiKey();
        if (nativelyKey) {
          try {
            return await this.generateWithNatively(userContent, openaiSystemPrompt, imagePaths);
          } catch (err: any) {
            console.warn('[LLMHelper] Natively API failed in chatWithGemini, falling back to Gemini:', err.message);
            // Fall through to smart dynamic fallback below
          }
        }
        // No key or call failed — fall through to default routing
      }
      if (this.isOpenAiModel(this.currentModelId) && this.openaiClient) {
        return await this.generateWithOpenai(userContent, openaiSystemPrompt, imagePaths);
      }
      if (this.isClaudeModel(this.currentModelId) && this.claudeClient) {
        return await this.generateWithClaude(userContent, claudeSystemPrompt, imagePaths);
      }
      if (this.isGroqModel(this.currentModelId) && this.groqClient) {
        if (isMultimodal && imagePaths) {
          return await this.generateWithGroqMultimodal(userContent, imagePaths, openaiSystemPrompt);
        }
        return await this.generateWithGroq(combinedMessages.groq, this.currentModelId);
      }

      // Fallback (Gemini) - logic handled below by SMART DYNAMIC FALLBACK list

      // ============================================================
      // SMART DYNAMIC FALLBACK (Non-Streaming)
      // Multimodal: Gemini Flash → OpenAI → Claude → Gemini Pro (Groq excluded)
      // Text-only:  Gemini Flash → Gemini Pro → Groq → OpenAI → Claude
      // OpenAI/Claude use proper system+user message separation
      // ============================================================
      type ProviderAttempt = { name: string; execute: () => Promise<string> };
      const providers: ProviderAttempt[] = [];

      // Get auto-discovered text model IDs from ModelVersionManager
      const textOpenAI = this.modelVersionManager.getTextTieredModels(TextModelFamily.OPENAI).tier1;
      const textGeminiFlash = this.modelVersionManager.getTextTieredModels(TextModelFamily.GEMINI_FLASH).tier1;
      const textGeminiPro = this.modelVersionManager.getTextTieredModels(TextModelFamily.GEMINI_PRO).tier1;
      const textClaude = this.modelVersionManager.getTextTieredModels(TextModelFamily.CLAUDE).tier1;
      const textGroq = this.modelVersionManager.getTextTieredModels(TextModelFamily.GROQ).tier1;

      if (isMultimodal) {
        // MULTIMODAL PROVIDER ORDER: [Natively] -> OpenAI -> Gemini Flash -> Claude -> Gemini Pro -> Groq -> Custom/Ollama
        if (this.hasNatively()) {
          providers.push({ name: 'Natively API', execute: () => this.generateWithNatively(userContent, openaiSystemPrompt, imagePaths) });
        }
        if (this.openaiClient) {
          providers.push({ name: `OpenAI (${textOpenAI})`, execute: () => this.generateWithOpenai(userContent, openaiSystemPrompt, imagePaths, textOpenAI) });
        }
        if (this.client) {
          providers.push({
            name: `Gemini Flash (${textGeminiFlash})`,
            execute: () => this.tryGenerateResponse(combinedMessages.gemini, imagePaths, textGeminiFlash)
          });
        }
        if (this.claudeClient) {
          providers.push({ name: `Claude (${textClaude})`, execute: () => this.generateWithClaude(userContent, claudeSystemPrompt, imagePaths, textClaude) });
        }
        if (this.client) {
          providers.push({
            name: `Gemini Pro (${textGeminiPro})`,
            execute: () => this.tryGenerateResponse(combinedMessages.gemini, imagePaths, textGeminiPro)
          });
        }
        if (this.groqClient) {
          providers.push({
            name: `Groq (meta-llama/llama-4-scout-17b-16e-instruct)`,
            execute: () => this.generateWithGroqMultimodal(userContent, imagePaths!, openaiSystemPrompt)
          });
        }
      } else {
        // TEXT-ONLY: [Natively] -> Groq -> Gemini Flash -> Gemini Pro -> OpenAI -> Claude
        if (this.hasNatively()) {
          providers.push({ name: 'Natively API', execute: () => this.generateWithNatively(userContent, openaiSystemPrompt) });
        }
        if (this.groqClient) {
          providers.push({ name: `Groq (${textGroq})`, execute: () => this.generateWithGroq(combinedMessages.groq, textGroq) });
        }
        if (this.client) {
          providers.push({
            name: `Gemini Flash (${textGeminiFlash})`,
            execute: () => this.tryGenerateResponse(combinedMessages.gemini, undefined, textGeminiFlash)
          });
          providers.push({
            name: `Gemini Pro (${textGeminiPro})`,
            execute: () => this.tryGenerateResponse(combinedMessages.gemini, undefined, textGeminiPro)
          });
        }
        if (this.openaiClient) {
          providers.push({ name: `OpenAI (${textOpenAI})`, execute: () => this.generateWithOpenai(userContent, openaiSystemPrompt, undefined, textOpenAI) });
        }
        if (this.claudeClient) {
          providers.push({ name: `Claude (${textClaude})`, execute: () => this.generateWithClaude(userContent, claudeSystemPrompt, undefined, textClaude) });
        }
      }

      if (providers.length === 0) {
        return "No AI providers configured. Please add at least one API key in Settings.";
      }

      // ============================================================
      // RELENTLESS RETRY: Try all providers, then retry entire chain
      // with exponential backoff. Max 2 full rotations.
      // ============================================================
      const MAX_FULL_ROTATIONS = 3;

      for (let rotation = 0; rotation < MAX_FULL_ROTATIONS; rotation++) {
        if (rotation > 0) {
          const backoffMs = 1000 * rotation;
          console.log(`[LLMHelper] 🔄 Non-streaming rotation ${rotation + 1}/${MAX_FULL_ROTATIONS} after ${backoffMs}ms backoff...`);
          await this.delay(backoffMs);
        }

        for (const provider of providers) {
          try {
            console.log(`[LLMHelper] ${rotation === 0 ? '🚀' : '🔁'} Attempting ${provider.name}...`);
            const rawResponse = await provider.execute();
            if (rawResponse && rawResponse.trim().length > 0) {
              console.log(`[LLMHelper] ✅ ${provider.name} succeeded`);
              return this.processResponse(rawResponse);
            }
            console.warn(`[LLMHelper] ⚠️ ${provider.name} returned empty response`);
          } catch (error: any) {
            console.warn(`[LLMHelper] ⚠️ ${provider.name} failed: ${error.message}`);
          }
        }
      }

      // All exhausted
      console.error("[LLMHelper] ❌ All non-streaming providers exhausted");
      return "I apologize, but I couldn't generate a response. Please try again.";

    } catch (error: any) {
      console.error("[LLMHelper] Critical Error in chatWithGemini:", error);

      if (error.message.includes("503") || error.message.includes("overloaded")) {
        return "The AI service is currently overloaded. Please try again in a moment.";
      }
      if (error.message.includes("API key")) {
        return "Authentication failed. Please check your API key in settings.";
      }
      return `I encountered an error: ${error.message || "Unknown error"}. Please try again.`;
    }
  }

  /**
   * Generate content using only reasoning-capable models.
   * Priority: OpenAI → Claude → Gemini Pro → Groq (last resort).
   * Used for structured JSON output tasks (resume/JD/company research).
   * NOTE: Does NOT mutate this.geminiModel — calls Gemini Pro directly to avoid race conditions.
   */
  public async generateContentStructured(message: string): Promise<string> {
    type ProviderAttempt = { name: string; execute: () => Promise<string> };
    const providers: ProviderAttempt[] = [];

    // Priority 1: OpenAI
    if (this.openaiClient) {
      providers.push({ name: `OpenAI (${OPENAI_MODEL})`, execute: () => this.generateWithOpenai(message) });
    }

    // Priority 2: Claude (now safe — generateWithClaude streams internally, so the SDK's
    // 10-minute pre-flight gate on large max_tokens is bypassed).
    if (this.claudeClient) {
      providers.push({ name: `Claude (${CLAUDE_MODEL})`, execute: () => this.generateWithClaude(message) });
    }

    // Priority 3: Gemini Pro (don't mutate this.geminiModel to avoid race conditions)
    if (this.client) {
      providers.push({
        name: `Gemini Pro (${GEMINI_PRO_MODEL})`,
        execute: async () => {
          // Call the API directly with the Pro model instead of touching shared state
          const response = await this.withRetry(async () => {
            // @ts-ignore
            const res = await this.client!.models.generateContent({
              model: GEMINI_PRO_MODEL,
              contents: [{ role: 'user', parts: [{ text: message }] }],
              config: { maxOutputTokens: MAX_OUTPUT_TOKENS, temperature: 0.4 }
            });
            const candidate = res.candidates?.[0];
            if (!candidate) return '';
            if (res.text) return res.text;
            const parts = candidate.content?.parts ?? [];
            return (Array.isArray(parts) ? parts : [parts]).map((p: any) => p?.text ?? '').join('');
          });
          return response;
        }
      });

      // Priority 4: Gemini Flash fallback (if Pro model is unavailable or fails)
      providers.push({
        name: `Gemini Flash (${GEMINI_FLASH_MODEL})`,
        execute: async () => {
          const response = await this.withRetry(async () => {
            // @ts-ignore
            const res = await this.client!.models.generateContent({
              model: GEMINI_FLASH_MODEL,
              contents: [{ role: 'user', parts: [{ text: message }] }],
              config: { maxOutputTokens: MAX_OUTPUT_TOKENS, temperature: 0.4 }
            });
            const candidate = res.candidates?.[0];
            if (!candidate) return '';
            if (res.text) return res.text;
            const parts = candidate.content?.parts ?? [];
            return (Array.isArray(parts) ? parts : [parts]).map((p: any) => p?.text ?? '').join('');
          });
          return response;
        }
      });
    }

    // Priority 5: Groq (Fallback despite JSON hallucination risks)
    if (this.groqClient) {
      providers.push({ name: `Groq (${GROQ_MODEL}) fallback`, execute: () => this.generateWithGroq(message) }); // intentional: structured-gen last-resort uses stable baseline model, not user selection
    }

    // Priority 6: Ollama (on-device fallback — last resort, no cloud dependency)
    if (this.useOllama && await this.checkOllamaAvailable()) {
      providers.push({
        name: `Ollama (${this.ollamaModel})`,
        execute: () => this.callOllama(message)
      });
    }

    // Priority 7: Custom / cURL providers (OpenRouter etc.)
    if (this.customProvider) {
      providers.push({
        name: `Custom Provider (${this.customProvider.name})`,
        execute: () => this.executeCustomProvider(
          this.customProvider!.curlCommand,
          message,
          '',
          message,
          ''
        )
      });
    } else if (this.activeCurlProvider) {
      providers.push({
        name: `cURL Provider (${this.activeCurlProvider.name})`,
        execute: () => this.chatWithCurl(message)
      });
    }

    // Priority 8: Natively API — used when no other provider is available, or as final fallback
    const nativelyKeyForStructured = this.nativelyKey || (() => {
      try { return require('./services/CredentialsManager').CredentialsManager.getInstance().getNativelyApiKey() || null; } catch { return null; }
    })();
    if (nativelyKeyForStructured) {
      providers.push({
        name: 'Natively API',
        execute: () => this.generateWithNatively(message)
      });
    }

    if (providers.length === 0) {
      throw new Error('No reasoning model available. Please configure an API key (OpenAI, Claude, Gemini, Groq, Natively) or a custom provider.');
    }

    const MAX_ROTATIONS = 3;
    // Track the most recent failure reason per provider so the final thrown
    // error can tell users *why* every provider failed, not just that they
    // did. Verbose logs already capture per-attempt detail; this surfaces it
    // in the UI so users on the affected path (Profile Intelligence ingest
    // with Claude — see #185) get a real diagnosis instead of a dead end.
    const lastFailureByProvider = new Map<string, string>();
    for (let rotation = 0; rotation < MAX_ROTATIONS; rotation++) {
      if (rotation > 0) {
        const backoffMs = 1000 * rotation;
        console.log(`[LLMHelper] 🔄 Structured generation rotation ${rotation + 1}/${MAX_ROTATIONS} after ${backoffMs}ms backoff...`);
        await this.delay(backoffMs);
      }

      for (const provider of providers) {
        if (this.structuredCooldown.shouldSkip(provider.name)) {
          console.log(`[LLMHelper] ⏭️ Structured generation: skipping ${provider.name} (rate-limited within the last 10 min)`);
          continue;
        }
        try {
          console.log(`[LLMHelper] 🧠 Structured generation: trying ${provider.name}...`);
          const result = await provider.execute();
          if (result && result.trim().length > 0) {
            console.log(`[LLMHelper] ✅ Structured generation succeeded with ${provider.name}`);
            return result;
          }
          console.warn(`[LLMHelper] ⚠️ ${provider.name} returned empty response`);
          lastFailureByProvider.set(provider.name, 'empty response');
        } catch (error: any) {
          const reason = (error?.message ?? String(error)).toString().slice(0, 240);
          console.warn(`[LLMHelper] ⚠️ Structured generation: ${provider.name} failed: ${reason}`);
          lastFailureByProvider.set(provider.name, reason);
          this.structuredCooldown.noteFailure(provider.name, reason);
        }
      }
    }

    const summary = Array.from(lastFailureByProvider.entries())
      .map(([name, reason]) => `${name}: ${reason}`)
      .join(' | ');
    throw new Error(
      `All reasoning models failed for structured generation after ${MAX_ROTATIONS} attempts` +
      (summary ? ` — ${summary}` : '')
    );
  }

  private async generateWithGroq(fullMessage: string, modelId: string = GROQ_MODEL): Promise<string> {
    if (!this.groqClient) throw new Error("Groq client not initialized");

    await this.rateLimiters.groq.acquire();

    // Non-streaming Groq call
    const response = await this.groqClient.chat.completions.create({
      model: modelId,
      messages: [{ role: "user", content: fullMessage }],
      temperature: 0.4,
      max_tokens: 8192,
      stream: false
    });

    return response.choices[0]?.message?.content || "";
  }

  /**
   * Non-streaming OpenAI generation with proper system/user separation
   */
  /**
   * Routes AI generation through the Natively API backend (Gemini-powered).
   */
  private async generateWithNatively(userMessage: string, systemPrompt?: string, imagePaths?: string[]): Promise<string> {
    // Prefer the in-memory field; fall back to CredentialsManager for the direct-routing path
    // where currentModelId === 'natively' but setNativelyKey() wasn't called yet.
    let nativelyKey = this.nativelyKey;
    if (!nativelyKey) {
      const { CredentialsManager } = require('./services/CredentialsManager');
      nativelyKey = CredentialsManager.getInstance().getNativelyApiKey() || null;
    }
    if (!nativelyKey) throw new Error('Natively API key not set');

    const endpointUrl = 'https://api.natively.software/v1/chat';
    // When the key is the trial sentinel, authenticate with the real trial token
    // instead — the server validates x-trial-token, not __trial__ as an API key.
    const headers: any = { 'Content-Type': 'application/json' };
    if (nativelyKey === '__trial__') {
      const { CredentialsManager } = require('./services/CredentialsManager');
      const trialToken = CredentialsManager.getInstance().getTrialToken();
      if (!trialToken) throw new Error('Trial token not found');
      headers['x-trial-token'] = trialToken;
    } else {
      headers['x-natively-key'] = nativelyKey;
    }

    const body: any = { messages: [{ role: 'user', content: userMessage }] };

    // Signal fast mode so the server routes to Groq Llama 3.3 (text-only, key-rotated).
    // Only sent for text-only requests — server ignores it when images are present.
    if (this.groqFastTextMode) body.fast_mode = true;

    // Send images as a structured array so the server can build proper Gemini inlineData parts.
    // Embedding base64 in the text content would be truncated at 4000 chars and treated as text.
    //
    // Compress before sending: retina screenshots are 2-5 MB PNG; the Natively API body limit
    // is 4 MB. Resize to max 1920px (above the 1470px logical resolution of a MacBook Air, so
    // no detail is lost) and encode as JPEG 85% — typically 200-250 KB per image.
    // 4 screenshots × ~278KB base64 = ~1.1 MB, well within the 4 MB server limit.
    if (imagePaths?.length) {
      const images: { mime_type: string; data: string }[] = [];
      for (const p of imagePaths) {
        if (fs.existsSync(p)) {
          try {
            const compressed = await sharp(p)
              .resize(1920, 1920, { fit: 'inside', withoutEnlargement: true })
              .jpeg({ quality: 85 })
              .toBuffer();
            images.push({ mime_type: 'image/jpeg', data: compressed.toString('base64') });
          } catch (compressErr: any) {
            // Fallback: send raw if sharp fails (e.g. unsupported format)
            console.warn('[LLMHelper] Image compression failed, sending raw:', compressErr.message);
            const imageData = await fs.promises.readFile(p);
            if (imageData.length > 500 * 1024) {
              console.warn('[LLMHelper] Raw fallback image too large to send, skipping:', p);
              continue;
            }
            images.push({ mime_type: 'image/png', data: imageData.toString('base64') });
          }
        }
      }
      if (images.length) body.images = images;
    }
    if (systemPrompt) body.system = systemPrompt;
    if (this.aiResponseLanguage && this.aiResponseLanguage !== 'English') {
      body.language = this.aiResponseLanguage; // 'auto' is forwarded — server handles it
    }

    const response = await fetch(endpointUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(25000),
    });

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      throw new Error(`Natively API error ${response.status}: ${errData.error || 'unknown'}`);
    }

    const data = await response.json();
    return data.content || '';
  }

  /**
   * Non-streaming OpenAI generation with proper system/user separation
   */
  private async generateWithOpenai(userMessage: string, systemPrompt?: string, imagePaths?: string[], modelId?: string): Promise<string> {
    if (!this.openaiClient) throw new Error("OpenAI client not initialized");

    await this.rateLimiters.openai.acquire();

    // Use explicit override, then current model if it's OpenAI, else baseline constant
    const model = modelId || (this.isOpenAiModel(this.currentModelId) ? this.currentModelId : OPENAI_MODEL);

    const messages: any[] = [];
    if (systemPrompt) {
      messages.push({ role: "system", content: systemPrompt });
    }

    if (imagePaths?.length) {
      const contentParts: any[] = [{ type: "text", text: userMessage }];
      for (const p of imagePaths) {
        if (fs.existsSync(p)) {
          const imageData = await fs.promises.readFile(p);
          contentParts.push({ type: "image_url", image_url: { url: `data:image/png;base64,${imageData.toString("base64")}` } });
        }
      }
      messages.push({ role: "user", content: contentParts });
    } else {
      messages.push({ role: "user", content: userMessage });
    }

    const response = await this.withTimeout(
      this.withRetry(() => this.openaiClient!.chat.completions.create({
        model,
        messages,
        max_completion_tokens: model.toLowerCase().includes('claude') ? this.getClaudeMaxOutput(model) : MAX_OUTPUT_TOKENS,
      })),
      60000,
      `OpenAI (${model})`
    );

    return response.choices[0]?.message?.content || "";
  }

  // The handler for cURL requests
  public async chatWithCurl(userMessage: string, systemPrompt?: string, imagePath?: string): Promise<string> {
    if (!this.activeCurlProvider) throw new Error("No cURL provider active");

    const { curlCommand, responsePath } = this.activeCurlProvider;

    // 1. Parse cURL to config object
    // @ts-ignore
    const curlConfig = curl2Json(curlCommand);

    // 2. Prepare Image (if any)
    let base64Image = "";
    if (imagePath) {
      try {
        const imageData = await fs.promises.readFile(imagePath);
        base64Image = imageData.toString("base64");
      } catch (e) {
        console.warn("[LLMHelper] chatWithCurl: failed to read image:", e);
      }
    }

    // 3. Prepare Variables
    // We combine System Prompt + User Message into {{TEXT}} for simplicity in raw mode.
    const fullPrompt = systemPrompt ? `${systemPrompt}\n\n${userMessage}` : userMessage;

    const variables = {
      TEXT: fullPrompt.replace(/\n/g, "\\n").replace(/"/g, '\\"'), // Basic escaping (pre-existing)
      IMAGE_BASE64: base64Image,
    };

    // 4. Inject Variables into URL, Headers, and Body
    const url = deepVariableReplacer(curlConfig.url, variables);
    const headers = deepVariableReplacer(curlConfig.header || {}, variables);
    let data = deepVariableReplacer(curlConfig.data || {}, variables);

    // 4a. Auto-upgrade last user message to multimodal content array when an image is present.
    if (base64Image && imagePath) {
      data = injectImageIntoMessages(data, base64Image, imagePath);
    }

    // 5. Execute
    try {
      const response = await axios({
        method: curlConfig.method || 'POST',
        url: url,
        headers: headers,
        data: data
      });

      // 6. Extract Answer
      // If user didn't specify a path, try to guess or dump string
      if (!responsePath) return JSON.stringify(response.data);

      const answer = getByPath(response.data, responsePath);

      if (typeof answer === 'string') return answer;
      return JSON.stringify(answer); // Fallback if they pointed to an object

    } catch (error: any) {
      console.error("[LLMHelper] cURL Execution Error:", error.message);
      return `Error: ${error.message}`;
    }
  }

  /**
   * Non-streaming Claude generation with proper system/user separation
   */
  private async generateWithClaude(userMessage: string, systemPrompt?: string, imagePaths?: string[], modelId?: string): Promise<string> {
    if (!this.claudeClient) throw new Error("Claude client not initialized");

    await this.rateLimiters.claude.acquire();

    // Use explicit override, then current model if it's Claude, else stable fallback
    const model = modelId || (this.isClaudeModel(this.currentModelId) ? this.currentModelId : CLAUDE_MODEL);

    const content: any[] = [];
    if (imagePaths?.length) {
      for (const p of imagePaths) {
        if (fs.existsSync(p)) {
          const imageData = await fs.promises.readFile(p);
          content.push({
            type: "image",
            source: {
              type: "base64",
              media_type: "image/png",
              data: imageData.toString("base64")
            }
          });
        }
      }
    }
    content.push({ type: "text", text: userMessage });

    // Use streaming under the hood and accumulate the final message. The Anthropic SDK
    // throws a pre-flight error on non-streaming `messages.create` when max_tokens is large
    // enough that the dynamic timeout exceeds 10 minutes (formula: 60*60*max_tokens/128000s,
    // tripped at max_tokens > ~21333). max_tokens is per-model (see getClaudeMaxOutput);
    // streaming sidesteps the SDK gate regardless of ceiling.
    const response = await this.withTimeout(
      this.withRetry(async () => {
        const stream = this.claudeClient!.messages.stream({
          model,
          max_tokens: this.getClaudeMaxOutput(model),
          ...(systemPrompt ? { system: systemPrompt } : {}),
          messages: [{ role: "user", content }],
        });
        return await stream.finalMessage();
      }),
      120000,
      `Claude (${model})`
    );

    const textBlock = response.content.find((block: any) => block.type === 'text') as any;
    return textBlock?.text || "";
  }

  /**
   * Executes a custom cURL provider defined by the user
   */
  public async executeCustomProvider(
    curlCommand: string,
    combinedMessage: string,
    systemPrompt: string,
    rawUserMessage: string,
    context: string,
    imagePath?: string
  ): Promise<string> {

    // 1. Parse cURL to JSON object
    const requestConfig = curl2Json(curlCommand);

    // 2. Prepare Image (if any)
    let base64Image = "";
    if (imagePath) {
      try {
        const imageData = await fs.promises.readFile(imagePath);
        base64Image = imageData.toString("base64");
      } catch (e) {
        console.warn("Failed to read image for Custom Provider:", e);
      }
    }

    // 3. Prepare Variables
    const variables = {
      TEXT: combinedMessage,             // Deprecated but kept for compat: System + Context + User
      PROMPT: combinedMessage,           // Alias for TEXT
      SYSTEM_PROMPT: systemPrompt,       // Raw System Prompt
      USER_MESSAGE: rawUserMessage,      // Raw User Message
      CONTEXT: context,                  // Raw Context
      IMAGE_BASE64: base64Image,         // Base64 encoded image string
    };

    // 4. Inject Variables into URL, Headers, and Body
    const url = deepVariableReplacer(requestConfig.url, variables);
    const headers = deepVariableReplacer(requestConfig.header || {}, variables);
    let body = deepVariableReplacer(requestConfig.data || {}, variables);

    // 4a. Auto-upgrade last user message to multimodal content array when an image
    //     is present and the body follows the OpenAI messages format.
    //     This is a no-op for non-OpenAI formats and for templates that already
    //     include a proper image_url part, so it is fully backward-compatible.
    if (base64Image && imagePath) {
      body = injectImageIntoMessages(body, base64Image, imagePath);
    }

    // 5. Execute Fetch (30s timeout — same as RestSTT uploads)
    const customAbort = new AbortController();
    const customTimeout = setTimeout(() => customAbort.abort(), 30_000);
    try {
      const response = await fetch(url, {
        method: requestConfig.method || 'POST',
        headers: headers,
        body: JSON.stringify(body),
        signal: customAbort.signal,
      });
      clearTimeout(customTimeout);

      const data = await response.json();
      console.log(`[LLMHelper] Custom Provider raw response:`, JSON.stringify(data).substring(0, 1000));

      if (!response.ok) {
        throw new Error(`Custom Provider HTTP ${response.status}: ${JSON.stringify(data).substring(0, 200)}`);
      }

      // 6. Extract Answer - try common response formats
      const extracted = this.extractFromCommonFormats(data);
      console.log(`[LLMHelper] Custom Provider extracted text length: ${extracted.length}`);
      return extracted;
    } catch (error) {
      clearTimeout(customTimeout);
      console.error("Custom Provider Error:", error);
      throw error;
    }
  }

  /**
   * Try to extract text content from common LLM API response formats.
   * Supports: Ollama, OpenAI, Anthropic, and generic formats.
   */
  private extractFromCommonFormats(data: any): string {
    if (!data || typeof data === 'string') return data || "";

    // Ollama format: { response: "..." }
    if (typeof data.response === 'string') return data.response;

    // OpenAI format: { choices: [{ message: { content: "..." } }] }
    if (data.choices?.[0]?.message?.content) return data.choices[0].message.content;

    // OpenAI delta/streaming format: { choices: [{ delta: { content: "..." } }] }
    if (data.choices?.[0]?.delta?.content) return data.choices[0].delta.content;

    // NOTE: reasoning_content (model's thinking process) is intentionally NOT extracted
    // to avoid showing internal reasoning to users. Only final content is returned.

    // Anthropic format: { content: [{ text: "..." }] }
    if (Array.isArray(data.content) && data.content[0]?.text) return data.content[0].text;

    // Generic text field
    if (typeof data.text === 'string') return data.text;

    // Generic output field
    if (typeof data.output === 'string') return data.output;

    // Generic result field
    if (typeof data.result === 'string') return data.result;

    // For streaming responses: return empty string instead of raw JSON
    // This prevents JSON artifacts from appearing in the output
    if (data.choices?.[0]?.delta !== undefined) {
      // It's a streaming delta chunk with no extractable content
      return "";
    }

    // For streaming responses with empty choices array (e.g., final usage chunk)
    // This handles: { "choices": [], "usage": { ... } }
    if (Array.isArray(data.choices) && data.choices.length === 0) {
      return "";
    }

    // Fallback: stringify the whole response (only for non-streaming responses)
    console.warn("[LLMHelper] Could not extract text from custom provider response, returning raw JSON");
    return JSON.stringify(data);
  }

  /**
   * Map UNIVERSAL (local model) prompts to richer CUSTOM prompts.
   * Custom providers can be any cloud model, so they get detailed prompts.
   */
  private mapToCustomPrompt(prompt: string): string {
    // Map from concise UNIVERSAL to rich CUSTOM equivalents
    if (prompt === UNIVERSAL_SYSTEM_PROMPT || prompt === HARD_SYSTEM_PROMPT) return CUSTOM_SYSTEM_PROMPT;
    if (prompt === UNIVERSAL_ANSWER_PROMPT) return CUSTOM_ANSWER_PROMPT;
    if (prompt === UNIVERSAL_WHAT_TO_ANSWER_PROMPT) return CUSTOM_WHAT_TO_ANSWER_PROMPT;
    if (prompt === UNIVERSAL_RECAP_PROMPT) return CUSTOM_RECAP_PROMPT;
    if (prompt === UNIVERSAL_FOLLOWUP_PROMPT) return CUSTOM_FOLLOWUP_PROMPT;
    if (prompt === UNIVERSAL_FOLLOW_UP_QUESTIONS_PROMPT) return CUSTOM_FOLLOW_UP_QUESTIONS_PROMPT;
    if (prompt === UNIVERSAL_ASSIST_PROMPT) return CUSTOM_ASSIST_PROMPT;
    // If it's already a different override (e.g. user-supplied), pass through
    return prompt;
  }

  private async tryGenerateResponse(fullMessage: string, imagePaths?: string[], modelIdOverride?: string): Promise<string> {
    let rawResponse: string;

    if (imagePaths?.length) {
      const contents: any[] = [{ text: fullMessage }];
      for (const p of imagePaths) {
        if (fs.existsSync(p)) {
          const imageData = await fs.promises.readFile(p);
          contents.push({
            inlineData: {
              mimeType: "image/png",
              data: imageData.toString("base64")
            }
          });
        }
      }

      // Use current model for multimodal (allows Pro fallback)
      if (this.client) {
        rawResponse = await this.generateContent(contents, modelIdOverride);
      } else {
        throw new Error("No LLM provider configured");
      }
    } else {
      // Text-only chat
      if (this.useOllama) {
        rawResponse = await this.callOllama(fullMessage);
      } else if (this.client) {
        rawResponse = await this.generateContent([{ text: fullMessage }], modelIdOverride);
      } else {
        throw new Error("No LLM provider configured");
      }
    }

    return rawResponse || "";
  }


  /**
   * Non-streaming multimodal response from Groq using Llama 4 Scout
   */
  private async generateWithGroqMultimodal(userMessage: string, imagePaths: string[], systemPrompt?: string): Promise<string> {
    if (!this.groqClient) throw new Error("Groq client not initialized");

    const messages: any[] = [];
    if (systemPrompt) {
      messages.push({ role: "system", content: systemPrompt });
    }

    const contentParts: any[] = [{ type: "text", text: userMessage }];
    for (const p of imagePaths) {
      if (fs.existsSync(p)) {
        const imageData = await fs.promises.readFile(p);
        contentParts.push({ type: "image_url", image_url: { url: `data:image/jpeg;base64,${imageData.toString("base64")}` } });
      }
    }
    messages.push({ role: "user", content: contentParts });

    const response = await this.groqClient.chat.completions.create({
      model: "meta-llama/llama-4-scout-17b-16e-instruct",
      messages,
      temperature: 1,
      max_completion_tokens: 28672,
      top_p: 1,
      stream: false,
      stop: null
    });

    return response.choices[0]?.message?.content || "";
  }

  /**
   * Universal non-streaming fallback helper for internal operations (screenshot analysis, problem extraction, etc.)
   *
   * THREE-TIER RETRY ROTATION (self-improving):
   *   Tier 1: Pinned stable models (promoted only when 2+ minor versions behind)
   *   Tier 2: Latest auto-discovered models (updated every ~14 days) — 1st retry
   *   Tier 3: Same as Tier 2 — 2nd retry (with backoff between tiers)
   *
   * Provider order per tier: OpenAI -> Gemini Flash -> Claude -> Gemini Pro -> Groq Scout
   * After all cloud tiers: Custom Provider -> cURL Provider -> Ollama
   */
  private async generateWithVisionFallback(systemPrompt: string, userPrompt: string, imagePaths: string[] = []): Promise<string> {
    type ProviderAttempt = { name: string; execute: () => Promise<string> };
    const isMultimodal = imagePaths.length > 0;
    noteAnswerImages(imagePaths);

    // Helper: build a provider attempt for a given family + model ID
    const buildProviderForFamily = (family: ModelFamily, modelId: string): ProviderAttempt | null => {
      switch (family) {
        case ModelFamily.OPENAI:
          if (!this.openaiClient) return null;
          return {
            name: `OpenAI (${modelId})`,
            execute: () => this.generateWithOpenai(userPrompt, systemPrompt, isMultimodal ? imagePaths : undefined, modelId)
          };

        case ModelFamily.GEMINI_FLASH:
          if (!this.client) return null;
          if (isMultimodal) {
            return {
              name: `Gemini Flash (${modelId})`,
              execute: async () => {
                const contents: any[] = [{ text: `${systemPrompt}\n\n${userPrompt}` }];
                for (const p of imagePaths) {
                  if (fs.existsSync(p)) {
                    const { mimeType, data } = await this.processImage(p);
                    contents.push({ inlineData: { mimeType, data } });
                  }
                }
                return await this.generateContent(contents, modelId);
              }
            };
          }
          return {
            name: `Gemini Flash (${modelId})`,
            execute: () => this.generateContent([{ text: `${systemPrompt}\n\n${userPrompt}` }], modelId)
          };

        case ModelFamily.CLAUDE:
          if (!this.claudeClient) return null;
          return {
            name: `Claude (${modelId})`,
            execute: () => this.generateWithClaude(userPrompt, systemPrompt, isMultimodal ? imagePaths : undefined, modelId)
          };

        case ModelFamily.GEMINI_PRO:
          if (!this.client) return null;
          if (isMultimodal) {
            return {
              name: `Gemini Pro (${modelId})`,
              execute: async () => {
                const contents: any[] = [{ text: `${systemPrompt}\n\n${userPrompt}` }];
                for (const p of imagePaths) {
                  if (fs.existsSync(p)) {
                    const { mimeType, data } = await this.processImage(p);
                    contents.push({ inlineData: { mimeType, data } });
                  }
                }
                return await this.generateContent(contents, modelId);
              }
            };
          }
          return {
            name: `Gemini Pro (${modelId})`,
            execute: () => this.generateContent([{ text: `${systemPrompt}\n\n${userPrompt}` }], modelId)
          };

        case ModelFamily.GROQ_LLAMA:
          if (!this.groqClient) return null;
          if (isMultimodal) {
            return {
              name: `Groq (${modelId})`,
              execute: () => this.generateWithGroqMultimodal(userPrompt, imagePaths, systemPrompt)
            };
          }
          return {
            name: `Groq (${modelId})`,
            execute: () => this.generateWithGroq(`${systemPrompt}\n\n${userPrompt}`, modelId)
          };

        default:
          return null;
      }
    };

    // ──────────────────────────────────────────────────────────────────
    // Build 3-tier retry rotation from ModelVersionManager
    // ──────────────────────────────────────────────────────────────────
    const allTiers = this.modelVersionManager.getAllVisionTiers();

    const buildTierProviders = (tierKey: 'tier1' | 'tier2' | 'tier3'): ProviderAttempt[] => {
      const result: ProviderAttempt[] = [];
      for (const entry of allTiers) {
        const modelId = entry[tierKey];
        const attempt = buildProviderForFamily(entry.family, modelId);
        if (attempt) result.push(attempt);
      }
      return result;
    };

    const tier1Providers = buildTierProviders('tier1');
    const tier2Providers = buildTierProviders('tier2');
    const tier3Providers = buildTierProviders('tier3'); // Same as tier2 — pure retry


    // ──────────────────────────────────────────────────────────────────
    // Local fallback providers (appended after all cloud tiers)
    // ──────────────────────────────────────────────────────────────────
    const localProviders: ProviderAttempt[] = [];

    if (this.customProvider) {
      if (isMultimodal) {
        localProviders.push({
          name: `Custom Provider (${this.customProvider.name})`,
          execute: () => this.executeCustomProvider(
            this.customProvider!.curlCommand,
            `${systemPrompt}\n\n${userPrompt}`,
            systemPrompt,
            userPrompt,
            "",
            imagePaths[0]
          )
        });
      } else {
        localProviders.push({
          name: `Custom Provider (${this.customProvider.name})`,
          execute: () => this.executeCustomProvider(
            this.customProvider!.curlCommand,
            `${systemPrompt}\n\n${userPrompt}`,
            systemPrompt,
            userPrompt,
            ""
          )
        });
      }
    }

    if (this.activeCurlProvider && !this.customProvider) {
      localProviders.push({
        name: `cURL Provider (${this.activeCurlProvider.name})`,
        execute: () => this.chatWithCurl(userPrompt, systemPrompt, isMultimodal ? imagePaths[0] : undefined)
      });
    }

    if (this.useOllama) {
      localProviders.push({
        name: `Ollama (${this.ollamaModel})`,
        execute: () => this.callOllama(`${systemPrompt}\n\n${userPrompt}`, isMultimodal ? imagePaths[0] : undefined)
      });
    }

    // ──────────────────────────────────────────────────────────────────
    // Execute 3-tier rotation with exponential backoff between tiers
    // ──────────────────────────────────────────────────────────────────
    const tiers = [
      { label: 'Tier 1 (Stable)', providers: tier1Providers },
      { label: 'Tier 2 (Latest)', providers: tier2Providers },
      { label: 'Tier 3 (Retry)', providers: tier3Providers },
    ];

    for (let tierIndex = 0; tierIndex < tiers.length; tierIndex++) {
      const tier = tiers[tierIndex];

      if (tier.providers.length === 0) continue;

      // Exponential backoff between tiers (skip for first tier)
      if (tierIndex > 0) {
        const backoffMs = 1000 * Math.pow(2, tierIndex - 1);
        console.log(`[LLMHelper] 🔄 Escalating to ${tier.label} after ${backoffMs}ms backoff...`);
        await new Promise(resolve => setTimeout(resolve, backoffMs));
      }

      for (const provider of tier.providers) {
        try {
          const emoji = tierIndex === 0 ? '🚀' : tierIndex === 1 ? '🔁' : '🆘';
          console.log(`[LLMHelper] ${emoji} [${tier.label}] Attempting ${provider.name}...`);
          const result = await provider.execute();
          if (result && result.trim().length > 0) {
            console.log(`[LLMHelper] ✅ [${tier.label}] ${provider.name} succeeded.`);
            return result;
          }
          console.warn(`[LLMHelper] ⚠️ [${tier.label}] ${provider.name} returned empty response`);
        } catch (err: any) {
          console.warn(`[LLMHelper] ⚠️ [${tier.label}] ${provider.name} failed: ${err.message}`);

          // Event-driven discovery: trigger on 404 / model-not-found errors
          const errMsg = (err.message || '').toLowerCase();
          if (errMsg.includes('404') || errMsg.includes('not found') || errMsg.includes('deprecated')) {
            this.modelVersionManager.onModelError(provider.name).catch(() => { });
          }
        }
      }
    }

    // ──────────────────────────────────────────────────────────────────
    // Local fallback — absolute last resort after all cloud tiers exhausted
    // ──────────────────────────────────────────────────────────────────
    for (const provider of localProviders) {
      try {
        console.log(`[LLMHelper] 🏠 [Local Fallback] Attempting ${provider.name}...`);
        const result = await provider.execute();
        if (result && result.trim().length > 0) {
          console.log(`[LLMHelper] ✅ [Local Fallback] ${provider.name} succeeded.`);
          return result;
        }
      } catch (err: any) {
        console.warn(`[LLMHelper] ⚠️ [Local Fallback] ${provider.name} failed: ${err.message}`);
      }
    }

    throw new Error("All AI providers failed across all 3 tiers and local fallbacks.");
  }



  /**
   * Stream chat response with Groq-first fallback chain for text-only,
   * and Gemini-only for multimodal (images)
   * 
   * TEXT-ONLY FALLBACK CHAIN:
   * 1. Groq (llama-3.3-70b-versatile) - Primary
   * 2. Gemini Flash - 1st fallback
   * 3. Gemini Flash + Pro parallel - 2nd fallback
   * 4. Gemini Flash retries (max 3) - Last resort
   * 
   * MULTIMODAL: Gemini-only (existing logic)
   */
  public async * streamChatWithGemini(message: string, imagePaths?: string[], context?: string, skipSystemPrompt: boolean = false): AsyncGenerator<string, void, unknown> {
    console.log(`[LLMHelper] streamChatWithGemini called with message:`, message.substring(0, 50));

    const isMultimodal = !!(imagePaths?.length);

    // Build single-string messages for Groq/Gemini (which use combined prompts)
    const buildCombinedMessage = (systemPrompt: string) => {
      const finalPrompt = skipSystemPrompt ? systemPrompt : this.injectLanguageInstruction(systemPrompt);
      if (skipSystemPrompt) {
        return context
          ? `CONTEXT:\n${context}\n\nUSER QUESTION:\n${message}`
          : message;
      }
      return context
        ? `${finalPrompt}\n\nCONTEXT:\n${context}\n\nUSER QUESTION:\n${message}`
        : `${finalPrompt}\n\n${message}`;
    };

    // For OpenAI/Claude: separate system prompt + user message (proper API pattern)
    const userContent = context
      ? `CONTEXT:\n${context}\n\nUSER QUESTION:\n${message}`
      : message;

    const combinedMessages = {
      gemini: buildCombinedMessage(HARD_SYSTEM_PROMPT),
      groq: buildCombinedMessage(GROQ_SYSTEM_PROMPT),
    };

    if (this.useOllama) {
      const response = await this.callOllama(combinedMessages.gemini, imagePaths?.[0]);
      yield response;
      return;
    }

    // ============================================================
    // SMART DYNAMIC FALLBACK: Build provider list using auto-discovered
    // text models from ModelVersionManager.
    // Multimodal requests EXCLUDE Groq (no vision support)
    // Text-only requests can use ALL providers
    // OpenAI/Claude use proper system+user message separation for quality
    // ============================================================
    type ProviderAttempt = { name: string; execute: () => AsyncGenerator<string, void, unknown> };
    const providers: ProviderAttempt[] = [];

    // System prompts for OpenAI/Claude (skipped if skipSystemPrompt)
    const openaiSystemPrompt = skipSystemPrompt ? undefined : this.injectLanguageInstruction(OPENAI_SYSTEM_PROMPT);
    const claudeSystemPrompt = skipSystemPrompt ? undefined : this.injectLanguageInstruction(CLAUDE_SYSTEM_PROMPT);

    // Get auto-discovered text model IDs from ModelVersionManager
    const textOpenAI = this.modelVersionManager.getTextTieredModels(TextModelFamily.OPENAI).tier1;
    const textGeminiFlash = this.modelVersionManager.getTextTieredModels(TextModelFamily.GEMINI_FLASH).tier1;
    const textGeminiPro = this.modelVersionManager.getTextTieredModels(TextModelFamily.GEMINI_PRO).tier1;
    const textClaude = this.modelVersionManager.getTextTieredModels(TextModelFamily.CLAUDE).tier1;
    const textGroq = this.modelVersionManager.getTextTieredModels(TextModelFamily.GROQ).tier1;

    if (isMultimodal) {
      // MULTIMODAL PROVIDER ORDER: [Natively] -> OpenAI -> Gemini Flash -> Claude -> Gemini Pro -> Groq Scout 4
      if (this.hasNatively()) {
        providers.push({ name: 'Natively API', execute: () => this.streamWithNatively(userContent, openaiSystemPrompt, imagePaths) });
      }
      if (this.openaiClient) {
        providers.push({ name: `OpenAI (${textOpenAI})`, execute: () => this.streamWithOpenaiMultimodal(userContent, imagePaths!, openaiSystemPrompt, textOpenAI) });
      }
      if (this.client) {
        providers.push({ name: `Gemini Flash (${textGeminiFlash})`, execute: () => this.streamWithGeminiModel(combinedMessages.gemini, textGeminiFlash, imagePaths) });
      }
      if (this.claudeClient) {
        providers.push({ name: `Claude (${textClaude})`, execute: () => this.streamWithClaudeMultimodal(userContent, imagePaths!, claudeSystemPrompt, textClaude) });
      }
      if (this.client) {
        providers.push({ name: `Gemini Pro (${textGeminiPro})`, execute: () => this.streamWithGeminiModel(combinedMessages.gemini, textGeminiPro, imagePaths) });
      }
      if (this.groqClient) {
        providers.push({ name: `Groq (meta-llama/llama-4-scout-17b-16e-instruct)`, execute: () => this.streamWithGroqMultimodal(userContent, imagePaths!, openaiSystemPrompt) });
      }
    } else {
      // TEXT-ONLY PROVIDER ORDER: [Natively] → Groq → OpenAI → Claude → Gemini Flash → Gemini Pro
      if (this.hasNatively()) {
        providers.push({ name: 'Natively API', execute: () => this.streamWithNatively(userContent, openaiSystemPrompt) });
      }
      if (this.groqClient) {
        providers.push({ name: `Groq (${textGroq})`, execute: () => this.streamWithGroq(combinedMessages.groq, textGroq) });
      }
      if (this.openaiClient) {
        providers.push({ name: `OpenAI (${textOpenAI})`, execute: () => this.streamWithOpenai(userContent, openaiSystemPrompt, textOpenAI) });
      }
      if (this.claudeClient) {
        providers.push({ name: `Claude (${textClaude})`, execute: () => this.streamWithClaude(userContent, claudeSystemPrompt, textClaude) });
      }
      if (this.client) {
        providers.push({ name: `Gemini Flash (${textGeminiFlash})`, execute: () => this.streamWithGeminiModel(combinedMessages.gemini, textGeminiFlash) });
        providers.push({ name: `Gemini Pro (${textGeminiPro})`, execute: () => this.streamWithGeminiModel(combinedMessages.gemini, textGeminiPro) });
      }
    }

    if (providers.length === 0) {
      yield "No AI providers configured. Please add at least one API key in Settings.";
      return;
    }

    // ============================================================
    // PRIORITIZE USER'S SELECTED PROVIDER
    // Ensure the model the user selected handles the request first
    // before falling back to others.
    // ============================================================
    const currentFamilyLabel = this.currentModelId === 'natively' ? 'Natively'
      : this.isClaudeModel(this.currentModelId) ? 'Claude'
        : this.isOpenAiModel(this.currentModelId) ? 'OpenAI'
          : this.isGroqModel(this.currentModelId) ? 'Groq'
            : this.isGeminiModel(this.currentModelId) ? 'Gemini'
              : '';

    if (currentFamilyLabel) {
      providers.sort((a, b) => {
        if (a.name.startsWith(currentFamilyLabel) && !b.name.startsWith(currentFamilyLabel)) return -1;
        if (!a.name.startsWith(currentFamilyLabel) && b.name.startsWith(currentFamilyLabel)) return 1;
        return 0;
      });
    }

    // Natively is always first when configured, regardless of which model is selected.
    // The sort above may have displaced it — restore it to position 0.
    if (this.hasNatively() && providers[0]?.name !== 'Natively API') {
      const idx = providers.findIndex(p => p.name === 'Natively API');
      if (idx > 0) {
        const [entry] = providers.splice(idx, 1);
        providers.unshift(entry);
      }
    }

    // ============================================================
    // RELENTLESS RETRY: Try all providers, then retry entire chain
    // with exponential backoff. Max 2 full rotations.
    // ============================================================
    const MAX_FULL_ROTATIONS = 3;

    for (let rotation = 0; rotation < MAX_FULL_ROTATIONS; rotation++) {
      if (rotation > 0) {
        const backoffMs = 1000 * rotation;
        console.log(`[LLMHelper] 🔄 Starting rotation ${rotation + 1}/${MAX_FULL_ROTATIONS} after ${backoffMs}ms backoff...`);
        await this.delay(backoffMs);
      }

      for (let i = 0; i < providers.length; i++) {
        const provider = providers[i];
        try {
          console.log(`[LLMHelper] ${rotation === 0 ? '🚀' : '🔁'} Attempting ${provider.name}...`);
          yield* provider.execute();
          console.log(`[LLMHelper] ✅ ${provider.name} stream completed successfully`);
          return; // SUCCESS — exit immediately
        } catch (err: any) {
          console.warn(`[LLMHelper] ⚠️ ${provider.name} failed: ${err.message}`);
          // Continue to next provider
        }
      }
    }

    // Truly exhausted after all rotations
    console.error(`[LLMHelper] ❌ All providers exhausted after ${MAX_FULL_ROTATIONS} rotations`);
    yield "All AI services are currently unavailable. Please check your API keys and try again.";
  }

  /**
   * Universal Stream Chat - Routes to correct provider based on currentModelId
   */
  public async * streamChat(
    message: string,
    imagePaths?: string[],
    context?: string,
    systemPromptOverride?: string, // Optional override (defaults to HARD_SYSTEM_PROMPT)
    ignoreKnowledgeMode: boolean = false,
    // Optional per-call model override — routes THIS call to a specific model
    // without mutating the persisted selection. Used to force screenshot/vision
    // questions onto Gemma 4 31B regardless of the dropdown pick.
    modelOverride?: string,
    // The interviewer's actual question, for the knowledge orchestrator. The
    // composed `message` carries prior suggestions and framing; classifying
    // that kept every technical question in the negotiation path.
    knowledgeQuestion?: string,
    // Cancels the screenshot chain's in-flight request (a close, a newer question): a consumer's
    // .return() would queue behind the pending first-token wait. Heard by the chain only.
    abortSignal?: AbortSignal,
  ): AsyncGenerator<string, void, unknown> {

    // Preserve the caller's raw argument before knowledge-mode/active-mode
    // injection below may rewrite systemPromptOverride — the Gemma branch further
    // down needs to know whether the immediate caller explicitly asked for a
    // specific prompt (e.g. CODE_HINT_PROMPT), as opposed to it being defaulted.
    const callerSystemPromptOverride = systemPromptOverride;
    noteAnswerImages(imagePaths);

    // ============================================================
    // KNOWLEDGE MODE INTERCEPT (Streaming)
    // ============================================================
    if (!ignoreKnowledgeMode && this.knowledgeOrchestrator?.isKnowledgeMode()) {
      try {
        // Feed to depth scorer only (not negotiation tracker) — mirrors non-streaming path fix.
        this.knowledgeOrchestrator.feedForDepthScoring(message);

        const knowledgeResult = await this.knowledgeOrchestrator.processQuestion(knowledgeQuestion ?? message);
        if (knowledgeResult) {
          // Fix 1: short-circuit for live negotiation coaching — bypass second LLM call
          if (knowledgeResult.liveNegotiationResponse) {
            yield JSON.stringify({ __negotiationCoaching: knowledgeResult.liveNegotiationResponse });
            return;
          }
          // Intro question shortcut — yield generated response directly
          if (knowledgeResult.isIntroQuestion && knowledgeResult.introResponse) {
            console.log('[LLMHelper] Knowledge mode (stream): returning generated intro response');
            yield knowledgeResult.introResponse;
            return;
          }
          // Inject knowledge system prompt — a verbal caller keeps its own plus the identity line
          // (knowledgePromptBudget.ts); the résumé reaches it through the context block below.
          if (knowledgeResult.systemPromptInjection) {
            systemPromptOverride = keepVerbalPrompt(callerSystemPromptOverride, knowledgeResult.systemPromptInjection, knowledgeResult.identityHeader);
          }
          // Inject knowledge context
          if (knowledgeResult.contextBlock) {
            context = context
              ? `${knowledgeResult.contextBlock}\n\n${context}`
              : knowledgeResult.contextBlock;
          }
        }
      } catch (knowledgeError: any) {
        console.warn('[LLMHelper] Knowledge mode (stream) processing failed, falling back:', knowledgeError.message);
      }
    }

    // ============================================================
    // ACTIVE MODE INJECTION (Context + System Prompt Suffix)
    // ============================================================
    try {
      const { ModesManager } = require('./services/ModesManager');
      const modesMgr = ModesManager.getInstance();
      const modePromptSuffix = modesMgr.getActiveModeSystemPromptSuffix();
      const modeContextBlock = modesMgr.buildActiveModeContextBlock();

      // The verbal path keeps its own prompt (knowledgePromptBudget.ts): the General mode's
      // prompt asks for a "full working code block" on coding questions, and flight s50b
      // spoke 5 of 20 answers as code because of it. The mode's CONTEXT block below still goes in.
      if (modePromptSuffix) {
        // Mode prompt supplements the base prompt — preserves KO profile intelligence if already set
        const baseForMode = systemPromptOverride || HARD_SYSTEM_PROMPT;
        const withMode = withActiveModePrompt(baseForMode, modePromptSuffix, callerSystemPromptOverride);
        if (withMode !== baseForMode) systemPromptOverride = withMode;
      }

      if (modeContextBlock) {
        // Guard combined context size: KO block + mode block must not exceed 60KB to protect
        // the token budget for the actual user question.
        const existingLen = context?.length ?? 0;
        const COMBINED_CTX_CAP = 60_000;
        if (existingLen + modeContextBlock.length > COMBINED_CTX_CAP) {
          const available = Math.max(0, COMBINED_CTX_CAP - existingLen);
          const trimmed = available > 0 ? modeContextBlock.slice(0, available) + '\n[...mode context truncated]' : '';
          console.warn(`[LLMHelper] Combined context exceeded ${COMBINED_CTX_CAP} chars — mode context trimmed`);
          if (trimmed) context = context ? `${trimmed}\n\n${context}` : trimmed;
        } else {
          context = context ? `${modeContextBlock}\n\n${context}` : modeContextBlock;
        }
      }
    } catch (_modeErr: any) {
      console.warn('[LLMHelper] ModesManager injection failed (non-fatal):', _modeErr?.message);
    }

    // Preparation
    const isMultimodal = !!(imagePaths?.length);

    // Custom notes reach every answer here, hands-free ones included — before, only
    // generateSuggestion carried them. Appended after the knowledge/mode injection so a
    // swapped-in knowledge prompt keeps them. Providers without an override keep their own
    // prompts (unchanged); the verbal path always passes one. See llm/userContext.ts.
    const notesBlock = userContextBlock(this.customNotes);
    if (notesBlock) {
      if (systemPromptOverride) systemPromptOverride = `${systemPromptOverride}${notesBlock}`;
      console.log(`[LLMHelper] <user_context> appended to the system prompt (${this.customNotes.trim().length} chars)`);
    }

    // Determine the system prompt to use
    // logic: if override provided, use it. otherwise use HARD_SYSTEM_PROMPT (which is the universal base)
    const baseSystemPrompt = systemPromptOverride || `${HARD_SYSTEM_PROMPT}${notesBlock}`;
    const finalSystemPrompt = this.injectLanguageInstruction(baseSystemPrompt);

    // Helper to build combined user message.
    // When context was pre-structured by the IPC RAG enrichment (starts with
    // "MEETING CONTEXT"), preserve its labels as-is. Otherwise wrap with CONTEXT:.
    const userContent = context
      ? context.trimStart().startsWith('MEETING CONTEXT')
        ? `${context}\n\nUSER QUESTION:\n${message}`
        : `CONTEXT:\n${context}\n\nUSER QUESTION:\n${message}`
      : message;

    // GROQ FAST TEXT OVERRIDE (Text-Only)
    // Two paths: local Groq key → call Groq directly; Natively API only → send fast_mode:true
    // to the server so it routes to its internal Groq pool (llama-3.3-70b-versatile).
    if (this.groqFastTextMode && !isMultimodal) {
      if (this.groqClient) {
        console.log(`[LLMHelper] ⚡️ Groq Fast Text Mode Active (Streaming). Routing to local Groq...`);
        try {
          const groqSystem = systemPromptOverride || GROQ_SYSTEM_PROMPT;
          const finalGroqSystem = this.injectLanguageInstruction(groqSystem);
          if (carriesSpokenBudget(callerSystemPromptOverride)) {
            yield* this.streamWithGroq(userContent, this.currentModelId, finalGroqSystem);
            return;
          }
          const groqFullMessage = `${finalGroqSystem}\n\n${userContent}`;
          yield* this.streamWithGroq(groqFullMessage, this.currentModelId);
          return;
        } catch (e: any) {
          console.warn("[LLMHelper] Groq Fast Text streaming failed, falling back:", e.message);
        }
        // Local Groq failed — fall through to Natively if available
      }
      if (this.hasNatively()) {
        // streamWithNatively → generateWithNatively → sends fast_mode:true → server Groq pool
        console.log(`[LLMHelper] ⚡️ Groq Fast Text Mode Active (Streaming). Routing to Natively server Groq pool...`);
        try {
          yield* this.streamWithNatively(userContent, finalSystemPrompt);
          return;
        } catch (e: any) {
          console.warn("[LLMHelper] Natively fast-mode failed, falling back:", e.message);
        }
      }
    }

    // 1. Ollama Streaming
    if (this.useOllama) {
      yield* this.streamWithOllama(message, context, finalSystemPrompt, imagePaths);
      return;
    }

    // 2a. CustomProvider (switchToCustom path) — full SSE-capable streaming
    if (this.customProvider) {
      yield* this.streamWithCustom(message, context, imagePaths, finalSystemPrompt);
      return;
    }

    // 2b. Custom Provider Streaming (via cURL - Non-streaming fallback for now)
    if (this.activeCurlProvider) {
      const response = await this.executeCustomProvider(
        this.activeCurlProvider.curlCommand,
        userContent,
        finalSystemPrompt,
        message,
        context || "",
        imagePaths?.[0]
      );
      yield response;
      return;
    }

    // 3. Cloud Provider Routing

    // OpenAI
    if (this.isOpenAiModel(this.currentModelId) && this.openaiClient) {
      const openAiSystem = systemPromptOverride || OPENAI_SYSTEM_PROMPT;
      const finalOpenAiSystem = this.injectLanguageInstruction(openAiSystem);
      if (isMultimodal && imagePaths) {
        yield* this.streamWithOpenaiMultimodal(userContent, imagePaths, finalOpenAiSystem);
      } else {
        yield* this.streamWithOpenai(userContent, finalOpenAiSystem);
      }
      return;
    }

    // Claude
    if (this.isClaudeModel(this.currentModelId) && this.claudeClient) {
      const claudeSystem = systemPromptOverride || CLAUDE_SYSTEM_PROMPT;
      const finalClaudeSystem = this.injectLanguageInstruction(claudeSystem);
      if (isMultimodal && imagePaths) {
        yield* this.streamWithClaudeMultimodal(userContent, imagePaths, finalClaudeSystem);
      } else {
        yield* this.streamWithClaude(userContent, finalClaudeSystem);
      }
      return;
    }

    // Groq (Text + Multimodal)
    if (this.isGroqModel(this.currentModelId) && this.groqClient) {
      if (isMultimodal && imagePaths) {
        // Route multimodal to Groq Llama 4 Scout (vision-capable)
        const groqSystem = systemPromptOverride || OPENAI_SYSTEM_PROMPT;
        const finalGroqSystem = this.injectLanguageInstruction(groqSystem);
        yield* this.streamWithGroqMultimodal(userContent, imagePaths, finalGroqSystem);
        return;
      }
      // Text-only Groq
      const groqSystem = systemPromptOverride ? baseSystemPrompt : GROQ_SYSTEM_PROMPT;
      const finalGroqSystem = this.injectLanguageInstruction(groqSystem);
      // The verbal path sends its prompt as the system message, as the Gemini branch does.
      if (carriesSpokenBudget(callerSystemPromptOverride)) {
        yield* this.streamWithGroq(userContent, this.currentModelId, finalGroqSystem);
        return;
      }
      const groqFullMessage = `${finalGroqSystem}\n\n${userContent}`;
      yield* this.streamWithGroq(groqFullMessage, this.currentModelId);
      return;
    }

    // 3b. Natively API
    if (this.currentModelId === 'natively') {
      const { CredentialsManager } = require('./services/CredentialsManager');
      const nativelyKey = CredentialsManager.getInstance().getNativelyApiKey();
      if (nativelyKey) {
        try {
          const response = await this.generateWithNatively(userContent, finalSystemPrompt, imagePaths);
          yield response;
          return;
        } catch (err: any) {
          console.warn('[LLMHelper] Natively API failed in streamChat, trying Groq fallback:', err.message);
          // Try Groq before Gemini — Groq key is more commonly available
          if (this.groqClient) {
            try {
              if (isMultimodal && imagePaths) {
                const groqSystem = systemPromptOverride || OPENAI_SYSTEM_PROMPT;
                const finalGroqSystem = this.injectLanguageInstruction(groqSystem);
                yield* this.streamWithGroqMultimodal(userContent, imagePaths, finalGroqSystem);
              } else {
                const groqSystem = systemPromptOverride ? baseSystemPrompt : GROQ_SYSTEM_PROMPT;
                const finalGroqSystem = this.injectLanguageInstruction(groqSystem);
                yield* this.streamWithGroq(`${finalGroqSystem}\n\n${userContent}`); // intentional: emergency fallback waterfall — use stable GROQ_MODEL baseline, not currentModelId
              }
              return;
            } catch (groqErr: any) {
              console.warn('[LLMHelper] Groq fallback also failed, trying Gemini:', groqErr.message);
            }
          }
          // Fall through to Gemini
        }
      }
      // No key or all fallbacks failed — fall through to Gemini
    }

    // 4. Gemini Routing & Fallback
    if (this.client) {
      const fullMsg = `${finalSystemPrompt}\n\n${userContent}`;

      // Per-call override (e.g. screenshots forced to Gemma 4 31B) takes
      // precedence over the persisted dropdown selection for THIS call only.
      // Any answer that carries an image (typed chat, what-to-answer, code hint, brainstorm) takes the
      // screenshot chain, whatever the dropdown says; providers that handle images above are untouched.
      const activeModelId = modelOverride ?? (isMultimodal ? SCREENSHOT_CHAIN_MODEL : this.currentModelId);

      // Gemma 4+ — use guarded path with TTFT watchdog + fallback chain.
      // Send the system prompt as systemInstruction (cacheable, doesn't teach the
      // model the forbidden-label vocabulary) and pass only the user content as
      // the user message. Massive TTFT + quality win on Gemma 4.
      // Defaults to the minimal interview prompt (TTFT-critical live-interview
      // path) unless the caller explicitly passed its own systemPromptOverride
      // (e.g. CODE_HINT_PROMPT, BRAINSTORM_MODE_PROMPT) — see resolveGemmaSystemPrompt.
      // (streamWithGemmaGuarded also emits the __model_source:Gemma 4__ sentinel
      // → the chat bubble shows the model attribution beside TTFT.)
      if (activeModelId === SCREENSHOT_CHAIN_MODEL) {
        const chainSystem = this.injectLanguageInstruction(resolveGemmaSystemPrompt(callerSystemPromptOverride, baseSystemPrompt));
        yield* this.streamScreenshotChain(userContent, imagePaths, chainSystem, abortSignal);
        return;
      }
      if (activeModelId.startsWith('gemma-')) {
        const gemmaSystemPrompt = resolveGemmaSystemPrompt(callerSystemPromptOverride, baseSystemPrompt);
        const interviewSystem = this.injectLanguageInstruction(gemmaSystemPrompt);
        // Budget arg omitted — streamWithGemmaGuarded picks text vs vision based on imagePaths.
        yield* this.streamWithGemmaGuarded(userContent, activeModelId, imagePaths, undefined, interviewSystem);
        return;
      }

      // Other Gemini models — direct or race.
      // These get the SAME caller-specific style suffix the Gemma branch gets
      // (resolveStyleSuffix is the shared source of truth). Until 2026-07-30 they
      // did not, and since CredentialsManager defaults everyone to
      // gemini-3.1-flash-lite, the coding path shipped with no framing rule and
      // no Pythonic rule for almost every user: measured 0/4 correct framing and
      // 13/15 executable vs 15/15 once the suffix is applied. See CODING_STYLE_SUFFIX.
      if (this.isGeminiModel(activeModelId)) {
        const styleSuffix = resolveStyleSuffix(callerSystemPromptOverride);
        // The verbal path sends its prompt as systemInstruction, as the Gemma branch does.
        // Measured 2026-09-11 (20 scenario50 questions, gemini-3.1-flash-lite, the app's
        // own prompt and résumé context): 17 of 20 acceptable as systemInstruction, 11 of
        // 20 with the same text pasted into the user turn — inlined, the résumé's AWS facts
        // leaked into Azure answers. Other callers (coding, typed chat) keep the inlined
        // form they were measured with.
        if (carriesSpokenBudget(callerSystemPromptOverride)) {
          const verbalSystem = `${finalSystemPrompt}${styleSuffix}`;
          // A flight may point the VERBAL answer at the other Flash Lite, but only with NATIVELY_VERBAL_HEDGE=0
          // (the hedge takes either alike; only a pre-token redirect after both legs fail starts with the one
          // it does not name). Resolved here, before the capture, so the recorded prompt names
          // the RESOLVED primary, not the leg that won — the offline twin replays these bytes.
          const verbalModel = verbalPrimaryModel(activeModelId, VERBAL_PRIMARY_MODELS);
          // Off unless the flight harness asks for it — see promptCapture.
          capturePrompt({ model: verbalModel, system: verbalSystem, user: userContent });
          // The technical verbal route: same stall race as the behavioral route, so a
          // Google-side first-token stall (s50h: 44 s and 60 s) is answered by the other
          // Flash Lite instead of waited out.
          yield* this.streamGeminiWithStallFallback(userContent, verbalModel, imagePaths, verbalSystem, false, abortSignal);   // bundle-2: the answer's cap / supersede signal
          return;
        }
        const geminiMsg = styleSuffix ? `${finalSystemPrompt}${styleSuffix}\n\n${userContent}` : fullMsg;
        yield* this.streamWithGeminiModel(geminiMsg, activeModelId, imagePaths, undefined, undefined, dropdownThinking(activeModelId));
        return;
      }

      // Race strategy (default when no specific Gemini model selected)
      yield* this.streamWithGeminiParallelRace(fullMsg, imagePaths);
      return;
    }

    // 5. Last-resort: Natively API (if user has a key but no cloud provider configured)
    if (this.hasNatively()) {
      try {
        yield* this.streamWithNatively(userContent, finalSystemPrompt, imagePaths);
        return;
      } catch (e: any) {
        console.warn('[LLMHelper] Natively last-resort fallback failed:', e.message);
      }
    }

    throw new Error("No AI provider configured. Please add at least one API key in Settings.");
  }

  /**
   * Fake-stream for Natively API (non-streaming endpoint).
   * Yields the full response in small word-batches so the UI typing effect still plays.
   * Throws on empty response so the fallback chain tries the next provider.
   */
  private async * streamWithNatively(userContent: string, systemPrompt?: string, imagePaths?: string[]): AsyncGenerator<string, void, unknown> {
    // ── REAL SSE STREAM (replaces the fake word-by-word simulation) ──────────
    // Previous implementation called generateWithNatively() (blocking, waited for
    // the full response), then drip-fed words with setTimeout delays — pure theater.
    // This version opens a streaming fetch and yields tokens as the server generates
    // them, cutting time-to-first-token from ~3s to ~80ms.
    let nativelyKey = this.nativelyKey;
    if (!nativelyKey) {
      const { CredentialsManager } = require('./services/CredentialsManager');
      nativelyKey = CredentialsManager.getInstance().getNativelyApiKey() || null;
    }
    if (!nativelyKey) throw new Error('Natively API key not set');

    const body: Record<string, unknown> = {
      messages: [{ role: 'user', content: userContent }],
      stream: true,
    };
    if (this.groqFastTextMode) body.fast_mode = true;
    if (systemPrompt) body.system = systemPrompt;
    if (this.aiResponseLanguage && this.aiResponseLanguage !== 'English') {
      body.language = this.aiResponseLanguage; // 'auto' is forwarded — server handles it
    }

    // Attach images — the server routes image requests to the appropriate provider
    if (imagePaths?.length) {
      const images: { mime_type: string; data: string }[] = [];
      for (const p of imagePaths) {
        if (fs.existsSync(p)) {
          const imageData = await fs.promises.readFile(p);
          images.push({ mime_type: 'image/png', data: imageData.toString('base64') });
        }
      }
      if (images.length) body.images = images;
    }

    // When the key is the trial sentinel, authenticate with the real trial token.
    const streamHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
      'Accept': 'text/event-stream',
    };
    if (nativelyKey === '__trial__') {
      const { CredentialsManager } = require('./services/CredentialsManager');
      const trialToken = CredentialsManager.getInstance().getTrialToken();
      if (!trialToken) throw new Error('Trial token not found');
      streamHeaders['x-trial-token'] = trialToken;
    } else {
      streamHeaders['x-natively-key'] = nativelyKey;
    }

    // 60s timeout covers worst-case: max-token Gemini Pro response streamed over a slow connection.
    // This is intentionally longer than the non-streaming 25s timeout.
    const response = await fetch('https://api.natively.software/v1/chat', {
      method: 'POST',
      headers: streamHeaders,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
    });

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}) as Record<string, unknown>);
      throw new Error(`Natively API ${response.status}: ${(errData as any).error || 'unknown'}`);
    }

    // Parse the SSE response body incrementally.
    // Protocol: each line starting with "data: " carries a JSON payload.
    //   data: {"delta":"token","model":"llama-3.3-70b"}
    //   data: [DONE]
    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    let buf = '';

    try {
      outer: while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buf += decoder.decode(value, { stream: true });
        const lines = buf.split('\n');
        buf = lines.pop()!;  // last line may be incomplete — carry it to next chunk

        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          const payload = line.slice(6).trim();
          if (payload === '[DONE]') break outer;

          let chunk: any;
          try { chunk = JSON.parse(payload); } catch { continue; }

          if (chunk.error) throw new Error(`Server error: ${chunk.error}`);
          if (typeof chunk.delta === 'string' && chunk.delta) yield chunk.delta;
        }
      }
    } finally {
      try { reader.cancel(); } catch { }  // release the fetch connection cleanly
    }
  }

  /**
   * Stream response from Groq
   */
  private async * streamWithGroq(fullMessage: string, modelId: string = GROQ_MODEL, systemPrompt?: string): AsyncGenerator<string, void, unknown> {
    if (!this.groqClient) throw new Error("Groq client not initialized");

    // A caller that passes systemPrompt gets it as the system message and fullMessage as the
    // user turn (the verbal path); the others keep their single inlined user message.
    const messages: Array<{ role: 'system' | 'user'; content: string }> = systemPrompt
      ? [{ role: "system", content: systemPrompt }, { role: "user", content: fullMessage }]
      : [{ role: "user", content: fullMessage }];
    const stream = await this.groqClient.chat.completions.create({
      model: modelId,
      messages,
      stream: true,
      temperature: 0.4,
      max_tokens: 8192,
    });

    for await (const chunk of stream) {
      const content = chunk.choices[0]?.delta?.content;
      if (content) {
        yield content;
      }
    }
  }

  /**
   * Stream multimodal (image + text) response from Groq using Llama 4 Scout as a last resort
   */
  private async * streamWithGroqMultimodal(userMessage: string, imagePaths: string[], systemPrompt?: string): AsyncGenerator<string, void, unknown> {
    if (!this.groqClient) throw new Error("Groq client not initialized");

    const messages: any[] = [];
    if (systemPrompt) {
      messages.push({ role: "system", content: systemPrompt });
    }

    const contentParts: any[] = [{ type: "text", text: userMessage }];
    for (const p of imagePaths) {
      if (fs.existsSync(p)) {
        // Process image: resize to max 1536px + JPEG 80% to stay within Groq's request size limit
        const { mimeType, data } = await this.processImage(p);
        contentParts.push({ type: "image_url", image_url: { url: `data:${mimeType};base64,${data}` } });
      }
    }
    messages.push({ role: "user", content: contentParts });

    const stream = await this.groqClient.chat.completions.create({
      model: "meta-llama/llama-4-scout-17b-16e-instruct",
      messages,
      stream: true,
      max_tokens: 8192,
      temperature: 1,
      top_p: 1,
      stop: null
    });

    for await (const chunk of stream) {
      const content = chunk.choices[0]?.delta?.content;
      if (content) {
        yield content;
      }
    }
  }

  /**
   * Stream response from OpenAI with proper system/user message separation
   */
  private async * streamWithOpenai(userMessage: string, systemPrompt?: string, modelId?: string): AsyncGenerator<string, void, unknown> {
    if (!this.openaiClient) throw new Error("OpenAI client not initialized");

    // Use explicit override, then currentModelId if it's an OpenAI model, else baseline constant
    const model = modelId || (this.isOpenAiModel(this.currentModelId) ? this.currentModelId : OPENAI_MODEL);

    const messages: any[] = [];
    if (systemPrompt) {
      messages.push({ role: "system", content: systemPrompt });
    }
    messages.push({ role: "user", content: userMessage });

    const stream = await this.openaiClient.chat.completions.create({
      model,
      messages,
      stream: true,
      max_completion_tokens: model.toLowerCase().includes('claude') ? this.getClaudeMaxOutput(model) : MAX_OUTPUT_TOKENS,
    });

    for await (const chunk of stream) {
      const content = chunk.choices[0]?.delta?.content;
      if (content) {
        yield content;
      }
    }
  }

  /**
   * Stream response from Claude with proper system/user message separation
   */
  private async * streamWithClaude(userMessage: string, systemPrompt?: string, modelId?: string): AsyncGenerator<string, void, unknown> {
    if (!this.claudeClient) throw new Error("Claude client not initialized");

    // Use explicit override, then currentModelId if it's a Claude model, else baseline constant
    const model = modelId || (this.isClaudeModel(this.currentModelId) ? this.currentModelId : CLAUDE_MODEL);

    const stream = await this.claudeClient.messages.stream({
      model,
      max_tokens: this.getClaudeMaxOutput(model),
      ...(systemPrompt ? { system: systemPrompt } : {}),
      messages: [{ role: "user", content: userMessage }],
    });

    for await (const event of stream) {
      if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
        yield event.delta.text;
      }
    }
  }

  /**
   * Stream multimodal (image + text) response from OpenAI with system/user separation
   */
  private async * streamWithOpenaiMultimodal(userMessage: string, imagePaths: string[], systemPrompt?: string, modelId?: string): AsyncGenerator<string, void, unknown> {
    if (!this.openaiClient) throw new Error("OpenAI client not initialized");

    // Use explicit override, then currentModelId if it's an OpenAI model, else baseline constant
    const model = modelId || (this.isOpenAiModel(this.currentModelId) ? this.currentModelId : OPENAI_MODEL);

    const messages: any[] = [];
    if (systemPrompt) {
      messages.push({ role: "system", content: systemPrompt });
    }

    const contentParts: any[] = [{ type: "text", text: userMessage }];
    for (const p of imagePaths) {
      if (fs.existsSync(p)) {
        const imageData = await fs.promises.readFile(p);
        contentParts.push({ type: "image_url", image_url: { url: `data:image/png;base64,${imageData.toString("base64")}` } });
      }
    }
    messages.push({ role: "user", content: contentParts });

    const stream = await this.openaiClient.chat.completions.create({
      model,
      messages,
      stream: true,
      max_completion_tokens: model.toLowerCase().includes('claude') ? this.getClaudeMaxOutput(model) : MAX_OUTPUT_TOKENS,
    });

    for await (const chunk of stream) {
      const content = chunk.choices[0]?.delta?.content;
      if (content) {
        yield content;
      }
    }
  }

  /**
   * Stream multimodal (image + text) response from Claude with system/user separation
   */
  private async * streamWithClaudeMultimodal(userMessage: string, imagePaths: string[], systemPrompt?: string, modelId?: string): AsyncGenerator<string, void, unknown> {
    if (!this.claudeClient) throw new Error("Claude client not initialized");

    // Use explicit override, then currentModelId if it's a Claude model, else baseline constant
    const model = modelId || (this.isClaudeModel(this.currentModelId) ? this.currentModelId : CLAUDE_MODEL);

    const imageContentParts: any[] = [];
    for (const p of imagePaths) {
      if (fs.existsSync(p)) {
        const imageData = await fs.promises.readFile(p);
        imageContentParts.push({
          type: "image",
          source: {
            type: "base64",
            media_type: "image/png",
            data: imageData.toString("base64")
          }
        });
      }
    }

    const stream = await this.claudeClient.messages.stream({
      model,
      max_tokens: this.getClaudeMaxOutput(model),
      ...(systemPrompt ? { system: systemPrompt } : {}),
      messages: [{
        role: "user",
        content: [
          ...imageContentParts,
          { type: "text", text: userMessage }
        ]
      }],
    });

    for await (const event of stream) {
      if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
        yield event.delta.text;
      }
    }
  }

  /**
   * Stream response from a specific Gemini model
   */
  /**
   * Belt-and-braces filter for plain-text CoT leaks (no <think> tags).
   * If a streamed line *starts* with a known meta-narration phrase, drop the
   * whole line. Operates buffered-by-line so partial chunks don't false-flag.
   * Gemma path only.
   */
  private async * filterPlainTextLeaks(
    source: AsyncGenerator<string, void, unknown>
  ): AsyncGenerator<string, void, unknown> {
    const LEAK_PREFIXES = /^(Self-Correction|Wait, the instructions|Final Polish|Final Structure|Output Shape:|Constraint Checklist:|Self-Correction during drafting|Approach:|Draft:|Thinking:)/i;
    let buf = '';
    for await (const chunk of source) {
      buf += chunk;
      const lines = buf.split('\n');
      buf = lines.pop() ?? ''; // last (possibly partial) line stays in buffer
      for (const line of lines) {
        if (LEAK_PREFIXES.test(line.trimStart())) continue; // drop
        yield line + '\n';
      }
    }
    if (buf && !LEAK_PREFIXES.test(buf.trimStart())) yield buf;
  }

  private async * filterThinkingTokens(
    source: AsyncGenerator<string, void, unknown>
  ): AsyncGenerator<string, void, unknown> {
    let carry = '';
    for await (const chunk of source) {
      const combined = carry + chunk;
      // Remove complete <think>...</think> and <thinking>...</thinking> blocks
      const stripped = combined.replace(/<think(?:ing)?>[\s\S]*?<\/think(?:ing)?>/gi, '');
      // Hold up to 20 chars at end in case a tag spans chunk boundary
      const tail = stripped.slice(-20);
      const partialTag = tail.match(/<\/?think/i);
      if (partialTag) {
        const safeEnd = stripped.length - 20 + partialTag.index!;
        carry = stripped.slice(safeEnd);
        const safe = stripped.slice(0, safeEnd);
        if (safe) yield safe;
      } else {
        carry = '';
        if (stripped) yield stripped;
      }
    }
    if (carry) {
      const final = carry.replace(/<think(?:ing)?>[\s\S]*?<\/think(?:ing)?>/gi, '');
      if (final) yield final;
    }
  }

  /**
   * The screenshot answer chain (user request 2026-10-18): gemini-3.5-flash-lite (HIGH), and only if it
   * FAILS gemini-3.1-flash-lite (LOW), and only if that fails gemma-4-31b-it (the path screenshots took
   * before, with its own retries and Flash handover). Sequential, never a race: each next model starts after
   * the one before it has failed, so a screenshot costs one request unless something went wrong. A failure
   * is an error, an empty stream (RECITATION / safety block) or no first content within screenshotFirstTokenTimeoutMs()
   * (15 s); a stalled request is aborted before the next model starts. An error after
   * the first token is not a fallback case: the words already spoken stand, as in the stall race. Levels come
   * from streamWithGeminiModel's own plumbing (LOW, which thinkingLevelForModel maps to HIGH for 3.5-lite).
   * The images go to every model through the same call. The winner is announced as
   * `__model_source:<model>__` (no "_" in the label), Gemma by streamWithGemmaGuarded's own sentinel.
   *
   * 27 Dec 2026, NATIVELY_QWEN_SCREENSHOT (default on): the local Qwen4 (`qwen-local`) sits between 3.1-lite and Gemma. It starts when both
   * Flash Lites have failed, or BESIDE them when there is no first word QWEN_SCREENSHOT_START_MS after the question; the first real text
   * wins and the others are aborted. Gemma starts only after all three have failed. See screenshotQwenLeg for when Qwen4 declines.
   */
  private async * streamScreenshotChain(
    userContent: string,
    imagePaths: string[] | undefined,
    systemInstruction: string,
    signal?: AbortSignal,
  ): AsyncGenerator<string, void, unknown> {
    // 15 s (was the verbal race's 10 s): the first live screenshot answer, 2026-10-18, took 8.7 s to its first token on
    // 3.5-lite HIGH (2235 thinking tokens); 15 s leaves headroom. See screenshotFirstTokenTimeoutMs in geminiThinking.ts.
    const timeoutMs = screenshotFirstTokenTimeoutMs();
    const t0 = Date.now();
    const qwenOn = qwenScreenshotEnabled();
    // Cuts Google's Flash Lite legs: the caller's close, or Qwen4 writing first.
    const google = new AbortController();
    const onClose = () => google.abort();
    if (signal?.aborted) google.abort(); else signal?.addEventListener('abort', onClose, { once: true });
    type Win = { gen: AsyncGenerator<string, void, unknown>; first: string; model: string };
    // Levels are explicit: HIGH and LOW whatever NATIVELY_GEMINI_THINKING_LEVEL says.
    const legs: Array<[string, GeminiThinkingLevel]> = [[GEMINI_FLASH_FALLBACK_MODEL, 'HIGH'], [GEMINI_FLASH_MODEL, 'LOW']];
    const flashLegs = async (): Promise<Win | null> => { for (const [model, level] of legs) {
      if (google.signal.aborted) return null;   // a close, a newer question, or Qwen4 won: no further leg
      const stop = new AbortController();
      const onAbort = () => stop.abort();
      google.signal.addEventListener('abort', onAbort, { once: true });
      const gen = this.streamWithGeminiModel(userContent, model, imagePaths, systemInstruction, stop.signal, level);
      let timer: NodeJS.Timeout | undefined;
      let first: string | null = null;
      let failure: string | undefined;
      try {
        first = await Promise.race([
          (async () => { for (;;) { const r = await gen.next(); if (r.done) return null; if (r.value) return r.value; } })(),
          new Promise<null>((resolve) => { timer = setTimeout(() => { failure = `no first token in ${timeoutMs}ms`; resolve(null); }, timeoutMs); }),
          new Promise<null>((resolve) => { google.signal.addEventListener('abort', () => resolve(null), { once: true }); }),
        ]);
        if (first === null && !failure) failure = 'empty stream';
      } catch (err: any) {
        failure = err?.message ?? String(err);
      } finally {
        clearTimeout(timer);
      }
      if (first === null) {
        stop.abort();   // a stalled request is cut at once; closing gen would queue behind its pending next()
        if (google.signal.aborted) return null;
        google.signal.removeEventListener('abort', onAbort);
        console.warn(`[LLMHelper] screenshot chain: ${model} failed (${failure}) - trying the next model`);
        continue;
      }
      return { gen, first, model };
    } return null; };

    // Qwen4: one seeker per screenshot. While it is loading or busy (or stopped by a spoken question before its first word) the request
    // waits and is asked again, as long as no model has written and the question is open. `due` settles only with a Qwen4 win.
    const qwenStop = new AbortController();
    let qwenLive = false;   // a request that still can be aborted: only then is there a line to write about it
    let qwen: Promise<Win | null> | null = null;
    let due!: (w: Win) => void;
    const qwenWon = new Promise<Win>((resolve) => { due = resolve; });
    let inFlight = false;   // an attempt is out: Gemma waits for it
    let parked: Array<() => void> = [];
    const park = () => { inFlight = false; for (const f of parked.splice(0)) f(); };
    const untilParked = () => new Promise<null>((resolve) => { if (inFlight) parked.push(() => resolve(null)); else resolve(null); });
    const seekQwen = async (reason: 'no-first-word' | 'both-failed'): Promise<Win | null> => {
      let expired = false;
      const giveUp = setTimeout(() => { expired = true; }, Math.max(0, QWEN_SCREENSHOT_WAIT_MS - (Date.now() - t0)));
      let waiting = '';
      try {
        for (;;) {
          inFlight = true;
          const r = await this.screenshotQwenLeg(reason, userContent, imagePaths, systemInstruction, qwenStop.signal, t0);
          if (r && 'gen' in r) return r;   // not parked: `due` must settle before anyone moves on
          if (!r || qwenStop.signal.aborted) break;
          const { wait } = r as { wait: string };   // this tsconfig is not strict: `in` does not narrow here
          if (wait !== waiting) { waiting = wait; console.log(`[LLMHelper] screenshot qwen: waiting reason=${waiting}`); }
          park();
          await new Promise<void>((resolve) => {
            const wake = () => { clearTimeout(nap); qwenStop.signal.removeEventListener('abort', wake); resolve(); };
            const nap = setTimeout(wake, QWEN_SCREENSHOT_RECHECK_MS);
            qwenStop.signal.addEventListener('abort', wake, { once: true });
          });
          if (qwenStop.signal.aborted) break;
          if (expired) { console.log(`[LLMHelper] screenshot qwen: skipped reason=gave-up-waiting (${waiting})`); break; }
        }
        qwenLive = false;
        park();
        return null;
      } finally {
        clearTimeout(giveUp);
      }
    };
    const startQwen = (reason: 'no-first-word' | 'both-failed') => {
      if (qwen || !qwenOn || google.signal.aborted) return;
      qwenLive = true;
      qwen = seekQwen(reason);
      void qwen.then((w) => { if (w) due(w); });
    };
    const onCloseQwen = () => {
      if (qwenLive) console.log('[LLMHelper] screenshot qwen: aborted reason=closed');
      qwenStop.abort();
    };
    signal?.addEventListener('abort', onCloseQwen, { once: true });
    const timer = qwenOn ? setTimeout(() => startQwen('no-first-word'), QWEN_SCREENSHOT_START_MS) : undefined;
    const closed = new Promise<null>((resolve) => { signal?.addEventListener('abort', () => resolve(null), { once: true }); });
    let flashFailed = false;   // both Flash Lites are over with no word
    const flash = flashLegs().then((w) => { flashFailed = !w && !google.signal.aborted; return w; });
    // Gemma raced beside a waiting Qwen4; its first pull is its label, its second the first words.
    const gemmaStop = new AbortController();
    const firstOfGemma = async (): Promise<Win> => {
      const gen = this.streamWithGemmaGuarded(userContent, 'gemma-4-31b-it', imagePaths, undefined, systemInstruction, false, gemmaStop.signal);
      await gen.next();
      const r = await gen.next();
      if (r.done) throw new Error('screenshot chain: gemma-4-31b-it gave nothing');
      return { gen, first: r.value as string, model: 'Gemma 4' };
    };
    let winner: Win | null;
    try {
      winner = await Promise.race([flash, qwenWon, closed]);
    } finally {
      clearTimeout(timer);
    }
    if (!winner && !signal?.aborted) {   // both Flash Lites are over with no word
      startQwen('both-failed');
      if (qwen) winner = await Promise.race([qwenWon, untilParked(), closed]);
      if (!winner && !signal?.aborted && qwenLive) {   // Qwen4 is waiting for its turn: Gemma is not held back by that
        console.warn('[LLMHelper] screenshot chain: both Flash Lites failed - gemma-4-31b-it');
        const gemma = firstOfGemma();
        const onCloseGemma = () => gemmaStop.abort();
        signal?.addEventListener('abort', onCloseGemma, { once: true });
        winner = await Promise.race([
          qwenWon,
          gemma.catch(async (e) => { const w = await qwen; if (w || signal?.aborted) return w; throw e; }),
          closed,
        ]);
        if (winner?.model !== 'Gemma 4') { gemmaStop.abort(); void gemma.then((w) => w.gen.return(undefined), () => {}); }
      }
    }
    if (signal?.aborted) return;
    if (winner) {
      if (winner.model === 'qwen-local') {
        google.abort();
        void flash.then((w) => w?.gen.return(undefined));   // a Flash Lite that answered in the same tick
        console.log(`[LLMHelper] screenshot qwen: won at ${Date.now() - t0}ms google=${flashFailed ? 'failed' : 'aborted'}`);
      } else {
        if (qwenLive) console.log(`[LLMHelper] screenshot qwen: aborted reason=lost to=${winner.model}`);
        qwenLive = false;
        qwenStop.abort();
        void qwen?.then((w) => w?.gen.return(undefined));   // one that wrote in the same tick
        signal?.removeEventListener('abort', onCloseQwen);
      }
      // Sentinel and first token are yielded outside `yield* gen`: close the parked generator if the consumer stops on either.
      let delivered = false;
      try {
        yield `__model_source:${winner.model}__`;
        yield winner.first;
        delivered = true;
      } finally {
        if (!delivered) { qwenStop.abort(); winner.gen.return(undefined); }
      }
      try {
        yield* winner.gen;
      } catch (e) {
        // The words on screen stand; no other model writes over them.
        if (e instanceof LlamaPreemptedError) {
          // Text is on screen: it stays, and the last line says why it ends here (an error would read as a failure).
          console.log('[LLMHelper] screenshot qwen: aborted reason=spoken-answer');
          yield QWEN_CUT_SHORT_LINE;
          return;
        }
        if (winner.model === 'qwen-local') console.warn(`[LLMHelper] screenshot qwen: aborted reason=${llamaWhyLine(e)}`);
        throw e;
      } finally {
        qwenLive = false;
        signal?.removeEventListener('abort', onCloseQwen);
      }
      return;
    }
    console.warn('[LLMHelper] screenshot chain: both Flash Lites failed - gemma-4-31b-it');
    yield* this.streamWithGemmaGuarded(userContent, 'gemma-4-31b-it', imagePaths, undefined, systemInstruction, false);
  }

  /**
   * The chain's Qwen4 request. null = it declined or gave no text, with one line saying why (never any content). It declines when the
   * local server is not the backup of this meeting, not ready, started without the picture reader, or busy with a spoken answer, and
   * when text + pictures would not fit the server's context beside the answer: a question is never cut to fit.
   */
  private async screenshotQwenLeg(
    reason: 'no-first-word' | 'both-failed',
    userContent: string,
    imagePaths: string[] | undefined,
    systemInstruction: string,
    signal: AbortSignal,
    t0: number,
  ): Promise<{ gen: AsyncGenerator<string, void, unknown>; first: string; model: string } | { wait: string } | null> {
    // Loading, restarting or busy passes by itself: the caller asks again. Everything else is final for this screenshot.
    const skip = (why: string): { wait: string } | null => {
      if (/^(llama-(loading|warming|down|off)|busy-spoken)$/.test(why)) return { wait: why };
      console.log(`[LLMHelper] screenshot qwen: skipped reason=${why}`);
      return null;
    };
    const gate = (): string | null => {
      const backup = backupBackend();
      if (backup !== 'llama') return `backup-${backup}`;
      if (llamaState() !== 'ready') return `llama-${llamaState()}`;
      if (!llamaSeesImages()) return 'no-reader';
      return llamaBusy() ? 'busy-spoken' : null;
    };
    try {
      let why = gate();
      if (why) return skip(why);
      const images: LlamaImage[] = [];
      let imageTokens = 0;
      for (const p of imagePaths ?? []) {
        if (!fs.existsSync(p)) continue;
        const image = await this.processImageForVision(p);
        const { width, height } = await sharp(Buffer.from(image.data, 'base64')).metadata();
        if (!width || !height) return skip('image-size-unknown');
        // Qwen's reader gives one token per 32x32 pixels (1280x720 -> 920; the bench measured about 900).
        imageTokens += Math.ceil(width / 32) * Math.ceil(height / 32);
        images.push(image);
      }
      if (!images.length) return skip('no-image');
      const port = llamaConfig().port;
      const promptTokens = await countLlamaTokens(`${systemInstruction}\n${userContent}`, { port, signal });
      // The answer's 1,024 and 64 for the chat template's own tokens come off the context.
      const limit = LLAMA_VISION_CTX - LLAMA_SAMPLING.max_tokens - 64;
      if (promptTokens + imageTokens > limit) return skip(`prompt-too-long total=${promptTokens + imageTokens} imageTok=${imageTokens} limit=${limit}`);
      why = gate();   // a spoken answer may have taken the server while the pictures were prepared
      if (why) return skip(why);
      if (signal.aborted) return null;
      console.log(`[LLMHelper] screenshot qwen: start reason=${reason} images=${images.length} promptTok=${promptTokens} imageTok=${imageTokens} at ${Date.now() - t0}ms`);
      captureArchivePrompt({ model: llamaConfig().model.split(/[\\/]/).pop()!, system: systemInstruction, user: userContent, leg: 'qwen-llama' }, imagePaths);
      const gen = llamaChatStream({
        systemInstruction, userMessage: userContent, images, signal, port, firstTokenMs: screenshotFirstTokenTimeoutMs(),
        onDone: (d) => console.log(`[LLMHelper] screenshot qwen: done promptTok=${d.promptTok} promptMs=${d.promptMs} evalTok=${d.evalTok} evalMs=${d.evalMs} doneReason=${d.doneReason}${d.doneReason === 'length' ? ' cut=token-cap' : ''}`),
      });
      const r = await gen.next();
      if (r.done || !r.value) { console.log('[LLMHelper] screenshot qwen: failed: ended empty'); return null; }
      return { gen, first: r.value, model: 'qwen-local' };
    } catch (e) {
      if (signal.aborted) return null;   // the chain's own abort: it has logged why
      if (e instanceof LlamaPreemptedError) {   // no word yet: sent again once the spoken question is done
        console.log('[LLMHelper] screenshot qwen: aborted reason=spoken-answer');
        return { wait: 'busy-spoken' };
      }
      console.warn(`[LLMHelper] screenshot qwen: failed: ${llamaWhyLine(e)}`);
      return null;
    }
  }

  private async * streamWithGemmaGuarded(
    fullMsg: string,
    gemmaModelId: string,
    imagePaths?: string[],
    // Vision requests get a larger budget than text — a single vision attempt is
    // ~6-7s and prefill scales with image count, so the budget grows per image.
    ttftBudgetMs = (imagePaths?.length ? getGemmaVisionTtftMs(imagePaths.length) : getGemmaTtftMs()),
    systemInstruction?: string,
    // False when Gemma is the LAST leg of the screenshot chain: its Flash handover would be a fourth call
    // to a model the chain already asked, so a Gemma failure throws instead.
    flashHandover = true,
    // The screenshot chain's: Qwen4 wrote first, or the question closed. Aborts the request and ends the stream quietly.
    stop?: AbortSignal,
  ): AsyncGenerator<string, void, unknown> {
    // --- Tier 1: Gemma with a shared TTFT budget + bounded retries ---
    // Gemma on the free tier intermittently 500s ("Internal error"), and those
    // errors return fast, so retrying within the budget usually lands on a healthy
    // replica and keeps the answer on Gemma (better for coding) instead of falling
    // back to Flash. A genuine no-first-token STALL can't be helped by a retry (it
    // would just burn the remaining budget), so only fast errors are retried, and
    // only while the error is retryable AND budget + attempts remain.
    const deadline = Date.now() + ttftBudgetMs;
    const maxAttempts = getGemmaMaxAttempts(imagePaths?.length ?? 0);

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) break; // budget exhausted — go to Flash

      if (stop?.aborted) return;
      const stall = new AbortController();
      const onStop = () => stall.abort();
      stop?.addEventListener('abort', onStop, { once: true });
      const gemmaGen = this.streamWithGeminiModel(fullMsg, gemmaModelId, imagePaths, systemInstruction, stall.signal);
      // First chunk that actually CARRIES CONTENT — null means the stream ended
      // without ever producing any.
      let firstChunk: string | null = null;
      let resolved = false;
      let gemmaErr: Error | undefined;
      let timer: NodeJS.Timeout | undefined;
      // Race to first CONTENT, not merely to the first chunk. A RECITATION or
      // safety block completes the stream with zero chunks, and a blocked
      // mid-flight response can emit empty strings — both resolve `next()`
      // without error and without timing out, so racing a bare `next()`
      // classified "the model said nothing" as success.
      const firstContent = async (): Promise<string | null> => {
        for (;;) {
          const r = await gemmaGen.next();
          if (r.done) return null;   // stream ended — content-free
          if (r.value) return r.value;
          // empty-string chunk: keep pulling
        }
      };
      const timedOut = await Promise.race<boolean>([
        firstContent()
          .then(v => { firstChunk = v; resolved = true; return false; })
          .catch(err => { gemmaErr = err; return true; }),
        new Promise<boolean>(resolve => { timer = setTimeout(() => resolve(true), remaining); }),
        ...(stop ? [new Promise<boolean>(resolve => { stop.addEventListener('abort', () => resolve(true), { once: true }); })] : []),
      ]);
      if (timer) clearTimeout(timer);
      if (stop?.aborted) return;

      if (!timedOut && resolved) {
        // MEASURED (2026-08-25): asking Gemma for the pythonic collections.OrderedDict
        // LRU cache as a follow-up turn returns finishReason RECITATION with an empty
        // body, 6/6. Emitting the sentinel here produced an answer bubble showing the
        // "Gemma 4" badge and no text — a silent blank with no fallback. Retrying does
        // not help (the block is deterministic), so go straight to Flash, which answers
        // the identical request correctly.
        if (firstChunk === null) {
          console.warn(`[LLMHelper] Gemma returned an empty stream (attempt ${attempt}) — likely RECITATION/safety block; falling back to Gemini Flash`);
          break;
        }
        if (attempt > 1) console.log(`[LLMHelper] Gemma recovered on attempt ${attempt}/${maxAttempts}`);
        // These two are yielded here, outside `yield* gemmaGen`, so a consumer that stops on
        // either (a superseding generation's .return(), the chat IPC's supersede check, which
        // runs on the sentinel too) never reaches gemmaGen's own finally, the one that aborts
        // the request. Close gemmaGen on that exit, not awaited, as streamGeminiWithStallFallback
        // does: gemmaGen is parked at its first yield, so the close reaches the abort at once.
        let delivered = false;
        try {
          yield `__model_source:Gemma 4__`;
          yield firstChunk;
          delivered = true;
        } finally {
          if (!delivered) gemmaGen.return(undefined);
        }
        yield* gemmaGen;
        return;
      }

      if (gemmaErr) {
        const detail = (gemmaErr.message ?? String(gemmaErr)).slice(0, 140);
        if (!isRetryableGemmaError(gemmaErr)) {
          console.warn(`[LLMHelper] Gemma failed (non-retryable: ${detail}) — falling back to Gemini Flash`);
          break;
        }
        if (attempt >= maxAttempts) {
          console.warn(`[LLMHelper] Gemma failed ${maxAttempts}x (last: ${detail}) — falling back to Gemini Flash`);
          break;
        }
        // Small backoff to let a transient server error clear, capped by the budget.
        const backoff = Math.min(150, Math.max(0, deadline - Date.now()));
        console.warn(`[LLMHelper] Gemma attempt ${attempt}/${maxAttempts} failed fast (${detail}) — retrying${backoff ? ` in ${backoff}ms` : ''}`);
        if (backoff > 0) await new Promise(r => setTimeout(r, backoff));
        continue;
      }

      // Timed out with no error → genuine stall. Retrying won't help within budget.
      console.warn(`[LLMHelper] ⏱ Gemma produced no first token within the ${ttftBudgetMs}ms budget (attempt ${attempt}) — falling back to Gemini Flash`);
      // Abort the stalled request at the deadline. A close of gemmaGen would queue behind its
      // pending next() and reach the abort only at the late response's first whole line (42 s
      // after the request on 2026-09-23), or never, for a response that never comes.
      stall.abort();
      break;
    }

    if (!flashHandover) throw new Error('screenshot chain: gemma-4-31b-it failed after gemini-3.5-flash-lite and gemini-3.1-flash-lite');

    // --- Tier 2: Gemini Flash ---
    try {
      let flashFirst = true;
      // Pass systemInstruction so Flash also uses the interview prompt on fallback.
      for await (const token of this.streamWithGeminiModel(fullMsg, GEMINI_FLASH_MODEL, imagePaths, systemInstruction)) {
        if (flashFirst) { yield `__model_source:Gemini Flash__`; flashFirst = false; }
        yield token;
      }
      return;
    } catch (flashErr: any) {
      console.warn('[LLMHelper] Flash fallback failed:', flashErr.message);
    }

  }

  private async * streamWithGeminiModel(fullMessage: string, model: string, imagePaths?: string[], systemInstruction?: string, stop?: AbortSignal, levelOverride?: GeminiThinkingLevel | 'DEFAULT'): AsyncGenerator<string, void, unknown> {
    this.noteModelUse(model);
    if (!this.client) throw new Error("Gemini client not initialized");

    // Gemma models require v1beta; Gemini models use v1alpha
    const activeClient = model.startsWith("gemma-") ? (this.clientV1Beta ?? this.client) : this.client;

    // All parts must live inside a single Content object — flat top-level arrays drop images
    const parts: any[] = [{ text: fullMessage }];
    if (imagePaths?.length) {
      for (const p of imagePaths) {
        if (fs.existsSync(p)) {
          const { mimeType, data } = await this.processImageForVision(p);
          parts.push({ inlineData: { mimeType, data } });
        }
      }
    }
    const contents = [{ role: 'user', parts }];

    const isGemma = model.startsWith("gemma-");
    // Gemini models: thinkingLevel LOW unless the environment names another level (bench
    // 2026-09-17: LOW +21 acceptable on 117 pairs; MINIMAL is what flights through s50f sent).
    // Resolved per MODEL, because the fallback ignores LOW and would otherwise log a level it
    // never spent — s50j's one stall answered at thoughts=0. Gemma keeps its own pinned config
    // below. See geminiThinking.ts.
    // levelOverride 'DEFAULT' sends no thinkingConfig at all (the model's own default: 3.8 Flash from the dropdown).
    const thinkingLevel = isGemma || levelOverride === 'DEFAULT' ? undefined : (levelOverride ?? thinkingLevelForModel(model, geminiThinkingLevelFromEnv()));
    const gemmaConfig: Record<string, unknown> = isGemma ? {
      maxOutputTokens: 4096,
      temperature: 0.3,
      thinkingConfig: { thinkingLevel: "MINIMAL" },
    } : {
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      temperature: 0.4,
      ...(thinkingLevel ? { thinkingConfig: { thinkingLevel } } : {}),
    };
    if (systemInstruction) gemmaConfig.systemInstruction = systemInstruction;
    const abort = new AbortController();
    // A caller's `stop` (a stall deadline) reaches the request through its own controller. An
    // abort listener never runs for a signal that already fired (ours below, or the one the SDK
    // adds without checking), so a stop that fired while the images above were prepared must
    // keep the request from being sent at all. A later stop is heard: the SDK adds its listener
    // before any I/O wait (1.44, API key, no tools).
    // Not AbortSignal.any: under Electron 33 a combined signal that carries the SDK's listener,
    // which it never removes, is never collected (measured 2026-09-23: 0 of 2000).
    stop?.throwIfAborted();
    stop?.addEventListener('abort', () => abort.abort(), { once: true });
    captureArchivePrompt({ model, system: systemInstruction ?? '', user: fullMessage, leg: `gemini:${thinkingLevel ?? 'default'}` }, imagePaths);
    const streamResult = await activeClient.models.generateContentStream({
      model: model,
      contents: contents,
      config: { ...gemmaConfig, abortSignal: abort.signal } as any,
    });

    // @ts-ignore
    const stream = streamResult.stream || streamResult;

    async function * rawChunks() {
      for await (const chunk of stream) {
        let chunkText = "";
        if (typeof chunk.text === 'function') {
          chunkText = chunk.text();
        } else if (typeof chunk.text === 'string') {
          chunkText = chunk.text;
        } else if (chunk.candidates?.[0]?.content?.parts?.[0]?.text) {
          chunkText = chunk.candidates[0].content.parts[0].text;
        }
        // The last chunk carries usage; thoughtsTokenCount is absent when the model did not
        // think, so this line is the per-answer proof of which thinking level actually ran.
        const usage = chunk.usageMetadata;
        if (usage && !isGemma) {
          console.log(`[LLMHelper] ${model} usage: thinking=${thinkingLevel ?? 'default'} thoughts=${usage.thoughtsTokenCount ?? 0} out=${usage.candidatesTokenCount ?? '?'} in=${usage.promptTokenCount ?? '?'}`);
        }
        if (chunkText) yield chunkText;
      }
    }

    const tokenSource = isGemma
      ? this.filterPlainTextLeaks(this.filterThinkingTokens(rawChunks()))
      : rawChunks();

    // A consumer that stops early — the spoken word budget's sentence cut, a
    // superseding generation — closes this generator at a `yield`. (A first-token
    // stall has no yield to close at; it aborts through `stop`.) IteratorClose
    // alone leaves the SDK's request open: measured 2026-09-05, the response
    // stayed alive 4 minutes after the break, versus 170 ms when the request is
    // aborted. The abort runs from the yield's own `finally`, i.e. before the
    // for-await closes the SDK iterator, so its pending read rejects at once
    // instead of blocking until the server finishes. On natural completion
    // `delivered` is true for every token and nothing is aborted.
    for await (const token of tokenSource) {
      let delivered = false;
      try {
        yield token;
        delivered = true;
      } finally {
        if (!delivered) abort.abort();
      }
    }
  }

  /**
   * Stream directly via Gemini Flash 3.1 with a specific system prompt.
   * Bypasses the currentModelId router and Gemma's guarded path.
   * Used for verbal interview answers where Gemma's code-format bias produces
   * shallow output — Gemini Flash gives conversational depth at similar TTFT.
   *
   * Throws if Gemini client isn't initialized so the caller can fall back to the
   * default streamChat path.
   */
  public async * streamVerbalWithGeminiFlash(
    userMessage: string,
    systemPrompt: string,
    imagePaths?: string[],
    // Primary model for the verbal answer. Omitted, it is Flash Lite (or the flight
    // override); the IPC layer passes the user's SELECTED model so the dropdown is
    // authoritative (Gemma / Flash 2.5 selections actually generate, not just Flash Lite).
    primaryModel?: string,
    // The verbal redirect's model is asked first under the hedge too, whose front is otherwise
    // 3.5-lite whatever the primary: a redirect away from a failed 3.5-lite asked 3.5-lite again
    // while its log named 3.1-lite (2026-09-30). A selection keeps the hedge's own order.
    primaryFirst = false,
    // Bundle-2 R16/R16b: the generation's own abort signal. It fires when a newer generation starts, and with an AnswerTimeoutError
    // when no token arrived within the first-token cap. Bounds the hedge, the stall race and the redirect round alike.
    answerSignal?: AbortSignal,
  ): AsyncGenerator<string, void, unknown> {
    if (!this.client) {
      throw new Error("Gemini client not initialized — cannot route verbal answer to Flash");
    }
    // Custom notes ride along on the fast path too (this path never enters streamChat).
    const notesBlock = userContextBlock(this.customNotes);
    if (notesBlock) console.log(`[LLMHelper] <user_context> appended to the system prompt (${this.customNotes.trim().length} chars)`);
    const systemWithLanguage = this.injectLanguageInstruction(`${systemPrompt}${notesBlock}`);
    // Same flight override as the technical route, so an hour cannot measure one model on
    // the behavioral question and another on the other thirty-nine. It picks the PRIMARY
    // only: a caller that names its model gets that model. The verbal error fallback names
    // the Flash Lite the primary is not, and resolving that through the override too sent
    // it straight back to the model that had just failed.
    yield* this.streamGeminiWithStallFallback(
      userMessage,
      primaryModel ?? verbalPrimaryModel(GEMINI_FLASH_MODEL, VERBAL_PRIMARY_MODELS),
      imagePaths,
      systemWithLanguage,
      primaryFirst,
      answerSignal,
    );
  }

  /**
   * The verbal answer's stall safety net, shared by both verbal routes: the behavioral one
   * above and the technical one inside streamChat. Until 2026-09-16 only the behavioral route
   * raced; the technical route — 40 of an hour's 41 answers — streamed the primary with no
   * clock, and flight s50h waited 44 s and 60 s for a first token twice with the fallback
   * never firing (zero "stalled after" lines in the hour).
   *
   * Recover to a fast alternative that differs from the primary. Was gemma-4-31b-it when
   * the primary was Flash Lite; now Flash Lite 3.5, which shares Gemini's plumbing (so an
   * auth/quota fault that killed the primary is NOT independent — see the note on emitting
   * the source sentinel below). Errors from the primary propagate as before; only silence
   * is caught here.
   */
  private async * streamGeminiWithStallFallback(
    userMessage: string,
    primaryModel: string,
    imagePaths: string[] | undefined,
    systemInstruction: string,
    primaryFirst = false,
    answerSignal?: AbortSignal,
  ): AsyncGenerator<string, void, unknown> {
    // The verbal hedge (NATIVELY_VERBAL_HEDGE=1): 3.5-lite HIGH first, 3.1-lite LOW raced in when it
    // is silent, the first token wins — see streamGeminiWithHedge. Only the two Flash Lites hedge;
    // any other primary keeps the race below. The hedge is the default since the h40c pass (2026-09-29);
    // NATIVELY_VERBAL_HEDGE=0 restores the stall race below for the two Flash Lites too.
    // primaryFirst (the verbal redirect) puts the primary in front instead of 3.5-lite.
    if (verbalHedgeEnabled() && (primaryModel === GEMINI_FLASH_MODEL || primaryModel === GEMINI_FLASH_FALLBACK_MODEL)) {
      yield* this.streamGeminiWithHedge(userMessage, imagePaths, systemInstruction, primaryFirst ? primaryModel : GEMINI_FLASH_FALLBACK_MODEL, answerSignal, primaryFirst ? 'redirect' : 'first');
      return;
    }

    const FALLBACK_MODEL = primaryModel === GEMINI_FLASH_FALLBACK_MODEL
      ? GEMINI_FLASH_MODEL
      : GEMINI_FLASH_FALLBACK_MODEL;
    const timeoutMs = firstTokenTimeoutMs();

    console.log(`[LLMHelper] verbal stall race: trying ${primaryModel} (fallback=${FALLBACK_MODEL} after ${timeoutMs}ms)`);

    const stall = new AbortController();
    const primaryStream = this.streamWithGeminiModel(userMessage, primaryModel, imagePaths, systemInstruction, stall.signal, dropdownThinking(primaryModel));

    // Race first token against timeout — if primary stalls, fall back to the other Flash Lite
    let timeoutHandle!: NodeJS.Timeout;
    const timeoutPromise = new Promise<'timeout'>(resolve => {
      timeoutHandle = setTimeout(() => resolve('timeout'), timeoutMs);
    });

    const ab = abortRace(answerSignal);
    const firstResult = await Promise.race([
      primaryStream.next().then(r => ({ kind: 'token' as const, result: r })),
      timeoutPromise.then(() => ({ kind: 'timeout' as const })),
      ab.promise.then(() => ({ kind: 'abort' as const })),
    ]);
    clearTimeout(timeoutHandle);
    ab.dispose();

    if (firstResult.kind === 'abort') {
      // The generation's signal fired (the first-token cap, or a newer generation): stop the request at once.
      stall.abort();
      throwIfTimeout(answerSignal);
      return;
    }

    if (firstResult.kind === 'timeout') {
      console.warn(`[LLMHelper] ${primaryModel} stalled after ${timeoutMs}ms — falling back to ${FALLBACK_MODEL}`);
      // Abort the stalled request at the deadline. A close of primaryStream would queue behind
      // its pending next() and reach the abort only when a late first token arrives; a stalled
      // primary that never got response headers held its socket 25 s (2026-09-23).
      stall.abort();
      // Announce the redirection. Without this the UI keeps showing the primary's
      // label and a silent downgrade is indistinguishable from a normal answer.
      // Label must contain no "_" — the consumer regex is /__model_source:([^_]+)__/.
      yield `__model_source:${FALLBACK_MODEL} (fallback)__`;
      yield* this.streamWithGeminiModel(userMessage, FALLBACK_MODEL, imagePaths, systemInstruction, answerSignal);
      return;
    }

    // Primary responded. A newer generation (R16b) stops its request at once, not at the next token.
    const stopOnAbort = () => stall.abort();
    answerSignal?.addEventListener('abort', stopOnAbort, { once: true });
    try {
      // Emit first token then stream the rest
      if (!firstResult.result.done && firstResult.result.value) {
        // This token is yielded here, outside `yield* primaryStream`, so a consumer that stops
        // on it (a superseding generation's .return(), an exit after the first words) never
        // reaches primaryStream's own finally, the one that aborts the request. Close
        // primaryStream on that exit. Not awaited: the consumer never waits on the primary's
        // teardown, and since primaryStream is parked at its first yield, the close reaches
        // the abort at once.
        let delivered = false;
        try {
          yield firstResult.result.value;
          delivered = true;
        } finally {
          if (!delivered) primaryStream.return(undefined);
        }
      }
      if (!firstResult.result.done) {
        yield* primaryStream;
      }
    } finally {
      answerSignal?.removeEventListener('abort', stopOnAbort);   // review m7: the listener must not outlive the answer
    }
  }

  /**
   * The verbal hedge — docs/superpowers/specs/2026-09-24-verbal-hedge-proposal.md, the policy of
   * electron/test/golden/hedge-live.policy.mjs (runHedge), probed live 2026-09-25: PROCEED.
   * gemini-3.5-flash-lite (HIGH) starts first. With no first token by the trigger, or on a failure
   * before its first token, gemini-3.1-flash-lite (LOW) starts BESIDE it and 3.5-lite keeps running;
   * the first token wins and the other request is aborted at once through its own stop signal
   * (never AbortSignal.any: it leaks under Electron 33). A leg that fails leaves the other to finish.
   * Both failing throws the front's error so WhatToAnswerLLM's pre-token redirect applies, and both
   * ending empty ends empty, as in the stall race (NATIVELY_VERBAL_HEDGE=0). The winner is announced as
   * `__model_source:<model> (hedge)__` ahead of its first token: the head label named the shipped
   * primary before any request was made, and a bar that names the wrong model was the 2026-09-22
   * bug class (783991a, 47def85). `frontModel` is 3.5-lite except on the verbal redirect, whose round
   * starts with the model the redirect names (2026-09-30); the back is always the other Flash Lite.
   *
   * NATIVELY_QWEN_FALLBACK on (the default since 2026-11-30; '0' is off) (SPEC-qwen-fallback, natively-lab/sp/fix-1125): a local Qwen leg (`qwen-local`, model 'qwen-local') can join
   * as a THIRD leg, once per answer, only for engine answers (an answerSignal) without images. S: QWEN_START_MS after the round's start
   * with no token from any leg. E: every started Gemini leg ended without a token, in the redirect round, or in round 1 when both ended
   * EMPTY (a round-1 error keeps today's throw, so the redirect gets its turn). The first token still wins; a no-winner round still throws
   * the Gemini front's (else back's) error, never Qwen's. With the flag off none of this runs.
   */
  private async * streamGeminiWithHedge(
    userMessage: string,
    imagePaths: string[] | undefined,
    systemInstruction: string,
    frontModel: string,
    // Bundle-2 R16/R16b: the generation's abort signal (see streamVerbalWithGeminiFlash).
    answerSignal?: AbortSignal,
    // 'redirect' is the round WhatToAnswerLLM.withVerbalFallback starts after a pre-token failure (primaryFirst). Only the Qwen leg reads it.
    round: 'first' | 'redirect' = 'first',
  ): AsyncGenerator<string, void, unknown> {
    const FRONT = frontModel, BACK = frontModel === GEMINI_FLASH_FALLBACK_MODEL ? GEMINI_FLASH_MODEL : GEMINI_FLASH_FALLBACK_MODEL;
    const triggerMs = verbalHedgeTriggerMs();
    const t0 = Date.now();
    const since = () => Date.now() - t0;
    const timings = answerTimings();
    // NATIVELY_QWEN_FALLBACK (SPEC-qwen-fallback): with the flag '0', nothing below that mentions Qwen or the breaker runs, logs or fetches.
    const qwenOn = qwenFallbackEnabled();
    const QWEN_LEG = 'qwen-local';
    const qwenNote = (msg: string) => console.log(`[LLMHelper] qwen leg: ${msg}`);
    // The gates every Qwen leg of any kind must pass (spec section 1); the hedge-off gate is the stall race's, which never gets here.
    // q4-default: the leg follows the backend chosen at the meeting start. 'ollama' passes (today's ungated path); 'none' (the Ollama warm-up failed) declines
    // with `backup-none`; 'llama' needs llama-server READY (q4-1210): a loading, warming, down, unavailable or off server declines it, with the state as the reason.
    const qwenGate = (): string | null => {
      if (imagePaths?.length) return 'images'
      if (!answerSignal) return 'no-signal'
      if (qwenTried.has(answerSignal)) return 'tried'
      const backup = backupBackend()
      if (backup === 'none') return 'backup-none'
      return backup === 'llama' && llamaState() !== 'ready' ? `llama-${llamaState()}` : null
    };
    // The breaker (spec section 2) is evaluated here, at round-1 hedge entry and never on a timer. While OPEN, a hedge whose back would be 3.1-lite
    // starts the Qwen leg as its back, if the gates hold. A round whose FRONT is 3.1-lite has a 3.5 back: the breaker leaves it alone.
    // The Gemini-fail drill (NATIVELY_DRILL_GEMINI_FAIL, harness only; armed only with the fallback on). Its b31 entry record is made BEFORE the
    // breaker is evaluated, so the answer that reaches N already has qwen-local as its own back.
    const drill = qwenOn && answerSignal ? geminiFailDrillEnter(answerSignal, round) : null;
    if (drill?.b31Record) qwenBreakerFailure('drill');
    let backIsQwen = false;
    if (qwenOn && BACK === GEMINI_FLASH_MODEL) {
      const open = round === 'first' ? qwenBreakerEntry().backIsQwen : qwenBreakerSnapshot().state === 'OPEN';
      if (open) {
        const gate = qwenGate();
        if (gate) qwenNote(`skipped reason=${gate} want=breaker-back`);
        else backIsQwen = true;
      }
    }
    console.log(`[LLMHelper] verbal hedge: front=${FRONT} back=${backIsQwen ? QWEN_LEG : BACK} trigger=${triggerMs}ms`);
    // Measurement only (NATIVELY_HAIKU_SHADOW=1): claude-haiku-5-5 on the same two strings, detached — not awaited, never aborted,
    // never yielded; runHaikuShadow catches everything (the try covers a synchronous throw on the way in).
    if (haikuShadowEnabled()) {
      try {
        // Screenshot turns are skipped (one record): the shadow's image prep would compete with the front leg's own.
        if (imagePaths?.length) noteHaikuShadowSkipped({ systemInstruction, userMessage, t0, hedgeFront: FRONT });
        else void runHaikuShadow({ apiKey: shadowKey(this.claudeApiKey), systemInstruction, userMessage, t0, hedgeFront: FRONT });
      } catch (e) { console.warn(`[LLMHelper] haiku shadow: not started: ${(e as Error)?.message}`); }
    }
    // Measurement only (NATIVELY_QWEN_SHADOW=1): the local Ollama model on the same two strings, detached like the haiku shadow;
    // one call at a time (a busy shadow skips the turn), screenshot turns skipped.
    if (qwenShadowEnabled()) {
      try {
        if (imagePaths?.length) noteQwenShadowSkipped({ systemInstruction, userMessage, t0, hedgeFront: FRONT }, 'images');
        else void runQwenShadow({ systemInstruction, userMessage, t0, hedgeFront: FRONT });
      } catch (e) { console.warn(`[LLMHelper] qwen shadow: not started: ${(e as Error)?.message}`); }
    }
    type First = { kind: 'token'; value: string } | { kind: 'empty' } | { kind: 'error'; err: unknown };
    // `make` builds a leg's generator from its stop signal (the Qwen leg); without it the leg is a Gemini request.
    const start = (model: string, make?: (stop: AbortSignal) => AsyncGenerator<string, void, unknown>) => {
      const stop = new AbortController();
      // Explicit levels, whatever NATIVELY_GEMINI_THINKING_LEVEL says: 3.5-lite HIGH, 3.1-lite LOW — the measured
      // pairing. Keyed on the model, not the race position: the redirect round puts 3.1-lite in front
      // (2026-10-23, review of 56d113b7).
      // A drilled Gemini leg never reaches the SDK (and is never counted by the breaker: see `drilled` below).
      const drilledGen = !make && drill ? drilledLeg(drill.kind, model === GEMINI_FLASH_MODEL, stop.signal) : null;
      const gen = make ? make(stop.signal) : drilledGen ?? this.streamWithGeminiModel(userMessage, model, imagePaths, systemInstruction, stop.signal, model === GEMINI_FLASH_FALLBACK_MODEL ? 'HIGH' : 'LOW');
      // startedAt / ended serve the Qwen leg's log lines only: `ended` = its terminal line is written (aborted / failed), once.
      const leg ={ model, gen, stop, startedAt: Date.now(), ended: false, drilled: drilledGen !== null, counted: false, cut: false, cutAt: 0, settled: null as First | null, first: null as unknown as Promise<First> };
      leg.first = gen.next().then(
        (r): First => (r.done || !r.value ? { kind: 'empty' } : { kind: 'token', value: r.value }),
        (err): First => ({ kind: 'error', err }),
      ).then((r) => { leg.settled = r; return r; });
      // The breaker counts every 3.1-lite leg's first result (a front in the redirect round too); see qwenBreakerNote31Result.
      if (qwenOn && model === GEMINI_FLASH_MODEL && !leg.drilled) void leg.first.then((r) => {
        // One leg, one counted failure: a leg already counted as a stall at the mark (QWEN_STALL_MS, not the Qwen start) is not counted again by its own late 503 (a token still resets).
        if (r.kind === 'error' && leg.counted) return;
        if (qwenBreakerNote31Result(r)) leg.counted = true;
      });
      return leg;
    };
    type Leg = ReturnType<typeof start>;
    // Stops a leg's request. A Qwen leg that is not already settled-dead also writes its one terminal line, BEFORE the abort, so the
    // rejection the abort causes is not logged as a failure.
    const abortLeg = (leg: Leg | null, why: string): void => {
      if (!leg) return;
      // Stopped by us with no result yet: the stall mark still counts it, but only if it was cut at QWEN_START_MS or later (see `markTimer`).
      if (leg.settled === null) { leg.cut = true; leg.cutAt = since(); }
      if (leg.model === QWEN_LEG && !leg.ended && leg.settled?.kind !== 'error' && leg.settled?.kind !== 'empty') { leg.ended = true; qwenNote(`aborted reason=${why}`); }
      leg.stop.abort();
    };
    const qwenFailed = (err: unknown) => console.warn(`[LLMHelper] qwen leg: failed: ${((err as Error)?.message ?? String(err)).slice(0, 160)}`);
    const watchQwen = (leg: Leg): void => {
      void leg.first.then((r) => {
        if (leg.ended) return;
        if (r.kind === 'token') { qwenNote(`first token at ${since()}ms (leg ${Date.now() - leg.startedAt}ms)`); return; }
        leg.ended = true;
        if (r.kind === 'empty') console.warn('[LLMHelper] qwen leg: failed: ended empty');
        else if (r.err instanceof QwenDeadlineError) qwenNote(`aborted reason=deadline ${r.err.ms}ms`);
        else qwenFailed(r.err);
      });
    };
    // The Qwen leg (SPEC-qwen-fallback section 1): at most one per answer (qwenTried), joins the race as a third leg (stall, both-failed) or
    // is the back while the breaker is OPEN; never awaited by the Gemini legs. A gate that declines it logs why, once.
    let qwenLeg = null as Leg | null;   // assigned inside closures: the cast keeps TS from narrowing it to null
    let realBack = null as Leg | null;   // the real 3.1 back, started late when the breaker's Qwen back dies first (see `watch`)
    const startQwen = (want: 'stall' | 'both-failed' | 'breaker-back'): Leg | null => {
      const gate = qwenGate();
      if (gate) { qwenNote(`skipped reason=${gate} want=${want}`); return null; }
      qwenTried.add(answerSignal!);
      timings.qwen(want === 'breaker-back' ? 'breaker' : want);
      const llama = backupBackend() === 'llama';
      const llamaCfg = llama ? llamaConfig() : null;
      const qwenModel = llamaCfg ? (llamaCfg.model.split(/[\\/]/).pop() ?? llamaCfg.model) : qwenFallbackModel();   // llama: the gguf's file name
      qwenNote(`start reason=${want} round=${round} model=${qwenModel} at ${since()}ms`);
      const llamaMsgs = llamaCfg ? cueRuleToUser(systemInstruction, userMessage) : null;   // q4-1214 B: the llama leg's system message stays cacheable
      captureArchivePrompt({ model: qwenModel, system: llamaMsgs?.system ?? systemInstruction, user: llamaMsgs?.user ?? userMessage, leg: llamaCfg ? 'qwen-llama' : 'qwen-ollama' });
      const q = start(QWEN_LEG, (sig) => llamaCfg ? llamaChatStream({
        systemInstruction: llamaMsgs!.system, userMessage: llamaMsgs!.user, signal: sig, port: llamaCfg.port,
        onDone: (d) => qwenNote(`done promptTok=${d.promptTok} promptMs=${d.promptMs} evalTok=${d.evalTok} evalMs=${d.evalMs} doneReason=${d.doneReason} reasoningChars=${d.reasoningChars}`),
      }) : ollamaChatStream({
        model: qwenModel, systemInstruction, userMessage, signal: sig,
        onDone: (d) => qwenNote(`done promptTok=${d.promptTok} promptMs=${d.promptMs} evalTok=${d.evalTok} evalMs=${d.evalMs} doneReason=${d.doneReason}`),
      }));
      qwenLeg = q;
      watchQwen(q);
      return q;
    };
    // A Qwen winner is delivered without the mid-answer re-ask (its `other` mapping names Gemini models); a death after its first token
    // propagates and the partial answer is kept.
    const deliverQwen = async function* (leg: Leg, firstToken: string): AsyncGenerator<string, void, unknown> {
      let closed = true;
      try {
        yield* deliverUntilAbort(leg, firstToken);
        closed = false;
      } catch (e) {
        closed = false;
        if (!leg.ended) {
          leg.ended = true;
          if (e instanceof QwenTotalTimeoutError) qwenNote(`aborted reason=total ${e.ms}ms`); else qwenFailed(e);
        }
        throw e;
      } finally {
        if (closed && !leg.ended) { leg.ended = true; qwenNote('aborted reason=consumer-closed'); }
      }
    };
    const deliver = async function*(leg: Leg, firstToken: string): AsyncGenerator<string, void, unknown> {
      // The sentinel and the first token are hand-yielded outside `yield* leg.gen`; a consumer that
      // stops on either (a superseding generation) never reaches the request's own finally, so close
      // the parked generator here, not awaited (it sits at its first yield: the close aborts at once).
      let delivered = false;
      try {
        yield `__model_source:${leg.model} (hedge)__`;
        yield firstToken;
        delivered = true;
      } finally {
        if (!delivered) leg.gen.return(undefined);
      }
      yield* leg.gen;
    };
    // R16b: a newer generation stops the winner's request at once (the cap is already disarmed by the first token).
    const deliverUntilAbort = async function* (leg: Leg, firstToken: string): AsyncGenerator<string, void, unknown> {
      const stopLeg = () => abortLeg(leg, 'answer-aborted');
      answerSignal?.addEventListener('abort', stopLeg, { once: true });
      try {
        yield* deliver(leg, firstToken);
      } finally {
        answerSignal?.removeEventListener('abort', stopLeg);
      }
    };
    // R16/R16b: the generation's signal bounds every wait below. It is raced with each wait and the legs are stopped only AFTER the
    // race has returned 'abort', so the legs' own abort rejections can never settle the no-winner branch first (that would throw a leg
    // error and start the redirect round instead of ending the answer).
    const ab = abortRace(answerSignal);
    const endOnAbort = (...legs: Array<Leg | null>): void => {
      for (const l of legs) abortLeg(l, 'answer-aborted');
      throwIfTimeout(answerSignal);   // the cap: AnswerTimeoutError. A newer generation superseded this one: its consumer is gone, return quietly
    };
    timings.asked();
    const front = start(FRONT);
    let timer!: NodeJS.Timeout;
    const trigger = new Promise<'trigger'>((resolve) => { timer = setTimeout(() => resolve('trigger'), triggerMs); });
    let frontFirst: 'trigger' | 'abort' | First;
    try {
      frontFirst = await Promise.race([front.first, trigger, ab.promise]);
    } finally {
      clearTimeout(timer);
    }
    if (frontFirst === 'abort') { ab.dispose(); endOnAbort(front, null); return; }
    if (frontFirst !== 'trigger' && frontFirst.kind === 'token') {
      ab.dispose();
      console.log(`[LLMHelper] verbal hedge: won by ${FRONT} at ${since()}ms; other=not-started`);
      if (qwenOn) qwenBreakerNoteWin(FRONT, answerSignal);
      yield* this.deliverWithMidAnswerReask(deliverUntilAbort(front, frontFirst.value), FRONT, userMessage, imagePaths, systemInstruction, answerSignal);
      return;
    }
    const reason = frontFirst === 'trigger' ? 'trigger' : frontFirst.kind === 'error' ? 'front-error' : 'front-empty';
    if (frontFirst !== 'trigger' && frontFirst.kind === 'error') console.warn(`[LLMHelper] verbal hedge: ${FRONT} failed before its first token: ${(frontFirst.err as Error)?.message ?? String(frontFirst.err)}`);
    console.log(`[LLMHelper] verbal hedge: back started at ${since()}ms reason=${reason}`);
    // The gate was checked at entry, but llama-server can fall over in between (the trigger wait is up to seconds): then the real 3.1-lite back runs.
    let back = backIsQwen ? startQwen('breaker-back') : null;
    if (backIsQwen && !back) {
      backIsQwen = false;
      console.log(`[LLMHelper] verbal hedge: back declined late reason=${qwenGate() ?? 'declined'} back=${BACK}`);
    }
    if (!backIsQwen) timings.backup(reason);
    back ??= start(BACK);
    const legs: Leg[] = reason === 'trigger' ? [front, back] : [back];
    let startTimer = undefined as NodeJS.Timeout | undefined;
    let markTimer = undefined as NodeJS.Timeout | undefined;
    let keepMark = false;   // a Qwen win before the mark leaves the mark timer running: the 3.1-lite stall it hides is still counted
    let winnerOrAbort: { leg: Leg; value: string } | null | 'abort';
    try {
      winnerOrAbort = await Promise.race([
        new Promise<{ leg: Leg; value: string } | null>((resolve) => {
          let alive = 0;
          const watch = (leg: Leg) => {
            alive++;
            leg.first.then((r) => {
              if (r.kind === 'token') { resolve({ leg, value: r.value }); return; }
              // The breaker's Qwen back died (error, deadline, empty) before its first token while the 3.5 front is still pending: the real
              // 3.1-lite back that f6ebf1c4 would have raced starts NOW, threaded through the abort / no-winner / loser code like a normal back
              // (final review 1). Not after the answer was stopped (its own abort rejects the leg too).
              if (leg === qwenLeg && backIsQwen && front.settled === null && !realBack && !answerSignal?.aborted) {
                console.log(`[LLMHelper] verbal hedge: back started at ${since()}ms reason=qwen-back-dead`);
                timings.backup('qwen-back-dead');
                realBack = start(BACK);
                watch(realBack);
              }
              if (--alive === 0) allDead();
            });
          };
          // E: every started Gemini leg settled without a token. In the redirect round that is the end of the line; in round 1 only when
          // both ended EMPTY (nothing is thrown, so no redirect would follow). A round-1 error keeps today's throw: the redirect gets its turn.
          const allDead = () => {
            if (qwenOn && !qwenLeg && (round === 'redirect' || (front.settled?.kind === 'empty' && back.settled?.kind === 'empty'))) {
              const q = startQwen('both-failed');
              if (q) { watch(q); return; }
            }
            resolve(null);
          };
          for (const leg of legs) watch(leg);
          // S: qwenStartMs() after this round's t0, still no token from any leg (re-checked at fire time), the back already started.
          // With the Qwen back already running (breaker OPEN) there is no third leg to add.
          if (qwenOn && !qwenLeg) {
            startTimer = setTimeout(() => stallFire(
              () => [front, back, qwenLeg].some((l) => l?.settled?.kind === 'token'),
              () => { const q = startQwen('stall'); if (q) watch(q); },
            ), Math.max(0, qwenStartMs() - since()));
            // The breaker's mark (rule b), qwenStallMs() after t0, apart from the start: no GEMINI leg has a token (a Qwen token alone does
            // not suppress it), so each 3.1-lite leg with no first token is a counted failure, whether it is still pending or was stopped
            // by us at QWEN_START_MS or later (B2: a Qwen win earlier says nothing about 3.1-lite, so NATIVELY_QWEN_START_MS=2500 cannot open the breaker). A leg that errored on its own is not counted here (a 503 is counted by its own handler).
            markTimer = setTimeout(() => stallFire(
              () => [front, back, realBack].some((l) => l?.settled?.kind === 'token'),
              () => { for (const l of [front, back]) if (l.model === GEMINI_FLASH_MODEL && !l.drilled && !l.counted && (l.cut ? l.cutAt >= QWEN_START_MS : l.settled === null)) { l.counted = true; qwenBreakerFailure('stall'); } },
            ), Math.max(0, qwenStallMs() - since()));
          }
        }),
        ab.promise,
      ]);
      keepMark = winnerOrAbort !== 'abort' && winnerOrAbort !== null && winnerOrAbort.leg === qwenLeg;
    } finally {
      if (startTimer) clearTimeout(startTimer);
      if (markTimer && !keepMark) clearTimeout(markTimer);
    }
    ab.dispose();
    if (winnerOrAbort === 'abort') { endOnAbort(front, back, qwenLeg, realBack); return; }
    const winner = winnerOrAbort;
    if (!winner) {
      const gBack = realBack ?? back;   // the back that is a Gemini leg, when there is one
      const f = front.settled!, b = gBack.settled!;
      console.warn(`[LLMHelper] verbal hedge: no answer - front ${f.kind}, back ${b.kind}`);
      if (f.kind === 'error') throw f.err;
      // The breaker's Qwen back stands in for a 3.1 back that would likely have 503ed, which today throws into the redirect. So an empty front
      // plus a Qwen back that gave nothing must reach the redirect too (review 1): a neutral error, never Qwen's own text (spec 1c).
      if (gBack === qwenLeg && f.kind === 'empty') throw new Error(`verbal hedge: ${FRONT} ended empty and the breaker back gave no answer`);
      if (b.kind === 'error' && gBack !== qwenLeg) throw b.err;
      return;   // both empty: nothing to say, as in the stall race (NATIVELY_VERBAL_HEDGE=0)
    }
    const loser = winner.leg === front ? (realBack ?? back) : front;
    // A leg the loser never got to finish — still pending, OR it also produced a token in the
    // same tick the winner did (h40c review M1: two sockets can both deliver before either
    // .then() runs) — is aborted and labelled 'aborted', not 'empty': only a leg that is
    // genuinely done (failed or empty) is left alone.
    const other = loser.settled?.kind === 'error' ? 'failed' : loser.settled?.kind === 'empty' ? 'empty' : 'aborted';
    if (loser.settled?.kind !== 'error' && loser.settled?.kind !== 'empty') abortLeg(loser, 'lost');   // its pending next() rejects into `first` (already caught): no unhandled rejection
    // The third leg, when it is neither the winner nor `loser` (a Gemini winner with a Qwen leg still running; a Qwen winner and the back):
    // every unsettled non-winner is aborted. A Qwen loser says so on its `qwen leg:` line.
    for (const l of [front, back, qwenLeg, realBack]) {
      if (l && l !== winner.leg && l !== loser && l.settled?.kind !== 'error' && l.settled?.kind !== 'empty') abortLeg(l, 'lost');
    }
    // fix-1119 B: a loser that failed after the trigger was recorded only as `other=failed` (8 of 10 on 2026-11-17 had no reason).
    // A front that failed BEFORE the trigger (reason=front-error) is already named above, so it is not named twice.
    if (reason === 'trigger' && loser.settled?.kind === 'error') console.warn(`[LLMHelper] verbal hedge: ${loser.model} failed before its first token: ${(loser.settled.err as Error)?.message ?? String(loser.settled.err)}`);
    console.log(`[LLMHelper] verbal hedge: won by ${winner.leg.model} at ${since()}ms; other=${other}`);
    if (qwenOn) qwenBreakerNoteWin(winner.leg.model, answerSignal);
    if (winner.leg === qwenLeg) { yield* deliverQwen(winner.leg, winner.value); return; }
    yield* this.deliverWithMidAnswerReask(deliverUntilAbort(winner.leg, winner.value), winner.leg.model, userMessage, imagePaths, systemInstruction, answerSignal);
  }

  /**
   * fix-1119 A: the hedge's winner can die AFTER its first token — 2026-11-17 EF01: 3.5-lite sent a few words, then the SDK threw
   * "Incomplete JSON segment at the end", and the reader kept half a sentence (the flight's only wrong answer). `delivered` can only
   * throw after its first token (deliver holds it already). Unless the generation was stopped (a newer one, or the cap — never a model
   * failure), the other Flash Lite is re-asked once with the same two strings; see reaskAfterMidAnswerFailure.
   */
  private async * deliverWithMidAnswerReask(
    delivered: AsyncGenerator<string, void, unknown>,
    model: string,
    userMessage: string,
    imagePaths: string[] | undefined,
    systemInstruction: string,
    answerSignal?: AbortSignal,
  ): AsyncGenerator<string, void, unknown> {
    let failure: unknown;
    let lastChunkAt = Date.now();
    try {
      for await (const chunk of delivered) { lastChunkAt = Date.now(); yield chunk; }
      return;
    } catch (err) {
      // Only the engine's generations carry an answerSignal, and only they honour ANSWER_RESTART (WhatToAnswerLLM → engine →
      // arbiter → renderer). The typed-chat IPC path (ipcHandlers gemini-chat-stream) streams this hedge with no signal and would
      // print the sentinel and append a second answer: it keeps today's propagation.
      if (!answerSignal || answerSignal.aborted) throw err;
      failure = err;
    }
    // QB1: the queue releases (and the next answer aborts this one) `stall` ms after the last VISIBLE token; the re-ask must show its
    // first words inside what is left, less 2 s for its own cue block. Too little left: today's handling.
    const stall = answerStallMs() || DEFAULT_ANSWER_STALL_MS;
    const deadlineMs = stall - (Date.now() - lastChunkAt) - 2_000;
    if (deadlineMs < 1_000) { console.warn(`[LLMHelper] verbal re-ask: skipped, ${Date.now() - lastChunkAt}ms since the last token of ${model} (${(failure as Error)?.message ?? String(failure)}); ending the answer as before`); throw failure; }
    yield* this.reaskAfterMidAnswerFailure(model, failure, userMessage, imagePaths, systemInstruction, answerSignal, deadlineMs);
  }

  /**
   * One request to the other Flash Lite (3.5-lite HIGH, 3.1-lite LOW: keyed on the model, as the hedge's legs), raced against its own
   * first-token deadline and the generation's signal. Its first token is preceded by ANSWER_RESTART (the consumers drop what the dead
   * stream showed) and the `(fallback)` label. A deadline, a failure or an empty stream throws the ORIGINAL error: today's handling,
   * partial kept. A failure after the re-ask's own first token propagates: there is no second re-ask.
   */
  private async * reaskAfterMidAnswerFailure(
    failedModel: string,
    failure: unknown,
    userMessage: string,
    imagePaths: string[] | undefined,
    systemInstruction: string,
    answerSignal: AbortSignal | undefined,
    deadlineMs: number,
  ): AsyncGenerator<string, void, unknown> {
    const other = failedModel === GEMINI_FLASH_FALLBACK_MODEL ? GEMINI_FLASH_MODEL : GEMINI_FLASH_FALLBACK_MODEL;
    const why = (failure as Error)?.message ?? String(failure);
    const t0 = Date.now();
    answerTimings().backup('mid-answer');
    const stop = new AbortController();
    const gen = this.streamWithGeminiModel(userMessage, other, imagePaths, systemInstruction, stop.signal, other === GEMINI_FLASH_FALLBACK_MODEL ? 'HIGH' : 'LOW');
    type Next = { kind: 'token'; value: string } | { kind: 'empty' } | { kind: 'error'; err: unknown };
    let timer!: NodeJS.Timeout;
    const deadline = new Promise<'deadline'>((resolve) => { timer = setTimeout(() => resolve('deadline'), deadlineMs); });
    const ab = abortRace(answerSignal);
    let first: Next | 'deadline' | 'abort';
    try {
      first = await Promise.race([
        gen.next().then(
          (r): Next => (r.done || !r.value ? { kind: 'empty' } : { kind: 'token', value: r.value }),
          (err): Next => ({ kind: 'error', err }),
        ),
        deadline,
        ab.promise,
      ]);
    } finally {
      clearTimeout(timer);
      ab.dispose();
    }
    if (first === 'abort') { stop.abort(); throwIfTimeout(answerSignal); return; }
    if (first === 'deadline' || first.kind !== 'token') {
      stop.abort();   // a still-pending next() rejects into the handler above: no unhandled rejection
      const how = first === 'deadline' ? `no first token in ${deadlineMs}ms`
        : first.kind === 'error' ? `failed: ${(first.err as Error)?.message ?? String(first.err)}` : 'ended empty';
      console.warn(`[LLMHelper] verbal re-ask: ${other} ${how} after ${failedModel} died mid-answer (${why}); ending the answer as before`);
      throw failure;
    }
    console.log(`[LLMHelper] verbal re-ask: ${failedModel} died mid-answer (${why}); ${other} restarted the answer, first token at ${Date.now() - t0}ms`);
    const stopOnAbort = () => stop.abort();
    answerSignal?.addEventListener('abort', stopOnAbort, { once: true });
    try {
      // Hand-yielded outside `yield* gen`: a consumer that stops on one of these never reaches gen's own finally, so close it here,
      // not awaited (it is parked at its first yield: the close aborts at once) — the deliver() pattern above.
      let delivered = false;
      try {
        yield ANSWER_RESTART;
        // Label carries no "_" — consumers match /__model_source:([^_]+)__/; "(fallback)" is the switch WhatToAnswerLLM re-announces.
        yield `__model_source:${other} (fallback)__`;
        yield first.value;
        delivered = true;
      } finally {
        if (!delivered) gen.return(undefined);
      }
      yield* gen;
    } finally {
      answerSignal?.removeEventListener('abort', stopOnAbort);
    }
  }

  /**
   * Fire a 1-token non-streaming ping to Gemini Flash so the model server
   * allocates a slot before the user's first chip click. Without this, the
   * first verbal answer in a session takes 10-13s (scale-to-zero cold start);
   * after warmup it drops to ~1s. Call fire-and-forget at app startup.
   */
  public async warmupGeminiFlash(models: string[] = [GEMINI_FLASH_MODEL, GEMINI_FLASH_FALLBACK_MODEL]): Promise<void> {
    if (!this.client) return;
    // Warm the fallback alongside the primary: measured cold, it costs 17-27s to
    // first token, and it is only ever reached after the primary has already
    // failed — an unwarmed fallback turns a recoverable stall into a worse one.
    for (const model of models) {
      const t0 = Date.now();
      console.log(`[LLMHelper] Warming up ${model} (verbal cold-start prevention)...`);
      try {
        await this.client.models.generateContent({
          model,
          contents: [{ role: 'user', parts: [{ text: 'hi' }] }],
          config: { maxOutputTokens: 1 } as any,
        });
        this.noteModelUse(model);
      console.log(`[LLMHelper] ${model} warmed up in ${Date.now() - t0}ms`);
      } catch (e) {
        console.warn(`[LLMHelper] ${model} warmup failed (non-critical): ${(e as Error).message}`);
      }
    }
  }

  /**
   * Pre-warm the currently selected Gemma model (if any) by firing a 1-token
   * non-streaming ping. Without this, the first coding/screenshot answer on
   * Gemma 4 pays a 10-15s scale-to-zero cold start and is likely to trip the
   * GEMMA_TTFT_MS watchdog. Idempotent: safe to call multiple times.
   */
  public async warmupGemma(): Promise<void> {
    if (!this.clientV1Beta && !this.client) return;
    if (!this.currentModelId?.startsWith('gemma-')) return;
    const activeClient = this.clientV1Beta ?? this.client;
    if (!activeClient) return;
    const model = this.currentModelId;
    const t0 = Date.now();
    console.log(`[LLMHelper] Warming up ${model} (Gemma cold-start prevention)...`);
    try {
      await activeClient.models.generateContent({
        model,
        contents: [{ role: 'user', parts: [{ text: 'hi' }] }],
        config: { maxOutputTokens: 1, thinkingConfig: { thinkingLevel: "MINIMAL" } } as any,
      });
      this.noteModelUse(model);
      console.log(`[LLMHelper] ${model} warmed up in ${Date.now() - t0}ms`);
    } catch (e) {
      console.warn(`[LLMHelper] ${model} warmup failed (non-critical): ${(e as Error).message}`);
    }
  }

  /**
   * Warm the VISION prefill path for the screenshot coding model. warmupGemma
   * sends a text-only "hi" ping, which never exercises the multimodal path — so
   * the first screenshot of a session still paid a cold vision cost even with the
   * model otherwise warm. This sends a tiny 1x1 PNG so the vision prefill path is
   * hot too. Targets gemma-4-31b-it explicitly (not currentModelId) because the
   * screenshot path force-uses that model regardless of the dropdown selection.
   * Non-fatal on error — if the tiny image is ever rejected, the text warmups
   * still keep the model resident.
   */
  public async warmupGemmaVision(): Promise<void> {
    const activeClient = this.clientV1Beta ?? this.client;
    if (!activeClient) return;
    const model = 'gemma-4-31b-it';
    const t0 = Date.now();
    console.log(`[LLMHelper] Warming up ${model} VISION path (cold-start prevention)...`);
    try {
      await activeClient.models.generateContent({
        model,
        contents: [{
          role: 'user',
          parts: [
            { text: 'hi' },
            { inlineData: { mimeType: 'image/png', data: WARMUP_TINY_PNG_BASE64 } },
          ],
        }],
        config: { maxOutputTokens: 1, thinkingConfig: { thinkingLevel: "MINIMAL" } } as any,
      });
      this.noteModelUse(model);
      console.log(`[LLMHelper] ${model} vision warmed up in ${Date.now() - t0}ms`);
    } catch (e) {
      console.warn(`[LLMHelper] ${model} vision warmup failed (non-critical): ${(e as Error).message}`);
    }
  }

  private warmthHeartbeatTimer: NodeJS.Timeout | null = null;
  /**
   * Last API use per model id — answers and successful warmups. The heartbeat
   * pings only models that have sat idle for a whole interval: during an
   * interview the answers keep the slots warm, so pings cost no requests.
   * Measured 2026-09-03: the unconditional 60 s heartbeat spent 64 requests an
   * hour per model — the entire free-tier day (500/model) in eight hours.
   */
  private lastModelUseAt = new Map<string, number>();
  private noteModelUse(model: string): void {
    this.lastModelUseAt.set(model, Date.now());
  }
  /** True when `model` has not been used for at least `withinMs`. */
  public isModelIdle(model: string, withinMs: number): boolean {
    return Date.now() - (this.lastModelUseAt.get(model) ?? 0) >= withinMs;
  }

  /**
   * Keep the coding model (Gemma) and the verbal fallback (Flash) hot for the
   * duration of a meeting. Cloud providers scale less-used models to zero after
   * idle; the next request then pays a 5-17s cold start (or 500s). This fires an
   * immediate warmup — so the meeting's FIRST coding answer already hits a hot
   * model — then re-pings every `intervalMs` so the model never scales down
   * mid-meeting. Idempotent: a second call restarts the single timer rather than
   * stacking. Pair with stopWarmthHeartbeat() at meeting end.
   */
  public startWarmthHeartbeat(intervalMs = 300_000): void {
    this.stopWarmthHeartbeat();
    const ping = (force = false) => {
      // Three cheap 1-token pings: Gemma text (self-guards on selected model),
      // Gemma VISION (gemma-4-31b-it — the model the screenshot path forces), and
      // Flash (verbal fallback). warmupGemma is kept alongside the vision ping so
      // the model stays resident even if the tiny-image vision ping is ever rejected.
      // Each lane pings only when idle for a whole interval — an answer that
      // just streamed through a model is a better warmup than a ping.
      const idle = (model: string | null | undefined) => force || !model || this.isModelIdle(model, intervalMs);
      // Gemma text: warmupGemma is a no-op unless a Gemma model is selected, so
      // idleness only matters when one is.
      const gemmaText = this.currentModelId?.startsWith('gemma-') ? this.currentModelId : null;
      if (!gemmaText || idle(gemmaText)) void this.warmupGemma().catch(() => { /* non-fatal */ });
      if (idle('gemma-4-31b-it')) void this.warmupGemmaVision().catch(() => { /* non-fatal */ });
      const flash = [GEMINI_FLASH_MODEL, GEMINI_FLASH_FALLBACK_MODEL].filter((m) => idle(m));
      if (flash.length) void this.warmupGeminiFlash(flash).catch(() => { /* non-fatal */ });
    };
    ping(true); // immediate — this IS the meeting-start warmup
    this.warmthHeartbeatTimer = setInterval(ping, intervalMs);
    // Never let the heartbeat alone hold the process open.
    this.warmthHeartbeatTimer.unref?.();
    console.log(`[LLMHelper] Warmth heartbeat started (every ${intervalMs}ms)`);
  }

  /** Stop the keep-warm heartbeat. Safe to call when none is running. */
  public stopWarmthHeartbeat(): void {
    if (this.warmthHeartbeatTimer) {
      clearInterval(this.warmthHeartbeatTimer);
      this.warmthHeartbeatTimer = null;
      console.log('[LLMHelper] Warmth heartbeat stopped');
    }
  }

  /**
   * Race Flash and Pro streams, return whichever succeeds first
   */
  private async * streamWithGeminiParallelRace(fullMessage: string, imagePaths?: string[]): AsyncGenerator<string, void, unknown> {
    if (!this.client) throw new Error("Gemini client not initialized");

    // Start both streams
    const flashPromise = this.collectStreamResponse(fullMessage, GEMINI_FLASH_MODEL, imagePaths);
    const proPromise = this.collectStreamResponse(fullMessage, GEMINI_PRO_MODEL, imagePaths);

    // Race - whoever finishes first wins
    const result = await Promise.any([flashPromise, proPromise]);

    // Yield the collected response character by character to simulate streaming
    // (Or yield in chunks for efficiency)
    const chunkSize = 10;
    for (let i = 0; i < result.length; i += chunkSize) {
      yield result.substring(i, i + chunkSize);
    }
  }

  /**
   * Collect full response from a Gemini model (non-streaming for race)
   */
  private async collectStreamResponse(fullMessage: string, model: string, imagePaths?: string[]): Promise<string> {
    if (!this.client) throw new Error("Gemini client not initialized");

    const contents: any[] = [{ text: fullMessage }];
    if (imagePaths?.length) {
      for (const p of imagePaths) {
        if (fs.existsSync(p)) {
          const imageData = await fs.promises.readFile(p);
          contents.push({
            inlineData: {
              mimeType: "image/png",
              data: imageData.toString("base64")
            }
          });
        }
      }
    }

    const response = await this.client.models.generateContent({
      model: model,
      contents: contents,
      config: {
        maxOutputTokens: MAX_OUTPUT_TOKENS,
        temperature: 0.4,
      }
    });

    return response.text || "";
  }

  // --- OLLAMA STREAMING ---
  private async * streamWithOllama(message: string, context?: string, systemPrompt: string = UNIVERSAL_SYSTEM_PROMPT, imagePaths?: string[]): AsyncGenerator<string, void, unknown> {
    const fullPrompt = context
      ? `SYSTEM: ${systemPrompt}\nCONTEXT: ${context}\nUSER: ${message}`
      : `SYSTEM: ${systemPrompt}\nUSER: ${message}`;

    // Build optional images array — resize + lossless PNG so text stays crisp for the vision model
    let images: string[] | undefined;
    if (imagePaths?.length) {
      const encoded: string[] = [];
      for (const p of imagePaths) {
        try {
          const compressed = await sharp(p)
            .resize(1920, 1920, { fit: 'inside', withoutEnlargement: true })
            .png({ compressionLevel: 9 })
            .toBuffer();
          encoded.push(compressed.toString("base64"));
        } catch (e) {
          console.warn("[LLMHelper] streamWithOllama: compression failed, falling back to raw:", p, e);
          try {
            const data = await fs.promises.readFile(p);
            encoded.push(data.toString("base64"));
          } catch (e2) {
            console.warn("[LLMHelper] streamWithOllama: failed to read image, skipping:", p, e2);
          }
        }
      }
      if (encoded.length) images = encoded;
    }

    try {
      let response: Response;

      if (images?.length) {
        // Empirically: gemma4:e4b only sees images via /api/chat (NOT /api/generate, despite docs).
        // But splitting system/user into separate role messages causes the small quantized model
        // to lose focus during vision. Fix: use /api/chat for visibility, single user message
        // with everything folded in — avoids role-based attention splitting.
        const visionSystemPrompt = (systemPrompt === UNIVERSAL_SYSTEM_PROMPT)
          ? OLLAMA_VISION_SYSTEM_PROMPT
          : systemPrompt;

        const unifiedContent = `${visionSystemPrompt}\n\n---\n\nUser request: ${message}${context ? `\n\nCONTEXT:\n${context}` : ''}\n\nTask: Read the screenshot carefully — including any comments, TODOs, or partial code. If a comment like "# implement and lru cache" or any task hint is visible, that IS the problem to solve. Write the complete working solution now. Do not ask for clarification. Do not describe the UI.`;

        response = await fetch(`${this.ollamaUrl}/api/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: this.ollamaModel,
            messages: [
              { role: 'user', content: unifiedContent, images }
            ],
            stream: true,
            options: { temperature: 0.2, ...qwenRunnerOptionsFor(this.ollamaModel) }
          })
        });
      } else {
        // Text-only: use /api/generate (faster, works for all models)
        response = await fetch(`${this.ollamaUrl}/api/generate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: this.ollamaModel,
            prompt: fullPrompt,
            stream: true,
            options: { temperature: 0.7, ...qwenRunnerOptionsFor(this.ollamaModel) }
          })
        });
      }

      if (!response.body) throw new Error("No response body from Ollama");

      // @ts-ignore
      for await (const chunk of response.body) {
        const text = new TextDecoder().decode(chunk);
        const lines = text.split('\n').filter(l => l.trim());
        for (const line of lines) {
          try {
            const json = JSON.parse(line);
            // /api/generate returns json.response; /api/chat returns json.message?.content
            const token = json.response ?? json.message?.content;
            if (token) yield token;
            if (json.done) return;
          } catch (e) {
            // ignore partial json
          }
        }
      }
    } catch (e) {
      console.error("Ollama streaming failed", e);
      yield "Error: Failed to stream from Ollama.";
    }
  }

  // --- CUSTOM PROVIDER STREAMING ---
  private async * streamWithCustom(message: string, context?: string, imagePaths?: string[], systemPrompt: string = UNIVERSAL_SYSTEM_PROMPT): AsyncGenerator<string, void, unknown> {
    if (!this.customProvider) return;
    // We reuse the executeCustomProvider logic but we need it to stream.
    // If the user provided a curl command, it might support streaming (SSE) or not.
    // If we execute it via Child Process, we can read stdout stream.

    // 1. Prepare command with variables
    // Re-use logic from executeCustomProvider to replace variables
    // But we can't easily reuse the function since it awaits the whole fetch.
    // So we'll implement a simplified streaming version using our existing variable replacer and node-fetch.

    const curlCommand = this.customProvider.curlCommand;
    const requestConfig = curl2Json(curlCommand);

    let base64Image = "";
    if (imagePaths?.length) {
      try {
        // Use the first image for custom providers (they typically only support one)
        const data = await fs.promises.readFile(imagePaths[0]);
        base64Image = data.toString("base64");
      } catch (e) { }
    }

    const combinedMessage = context ? `${context}\n\n${message}` : message;

    const variables = {
      TEXT: combinedMessage,
      PROMPT: combinedMessage,
      SYSTEM_PROMPT: systemPrompt,
      USER_MESSAGE: message,
      CONTEXT: context || "",
      IMAGE_BASE64: base64Image,
    };

    const url = deepVariableReplacer(requestConfig.url, variables);
    const headers = deepVariableReplacer(requestConfig.header || {}, variables);
    let body = deepVariableReplacer(requestConfig.data || {}, variables);

    // Auto-upgrade last user message to multimodal content array when an image is present.
    // No-op for non-OpenAI formats and templates already containing a proper image_url part.
    if (base64Image && imagePaths?.[0]) {
      body = injectImageIntoMessages(body, base64Image, imagePaths[0]);
    }

    const streamAbort = new AbortController();
    const streamTimeout = setTimeout(() => streamAbort.abort(), 30_000);
    try {
      const response = await fetch(url, {
        method: requestConfig.method || 'POST',
        headers: headers,
        body: JSON.stringify(body),
        signal: streamAbort.signal,
      });
      clearTimeout(streamTimeout);

      if (!response.ok) {
        const errorText = await response.text();
        console.error(`Custom Provider HTTP ${response.status}: ${errorText.substring(0, 200)}`);
        yield `Error: Custom Provider returned HTTP ${response.status}`;
        return;
      }

      if (!response.body) return;

      // Collect all chunks to handle both SSE streaming and non-SSE JSON responses
      let fullBody = "";
      let yieldedAny = false;

      // @ts-ignore
      for await (const chunk of response.body) {
        const text = new TextDecoder().decode(chunk);
        fullBody += text;

        const lines = text.split('\n');
        for (const line of lines) {
          if (line.trim().length === 0) continue;

          const items = this.parseStreamLine(line);
          if (items) {
            yield items;
            yieldedAny = true;
          }
        }
      }

      // If no SSE content was yielded, try parsing the full body as JSON
      // This handles non-streaming responses (e.g. Ollama with stream: false)
      // But skip if it looks like SSE data (starts with "data: ")
      if (!yieldedAny && fullBody.trim().length > 0 && !fullBody.trim().startsWith("data: ")) {
        try {
          const data = JSON.parse(fullBody);
          const extracted = this.extractFromCommonFormats(data);
          if (extracted) yield extracted;
        } catch {
          // Not JSON, yield raw text if it's not looking like garbage
          if (fullBody.length < 5000) yield fullBody.trim();
        }
      }

    } catch (e) {
      clearTimeout(streamTimeout);
      console.error("Custom streaming failed", e);
      yield "Error streaming from custom provider.";
    }
  }

  private parseStreamLine(line: string): string | null {
    const trimmed = line.trim();
    if (!trimmed) return null;

    // 1. Handle SSE (data: ...)
    if (trimmed.startsWith("data: ")) {
      if (trimmed === "data: [DONE]") return null;
      try {
        const json = JSON.parse(trimmed.substring(6));
        return this.extractFromCommonFormats(json);
      } catch {
        return null;
      }
    }

    // 2. Handle raw JSON chunks (Ollama/Generic)
    if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
      try {
        const json = JSON.parse(trimmed);
        return this.extractFromCommonFormats(json);
      } catch {
        return null;
      }
    }

    return null;
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }


  public isUsingOllama(): boolean {
    return this.useOllama;
  }

  public async getOllamaModels(): Promise<string[]> {
    const baseUrl = (this.ollamaUrl || "http://127.0.0.1:11434").replace('localhost', '127.0.0.1');

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 1000); // Fast 1s timeout

      const response = await fetch(`${baseUrl}/api/tags`, {
        signal: controller.signal
      });

      clearTimeout(timeoutId);

      if (!response.ok) return [];

      const data = await response.json();
      if (data && data.models) {
        return data.models.map((m: any) => m.name);
      }

      return [];
    } catch (error: any) {
      // Silently catch connection refused/timeout errors. 
      // OllamaManager handles logging the startup status.
      return [];
    }
  }

  public async forceRestartOllama(): Promise<boolean> {
    try {
      console.log("[LLMHelper] Attempting to force restart Ollama...");

      // 1. Check for process on port 11434
      try {
        const { stdout } = await execAsync(`lsof -t -i:11434`);
        // SECURITY FIX (P1-1): Validate EACH PID token from lsof before shell interpolation.
        // lsof -t returns one PID per line when multiple processes are on the port.
        const pids = stdout.trim().split(/\s+/).filter(p => /^\d+$/.test(p));
        for (const pid of pids) {
          console.log(`[LLMHelper] Found blocking PID: ${pid}. Killing...`);
          await execAsync(`kill -9 ${pid}`);
        }
        if (pids.length === 0 && stdout.trim()) {
          console.warn(`[LLMHelper] Unexpected lsof output (no valid PIDs): "${stdout.trim().substring(0, 50)}". Skipping kill.`);
        }
      } catch (e: any) {
        // lsof returns exit code 1 if no process found — that is expected, swallow it.
        // Only surface genuinely unexpected errors.
        if (!e.message?.includes('exit code 1') && e.code !== 1) {
          console.warn('[LLMHelper] lsof error (non-fatal):', e.message);
        }
      }

      // 2. Restart Ollama through the Manager (which handles polling and background spawn)
      // We don't want to use exec('ollama serve') here directly anymore to avoid duplicate tracking
      const { OllamaManager } = require('./services/OllamaManager');
      await OllamaManager.getInstance().init();

      return true;
    } catch (error) {
      console.error("[LLMHelper] Failed to restart Ollama:", error);
      return false;
    }
  }

  public getCurrentProvider(): "ollama" | "gemini" | "custom" {
    if (this.customProvider) return "custom";
    return this.useOllama ? "ollama" : "gemini";
  }

  public getCurrentModel(): string {
    if (this.customProvider) return this.customProvider.name;
    if (this.activeCurlProvider) return this.activeCurlProvider.id;
    return this.useOllama ? this.ollamaModel : this.currentModelId;
  }

  /**
   * Get the Gemini client for mode-specific LLMs
   * Used by AnswerLLM, AssistLLM, FollowUpLLM, RecapLLM
   * RETURNS A PROXY client that handles retries and fallbacks transparently
   */
  public getGeminiClient(): GoogleGenAI | null {
    if (!this.client) return null;
    return this.createRobustClient(this.client);
  }

  /**
   * Get the Groq client for mode-specific LLMs
   */
  public getGroqClient(): Groq | null {
    return this.groqClient;
  }

  /**
   * Check if Groq is available
   */
  public hasGroq(): boolean {
    return this.groqClient !== null;
  }

  /**
   * Get the OpenAI client for mode-specific LLMs
   */
  public getOpenaiClient(): OpenAI | null {
    return this.openaiClient;
  }

  /**
   * Get the Claude client for mode-specific LLMs
   */
  public getClaudeClient(): Anthropic | null {
    return this.claudeClient;
  }

  /**
   * Check if OpenAI is available
   */
  public hasOpenai(): boolean {
    return this.openaiClient !== null;
  }

  /**
   * Check if Claude is available
   */
  public hasClaude(): boolean {
    return this.claudeClient !== null;
  }

  /**
   * Stream with Groq using a specific prompt, with Gemini fallback
   * Used by mode-specific LLMs (RecapLLM, FollowUpLLM, WhatToAnswerLLM)
   * @param groqMessage - Message with Groq-optimized prompt
   * @param geminiMessage - Message with Gemini prompt (for fallback)
   * @param config - Optional temperature and max tokens
   */
  public async * streamWithGroqOrGemini(
    groqMessage: string,
    geminiMessage: string,
    config?: { temperature?: number; maxTokens?: number }
  ): AsyncGenerator<string, void, unknown> {
    const temperature = config?.temperature ?? 0.3;
    const maxTokens = config?.maxTokens ?? 8192;

    // Try Groq first if available
    if (this.groqClient) {
      try {
        console.log(`[LLMHelper] 🚀 Mode-specific Groq stream starting...`);
        const stream = await this.groqClient.chat.completions.create({
          model: GROQ_MODEL,
          messages: [{ role: "user", content: groqMessage }],
          stream: true,
          temperature: temperature,
          max_tokens: maxTokens,
        });

        for await (const chunk of stream) {
          const content = chunk.choices[0]?.delta?.content;
          if (content) {
            yield content;
          }
        }
        console.log(`[LLMHelper] ✅ Mode-specific Groq stream completed`);
        return; // Success - done
      } catch (err: any) {
        console.warn(`[LLMHelper] ⚠️ Groq mode-specific failed: ${err.message}, falling back to Gemini`);
      }
    }

    // Fallback to Gemini
    if (this.client) {
      console.log(`[LLMHelper] 🔄 Falling back to Gemini for mode-specific request...`);
      yield* this.streamWithGeminiModel(geminiMessage, GEMINI_FLASH_MODEL);
    } else {
      throw new Error("No LLM provider available");
    }
  }

  /**
   * Creates a proxy around the real Gemini client to intercept generation calls
   * and apply robust retry/fallback logic without modifying consumer code.
   */
  private createRobustClient(realClient: GoogleGenAI): GoogleGenAI {
    // We proxy the 'models' property to intercept 'generateContent'
    const modelsProxy = new Proxy(realClient.models, {
      get: (target, prop, receiver) => {
        if (prop === 'generateContent') {
          return async (args: any) => {
            return this.generateWithFallback(realClient, args);
          };
        }
        return Reflect.get(target, prop, receiver);
      }
    });

    // We proxy the client itself to return our modelsProxy
    return new Proxy(realClient, {
      get: (target, prop, receiver) => {
        if (prop === 'models') {
          return modelsProxy;
        }
        return Reflect.get(target, prop, receiver);
      }
    });
  }

  /**
   * ROBUST GENERATION STRATEGY (SPECULATIVE PARALLEL EXECUTION)
   * 1. Attempt with original model (Flash).
   * 2. If it fails/empties:
   *    - IMMEDIATELY launch two requests in parallel:
   *      a) Retry Flash (Attempt 2)
   *      b) Start Pro (Backup)
   * 3. Return whichever finishes successfully first (prioritizing Flash if both fast).
   * 4. If both fail, try Flash one last time (Attempt 3).
   * 5. If that fails, throw error.
   */
  private async generateWithFallback(client: GoogleGenAI, args: any): Promise<any> {
    const originalModel = args.model;

    // Helper to check for valid content
    const isValidResponse = (response: any) => {
      const candidate = response.candidates?.[0];
      if (!candidate) return false;
      // Check for text content
      if (response.text && response.text.trim().length > 0) return true;
      if (candidate.content?.parts?.[0]?.text && candidate.content.parts[0].text.trim().length > 0) return true;
      if (typeof candidate.content === 'string' && candidate.content.trim().length > 0) return true;
      return false;
    };

    // 1. Initial Attempt (Flash)
    try {
      const response = await client.models.generateContent({
        ...args,
        model: originalModel
      });
      if (isValidResponse(response)) return response;
      console.warn(`[LLMHelper] Initial ${originalModel} call returned empty/invalid response.`);
    } catch (error: any) {
      console.warn(`[LLMHelper] Initial ${originalModel} call failed: ${error.message}`);
    }

    console.log(`[LLMHelper] 🚀 Triggering Speculative Parallel Retry (Flash + Pro)...`);

    // 2. Parallel Execution (Retry Flash vs Pro)
    // We create promises for both but treat them carefully
    const flashRetryPromise = (async () => {
      // Small delay before retry to let system settle? No, user said "immediately"
      try {
        const res = await client.models.generateContent({ ...args, model: originalModel });
        if (isValidResponse(res)) return { type: 'flash', res };
        throw new Error("Empty Flash Response");
      } catch (e) { throw e; }
    })();

    const proBackupPromise = (async () => {
      try {
        // Pro might be slower, but it's the robust backup
        const res = await client.models.generateContent({ ...args, model: GEMINI_PRO_MODEL });
        if (isValidResponse(res)) return { type: 'pro', res };
        throw new Error("Empty Pro Response");
      } catch (e) { throw e; }
    })();

    // 3. Race / Fallback Logic
    try {
      // We want Flash if it succeeds, but will accept Pro if Flash fails
      // If Flash finishes first and success -> return Flash
      // If Pro finishes first -> wait for Flash? Or return Pro?
      // User said: "if the gemini 3 flash again fails the gemini 3 pro response can be immediatly displayed"
      // This implies we prioritize Flash's *result*, but if Flash fails, we want Pro.

      // We use Promise.any to get the first *successful* result
      const winner = await Promise.any([flashRetryPromise, proBackupPromise]);
      console.log(`[LLMHelper] Parallel race won by: ${winner.type}`);
      return winner.res;

    } catch (aggregateError) {
      console.warn(`[LLMHelper] Both parallel retry attempts failed.`);
    }

    // 4. Last Resort: Flash Final Retry
    console.log(`[LLMHelper] ⚠️ All parallel attempts failed. Trying Flash one last time...`);
    try {
      return await client.models.generateContent({ ...args, model: originalModel });
    } catch (finalError) {
      console.error(`[LLMHelper] Final retry failed.`);
      throw finalError;
    }
  }

  private async withTimeout<T>(promise: Promise<T>, timeoutMs: number, operationName: string): Promise<T> {
    let timeoutHandle: NodeJS.Timeout;
    const timeoutPromise = new Promise<T>((_, reject) => {
      timeoutHandle = setTimeout(() => reject(new Error(`${operationName} timed out after ${timeoutMs}ms`)), timeoutMs);
    });

    // Suppress unhandled-rejection if the original promise settles after the timeout wins the race
    promise.catch(() => { });

    return Promise.race([
      promise.then(result => {
        clearTimeout(timeoutHandle!);
        return result;
      }),
      timeoutPromise,
    ]);
  }

  /**
   * Robust Meeting Summary Generation
   * Strategy:
   * 0. Custom / cURL Provider (if user selected one — always takes priority)
   * 1. Natively API (if configured)
   * 2. Groq (if context text < 100k tokens approx)
   * 3. Gemini Flash (Retry 2x)
   * 4. Gemini Pro (Retry 5x)
   */
  public async generateMeetingSummary(systemPrompt: string, context: string, groqSystemPrompt?: string): Promise<string> {
    console.log(`[LLMHelper] generateMeetingSummary called. Context length: ${context.length}`);

    // Helper: Estimate tokens (crude approximation: 4 chars = 1 token)
    const estimateTokens = (text: string) => Math.ceil(text.length / 4);
    const tokenCount = estimateTokens(context);
    console.log(`[LLMHelper] Estimated tokens: ${tokenCount}`);

    // ATTEMPT 0: Custom Provider (highest priority — user explicitly chose this)
    if (this.customProvider || this.activeCurlProvider) {
      try {
        console.log(`[LLMHelper] Attempting custom provider for summary...`);
        // Collect the async generator into a Promise so withTimeout works.
        // ignoreKnowledgeMode=false: meeting summaries now respect the user's Context toggle.
        // When OFF, the orchestrator gate is skipped and behaviour matches the previous bypass.
        const collectChunks = async (): Promise<string> => {
          let result = '';
          for await (const chunk of this.streamChat(`Context:\n${context}`, undefined, undefined, systemPrompt, false)) {
            result += chunk;
          }
          return result;
        };
        const text = await this.withTimeout(collectChunks(), 60000, 'Custom Provider Summary');
        if (text.trim().length > 0) {
          console.log(`[LLMHelper] ✅ Custom provider summary generated successfully.`);
          return this.processResponse(text);
        }
      } catch (e: any) {
        console.warn(`[LLMHelper] ⚠️ Custom provider summary failed: ${e.message}. Falling back...`);
      }
    }

    // ATTEMPT 1: Natively API (if configured — first in chain)
    if (this.hasNatively()) {
      try {
        console.log(`[LLMHelper] Attempting Natively API for summary...`);
        const text = await this.withTimeout(
          this.generateWithNatively(`Context:\n${context}`, systemPrompt),
          60000,
          'Natively Summary'
        );
        if (text.trim().length > 0) {
          console.log(`[LLMHelper] ✅ Natively API summary generated successfully.`);
          return this.processResponse(text);
        }
      } catch (e: any) {
        console.warn(`[LLMHelper] ⚠️ Natively API summary failed: ${e.message}. Falling back...`);
      }
    }

    if (this.groqClient && tokenCount < 100000) {
      console.log(`[LLMHelper] Attempting Groq for summary...`);
      try {
        const groqPrompt = groqSystemPrompt || systemPrompt;
        const response = await this.withTimeout(
          this.groqClient.chat.completions.create({
            model: GROQ_MODEL,
            messages: [
              { role: "system", content: groqPrompt },
              { role: "user", content: `Context:\n${context}` }
            ],
            temperature: 0.3,
            max_tokens: 8192,
            stream: false
          }),
          45000,
          "Groq Summary"
        );

        const text = response.choices[0]?.message?.content || "";
        if (text.trim().length > 0) {
          console.log(`[LLMHelper] ✅ Groq summary generated successfully.`);
          return this.processResponse(text);
        }
      } catch (e: any) {
        console.warn(`[LLMHelper] ⚠️ Groq summary failed: ${e.message}. Falling back to Gemini...`);
      }
    } else {
      if (tokenCount >= 100000) {
        console.log(`[LLMHelper] Context too large for Groq (${tokenCount} tokens). Skipping straight to Gemini.`);
      }
    }

    // ATTEMPT 3: Gemini Flash (with 2 retries = 3 attempts total)
    console.log(`[LLMHelper] Attempting Gemini Flash for summary...`);
    const contents = [{ text: `${systemPrompt}\n\nCONTEXT:\n${context}` }];

    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const text = await this.withTimeout(
          this.generateWithFlash(contents),
          45000,
          `Gemini Flash Summary (Attempt ${attempt})`
        );
        if (text.trim().length > 0) {
          console.log(`[LLMHelper] ✅ Gemini Flash summary generated successfully (Attempt ${attempt}).`);
          return this.processResponse(text);
        }
      } catch (e: any) {
        console.warn(`[LLMHelper] ⚠️ Gemini Flash attempt ${attempt}/3 failed: ${e.message}`);
        if (attempt < 3) {
          await new Promise(r => setTimeout(r, 1000 * attempt)); // Linear backoff
        }
      }
    }

    // ATTEMPT 4: Gemini Pro
    console.log(`[LLMHelper] ⚠️ Flash exhausted. Switching to Gemini Pro for robust retry...`);
    const maxProRetries = 5;

    if (this.client) {
      for (let attempt = 1; attempt <= maxProRetries; attempt++) {
        try {
          console.log(`[LLMHelper] 🔄 Gemini Pro Attempt ${attempt}/${maxProRetries}...`);
          const response = await this.withTimeout(
            // @ts-ignore
            this.client.models.generateContent({
              model: GEMINI_PRO_MODEL,
              contents: contents,
              config: {
                maxOutputTokens: MAX_OUTPUT_TOKENS,
                temperature: 0.3,
              }
            }),
            60000,
            `Gemini Pro Summary (Attempt ${attempt})`
          );
          const text = response.text || "";

          if (text.trim().length > 0) {
            console.log(`[LLMHelper] ✅ Gemini Pro summary generated successfully.`);
            return this.processResponse(text);
          }
        } catch (e: any) {
          console.warn(`[LLMHelper] ⚠️ Gemini Pro attempt ${attempt} failed: ${e.message}`);
          // Aggressive backoff for Pro: 2s, 4s, 8s, 16s, 32s
          const backoff = 2000 * Math.pow(2, attempt - 1);
          console.log(`[LLMHelper] Waiting ${backoff}ms before next retry...`);
          await new Promise(r => setTimeout(r, backoff));
        }
      }
    } else {
      console.log(`[LLMHelper] Gemini client not initialized — skipping Gemini Pro.`);
    }

    throw new Error("Failed to generate summary after all fallback attempts.");
  }

  public async switchToOllama(model?: string, url?: string): Promise<void> {
    this.useOllama = true;
    if (url) this.ollamaUrl = url;

    if (model) {
      this.ollamaModel = model;
    } else {
      // Auto-detect first available model
      await this.initializeOllamaModel();
    }

    // console.log(`[LLMHelper] Switched to Ollama: ${this.ollamaModel} at ${this.ollamaUrl}`);
  }

  public async switchToGemini(apiKey?: string, modelId?: string): Promise<void> {
    if (modelId) {
      this.geminiModel = modelId;
    }

    if (apiKey) {
      this.apiKey = apiKey;
      this.client = drillGoogleClient(new GoogleGenAI({
        apiKey: apiKey,
        httpOptions: { apiVersion: "v1alpha" }
      }));
    } else if (!this.client) {
      throw new Error("No Gemini API key provided and no existing client");
    }

    this.useOllama = false;
    this.customProvider = null;
    // console.log(`[LLMHelper] Switched to Gemini: ${this.geminiModel}`);
  }

  public async switchToCustom(provider: CustomProvider): Promise<void> {
    this.customProvider = provider;
    this.useOllama = false;
    this.client = null;
    this.groqClient = null;
    this.openaiClient = null;
    this.claudeClient = null;
    console.log(`[LLMHelper] Switched to Custom Provider: ${provider.name}`);
  }

  public async testConnection(): Promise<{ success: boolean; error?: string }> {
    try {
      if (this.useOllama) {
        const available = await this.checkOllamaAvailable();
        if (!available) {
          return { success: false, error: `Ollama not available at ${this.ollamaUrl}` };
        }
        // Test with a simple prompt
        await this.callOllama("Hello");
        return { success: true };
      } else {
        if (!this.client) {
          return { success: false, error: "No Gemini client configured" };
        }
        // Test with a simple prompt using the selected model
        const text = await this.generateContent([{ text: "Hello" }])
        if (text) {
          return { success: true };
        } else {
          return { success: false, error: "Empty response from Gemini" };
        }
      }
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  }
  /**
   * Universal Chat (Non-streaming)
   */
  public async chat(message: string, imagePaths?: string[], context?: string, systemPromptOverride?: string): Promise<string> {
    let fullResponse = "";
    for await (const chunk of this.streamChat(message, imagePaths, context, systemPromptOverride)) {
      fullResponse += chunk;
    }
    return fullResponse;
  }

}
