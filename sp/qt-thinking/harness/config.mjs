// qt-thinking harness: EVERY frozen PREREG constant lives here (PREREG.md rev2, file sha256 prefix FB1DB94DDB8FEB50...; the full hash goes in LEDGER.md).
// A PREREG amendment is a one-file edit of this module. Copied from q4-1210/night/config.mjs (read, not edited) and cut to what this experiment uses.
// Constants the PREREG does NOT fix are marked BUILDER (listed in BUILD-REPORT.md).
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const SP = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp';
export const QT = `${SP}/qt-thinking`;
export const OUT_DIR = `${QT}/out`;                              // run evidence: stable folder outside Temp and outside the repo
export const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
export const WTI = `${MAIN}/.claude/worktrees/whole-turn/.claude/wt-integrate`;   // the chain, guard and cueRuleToUser come from its dist (read-only)
export const DIST = `${WTI}/dist-electron/electron/llm`;
export const GOLDEN = `${WTI}/electron/test/golden`;
export const GRADER_PROMPT = `${GOLDEN}/interview60.grader-prompt.md`;
export const CLAUDE_GRADER = `${SP}/claude-grader.cjs`;
export const JUDGE_EXPORT = `${SP}/q4-1207/grade-kit/export-lean.mjs`;
export const CUE_RUBRIC = `${SP}/cue-grader/rubric.md`;

// ---- section 3: prompts, frozen by hash --------------------------------------------------------------------------------------------------
export const PROMPTS_F2 = `${MAIN}/.claude/worktrees/whole-turn/.claude/wt-guard/electron/test/golden/interview60.runs/2026-12-13T11-54-23-f2-guard/interview60.prompts.json`;
export const PROMPTS_F2_SHA = 'AE5C8F6EE3D870A2F2C848EF19200CF747E83462D291B8C4D11772249F224728';
export const PROMPTS_F3 = `${MAIN}/.claude/worktrees/whole-turn/.claude/wt-llama/electron/test/golden/interview60.runs/2026-12-13T13-59-30-f3-drill/interview60.prompts.json`;   // fallback only
export const PROMPTS_F3_SHA = '8B705D2FAAD4547C55959A5BF116F063C64F5263E3B57463271D87B9DA8BB898';
export const CLASSES = ['RE', 'RH', 'EF'];                       // dealt in this order (section 7)
export const classOfId = (id) => { const m = /^(RE|RH|EF)\d+/.exec(id); if (!m) throw new Error(`REFUSED: id ${id} has no RE/RH/EF prefix`); return m[1]; };
export const CUE_ITEMS = 23;                                     // the cue-carrying items of F2 (RE 7, RH 14, EF 2)

// frozen code (section 3): sha256 prefix (16 hex, upper) of each file, checked at Phase 0 start, full-run start and full-run end (G8)
export const FROZEN = {
  [`${DIST}/verbalStreamFilter.js`]: 'C50857DB17A02049',
  [`${DIST}/answerGuard.js`]: '571345BDC28F0071',
  [`${DIST}/llamaLocal.js`]: '3675CF53BF3AA6E5',
  [`${DIST}/prompts.js`]: 'F68C238A37E253A0',
  [`${DIST}/llamaServer.js`]: 'B67A5A4F7DFB9E60',
  [`${GOLDEN}/problems.verbal.mjs`]: '339B4660465C0908',
  [GRADER_PROMPT]: 'DFED74D4101469BC',
  [CUE_RUBRIC]: 'FCE7AC5BB1E32864',
  [CLAUDE_GRADER]: '624247E96EF8CBD7',
};

// ---- section 3: server -------------------------------------------------------------------------------------------------------------------
export const MODELS = 'C:\\Users\\sotka\\natively-models';
export const LLAMA_EXE = `${MODELS}\\llama.cpp\\b13016\\llama-server.exe`;
export const LLAMA_EXE_SHA_PREFIX = 'E2F930D1F7A7D820';
export const GGUF = `${MODELS}\\dl-1207gsq\\Qwen4-35B-A3B-GSQ-RCO-Q2_K_XL-00001-of-00002.gguf`;
FROZEN[LLAMA_EXE] = LLAMA_EXE_SHA_PREFIX;   // B3: the server binary is part of the frozen set (G8)
export const GGUF_FILES = [   // B3: byte sizes from q4-1210 config.mjs GGUF_FILES
  { path: GGUF, bytes: 14462927136 },
  { path: `${MODELS}\\dl-1207gsq\\Qwen4-35B-A3B-GSQ-RCO-Q2_K_XL-00002-of-00002.gguf`, bytes: 21760487616 },
];
export const LLAMA_PORT = 8091;
export const LLAMA_FOREIGN_PORT = 8092;                          // the app's own server: never killed (G6)
export const LLAMA_ARGS = ['-m', GGUF, '-ngl', '99', '-c', '16384', '-fa', 'on', '-b', '2048', '-ub', '1024', '-np', '1', '--cache-ram', '24576', '--jinja', '-lm', 'none', '--port', String(LLAMA_PORT)];   // the app's flags; NO --reasoning-* flag
export const GGUF_TEMPLATE = `${QT}/gguf-template.txt`;     // A1.1: the reference file P0 reads (hashed first; its raise lines 100/106/111 are what the V errors must cite)
export const TEMPLATE_SHA_PREFIX ='FA5C7FB06AB489F8';           // P0: sha256 of the GGUF-embedded chat template (11,670 chars)
export const CTX = 16384;
export const HEALTH_MAX_S = 300;                                 // BUILDER: q4-1210 wait for /health 200
export const HEALTH_PROBE_MS = 5000;                             // block-void rule: no /health 200 within 5 s after a hang

// ---- section 4: sampling, closing line, arms ---------------------------------------------------------------------------------------------
export const NS = { temperature: 0.7, top_p: 0.8, top_k: 20, presence_penalty: 1.5, min_p: 0, repeat_penalty: 1.0 };
export const TS = { temperature: 1.0, top_p: 0.95, top_k: 20, presence_penalty: 0.0, min_p: 0, repeat_penalty: 1.0 };
export const QCLOSE = '\n\nConsidering the limited time by the user, I have to give the solution based on the thinking directly now.\n';
export const MAX_TOKENS_OFF = 1024;
export const M_RULE = { cap: 8192, ctx: CTX, margin: 256 };      // M = min(8192, 16384 - P_max - 256)
export const CAP_TAIL = 1088;                                    // max_tokens N + 1088 for the CAP arms; also n_predict of method A's phase 2
export const BASE_ORDER = ['OFF-a', 'LOW', 'CAP-64', 'HIGH', 'OFF-b', 'CAP-192', 'LOW-ns', 'CAP-512'];
export const CAP_N = { 'CAP-64': 64, 'CAP-192': 192, 'CAP-512': 512 };
export const CAP_METHODS = ['S', 'C', 'A'];                      // tried in this order
export const CAP_SLACK = 4;                                      // P4 (i): thinking tokens <= N + T_msg + 4 (C: N + 8)
export const CAP_SLACK_C = 8;
export const ECAP_LOW_P90 = 192;                                 // E_cap = high only if LOW's thinking p90 <= 192 over the probe prompts
// firstContentMs / totalMs: no content / total past this = hang (OFF arms) or runaway (thinking arms); silenceMs: no SSE data at all = hang
export const TIMEOUTS = { off: { firstContentMs: 30000, totalMs: 60000 }, think: { firstContentMs: 60000, totalMs: 90000 }, silenceMs: 30000 };
export const RETRY_MS = 10000;                                   // one transport retry after 10 s (ask.mjs)
export const APP_TOTAL_MS = 60000;                               // QWEN_TOTAL_MS: the cut60 rule
export const APP_FIRST_TOKEN_MS = 8333;                          // QWEN_FIRST_TOKEN_MS: S-H2 on t_content
export const THINK_KWARGS = { off: { enable_thinking: false, reasoning_effort: 'off' }, low: { enable_thinking: true, reasoning_effort: 'low' }, high: { enable_thinking: true, reasoning_effort: 'high' }, xhigh: { enable_thinking: true, reasoning_effort: 'xhigh' } };
// name -> arm spec. cap: N or null. effort: 'E_cap' = resolved from Phase 0. mt: 'off' (1024) | 'M' | 'cap' (N + 1088).
export const ARMS = {
  'OFF-a': { sampling: 'NS', effort: 'off', mt: 'off', cap: null, kind: 'off' },
  'OFF-b': { sampling: 'NS', effort: 'off', mt: 'off', cap: null, kind: 'off' },
  LOW: { sampling: 'TS', effort: 'low', mt: 'M', cap: null, kind: 'think' },
  HIGH: { sampling: 'TS', effort: 'high', mt: 'M', cap: null, kind: 'think' },
  'CAP-64': { sampling: 'TS', effort: 'E_cap', mt: 'cap', cap: 64, kind: 'think' },
  'CAP-192': { sampling: 'TS', effort: 'E_cap', mt: 'cap', cap: 192, kind: 'think' },
  'CAP-512': { sampling: 'TS', effort: 'E_cap', mt: 'cap', cap: 512, kind: 'think' },
  'LOW-ns': { sampling: 'NS', effort: 'low', mt: 'M', cap: null, kind: 'think' },
  XHIGH: { sampling: 'TS', effort: 'xhigh', mt: 'M', cap: null, kind: 'think' },   // Phase 0 only
};
export const SAMPLING = { NS, TS };
export const CUT_ORDER = ['LOW-ns', 'HIGH', 'CAP-512', 'CAP-64'];   // section 10; never dropped: OFF-a, OFF-b, LOW, CAP-192
export const PRIME_USER = 'Say OK.';

// ---- section 5: Phase 0 ------------------------------------------------------------------------------------------------------------------
export const PROBE = {
  ids: ['RH09', 'RH05', 'RH13', 'RE01', 'EF03'],
  p1Id: 'RE01', p2Id: 'RE01', p7Id: 'RE01', switchId: 'RE01', p13Id: 'RE01',
  p1: { 'V-a': { enable_thinking: false, reasoning_effort: 'low' }, 'V-b': { reasoning_effort: 'medium' }, 'V-c': { enable_thinking: true, reasoning_effort: 'off' } },
  p1Text: { 'V-a': 'Conflicting thinking settings', 'V-b': 'Unexpected reasoning effort', 'V-c': 'Conflicting thinking settings' },
  p2: { 'F-a': { kwargs: { reasoning_effort: 'low' } }, 'F-b': { kwargs: { enable_thinking: true, reasoning_effort: 'low' } }, 'F-c': { top: { reasoning_effort: 'low' } }, 'F-d': { kwargs: { enable_thinking: true } } },
  p2MaxTokens: 1024,
  p7MaxTokens: 48,
  switchSeq: ['OFF-a', 'LOW', 'OFF-a', 'LOW', 'OFF-a'],
  p5HitPromptN: 4000, p5HitMargin: 1,
  p6: { offTol: 2, thinkTol: 3, frac: 0.95 },
  p9: { minPrompts: 4, medianRatio: 1.5 },
  p10MaxH: 5.0,
  p11: { vramMiB: 15360, privateGrowthMB: 2048 },
  p12: { minDiffer: 4, prefixFrac: 0.5 },
  p4: { minBinding: 2 },
  runawayStop: 3,                                                // HIGH runaway on >= 3 of 5 = dropped
};
export const SEEDS = { guardless: 0, g1Shuffle: 12151, g1Order: 12152, g2: 12153, rounds: 12154, cueG1Shuffle: 12155, cueG1Order: 12156, cueG2: 12157 };

// ---- section 6: bars and floors ----------------------------------------------------------------------------------------------------------
export const FLOORS = { RH: 3, RE: 3, EF: 2 };
export const ROUTE_FLOOR = 3;
export const SPEED = { hardAddMs: 3000, easyP90AddMs: 300, easyP50AddMs: 150, hotFactor: 2 };
export const Z_ADD = { cls: 1, all: 2 };
export const HOLE_ADD = 1;
export const CUE_WRONG_ADD = 1;
export const LEAK = { span: 8, spokenHead: 40, reasoningHead: 80 };
export const LEAD_MIN = 2;
export const ROUNDS_MIN = 3;
export const EF_MIN_IDS = 6;
export const QWEN_START_MS = 6000;                               // routing: the wait the user already had before the Qwen leg

// ---- section 7: run ----------------------------------------------------------------------------------------------------------------------
export const ROUNDS = 4;
export const ROTATE_STEP = 3;
export const DEADLINE_MS = 5 * 3600000;
export const THERMAL = { waitAboveC: 75, pollMs: 3000, waitMaxMs: 180000, voidAtC: 90, voidWaitMaxMs: 300000 };
export const SAMPLER_MS = 2000;
export const GATE_WAIT = { waitMs: 10 * 60000, tries: 6, foreignLlamaTries: 3 };
export const COMMIT = { pct: 90, loadReserveMB: 18400, blockReserveMB: 18400, privateMarginMB: 1024 };   // G2: (committed + 18,400) < 90 % of the limit (load); per block net of our own server
export const MEM_STOP = { commitPct: 95, availMB: 1024, consecutive: 2, sampleMs: 2000 };
export const WOW_IMAGE = /^wow.*\.exe$/i;
export const CONN_ERR = /ECONNRESET|ECONNREFUSED|fetch failed|UND_ERR|EPIPE|ENOTFOUND/i;
export const BLOCK_VOID_MAX_BAD = 2;                             // > 2 final hang/error records void a block
export const BLOCK_ATTEMPTS = 2;                                 // void once = rerun once; twice = block INCONCLUSIVE

// ---- section 9: grading ------------------------------------------------------------------------------------------------------------------
export const S4 = { perFile: 40, minFiles: 3, shuffleSeed: 12151, orderSeed: 12152, graderModel: 'claude-opus-5-5', usageWaitsMin: [15, 30, 60], usageCapMs: 6 * 3600000 };
export const G2_ARMS_BASE = ['OFF-a', 'LOW'];                    // plus the best cap
export const CUE_FILE_BLOCKS = 23;
