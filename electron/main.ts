import { BackgroundVisibility } from './services/BackgroundVisibility';
import { app, BrowserWindow, Tray, Menu, nativeImage, ipcMain, shell, systemPreferences, screen, desktopCapturer } from "electron"
import path from "path"
import fs from "fs"
import { autoUpdater } from "electron-updater"
if (!app.isPackaged) {
  require('dotenv').config();
}

// Handle stdout/stderr errors at the process level to prevent EIO crashes
// This is critical for Electron apps that may have their terminal detached
process.stdout?.on?.('error', () => { });
process.stderr?.on?.('error', () => { });

process.on('uncaughtException', (err) => {
  logToFile('[CRITICAL] Uncaught Exception: ' + (err.stack || err.message || err));
});

process.on('unhandledRejection', (reason, promise) => {
  logToFile('[CRITICAL] Unhandled Rejection at: ' + promise + ' reason: ' + (reason instanceof Error ? reason.stack : reason));
});

// CQ-04 fix: do NOT call app.getPath() at module load time.
// app.getPath('documents') is not guaranteed to be available before app.whenReady().
// Use a lazy getter instead — the path is resolved on first logToFile() call.
let _logFile: string | null = null;
const getLogFile = (): string | null => {
  if (_logFile) return _logFile;
  try {
    _logFile = path.join(app.getAppPath(), 'natively_debug.log');
    return _logFile;
  } catch {
    // app.ready not yet fired — return null, logToFile will skip silently
    return null;
  }
};

const originalLog = console.log;
const originalWarn = console.warn;
const originalError = console.error;

/** Maximum log file size before rotation (10 MB). */
const LOG_MAX_BYTES = 10 * 1024 * 1024;

function logToFile(msg: string) {
  try {
    const logFile = getLogFile();
    // If the app isn't ready yet (path not available), skip silently.
    if (!logFile) return;

    // P2-1: rotate the log file when it exceeds LOG_MAX_BYTES so that long-running
    // sessions (or meetings with dense transcripts) don't fill the user's disk.
    // The previous log is kept as .log.1 for one-generation rollover.
    try {
      const stat = fs.statSync(logFile);
      if (stat.size >= LOG_MAX_BYTES) {
        const rotated = logFile + '.1';
        if (fs.existsSync(rotated)) fs.unlinkSync(rotated);
        fs.renameSync(logFile, rotated);
      }
    } catch {
      // statSync throws if the file doesn't exist yet — that's fine
    }
    fs.appendFileSync(logFile, new Date().toISOString() + ' ' + msg + '\n');
  } catch (e) {
    // Ignore logging errors
  }
}

async function ensureMacMicrophoneAccess(context: string): Promise<boolean> {
  if (process.platform !== 'darwin') return true;

  try {
    const currentStatus = systemPreferences.getMediaAccessStatus('microphone');
    console.log(`[Main] macOS microphone permission before ${context}: ${currentStatus}`);

    if (currentStatus === 'granted') {
      return true;
    }

    const granted = await systemPreferences.askForMediaAccess('microphone');
    console.log(
      `[Main] macOS microphone permission request during ${context}: ${granted ? 'granted' : 'denied'}`
    );
    return granted;
  } catch (error) {
    console.error(`[Main] Failed to check macOS microphone permission during ${context}:`, error);
    return false;
  }
}

/**
 * Check macOS Screen Recording (kTCCServiceScreenCapture) permission status.
 *
 * Electron has no askForMediaAccess('screen') API — macOS only shows the TCC
 * dialog when the app actually calls a protected API (SCK / CoreAudio tap).
 * If the permission is 'denied', we cannot re-prompt; the user must re-enable
 * manually in System Settings → Privacy & Security → Screen Recording.
 *
 * Returns false only when the permission is explicitly 'denied'. All other
 * statuses ('granted', 'not-determined', 'restricted') return true because:
 *   - 'granted':         already allowed — nothing to do.
 *   - 'not-determined':  macOS will show the dialog when SCK/CoreAudio tap runs.
 *   - 'restricted':      managed device policy — nothing we can do programmatically.
 */
function getMacScreenCaptureStatus(): 'granted' | 'denied' | 'not-determined' | 'restricted' {
  if (process.platform !== 'darwin') return 'granted';
  
  // In development mode, macOS TCC often falsely reports 'denied' for the electron binary 
  // even if the user has granted permission to their Terminal app.
  if (!app.isPackaged) {
    console.log('[Main] Ignoring screen capture permission check in development mode');
    return 'granted';
  }

  try {
    return systemPreferences.getMediaAccessStatus('screen') as
      'granted' | 'denied' | 'not-determined' | 'restricted';
  } catch (error) {
    console.error('[Main] Failed to check screen recording permission:', error);
    return 'not-determined';
  }
}

console.log = (...args: any[]) => {
  const msg = args.map(a => (a instanceof Error) ? a.stack || a.message : (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' ');
  logToFile('[LOG] ' + msg);
  try {
    originalLog.apply(console, args);
  } catch { }
};

console.warn = (...args: any[]) => {
  const msg = args.map(a => (a instanceof Error) ? a.stack || a.message : (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' ');
  logToFile('[WARN] ' + msg);
  try {
    originalWarn.apply(console, args);
  } catch { }
};

console.error = (...args: any[]) => {
  const msg = args.map(a => (a instanceof Error) ? a.stack || a.message : (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' ');
  logToFile('[ERROR] ' + msg);
  try {
    originalError.apply(console, args);
  } catch { }
};

import { initializeIpcHandlers } from "./ipcHandlers"
import { WindowHelper } from "./WindowHelper"
import { SettingsWindowHelper } from "./SettingsWindowHelper"
import { ModelSelectorWindowHelper } from "./ModelSelectorWindowHelper"
import { CropperWindowHelper } from "./CropperWindowHelper"
import { ScreenshotHelper } from "./ScreenshotHelper"
import { KeybindManager } from "./services/KeybindManager"
import { ProcessingHelper } from "./ProcessingHelper"

import { IntelligenceManager } from "./IntelligenceManager"
import { SystemAudioCapture } from "./audio/SystemAudioCapture"
import { MicrophoneCapture } from "./audio/MicrophoneCapture"
import { GoogleSTT } from "./audio/GoogleSTT"
import { RestSTT } from "./audio/RestSTT"
import { GeminiLiveRouter } from "./audio/GeminiLiveRouter"
import { LiveRouterSession, readRouterModel, ROUTER4_MODEL, type RouterSessionEvent, type SpotAdvice, type SpotEvent, type SpotVoidEvent } from "./audio/LiveRouterSession"
import { createSpotter, type Spotter, type SpotIntent } from "./services/spotter"
import { RouterArbiter, type Outbound } from "./services/routerArbiter"
import { createRouterWiring } from "./services/routerWiring"
import { routerDiag } from "./services/routerDiag"
import { shouldFailOver, shouldRestartEar, EAR_FAILOVER_MODEL } from "./services/earFailover"
import { createEarSilenceWatch, EAR_SILENCE_GRACE_MS, earSilenceTailMsFromEnv, describeEarSilenceAtStartup, type EarSilenceWatch } from "./services/earSilence"
import { parseDrill, type SttDrillKind, muteChunk, armGeminiFailDrill, clearGeminiFailDrill, armGuardDrill, clearGuardDrill } from "./services/faultDrill"
import { armDrillOut, clearDrillOut, drillDebugPort } from "./services/drillOut"
import { ChipDeduper } from "./services/ChipDeduper"
import { AnswerOutcomeTracker, isAnswerFailure } from "./services/answerOutcome"
import { SttChannel } from "./audio/SttChannel"
import { DeepgramStreamingSTT } from "./audio/DeepgramStreamingSTT"
import { SttBackup } from "./audio/sttBackup"
import { SonioxStreamingSTT } from "./audio/SonioxStreamingSTT"
import { ElevenLabsStreamingSTT } from "./audio/ElevenLabsStreamingSTT"
import { OpenAIStreamingSTT } from "./audio/OpenAIStreamingSTT"
import { NativelyProSTT } from "./audio/NativelyProSTT"
import { ThemeManager } from "./ThemeManager"
import { RAGManager } from "./rag/RAGManager"
import { DatabaseManager } from "./db/DatabaseManager"
import { warmupIntentClassifier } from "./llm"

/** Unified type for all STT providers with optional extended capabilities */
type STTProvider = (GoogleSTT | RestSTT | DeepgramStreamingSTT | SonioxStreamingSTT | ElevenLabsStreamingSTT | OpenAIStreamingSTT | NativelyProSTT) & {
  finalize?: () => void;
  setAudioChannelCount?: (count: number) => void;
  notifySpeechEnded?: () => void;
  /** DeepgramStreamingSTT only: the app VAD's voice start/stop, which a stop turns into one Finalize. */
  notifyVoice?: (speaking: boolean) => void;
};

type ScreenshotWindowMode = 'launcher' | 'overlay';

/** Payload for stt-status IPC events broadcast from main to renderer */
interface SttStatusPayload {
  state: 'connected' | 'reconnecting' | 'failed';
  provider: string;
  error?: string;
  channel: 'user' | 'interviewer';
  reconnectAttempts?: number;
  note?: string;   // the backup's line for the System Audio card (electron/audio/sttBackup.ts)
  standIn?: boolean;   // failed, but 4 Live still supplies the words
}
type ScreenshotCaptureKind = 'full' | 'selective';

interface ScreenshotCaptureSession {
  captureKind: ScreenshotCaptureKind;
  wasMainWindowVisible: boolean;
  windowMode: ScreenshotWindowMode;
  wasSettingsVisible: boolean;
  wasModelSelectorVisible: boolean;
  overlayBounds: Electron.Rectangle | null;
  overlayDisplayId: number | null;
  restoreWithoutFocus: boolean;
}

/** dispatchDetection()'s input — one shape for both the whisper→Groq and Live pipelines. */
interface DetectionInput {
  question: string;
  intent: 'verbal' | 'coding' | 'behavioral';
  source: 'live' | 'whisper';
  anchor?: string;
  verdict: 'match' | 'paraphrase' | 'replaced' | 'unverifiable';
  chip?: any;
  /**
   * Set only when this call is a hold's own resolution (liveHold or
   * fragmentHold) of a previously held detection. Must skip the hold branch
   * even if the fresh verdict is still
   * 'unverifiable' (R37: "else proceed with the fresh verdict") — otherwise a
   * still-empty STT window re-offers to the hold forever (previous is always
   * null by the time onResolve runs, since resolveNow() clears `pending`
   * first), so the detection is never dispatched.
   */
  resolving?: boolean;
  /** The raw Live text, before reconciliation — the turn's liveClaim wants the ear's own words. */
  liveText?: string;
  /** Set on a turn dispatch/supersede: the joined Live texts of the turn, for the answer prompt's Live ear. */
  liveTexts?: string[];
  /** The turn's own dispatch/supersede, arriving through actOnTurn — skips dispatchDetection's marking block. */
  turnDispatch?: true;
  /** Version 2: a follower turn's dispatch (follower.ts): admitted without the similarity test. */
  follower?: true;
  /** Version 2: the queued follower whose place this one takes (its text holds that one's). */
  replacesTurn?: number;
  /** Version 2: the answered turn this one is joined to (Spotter.joinsTurn), carried to the live-question payload. */
  joinsTurn?: number;
  /** Version 2: set by the spotter's mark alone; the first verified detection of the turn replaces it. */
  standIn?: true;
  /** Turn dispatch/supersede only: the turn's text came from Live (true) or from the STT finals (false). */
  textFromLive?: boolean;
  /** Set on a turn dispatch/supersede: the machine turn's id at dispatch (spec 2026-10-03 §3.1) — runWhatShouldISay's ledger key; absent on every other path, which then gets no EARLIER QUESTION block. */
  turnId?: number;
  /** A short follow-up the Live ear reported after a recent answer ("Why that one?"): exempt from the under-4-words fragment drop, and carried onto the turn's dispatch. */
  followUp?: true;
}

// Knowledge modules (open-source build)
let KnowledgeOrchestratorClass: any = null;
let KnowledgeDatabaseManagerClass: any = null;
try {
    KnowledgeOrchestratorClass = require('./knowledge/KnowledgeOrchestrator').KnowledgeOrchestrator;
    KnowledgeDatabaseManagerClass = require('./knowledge/KnowledgeDatabaseManager').KnowledgeDatabaseManager;
} catch (e: any) {
    console.log('[Main] Knowledge modules not available — profile intelligence disabled.', e.message);
}

import { CredentialsManager } from "./services/CredentialsManager"
import { SettingsManager } from "./services/SettingsManager"
import { PhoneMirrorService } from "./services/PhoneMirrorService"
import { setVerboseLoggingFlag } from "./verboseLog"
import { pickIntelligenceSurface } from "./services/intelligenceSurface"
import { mentionsScreen } from "./services/screenReference"
import { ReleaseNotesManager } from "./update/ReleaseNotesManager"
import { OllamaManager } from './services/OllamaManager'
import { normalizeLiveMode } from './services/liveMode'
import { decideDispatch } from './services/detectionDispatch'
import { reconcileLiveQuestion, reconcileWindowMs } from './services/questionReconcile'
import { createLiveHold } from './services/liveHold'
import { isFragment, looksFragmentary } from './services/questionShape'
import { isSmallTalk } from './services/smallTalk'
import { followerDispatch, followerAsksNothing } from './services/follower'
import { resolveSttProvider } from './services/sttProviderOverride'
import { createEnergyVad, EnergyVad } from './audio/energyVad'
import { createEmbedPrefetch } from './services/embedPrefetch'
import { createInterviewerTurn, turnConstantsFromEnv, turnReviveEnabled, describeTurnReviveAtStartup, InterviewerTurn, TurnDecision } from './services/interviewerTurn'
import { pickTurnDetection, turnDispatchInput, isLateFinalChip, dropsAsLiveFragment, isTurnFinalsExempt } from './services/turnDispatch'
import { createAnswerQueue, type AnswerQueue, type AnswerQueueDeps } from './services/answerQueue'
import {
  turnSealEnabled, turnRescueEnabled, lateEchoParaphraseEnabled, describeLateEchoParaphraseAtStartup, answerQueueEnabled, answerStallMs, answerStartStallMs,
  describeTurnSealAtStartup, describeTurnRescueAtStartup, describeAnswerQueueAtStartup, describeAnswerCapAtStartup, describeAnswerStallAtStartup, describeAnswerStartStallAtStartup,
  sealedLine, staleDrop, lateReportDrop, answerStart, commitAnswer, commitSupersede, type CommitDeps,
} from './services/turnFeed'
import { describeVerbalHedgeAtStartup } from './llm/verbalHedge'
import { describeAnswerGuardAtStartup } from './llm/answerGuard'
import { describeLocalLlamaAtStartup, llamaStartupCleanup, killLlamaSync, meetingResourcesLine } from './llm/llamaServer'
import { describeQwenFallbackAtStartup, qwenMeetingStart, qwenMeetingEnd, qwenQuitRelease, qwenFallbackEnabled, qwenBreakerN } from './llm/qwenFallback'
import { describeFollowUpParentAtStartup } from './llm/followUpParent'
import { describeEarlierQuestionAtStartup } from './llm/earlierQuestion'
import { InterviewArchive, preserveCrashLogs, ArchiveStatus } from './archive/InterviewArchive'
import { resolveArchiveMode, describeArchiveAtStartup } from './archive/archiveMode'
import { readBuildInfo } from './archive/appInfo'
import { readSwitches } from './archive/setupInfo'
import { resolvePipelineVersion, describePipeline, type PipelineChoice, type PipelineStatus, type PipelineVersion } from './services/pipelineVersion'
import { createCallTimings, decisionTimes, callTimingsEnabled, describeCallTimingsAtStartup, setActiveCallTimings, fanOut, readCallTimings, deleteCallTimings, clearCallTimings, type CallTimings, type TimingSummary } from './services/callTimings'
import { AudioDevices } from './audio/AudioDevices'
import { waitAtMost } from './archive/waitAtMost'
import { OutputFollow } from './audio/outputFollow'
import { MicRecovery } from './audio/micRecovery'

// Where interviews are archived: local only, never under OneDrive-synced Desktop/Documents. Null off Windows.
const archiveRoot = (): string | null =>
  process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'natively', 'interviews') : null

/** Version 1 or 2, from NATIVELY_PIPELINE and the saved setting. Throws only on a bad or impossible environment value. Needs app ready. */
function readPipelineChoice(routerModel: string): PipelineChoice {
  return resolvePipelineVersion(process.env.NATIVELY_PIPELINE, SettingsManager.getInstance().get('pipelineVersion'), {
    routerOn: process.env.NATIVELY_LIVE_ROUTER !== '0',   // the same test as AppState.routerEnabled (that line is pinned by main.bundle1Wiring.test.ts)
    toolModeRouter: routerModel === ROUTER4_MODEL,
    reviveOn: turnReviveEnabled(),
  });
}

// Per-meeting timing files (services/callTimings.ts): local only, beside the interview archive; userData off Windows.
const callTimingsDir = (): string =>
  path.join(process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'natively') : app.getPath('userData'), 'call-timings')

export class AppState {
  private static instance: AppState | null = null

  private windowHelper: WindowHelper
  public settingsWindowHelper: SettingsWindowHelper
  public modelSelectorWindowHelper: ModelSelectorWindowHelper
  public cropperWindowHelper: CropperWindowHelper
  private screenshotHelper: ScreenshotHelper
  public processingHelper: ProcessingHelper

  private intelligenceManager: IntelligenceManager
  private interviewArchive: InterviewArchive | null = null
  private callTimings: CallTimings | null = null
  private themeManager: ThemeManager
  private ragManager: RAGManager | null = null
  private knowledgeOrchestrator: any = null
  private readonly backgroundVisibility = process.platform === 'win32'
    ? new BackgroundVisibility(() => this.hideTray(), () => {
        this.showTray();
      }, hidden => this._broadcastToAllWindows('background-mode-changed', hidden)) : null;
  private tray: Tray | null = null
  private updateAvailable: boolean = false
  private disguiseMode: 'terminal' | 'settings' | 'activity' | 'none' = 'none'

  // View management
  private view: "queue" | "solutions" = "queue"
  private isUndetectable: boolean = false

  private problemInfo: {
    problem_statement: string
    input_format: Record<string, any>
    output_format: Record<string, any>
    constraints: Array<Record<string, any>>
    test_cases: Array<Record<string, any>>
  } | null = null // Allow null

  private hasDebugged: boolean = false
  private isMeetingActive: boolean = false; // Guard for session state leaks
  private _isQuitting: boolean = false;
  private _verboseLogging: boolean = false;
  // Tracks whether STT sample-rate has been applied for the current capture
  // session. Reset on every reconfigureAudio / new pipeline build so the next
  // first-chunk handler reads the freshly-detected native rate.
  private _sysSttRateApplied: boolean = false;
  private _micSttRateApplied: boolean = false;
  private _disguiseTimers: NodeJS.Timeout[] = []; // Track forceUpdate timeouts
  private _dockDebounceTimer: NodeJS.Timeout | null = null; // Debounce dock state changes
  private _dockReassertTimers: NodeJS.Timeout[] = []; // Re-assert dock-hidden state after show+focus
  private _ollamaBootstrapPromise: Promise<void> | null = null;
  private screenshotCaptureInProgress: boolean = false;
  private fadeManager: import('./services/FadeManager').FadeManager | null = null;

  public getFadeManager() {
    return this.fadeManager;
  }

  public initFadeManager(): void {
    if (this.fadeManager) return;
    try {
      const {
        FadeManager,
        UioHookKeySource,
        ElectronFadeWindowAdapter,
      } = require('./services/FadeManager');
      this.fadeManager = new FadeManager(
        new UioHookKeySource(),
        new ElectronFadeWindowAdapter(this),
      );
      console.log('[FadeManager] Initialized');
    } catch (e) {
      console.error('[FadeManager] Failed to initialize — privacy fade disabled:', e);
    }
  }


  // Processing events
  public readonly PROCESSING_EVENTS = {
    //global states
    UNAUTHORIZED: "procesing-unauthorized",
    NO_SCREENSHOTS: "processing-no-screenshots",

    //states for generating the initial solution
    INITIAL_START: "initial-start",
    PROBLEM_EXTRACTED: "problem-extracted",
    SOLUTION_SUCCESS: "solution-success",
    INITIAL_SOLUTION_ERROR: "solution-error",

    //states for processing the debugging
    DEBUG_START: "debug-start",
    DEBUG_SUCCESS: "debug-success",
    DEBUG_ERROR: "debug-error"
  } as const

  private pipeline: PipelineChoice;   // chosen here and by setPipelineVersion; nothing acts on it yet

  constructor() {
    this.pipeline = readPipelineChoice(this.routerModel.model);
    // 1. Load boot-critical settings first (used by WindowHelpers)
    const settingsManager = SettingsManager.getInstance();
    this.isUndetectable = process.platform === 'win32' ? true : (settingsManager.get('isUndetectable') ?? false);
    this.disguiseMode = settingsManager.get('disguiseMode') ?? 'none';
    this._verboseLogging = settingsManager.get('verboseLogging') ?? false;
    setVerboseLoggingFlag(this._verboseLogging);
    console.log(`[AppState] Initialized with isUndetectable=${this.isUndetectable}, disguiseMode=${this.disguiseMode}, verboseLogging=${this._verboseLogging}`);

    // 2. Initialize Helpers with loaded state
    this.windowHelper = new WindowHelper(this)
    this.settingsWindowHelper = new SettingsWindowHelper()
    this.modelSelectorWindowHelper = new ModelSelectorWindowHelper()
    this.cropperWindowHelper = new CropperWindowHelper()

    // 3. Initialize other helpers
    this.screenshotHelper = new ScreenshotHelper(this.view)
    this.processingHelper = new ProcessingHelper(this)

    this.windowHelper.setContentProtection(this.isUndetectable);
    this.settingsWindowHelper.setContentProtection(this.isUndetectable);
    this.modelSelectorWindowHelper.setContentProtection(this.isUndetectable);
    this.cropperWindowHelper.setContentProtection(this.isUndetectable);

    if (process.platform === 'win32' || process.platform === 'darwin') {
      this.cropperWindowHelper.preload();
    }

    // Initialize KeybindManager
    const keybindManager = KeybindManager.getInstance();
    keybindManager.setWindowHelper(this.windowHelper);
    keybindManager.setupIpcHandlers();
    keybindManager.onUpdate(() => {
      this.updateTrayMenu();

    });

    keybindManager.onShortcutTriggered(async (actionId) => {
      console.log(`[Main] Global shortcut triggered: ${actionId}`);
      try {
        if (actionId === 'general:toggle-background' && this.backgroundVisibility) {
          if (this.backgroundVisibility.active) {
            this.backgroundVisibility.show();
          } else {
            this.backgroundVisibility.hide();
          }
          return;
        }

        if (actionId === 'general:toggle-visibility') {
          this.toggleMainWindow();
        } else if (actionId === 'general:toggle-mouse-passthrough') {
          // Adapted from public PR #113 — verify premium interaction
          this.toggleOverlayMousePassthrough();
        } else if (actionId === 'general:take-screenshot') {
          // Route to renderer via global-shortcut so the renderer handles the
          // screenshot through the IPC invoke path (request/response guarantee).
          // The old pattern — main takes screenshot → fires screenshot-taken event →
          // renderer listener catches it — was unreliable in overlay mode because the
          // fire-and-forget event could be missed if the listener registration had any
          // timing gap. The invoke path used by generalHandlers.takeScreenshot() is
          // already proven to work for UI-button screenshots; reuse it here.
          const mainWindow = this.getMainWindow();
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('global-shortcut', { action: 'takeScreenshot' });
          }
        } else if (actionId === 'general:selective-screenshot') {
          const mainWindow = this.getMainWindow();
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('global-shortcut', { action: 'selectiveScreenshot' });
          }
        } else if (actionId === 'general:capture-and-process') {
          // Single-trigger: capture current screen then immediately request AI analysis
          const screenshotPath = await this.takeScreenshot(false);
          const preview = await this.getImagePreview(screenshotPath);
          // Ensure the window is visible so the user can see the response without stealing focus
          this.showMainWindow(true);
          // win.focus() can cause macOS to re-activate the app. Re-hide the dock
          // if we are in undetectable mode.
          if (process.platform === 'darwin' && this.isUndetectable) {
            app.dock.hide();
          }
          const mainWindow = this.getMainWindow();
          if (mainWindow) {
            mainWindow.webContents.send("capture-and-process", {
              path: screenshotPath,
              preview
            });
          }

        // --- STEALTH SHORTCUTS: no focus, no show, pure IPC dispatch ---

        // Chat actions — fire into the renderer without focusing the window
        } else if (
          actionId === 'chat:whatToAnswer' ||
          actionId === 'chat:clarify' ||
          actionId === 'chat:followUp' ||
          actionId === 'chat:answer' ||
          actionId === 'chat:codeHint' ||
          actionId === 'chat:brainstorm' ||
          actionId === 'chat:dynamicAction4' ||
          actionId === 'chat:scrollUp' ||
          actionId === 'chat:scrollDown'
        ) {
          const actionMap: Record<string, string> = {
            'chat:whatToAnswer': 'whatToAnswer',
            'chat:clarify': 'clarify',
            'chat:followUp': 'followUp',
            'chat:answer': 'answer',
            'chat:codeHint': 'codeHint',
            'chat:brainstorm': 'brainstorm',
            'chat:dynamicAction4': 'dynamicAction4',
            'chat:scrollUp': 'scrollUp',
            'chat:scrollDown': 'scrollDown',
          };
          const action = actionMap[actionId];
          // Send to all windows without focusing — stealth operation
          const allWindows = BrowserWindow.getAllWindows();
          allWindows.forEach(win => {
            if (!win.isDestroyed()) {
              win.webContents.send('global-shortcut', { action });
            }
          });

        // Window movement — move window position without focus change
        } else if (actionId === 'window:move-up') {
          this.windowHelper.moveWindowUp();
        } else if (actionId === 'window:move-down') {
          this.windowHelper.moveWindowDown();
        } else if (actionId === 'window:move-left') {
          this.windowHelper.moveWindowLeft();
        } else if (actionId === 'window:move-right') {
          this.windowHelper.moveWindowRight();

        // General actions that are now global (stealth)
        } else if (actionId === 'general:process-screenshots') {
          const allWindows = BrowserWindow.getAllWindows();
          allWindows.forEach(win => {
            if (!win.isDestroyed()) {
              win.webContents.send('global-shortcut', { action: 'processScreenshots' });
            }
          });
        } else if (actionId === 'general:reset-cancel') {
          const allWindows = BrowserWindow.getAllWindows();
          allWindows.forEach(win => {
            if (!win.isDestroyed()) {
              win.webContents.send('global-shortcut', { action: 'resetCancel' });
            }
          });
        }
      } catch (e: any) {
        if (e.message !== "Selection cancelled" && e.message !== "Screenshot capture already in progress") {
          console.error(`[Main] Error handling global shortcut ${actionId}:`, e);
        }
      }
    });

    // Inject WindowHelper into other helpers
    this.settingsWindowHelper.setWindowHelper(this.windowHelper);
    this.modelSelectorWindowHelper.setWindowHelper(this.windowHelper);





    // Initialize IntelligenceManager with LLMHelper
    this.intelligenceManager = new IntelligenceManager(this.processingHelper.getLLMHelper())

    // Per-call timings: times only, never text. Built only with the switch on.
    if (callTimingsEnabled()) {
      this.callTimings = createCallTimings({ dir: callTimingsDir(), now: Date.now, setup: () => ({ ...readSwitches(process.env), pipelineVersion: String(this.pipeline.version) }) })
      setActiveCallTimings(this.callTimings)
    }

    // Interview archive: records every meeting the user starts (unless off) and sweeps crashed ones at startup.
    // AppState is built after the log rotation in whenReady, so getLogFile() holds THIS session's header.
    const archiveDir = archiveRoot()
    if (archiveDir) {
      const mode = resolveArchiveMode(process.env, app.isPackaged)
      this.interviewArchive = new InterviewArchive({
        root: archiveDir,
        recording: mode.on,
        modeReason: mode.reason,
        debugLogPath: getLogFile() ?? '',
        diagLogPath: path.join(process.cwd(), 'verbal-diag.log'),
        readMeeting: id => DatabaseManager.getInstance().getMeetingExportRows(id),
        integrity: () => DatabaseManager.getInstance().getStartupIntegrity(),
        appInfo: (this.buildInfo = readBuildInfo(app.getAppPath())),
        now: Date.now,
        openStream: f => fs.createWriteStream(f, { flags: 'a' }),
        setup: () => this.archiveSetup(),
        onStatus: status => this.broadcast('archive-status', status),
      })
      if (this.callTimings) this.intelligenceManager.setMeetingLifecycleListener(fanOut(mode.on ? [this.interviewArchive, this.callTimings] : [this.callTimings]))
      else if (mode.on) this.intelligenceManager.setMeetingLifecycleListener(this.interviewArchive)
    } else if (this.callTimings) this.intelligenceManager.setMeetingLifecycleListener(this.callTimings)

    // Initialize ThemeManager
    this.themeManager = ThemeManager.getInstance()

    // Restore toggle states that live in LLMHelper memory.
    // This MUST happen here — not inside initializeRAGManager() — so that
    // it runs unconditionally regardless of whether premium modules are available.
    // Previously, groqFastTextMode restore was inside the KnowledgeOrchestrator
    // block which silently skips when premium modules are absent.
    {
      const llmHelper = this.processingHelper.getLLMHelper();
      if (settingsManager.get('groqFastTextMode')) {
        llmHelper.setGroqFastTextMode(true);
        console.log('[AppState] Fast mode restored from settings');
      }
      // Restore custom notes for non-premium path
      try {
        const savedNotes = DatabaseManager.getInstance().getCustomNotes();
        if (savedNotes) {
          llmHelper.setCustomNotes(savedNotes);
        }
      } catch (_) {}
    }

    // Initialize RAGManager (requires database to be ready)
    this.initializeRAGManager()
    
    // Check and prep Ollama embedding model
    this.bootstrapOllamaEmbeddings()


    this.setupIntelligenceEvents()

    // Pre-warm the zero-shot intent classifier in background
    warmupIntentClassifier();

    // Pre-warm Gemini Flash to eliminate 10-13s cold-start on first verbal answer.
    // Gemini scales to zero between sessions; without this, the first chip click
    // pays the full model-allocation penalty instead of ~1s warm latency.
    this.processingHelper.getLLMHelper().warmupGeminiFlash().catch(() => {});
    // Also warm Gemma if it is the currently selected model (no-op otherwise).
    this.processingHelper.getLLMHelper().warmupGemma().catch(() => {});

    // Setup Ollama IPC
    this.setupOllamaIpcHandlers()

    // --- NEW SYSTEM AUDIO PIPELINE (SOX + NODE GOOGLE STT) ---
    // LAZY INIT: Do not setup pipeline here to prevent launch volume surge.
    // this.setupSystemAudioPipeline()

    // Initialize Auto-Updater
    this.setupAutoUpdater()
  }

  private broadcast(channel: string, ...args: any[]): void {
    BrowserWindow.getAllWindows().forEach(win => {
      if (!win.isDestroyed()) {
        win.webContents.send(channel, ...args);
      }
    });
  }

  public getIsMeetingActive(): boolean {
    return this.isMeetingActive;
  }

  public isQuitting(): boolean {
    return this._isQuitting;
  }

  public setQuitting(value: boolean): void {
    this._isQuitting = value;
  }

  private broadcastMeetingState(): void {
    this.broadcast('meeting-state-changed', { isActive: this.isMeetingActive });
  }

  private async bootstrapOllamaEmbeddings() {
    this._ollamaBootstrapPromise = (async () => {
      try {
        const { OllamaBootstrap } = require('./rag/OllamaBootstrap');
        const bootstrap = new OllamaBootstrap();

        // Fire and forget — don't await this before showing the window
        const result = await bootstrap.bootstrap('nomic-embed-text', (status: string, percent: number) => {
          // Send progress to renderer via IPC
          this.broadcast('ollama:pull-progress', { status, percent });
        });

        if (result === 'pulled' || result === 'already_pulled') {
          this.broadcast('ollama:pull-complete');
          // Re-resolve the embedding provider given that Ollama might now be available
          if (this.ragManager) {
             console.log('[AppState] Ollama model ready, re-evaluating RAG pipeline provider');
             const { CredentialsManager } = require('./services/CredentialsManager');
             const cm = CredentialsManager.getInstance();
             this.ragManager.initializeEmbeddings({
                openaiKey: cm.getOpenaiApiKey() || process.env.OPENAI_API_KEY || undefined,
                geminiKey: cm.getGeminiApiKey() || process.env.GOOGLE_API_KEY || process.env.GEMINI_API_KEY || undefined,
                ollamaUrl: process.env.OLLAMA_URL || "http://localhost:11434"
             });
          }
        }
      } catch (err) {
         console.error('[AppState] Failed to bootstrap Ollama:', err);
      }
    })();
  }

  private initializeRAGManager(): void {
    try {
      const db = DatabaseManager.getInstance();
      const sqliteDb = db.getDb();

      if (sqliteDb) {
        const { CredentialsManager } = require('./services/CredentialsManager');
        const cm = CredentialsManager.getInstance();
        const openaiKey = cm.getOpenaiApiKey() || process.env.OPENAI_API_KEY;
        const geminiKey = cm.getGeminiApiKey() || process.env.GOOGLE_API_KEY || process.env.GEMINI_API_KEY;
        
        this.ragManager = new RAGManager({ 
            db: sqliteDb, 
            dbPath: db.getDbPath(),
            extPath: db.getExtPath(),
            openaiKey,
            geminiKey,
            ollamaUrl: process.env.OLLAMA_URL || 'http://localhost:11434'
        });
        this.ragManager.setLLMHelper(this.processingHelper.getLLMHelper());
        console.log('[AppState] RAGManager initialized');
      }
    } catch (error) {
      console.error('[AppState] Failed to initialize RAGManager:', error);
    }

    // Initialize Knowledge Orchestrator
    try {
      const db = DatabaseManager.getInstance();
      const sqliteDb = db.getDb();

      if (KnowledgeDatabaseManagerClass && KnowledgeOrchestratorClass) {
        const knowledgeDb = new KnowledgeDatabaseManagerClass();
        this.knowledgeOrchestrator = new KnowledgeOrchestratorClass(knowledgeDb);

        // Wire up LLM functions
        const llmHelper = this.processingHelper.getLLMHelper();

        // generateContent function for LLM calls
        this.knowledgeOrchestrator.setGenerateContentFn(async (contents: any[]) => {
          return await llmHelper.generateContentStructured(
            contents[0]?.text || ''
          );
        });

        // Embedding function — lazily delegate to the cascaded EmbeddingPipeline
        // (OpenAI → Gemini → Ollama → Local bundled model).
        // We await waitForReady() so uploads during boot wait for the pipeline
        // instead of immediately throwing 'not ready'.
        // Read through the prefetch: a turn's text is embedded when its final arrives.
        const self = this;
        this.knowledgeOrchestrator.setEmbedFn((text: string) => this.embedPrefetch.get(text));
        if (typeof this.knowledgeOrchestrator.setEmbedQueryFn === 'function') {
          this.knowledgeOrchestrator.setEmbedQueryFn(async (text: string) => {
            const pipeline = self.ragManager?.getEmbeddingPipeline();
            if (!pipeline) throw new Error('RAG pipeline not available');
            await pipeline.waitForReady();
            return await pipeline.getEmbeddingForQuery(text);
          });
        }

        // Attach KnowledgeOrchestrator to LLMHelper
        llmHelper.setKnowledgeOrchestrator(this.knowledgeOrchestrator);

        // Restore persisted toggle states so UI reflects what the user left them as.
        // NOTE: groqFastTextMode is now restored unconditionally in the AppState constructor
        // so it is not repeated here.
        const sm = SettingsManager.getInstance();
        if (sm.get('knowledgeMode')) {
          this.knowledgeOrchestrator.setKnowledgeMode(true);
          console.log('[AppState] Knowledge mode restored from settings');
        }

        // Restore custom notes so orchestrator has them from first request
        const savedNotes = DatabaseManager.getInstance().getCustomNotes();
        if (savedNotes) {
          this.knowledgeOrchestrator.setCustomNotes(savedNotes);
          llmHelper.setCustomNotes(savedNotes);
          console.log('[AppState] Custom notes restored');
        }

        console.log('[AppState] KnowledgeOrchestrator initialized');
      }
    } catch (error) {
      console.error('[AppState] Failed to initialize KnowledgeOrchestrator:', error);
    }
  }

  private setupAutoUpdater(): void {
    autoUpdater.autoDownload = false
    autoUpdater.autoInstallOnAppQuit = false  // Manual install only via button

    // Default to latest (stable) channel - matches latest.yml generated by electron-builder
    autoUpdater.channel = 'latest'
    console.log(`[AutoUpdater] Channel: ${autoUpdater.channel}`)

    autoUpdater.on("checking-for-update", () => {
      console.log("[AutoUpdater] Checking for update...")
      this.broadcast("update-checking")
    })

    autoUpdater.on("update-available", async (info) => {
      console.log("[AutoUpdater] Update available:", info.version)
      this.updateAvailable = true

      // Fetch structured release notes
      const releaseManager = ReleaseNotesManager.getInstance();
      const notes = await releaseManager.fetchReleaseNotes(info.version);

      // Notify renderer that an update is available with parsed notes if available
      this.broadcast("update-available", {
        ...info,
        parsedNotes: notes
      })
    })

    autoUpdater.on("update-not-available", (info) => {
      console.log("[AutoUpdater] Update not available:", info.version)
      this.broadcast("update-not-available", info)
    })

    autoUpdater.on("error", (err) => {
      console.error("[AutoUpdater] Error:", err)
      // Include more details in the error message for debugging
      const errorMessage = err.message || err.toString() || 'Unknown update error'
      this.broadcast("update-error", errorMessage)
    })

    autoUpdater.on("download-progress", (progressObj) => {
      let log_message = "Download speed: " + progressObj.bytesPerSecond
      log_message = log_message + " - Downloaded " + progressObj.percent + "%"
      log_message = log_message + " (" + progressObj.transferred + "/" + progressObj.total + ")"
      console.log("[AutoUpdater] " + log_message)
      this.broadcast("download-progress", progressObj)
    })

    autoUpdater.on("update-downloaded", (info) => {
      console.log("[AutoUpdater] Update downloaded:", info.version)
      // Notify renderer that update is ready to install
      this.broadcast("update-downloaded", info)
    })

    // Start checking for updates with a 10-second delay
    setTimeout(() => {
      if (process.env.NODE_ENV === "development") {
        console.log("[AutoUpdater] Development mode: Skipping auto check (use manual button)");
      } else {
        autoUpdater.checkForUpdatesAndNotify().catch(err => {
          console.error("[AutoUpdater] Failed to check for updates:", err);
        });
      }
    }, 10000);
  }

  private async checkForUpdatesManual(): Promise<void> {
    try {
      console.log('[AutoUpdater] Checking for updates manually via GitHub API...');
      const releaseManager = ReleaseNotesManager.getInstance();
      // Fetch latest release
      const notes = await releaseManager.fetchReleaseNotes('latest');

      if (notes) {
        const currentVersion = app.getVersion();
        const latestVersionTag = notes.version; // e.g., "v1.2.0" or "1.2.0"
        const latestVersion = latestVersionTag.replace(/^v/, '');

        console.log(`[AutoUpdater] Manual Check: Current=${currentVersion}, Latest=${latestVersion}`);

        if (this.isVersionNewer(currentVersion, latestVersion)) {
          console.log('[AutoUpdater] Manual Check: New version found!');
          this.updateAvailable = true;

          // Mock an info object compatible with electron-updater
          const info = {
            version: latestVersion,
            files: [] as any[],
            path: '',
            sha512: '',
            releaseName: notes.summary,
            releaseNotes: notes.fullBody
          };

          // Notify renderer
          this.broadcast("update-available", {
            ...info,
            parsedNotes: notes
          });
        } else {
          console.log('[AutoUpdater] Manual Check: App is up to date.');
          this.broadcast("update-not-available", { version: currentVersion });
        }
      }
    } catch (err) {
      console.error('[AutoUpdater] Manual update check failed:', err);
    }
  }

  private isVersionNewer(current: string, latest: string): boolean {
    // EC-01 fix: strip pre-release suffixes (e.g. "2.1.0-beta.1" → "2.1.0")
    // before splitting so Number() never returns NaN on comparison.
    const stripPre = (v: string) => v.replace(/-.*$/, '');
    const c = stripPre(current).split('.').map(Number);
    const l = stripPre(latest).split('.').map(Number);

    for (let i = 0; i < 3; i++) {
      const cv = c[i] || 0;
      const lv = l[i] || 0;
      if (lv > cv) return true;
      if (lv < cv) return false;
    }
    return false;
  }


  public async quitAndInstallUpdate(): Promise<void> {
    console.log('[AutoUpdater] quitAndInstall called - applying update...')

    // On macOS, unsigned apps can't auto-restart via quitAndInstall
    // Workaround: Open the folder containing the downloaded update so user can install manually
    if (process.platform === 'darwin') {
      try {
        // Get the downloaded update file path (e.g., .../Natively-1.0.9-mac.zip)
        const updateFile = (autoUpdater as any).downloadedUpdateHelper?.file
        console.log('[AutoUpdater] Downloaded update file:', updateFile)

        if (updateFile) {
          const updateDir = path.dirname(updateFile)
          // Open the directory containing the update in Finder
          await shell.openPath(updateDir)
          console.log('[AutoUpdater] Opened update directory:', updateDir)

          // Quit the app so user can install new version
          setTimeout(() => app.quit(), 1000)
          return
        }
      } catch (err) {
        console.error('[AutoUpdater] Failed to open update directory:', err)
      }
    }

    // Fallback to standard quitAndInstall (works on Windows/Linux or if signed)
    setImmediate(() => {
      try {
        autoUpdater.quitAndInstall(false, true)
      } catch (err) {
        console.error('[AutoUpdater] quitAndInstall failed:', err)
        app.exit(0)
      }
    })
  }

  public async checkForUpdates(): Promise<void> {
    console.log('[AutoUpdater] Manual check for updates requested')
    try {
      // In development mode, use manual GitHub API check (electron-updater skips in dev)
      if (process.env.NODE_ENV === "development") {
        await this.checkForUpdatesManual()
      } else {
        await autoUpdater.checkForUpdatesAndNotify()
      }
    } catch (err: any) {
      console.error('[AutoUpdater] checkForUpdates failed:', err)
      const errorMessage = err.message || err.toString() || 'Update check failed'
      this.broadcast("update-error", errorMessage)
    }
  }

  public downloadUpdate(): void {
    console.log('[AutoUpdater] Starting download...')
    try {
      // Errors during download are surfaced via autoUpdater.on("error") which
      // already broadcasts "update-error". Do not broadcast here to avoid duplicates.
      autoUpdater.downloadUpdate().catch(err => {
        console.error('[AutoUpdater] downloadUpdate failed:', err)
      })
    } catch (err: any) {
      console.error('[AutoUpdater] downloadUpdate exception:', err)
    }
  }

  // New Property for System Audio & Microphone
  private systemAudioCapture: SystemAudioCapture | null = null;
  private microphoneCapture: MicrophoneCapture | null = null;
  private audioTestCapture: MicrophoneCapture | null = null; // For audio settings test
  private _audioTestStarting = false;               // P2-12: in-flight guard against concurrent calls
  private googleSTT: STTProvider | null = null; // Interviewer
  // Deepgram backup: 4 Live's words when Deepgram misses an utterance. Null off Deepgram or with NATIVELY_STT_BACKUP=0.
  private sttBackup: SttBackup | null = null;
  private sttBackupLiveUp = false;   // the 4 Live session is up
  private googleSTT_User: STTProvider | null = null; // User

  // Live Mode (optional): Gemini Live listener on the interviewer channel.
  // The live model only detects + routes questions (handle_question tool);
  // answers still come from the normal engine path (Gemma coding / Flash verbal).
  //   'off'     — router not running
  //   'suggest' — detected question surfaces a chip (user clicks to answer)
  //   'auto'    — detected question is answered immediately (hands-free)
  private liveRouter: GeminiLiveRouter | null = null;
  private liveMode: 'off' | 'suggest' | 'auto' = 'auto';   // 'auto' at every launch, whatever was saved last (user ruling 2026-10-18)
  // The Live router (router-default; gemini-4-live since 2026-12-24): a second Live session beside the ear, an arbiter that decides which
  // answer is shown, and the wiring module that holds the glue. On by default (user ruling 2026-10-18);
  // NATIVELY_LIVE_ROUTER=0 turns all of it off.
  private readonly routerEnabled = process.env.NATIVELY_LIVE_ROUTER !== '0';
  private routerSession: LiveRouterSession | null = null;
  // Which Live model routes (and labels its answers). An unknown value throws here, at start-up.
  private readonly routerModel = readRouterModel(process.env.NATIVELY_LIVE_ROUTER_MODEL);
  private earFailedOver = false;          // Task 11: the ear moved 3.1 -> 2.5 once this meeting; reset in endMeeting, no fail-back
  private earOverrideLogged = false;      // the NATIVELY_LIVE_MODEL "failover disabled" line is written once per process
  private earSilence: EarSilenceWatch | null = null;   // bundle-1 SPEC 5: silent-listener watch, one per ear instance, router flag on only
  private drillMutedEar: GeminiLiveRouter | null = null;   // bundle-1 SPEC 7.2: the ear instance the fault drill muted
  private drillTimers: NodeJS.Timeout[] = [];
  private routerArbiter!: RouterArbiter;                          // built in setupIntelligenceEvents (constructor time)
  private routerWiring!: ReturnType<typeof createRouterWiring>;
  /** Shared across whisper→Groq and Live so one question yields one chip. */
  private readonly chipDeduper = new ChipDeduper({ paraphraseEcho: lateEchoParaphraseEnabled() });
  private readonly answerOutcome = new AnswerOutcomeTracker();   // S2: hands a FAILED answer's question back to the deduper
  /**
   * Holds a Live detection whose verdict is 'unverifiable' (no interviewer STT
   * to cross-check it against yet) instead of dispatching it blind — R37.
   * Resolved by the next interviewer STT final or a 2500ms timeout.
   */
  private readonly liveHold = createLiveHold<DetectionInput>({
    holdMs: 2500,
    onResolve: (held) => this.reconcileAndDispatchLive(held.question, held.intent, true),
  });
  /**
   * Holds a detection whose text is not a whole question — an STT tail such as
   * "And when would you not?" (2026-09-04 M27: Deepgram lost the head, the tail
   * was answered, Live's whole sentence arrived 1.3 s later and was dropped as a
   * duplicate) — so the other ear can supply the whole sentence. Live trailed
   * the fragment final by 1.0–1.5 s in the three measured cases; 2500 matches
   * liveHold and leaves ~1 s of margin. Resolved by the timeout only: a whole
   * text for the same utterance arriving earlier is answered on arrival, and
   * the resolved fragment is then a deduper duplicate (spec 2026-09-04 §3).
   */
  private readonly fragmentHold = createLiveHold<DetectionInput>({
    holdMs: 2500,
    onResolve: (held) => this.dispatchDetection({ ...held, resolving: true }),
  });
  // The interviewer turn (spec 2026-09-09 §3): decides WHEN a hands-free answer goes
  // out. Detections mark it; the energy VAD and the transcript finals clock it.
  private readonly turnRescueOn = turnRescueEnabled();
  private readonly turn: InterviewerTurn = createInterviewerTurn(turnConstantsFromEnv(), undefined, { revive: turnReviveEnabled(), seal: turnSealEnabled(), rescue: this.turnRescueOn, split: () => this.spotter !== null });
  /** Bundle-2 R22: one hands-free answer streams at a time; null with NATIVELY_ANSWER_QUEUE=0 (today's direct path). */
  private readonly answerQueue: AnswerQueue | null = answerQueueEnabled()
    ? createAnswerQueue(this.spotQueueFailures({
        now: Date.now,
        setTimer: (fn, ms) => { const h = setTimeout(fn, ms); h.unref?.(); return h; },
        clearTimer: (h) => clearTimeout(h as NodeJS.Timeout),
        log: (line) => console.log(line),
        stallMs: answerStallMs(),
        startStallMs: answerStartStallMs(),   // I1: no first token on ANY path (coding, Gemma, Ollama...) aborts the answer and frees the queue
        onNoFirstToken: (turnId) => { this.intelligenceManager.abortCurrentAnswer(); this.turn.answerFailed(turnId, Date.now()); },
        typedHoldMaxMs: 60_000,   // above the slowest answer seen (36.6 s); see answerQueue.ts
      }))
    : null;
  /** The knowledge lookup's document embedding, started early on an interviewer final (embedPrefetch.ts). */
  private readonly embedPrefetch = createEmbedPrefetch({
    embed: async (text) => {
      const pipeline = this.ragManager?.getEmbeddingPipeline();
      if (!pipeline) throw new Error('RAG pipeline not available');
      await pipeline.waitForReady();
      return await pipeline.getEmbedding(text);
    },
    wanted: () => this.knowledgeOrchestrator?.wouldEmbedQuestion?.() === true,
    scope: () => this.ragManager?.getEmbeddingPipeline()?.getActiveProviderName() ?? '',
  });
  private turnTimer: NodeJS.Timeout | null = null;
  private turnDetection: DetectionInput | null = null;
  private sentType: { turn: number; intent: DetectionInput['intent'] } | null = null;   // Version 2: the type a follower takes over
  private answeredTurn: number | null = null;   // Version 2: the last turn an answer was committed for
  private turnDedupId: number | undefined;
  /** D2: finals the turn machine absorbed as the tail of an answered turn; their own whisper chips are dropped for isLateFinalChip's window. */
  private absorbedFinals: { text: string; at: number }[] = [];
  /** R26: the machine turn id this class last synced its per-turn state to. */
  private turnSeenId: number | null = null;
  private interviewerVad: EnergyVad | null = null;
  /** R22: the moment the VAD last saw the voice stop, for the `gate=` log's measured silence. */
  private lastVoiceOffAt: number | null = null;
  private assumedStopAt: number | null = null;   // Version 2: the last voice stop the spotter assumed

  // Version 2 (DESIGN-v2): the spotter holds every Version 2 decision; main only passes events to it and acts on its answer.
  // null = Version 1, or not hands-free; then none of the hooks below does anything.
  private spotter: Spotter | null = null;
  private spotterVoice = false;                      // the spotter was told the voice is on and not yet off
  private spotterHears = false;                      // a 4 Live session event reached this spotter, and the last one was not `closed`
  private spotterDown = false;                       // two minutes without one, for the status
  private spotterDownTimer: NodeJS.Timeout | null = null;
  private versionRefreshAt: number | null = null;    // a `version` refresh was asked and no new session has followed
  private spotSession: RouterSessionEvent | null = null;   // the live Version 2 session, for a spotter made after a reset
  private drillMutedRouter = false;                  // fault drill router-mute, until the next router session event

  private newSpotter(): Spotter {
    return createSpotter({
      now: Date.now,
      setTimer: (fn, ms) => { const h = setTimeout(fn, ms); h.unref?.(); return h; },
      clearTimer: (h) => clearTimeout(h as NodeJS.Timeout),
      markSpotted: (turnId, at) => this.turn.markSpotted(turnId, at),
      onMarked: (_turnId, _by, intent) => this.onSpotterMarked(intent),
      askGroq: (text) => this.intelligenceManager.askGroqOnce(text),
      noEasyAnswer: (turnId) => this.routerArbiter.noEasyAnswer(turnId),
      assumeStop: (at) => this.onAssumedStop(at),
      resume: (at) => this.onSpotterResume(at),
      reopen: () => this.routerSession?.refresh('silent'),
      log: (line) => console.log(line),
    });
  }

  /**
   * Version 2 on or off: a spotter exists only with Version 2 chosen and hands-free. An open turn that has not been dispatched
   * finishes as it began: the next turn-id change calls this again (atTurnChange).
   */
  private applyPipeline(atTurnChange = false): void {
    const want = this.pipeline.version === 2 && this.liveMode === 'auto';
    if (want === (this.spotter !== null)) return;
    const s = this.turn.snapshot();
    if (!atTurnChange && s.open && !s.dispatched) return;
    if (want) {
      this.spotter = this.newSpotter();
      this.intelligenceManager.setDetectorGroq(false);
      if (this.spotSession) this.spotter?.session(this.spotSession);
      this.spotterHears = this.spotSession !== null;
    } else {
      this.dropSpotter();
    }
    this.askVersionRefresh();
    this.watchSpotter();
  }

  /** reset() forgets everything, so the object goes with it: nothing may feed it again. The detector gets Groq back. */
  private dropSpotter(): void {
    if (!this.spotter) return;
    this.spotter?.reset();
    this.spotter = null;
    this.intelligenceManager.setDetectorGroq(true);
    this.spotterVoice = false;
    this.spotterHears = false;
    this.clearSpotterWatch();
  }

  /** The session opens a new socket with the instruction the version now wants. With the router stopped there is nothing to ask. */
  private askVersionRefresh(): void {
    this.versionRefreshAt = null;
    if (!this.routerSession || this.liveMode === 'off') return;
    this.versionRefreshAt = Date.now();
    this.routerSession.refresh('version');
  }

  /** A skipped or failed refresh: asked again at a turn change, at most once a minute. */
  private retryVersionRefresh(): void {
    if (this.versionRefreshAt !== null && Date.now() - this.versionRefreshAt >= 60_000) this.askVersionRefresh();
  }

  /** Version 2 without 4 Live for two minutes (DESIGN-v2 section 4): one log line and the status. */
  private watchSpotter(): void {
    if (!this.spotter || !this.isMeetingActive || this.spotterHears || this.spotterDown || this.spotterDownTimer) return;
    this.spotterDownTimer = setTimeout(() => {
      this.spotterDownTimer = null;
      if (!this.spotter || !this.isMeetingActive || this.liveMode === 'off') return;
      this.spotterDown = true;
      console.log('[Spot] down reason=no-4-live-for-2min');
      this.broadcast('pipeline-status', this.getPipelineStatus());
    }, 120_000);
    this.spotterDownTimer.unref?.();
  }

  private clearSpotterWatch(): void {
    if (this.spotterDownTimer) { clearTimeout(this.spotterDownTimer); this.spotterDownTimer = null; }
    if (!this.spotterDown) return;
    this.spotterDown = false;
    this.broadcast('pipeline-status', this.getPipelineStatus());
  }

  private onRouterSession(e: RouterSessionEvent): void {
    this.drillMutedRouter = false;   // router-mute ends here: the reopened session hears again
    if (e.why !== 'closed') this.versionRefreshAt = null;
    this.spotSession = this.spotter !== null && e.why !== 'closed' ? e : null;
    this.spotter?.session(e);
    this.spotterHears = this.spotter !== null && e.why !== 'closed';
    if (this.spotterHears) this.clearSpotterWatch();
    else this.watchSpotter();
  }

  /** The spotter marked the open turn. A turn with no detection yet gets one (the dispatch fills in the finals, turnDispatch.ts). */
  private onSpotterMarked(intent: SpotIntent | null): void {
    this.syncTurnIdentity();
    this.turnDetection ??= { question: '', intent: intent ?? 'verbal', source: 'whisper', verdict: 'match', standIn: true };
    queueMicrotask(() => this.turnTick());   // at once, but outside the running call: the mark can come from inside turnTick (turnIs)
  }

  /** false: the transition belongs to a stop the spotter assumed, the turn machine does not get it. */
  private spotVoice(active: boolean, at: number): boolean {
    this.spotterVoice = active && this.spotter !== null;
    return this.spotter?.voice(active, at) ?? true;
  }

  /** Noise holds our detector at "speaking" and 4 Live heard the end: a voice stop's Finalize and a stop for the turn. */
  private onAssumedStop(at: number): void {
    this.lastVoiceOffAt = at;
    this.assumedStopAt = at;   // call timings: not a measured stop
    this.googleSTT?.notifyVoice?.(false);
    this.sttBackup?.voice(false, at);   // else 4 Live's words wait for a stop a stuck detector never reports
    this.turn.speech(false, at);
    queueMicrotask(() => this.turnTick());   // after the spotter's mark, and outside a running turnTick
  }

  private onSpotterResume(at: number): void {
    this.googleSTT?.notifyVoice?.(true);   // the next stop flushes again
    this.sttBackup?.voice(true, at);
    this.turn.speech(true, at);
    queueMicrotask(() => this.turnTick());
  }

  /** A VAD thrown away while it hears speech never reports the stop: the spotter is told, if it was told of the start. */
  private spotVadDropped(): void {
    if (this.spotterVoice) this.spotVoice(false, Date.now());
  }

  private spotTurnIs(prev: number | null, next: number | null): void {
    this.applyPipeline(true);
    this.retryVersionRefresh();
    this.spotter?.turnIs(prev, next, Date.now());
  }

  /** Before the dispatch or supersede: the joined turn goes on the input all three commit paths read. */
  private spotDispatched(input: { turnId?: number; joinsTurn?: number }): void {
    if (input.turnId == null) return;
    const joins = this.spotter?.joinsTurn(input.turnId);
    if (joins !== undefined) input.joinsTurn = joins;
    this.spotter?.dispatched(input.turnId, Date.now());
  }

  /** The answer queue's own failure (no first token) reaches the spotter too. */
  private spotQueueFailures(deps: AnswerQueueDeps): AnswerQueueDeps {
    return { ...deps, onNoFirstToken: (turnId: number) => { deps.onNoFirstToken(turnId); this.spotter?.answerFailed(turnId, Date.now()); } };
  }

  /** Interviewer PCM → the energy VAD → the turn (Auto mode only). */
  private onInterviewerAudio(chunk: Buffer): void {
    if (this.liveMode !== 'auto' || !this.isMeetingActive) return;
    if (!this.interviewerVad) {
      // R31/m5: the sample rate the VAD was built at is the first thing to check if
      // `turn: gate=` ever reads far from ~1200 ms (a rate mismatch stretches the
      // hangover) — log it once, at construction, never per chunk.
      const rate = this.systemAudioCapture?.getSampleRate() ?? 48000;
      console.log(`[Main] turn: vad sampleRate=${rate} source=${this.systemAudioCapture ? 'capture' : 'default'}`);
      this.interviewerVad = createEnergyVad({ sampleRate: rate });
    }
    const u = this.interviewerVad.push(chunk, Date.now());
    if (u.changed) {
      if (!u.speaking) this.lastVoiceOffAt = u.at;
      this.googleSTT?.notifyVoice?.(u.speaking);   // Deepgram: a stop flushes its buffer (Finalize, once per segment)
      this.sttBackup?.voice(u.speaking, u.at);
      if (!this.spotVoice(u.speaking, u.at)) return;
      this.turn.speech(u.speaking, u.at);
      this.turnTick();
    }
  }

  /** Run the turn's decisions now, then arm its next timer. Re-entrant-safe: decisions never call back into it synchronously. */
  private turnTick(): void {
    if (this.turnTimer) { clearTimeout(this.turnTimer); this.turnTimer = null; }
    // R32: a timer armed before teardown must not act into a meeting that has ended.
    if (!this.isMeetingActive) return;
    this.syncTurnIdentity();
    for (let guard = 0; guard < 8; guard++) {
      const d = this.turn.tick(Date.now());
      if (d.kind === 'idle' || d.kind === 'hold') break;
      this.actOnTurn(d);
    }
    const next = this.turn.nextTimerAt(Date.now());
    if (this.turnTimer) clearTimeout(this.turnTimer);   // a turnTick inside this one armed it
    if (next !== null) this.turnTimer = setTimeout(() => this.turnTick(), Math.max(0, next - Date.now()));
  }

  private actOnTurn(d: TurnDecision): void {
    switch (d.kind) {
      case 'classify':
        console.log(`[Main] turn: classify finals=${d.finals} question=${JSON.stringify(d.text.slice(0, 80))}`);
        void this.intelligenceManager.detectQuestionNow(d.text)
          .then((v) => {
            // The meeting may have ended (resetTurn) while this classification was
            // in flight — feeding a stale verdict to `turn` would open a stray turn.
            // R20: `d.turn` scopes the verdict to the turn that asked for it — the
            // machine itself ignores it if that turn already closed or was replaced.
            if (!this.isMeetingActive) return;
            const out = this.turn.detected('whisper', Date.now(), v, d.turn, d.finals, d.live);
            if (out && out.outcome === 'declined') { console.log(`[Main] turn: declined finals=${out.finals} turn=${out.turn}`); this.spotter?.ruleNo(out.turn, Date.now()); }
            if (out && out.outcome === 'revived') { console.log(`[Main] turn: revived source=whisper-stale-early shared=${out.shared ?? 0} ageMs=${out.ageMs ?? 0} turn=${out.turn}`); this.spotter?.marked(out.turn, 'rule', Date.now()); }
            this.turnTick();
          });
        return;
      case 'dispatch': {
        const base = this.turnDetectionOr(d);
        const gate = this.lastVoiceOffAt === null ? d.gateMs : Date.now() - this.lastVoiceOffAt;
        console.log(`[Main] turn: gate=${gate} finals=${d.finals} live=${d.live.length} finished=${d.finished}`);
        { const sealed = sealedLine(d, this.turn.snapshot().id); if (sealed) console.log(sealed); }
        const input = turnDispatchInput(base, d, this.turn.snapshot().id);
        // Version 2 step 2: keyed on the decision, not on the spotter (the version can be switched back while a follower is open).
        if (d.follows && followerDispatch(d.follows, input, {
          turn: this.turn, spotter: this.spotter, queue: this.answerQueue,
          leaderIntent: this.sentType?.turn === d.follows.turn ? this.sentType.intent : undefined,
          detected: this.turnDetection?.intent,
          now: Date.now(), log: (line) => console.log(line),
        }) === 'skip') return;
        // A retry for a turn that was never answered (dropped) faces the normal duplicate check: it is not answered again.
        if (d.follows && followerAsksNothing(d.follows.own) && this.answeredTurn !== d.follows.turn) delete input.follower;
        if (input.turnId != null) this.sentType = { turn: input.turnId, intent: input.intent };
        this.liveRouter?.noteInterviewerQuestion();   // the answered question is no longer the topic (an answer commit reopens the follow-up window)
        if (d.live.length === 0 && !d.follows) this.liveRouter?.noteDetectorOnlyQuestion();   // stuck-Live watchdog: Live did not claim this turn
        this.spotDispatched(input);
        this.dispatchDetection(input);
        return;
      }
      case 'supersede': {
        const base = this.turnDetectionOr(d);
        const input = turnDispatchInput(base, d, this.turn.snapshot().id);
        this.spotDispatched(input);
        // R21: the turn thinks it dispatched, but if `turnDedupId` was never set, the
        // head dispatch never reached the answer branch (dispatchDetection dropped it
        // as a duplicate of an already-answered question, or it never got that far) —
        // there is nothing on screen for this turn to replace. Route the continuation
        // through dispatchDetection exactly like a fresh dispatch: the deduper decides
        // again, dropping it if it's still a duplicate or answering it as a new bubble.
        if (this.turnDedupId === undefined) {
          this.dispatchDetection(input);
          return;
        }
        const anchorLog = JSON.stringify(d.text.slice(0, 80));
        // Version 2 never replaces; only a replacement already pending when it came on can still arrive here.
        if (this.spotter) console.error(`[Spot] error supersede-in-v2 turn=${input.turnId ?? '-'}`);
        // R31/m4: a supersede only ever fires at the same quiet a dispatch does — log the
        // same `turn: gate=` line dispatch already does, so the flight log always carries
        // one turn line per action (spec §3.8), not only on the head.
        const gate = this.lastVoiceOffAt === null ? turnConstantsFromEnv().gateMs : Date.now() - this.lastVoiceOffAt;
        console.log(`[Main] turn: gate=${gate} finals=${d.finals} live=${d.live.length} finished=true`);
        console.log(`[Main] dispatch: supersede source=${input.source} anchor=${anchorLog} verdict=${input.verdict} replaces=${JSON.stringify(d.replaces)} question=${JSON.stringify(d.text)}`);
        { const sealed = sealedLine(d, this.turn.snapshot().id); if (sealed) console.log(sealed); }
        this.chipDeduper.extend(this.turnDedupId, d.text);   // dedup state: at supersede time, even when the answer is still queued (turnFeed.commitSupersede)
        const deps = this.commitDeps();
        if (input.turnId != null) this.turn.answerDue(input.turnId, Date.now());
        if (input.turnId != null) this.spotter?.answered(input.turnId, Date.now());
        if (input.turnId != null) this.noteDecided(input.turnId);
        commitSupersede(this.answerQueue, input.turnId, {
          inPlace: answerStart(deps, input, this.turnDedupId, 'inPlace'),   // the old generation is aborted, the answer on screen replaced
          fresh: answerStart(deps, input, this.turnDedupId, 'fresh'),       // QB3: a queued turn's merged question is an ordinary commit, never a rewrite of the previous bubble
        });
        return;
      }
      case 'close':
        console.log(`[Main] turn: close reason=${d.reason}`);
        this.turnDetection = null;
        this.turnDedupId = undefined;
        const prev = this.turnSeenId;
        this.routerWiring.turnIdentity(this.turnSeenId, null);
        this.turnSeenId = null;
        this.spotTurnIs(prev, null);
        return;
    }
  }

  /** Call timings: the app decided to answer turn `turnId`. A time the turn machine does not hold stays null. */
  private noteDecided(turnId: number): void {
    if (!this.callTimings) return;
    this.callTimings.decided(turnId, decisionTimes(this.turn, turnId, this.assumedStopAt));
  }

  public getCallTimings(meetingId: string): TimingSummary | null {
    return this.callTimings ? readCallTimings(callTimingsDir(), meetingId) : null
  }

  public deleteCallTimings(meetingId: string): void {
    deleteCallTimings(callTimingsDir(), meetingId)
  }

  public clearCallTimings(): void {
    clearCallTimings(callTimingsDir())
  }

  /** The side effects of an answer commit, for turnFeed.answerStart (bundle-2 R23): they run when the answer QUEUE starts the turn. */
  private commitDeps(): CommitDeps {
    return {
      broadcast: (channel, payload) => this.broadcast(channel, payload),
      turnAnswered: (turnId, at) => this.turn.answered(turnId, at),
      noteAnswered: () => this.liveRouter?.noteAnswered(),   // opens the ear's short-follow-up window (open until the next interviewer question is dispatched, 180 s cap: GeminiLiveRouter FOLLOWUP_CAP_MS)
      routerAnswered: (turnId, question) => this.routerWiring.answered(turnId, question),   // the arbiter's Q: before the pipeline request, so the engine's events find the turn dispatched
      outcomeDispatched: (turnId, dedupId) => this.answerOutcome.dispatched(turnId, dedupId),
      answerDetection: (d, opts) => { this.callTimings?.answerStarted(d.turnId); return this.answerDetection(d as DetectionInput, opts); },
      now: Date.now,
      logError: (message) => console.error(message),
    };
  }

  /**
   * A typed or manual question (ipcHandlers) takes over: it aborts the hands-free answer in flight, and no queued turn may start until
   * the typed answer ends (bundle-2 QI3), else the next turn would abort it at once. Returns the release; a no-op with the queue off.
   */
  public holdAnswerQueueForTyped(): () => void {
    return this.answerQueue ? this.answerQueue.holdTyped() : () => {};
  }

  /**
   * The classify path proves a question without ever producing a DetectionInput
   * (the detector's chip reaches the mark block only when it travels the
   * onChip side channel). The turn's own text is the question; answering it
   * verbally beats dropping it silently — final review I1.
   */
  private turnDetectionOr(d: Extract<TurnDecision, { kind: 'dispatch' | 'supersede' }>): DetectionInput {
    if (this.turnDetection) return this.turnDetection;
    console.log(`[Main] turn: detection-fallback source=whisper question=${JSON.stringify(d.text.slice(0, 80))}`);
    return { question: d.text, intent: 'verbal', source: 'whisper', anchor: d.text, verdict: 'match' };
  }

  /**
   * The machine can replace a stale turn without emitting `close` (interviewerTurn's
   * reopenIfStale). Per-turn state here must follow the machine's turn: a `turnDedupId`
   * left over from the previous turn would extend the wrong dedup entry and replace the
   * wrong answer on a later supersede.
   */
  private syncTurnIdentity(): void {
    const id = this.turn.snapshot().id;
    if (id === this.turnSeenId) return;
    const prev = this.turnSeenId;
    this.routerWiring.turnIdentity(this.turnSeenId, id);   // before turnSeenId is reassigned: closes the old turn, opens the new
    this.turnSeenId = id;
    this.turnDetection = null;
    this.turnDedupId = undefined;
    this.spotTurnIs(prev, id);   // last: a kept call may mark the new turn inside it, and that detection must survive
  }

  /** Version 2: the screen was emptied (Ctrl+R): a repeat of what was on it is answered again. */
  public forgetShownAnswers(): void {
    this.turn.forgetShown()
  }

  private resetTurn(): void {
    if (this.turnTimer) { clearTimeout(this.turnTimer); this.turnTimer = null; }
    this.turn.reset();
    this.sentType = null;
    this.answeredTurn = null;
    // R22: queued answers die with the turn state (meeting end, Live mode off or away from auto all come through here); each un-marks its question.
    this.answerQueue?.clear('reset');
    this.turnDetection = null;
    this.turnDedupId = undefined;
    this.routerWiring.turnIdentity(this.turnSeenId, null);
    this.turnSeenId = null;
    this.interviewerVad = null;
    this.lastVoiceOffAt = null;
    this.dropSpotter();
  }
  /**
   * Interviewer STT channel on/off. Only the INTERVIEWER channel — the user/mic
   * channel is untouched, since Live never hears the candidate and that
   * transcript is the only record of what they said. See SttChannel for why
   * this gates rather than disposes.
   */
  private readonly sttChannel = new SttChannel(
    () => this.googleSTT,
    (enabled) => this.broadcast('stt-enabled-changed', { enabled })
  );
  private liveChipSeq = 0;

  /** Whether 4 Live's words can stand in for Deepgram's in this meeting. */
  private backupExpected(): boolean { return this.liveMode !== 'off' && this.routerEnabled && this.routerModel.model === ROUTER4_MODEL; }

  private createSTTProvider(speaker: 'interviewer' | 'user'): STTProvider | null {
    const { CredentialsManager } = require('./services/CredentialsManager');
    const savedSttProvider = CredentialsManager.getInstance().getSttProvider();
    // Dev-only: the flight harness selects the ear for one launch without editing the
    // credential store (electron/services/sttProviderOverride.ts). Throws on a bad value.
    const { provider: sttProvider, overridden } = resolveSttProvider(savedSttProvider, process.env.NATIVELY_STT_PROVIDER, app.isPackaged);
    if (overridden) console.log(`[Main] NATIVELY_STT_PROVIDER=${sttProvider} overrides the saved STT provider (${savedSttProvider}) for this launch`);
    const sttLanguage = CredentialsManager.getInstance().getSttLanguage();

    // 'none' means the user has explicitly disabled STT (no provider selected).
    // Return null so the pipeline skips STT without falling back to Google.
    if (sttProvider === 'none') {
      console.log(`[Main] STT provider is 'none' — audio capture will proceed but transcription is disabled.`);
      return null;
    }

    let stt: STTProvider;

    if (sttProvider === 'natively') {
      const nativelyKey = CredentialsManager.getInstance().getNativelyApiKey();
      if (!nativelyKey) {
        // Natively is Coming Soon — no key means degrade gracefully like every other provider
        console.warn(`[Main] No Natively API Key configured for ${speaker}, falling back to GoogleSTT`);
        stt = new GoogleSTT(speaker);
      } else {
        // 'system' for interviewer (system audio), 'mic' for user (microphone).
        // The server uses ${key}:${channel} as the session key so both streams
        // can coexist without triggering concurrent_session_blocked.
        stt = new NativelyProSTT(nativelyKey, speaker === 'interviewer' ? 'system' : 'mic');
      }
    } else if (sttProvider === 'deepgram') {
      const apiKey = CredentialsManager.getInstance().getDeepgramApiKey();
      if (apiKey) {
        console.log(`[Main] Using DeepgramStreamingSTT for ${speaker}`);
        stt = new DeepgramStreamingSTT(apiKey);
      } else {
        console.warn(`[Main] No API key for Deepgram STT, falling back to GoogleSTT`);
        stt = new GoogleSTT(speaker);
      }
    } else if (sttProvider === 'soniox') {
      const apiKey = CredentialsManager.getInstance().getSonioxApiKey();
      if (apiKey) {
        console.log(`[Main] Using SonioxStreamingSTT for ${speaker}`);
        stt = new SonioxStreamingSTT(apiKey);
      } else {
        console.warn(`[Main] No API key for Soniox STT, falling back to GoogleSTT`);
        stt = new GoogleSTT(speaker);
      }
    } else if (sttProvider === 'elevenlabs') {
      const apiKey = CredentialsManager.getInstance().getElevenLabsApiKey();
      if (apiKey) {
        console.log(`[Main] Using ElevenLabsStreamingSTT for ${speaker}`);
        stt = new ElevenLabsStreamingSTT(apiKey);
      } else {
        console.warn(`[Main] No API key for ElevenLabs STT, falling back to GoogleSTT`);
        stt = new GoogleSTT(speaker);
      }
    } else if (sttProvider === 'openai') {
      // OpenAI: WebSocket Realtime (gpt-4o-transcribe → gpt-4o-mini-transcribe) with whisper-1 REST fallback.
      // If a custom OpenAI-compatible base URL is configured (e.g. Speaches), the STT class
      // skips the Realtime WS path and uses REST against the custom endpoint.
      const apiKey = CredentialsManager.getInstance().getOpenAiSttApiKey();
      const baseUrl = CredentialsManager.getInstance().getOpenAiSttBaseUrl();
      if (apiKey) {
        console.log(`[Main] Using OpenAIStreamingSTT for ${speaker}${baseUrl ? ` (custom endpoint: ${baseUrl})` : ' (WebSocket+REST fallback)'}`);
        stt = new OpenAIStreamingSTT(apiKey, baseUrl);
      } else {
        console.warn(`[Main] No API key for OpenAI STT, falling back to GoogleSTT`);
        stt = new GoogleSTT(speaker);
      }
    } else if (sttProvider === 'groq' || sttProvider === 'azure' || sttProvider === 'ibmwatson') {
      let apiKey: string | undefined;
      let region: string | undefined;
      let modelOverride: string | undefined;

      if (sttProvider === 'groq') {
        apiKey = CredentialsManager.getInstance().getGroqSttApiKey();
        modelOverride = CredentialsManager.getInstance().getGroqSttModel();
      } else if (sttProvider === 'azure') {
        apiKey = CredentialsManager.getInstance().getAzureApiKey();
        region = CredentialsManager.getInstance().getAzureRegion();
      } else if (sttProvider === 'ibmwatson') {
        apiKey = CredentialsManager.getInstance().getIbmWatsonApiKey();
        region = CredentialsManager.getInstance().getIbmWatsonRegion();
      }

      if (apiKey) {
        console.log(`[Main] Using RestSTT (${sttProvider}) for ${speaker}`);
        stt = new RestSTT(sttProvider, apiKey, modelOverride, region);
      } else {
        console.warn(`[Main] No API key for ${sttProvider} STT, falling back to GoogleSTT`);
        stt = new GoogleSTT(speaker);
      }
    } else {
      stt = new GoogleSTT(speaker);
    }

    stt.setRecognitionLanguage(sttLanguage);

    // Attached before the listeners below, so the line is already cleared when a first final reports 'connected'.
    const backup = speaker === 'interviewer' && stt instanceof DeepgramStreamingSTT && process.env.NATIVELY_STT_BACKUP !== '0'
      ? new SttBackup({
        now: Date.now,
        setTimer: (fn, ms) => { const t = setTimeout(fn, ms); return () => clearTimeout(t); },
        deliver: (segment) => onTranscript(segment),
        onTakeover: (t) => console.log(`[SttBackup] takeover reason=${t.reason} dg_words=${t.dgWords} live_words=${t.liveWords} added_words=${t.addedWords}`),
        onMute: () => { if (process.env.NATIVELY_STT_MUTE_RESUME !== '0') this.spotter?.sttMuted(); },   // silent socket in noise: else no later assumed stop
        onStatus: (s) => this.broadcast('stt-status', { state: s?.state ?? 'connected', provider: sttProvider, channel: speaker, note: s?.note, standIn: s?.standIn } as SttStatusPayload),
      })
      : null;
    if (speaker === 'interviewer') { this.sttBackup?.reset(); this.sttBackup = backup; }
    if (backup) { backup.attach(stt as NodeJS.EventEmitter); backup.expect(this.backupExpected()); backup.liveUp(this.sttBackupLiveUp); }
    // While the backup has a line to show, every status of this channel carries it.
    const sttStatus = (payload: SttStatusPayload) => {
      const b = speaker === 'interviewer' ? backup?.status() : null;
      this.broadcast('stt-status', b ? { ...payload, state: b.state, note: b.note, standIn: b.standIn } : payload);
    };

    // Wire Transcript Events. One handler for every final: Deepgram's, and the backup's.
    const onTranscript = (segment: { text: string, isFinal: boolean, confidence: number, speechEndedAt?: number, onsetAt?: number, textSinceAt?: number, continues?: boolean }) => {
      if (!this.isMeetingActive) {
        return;
      }

      this.intelligenceManager.handleTranscript({
        speaker: speaker,
        text: segment.text,
        timestamp: Date.now(),
        final: segment.isFinal,
        confidence: segment.confidence,
        speechEndedAt: segment.speechEndedAt
      });

      // Feed final transcript to JIT RAG indexer
      if (segment.isFinal && this.ragManager) {
        this.ragManager.feedLiveTranscript([{
          speaker: speaker,
          text: segment.text,
          timestamp: Date.now()
        }]);
      }

      const helper = this.getWindowHelper();
      const payload = {
        speaker: speaker,
        text: segment.text,
        timestamp: Date.now(),
        final: segment.isFinal,
        confidence: segment.confidence
      };
      helper.getLauncherWindow()?.webContents.send('native-audio-transcript', payload);
      helper.getOverlayWindow()?.webContents.send('native-audio-transcript', payload);

      // D1: words the finals do not hold yet also mean the ear's next report is not a late one.
      if (!segment.isFinal && speaker === 'interviewer' && segment.text.trim()) this.turn.interim();
      if (!segment.isFinal && speaker === 'interviewer' && segment.text.trim()) this.spotter?.words(Date.now());

      // Feed final recruiter (system audio) transcripts to negotiation tracker
      if (segment.isFinal && speaker === 'interviewer') {
        this.knowledgeOrchestrator?.feedInterviewerUtterance?.(segment.text);
        // An interviewer final just arrived — resolve any held unverifiable
        // Live detection now instead of waiting out its timeout (R37).
        this.liveHold.onInterviewerFinal();
        if (this.liveMode === 'auto') {
          const at = Date.now();
          // D2: onset provenance (Deepgram only); missing fields -> the machine never absorbs.
          const prov = segment.onsetAt !== undefined && segment.textSinceAt !== undefined ? { onsetAt: segment.onsetAt, textSinceAt: segment.textSinceAt } : undefined;
          if (this.turn.final(segment.text, at, prov, segment.continues) === 'absorbed') {
            this.absorbedFinals = [...this.absorbedFinals.filter((a) => at - a.at <= 60_000), { text: segment.text, at }];
            console.log(`[Main] turn: late-final absorbed words=${segment.text.trim().split(/\s+/).length} onsetAgeMs=${at - (prov?.onsetAt ?? at)}`);
          } else {
            if (this.spotter) {
              this.syncTurnIdentity();
              const id = this.turn.snapshot().id;
              if (id !== null) this.spotter?.final(id, segment.text, at);
              if (this.turn.snapshot().follows) this.spotter?.marked(id!, 'follow', at);
            }
            this.embedPrefetch.prefetch(this.turn.currentText());   // before turnTick, which may dispatch this text
          }
          this.turnTick();
        }
      }
      if (segment.isFinal && speaker === 'user' && this.liveMode === 'auto') { this.turn.candidateSpoke(Date.now()); this.turnTick(); }
    };
    stt.on('transcript', (segment: { text: string, isFinal: boolean, confidence: number }) => {
      if (segment.isFinal && backup?.final(segment)) return;   // the utterance is 4 Live's: held, or already in
      onTranscript(segment);
    });

    // Consecutive failure counter — reset on any successful final transcript
    let _consecutiveErrors = 0;

    // Track state so we broadcast 'connected' on recovery from failed/reconnecting
    let _lastState: 'connected' | 'reconnecting' | 'failed' = 'reconnecting';

    if (speaker === 'interviewer') {
      // The turn's own VAD signal (energyVad over the desktop-audio PCM) is the
      // primary clock; Deepgram's endpointing events are logged alongside it so
      // the golden harness can see whether the two agree (main.ts turn: … lines).
      (stt as NodeJS.EventEmitter).on('speech-started', () => {
        console.log(`[Main] turn: deepgram speech-started vad=${this.interviewerVad?.speaking() ?? 'n/a'}`);
        this.turn.voiceHeard(Date.now());   // D2: records only; opens nothing
        this.earSilence?.utteranceStart(Date.now());
      });
      (stt as NodeJS.EventEmitter).on('utterance-end', () => {
        console.log(`[Main] turn: deepgram utterance-end vad=${this.interviewerVad?.speaking() ?? 'n/a'}`);
        if (!this.earSilence) return;
        this.earSilence.utteranceEnd(Date.now());
        // judged once its caption window (end + grace) has closed; the watch ignores a tick that is too early
        setTimeout(() => this.checkEarSilence(), EAR_SILENCE_GRACE_MS + 250).unref?.();
      });
    }

    stt.on('error', (err: Error) => {
      console.error(`[Main] STT (${speaker}) Error:`, err);

      // Extract richer error info from Axios errors (RestSTT)
      let errorMessage = err.message;
      const axiosErr = err as any;
      const httpStatus = axiosErr?.response?.status || 0;
      if (axiosErr?.response?.data?.error) {
        const respErr = axiosErr.response.data.error;
        const respMsg = typeof respErr === 'string' ? respErr : (respErr.message || respErr.code || JSON.stringify(respErr));
        errorMessage = httpStatus ? `${httpStatus} ${respMsg}` : respMsg;
      } else if (httpStatus) {
        errorMessage = `${httpStatus} ${axiosErr.response.statusText}`;
      }

      // Immediately fatal: auth/account problems — no amount of retrying helps
      const isAuthError = httpStatus === 401
        || (err as any).refused === true   // Deepgram 401/402/403: shown at once
        || err.message.toLowerCase().includes('auth_timeout')
        || err.message.toLowerCase().includes('invalid_key')
        || err.message.toLowerCase().includes('invalid api')
        || err.message.toLowerCase().includes('authentication');

      const isQuotaError = err.message.toLowerCase().includes('transcription_quota_exceeded')
        || err.message.toLowerCase().includes('quota');

      if (isAuthError) {
        _consecutiveErrors = 0;
        _lastState = 'failed';
        sttStatus({
          state: 'failed',
          provider: sttProvider,
          error: errorMessage,
          channel: speaker,
        } as SttStatusPayload);
        return;
      }

      // Retryable: network drop, timeout, 5xx, 400, 429, WS drop
      _consecutiveErrors++;
      const maxErrors = 5;

      if (_consecutiveErrors >= maxErrors || isQuotaError) {
        _lastState = 'failed';
        sttStatus({
          state: 'failed',
          provider: sttProvider,
          error: isQuotaError
            ? errorMessage
            : `STT provider failed (${_consecutiveErrors} consecutive errors): ${errorMessage}`,
          channel: speaker,
          reconnectAttempts: _consecutiveErrors,
        } as SttStatusPayload);
      } else {
        _lastState = 'reconnecting';
        sttStatus({
          state: 'reconnecting',
          provider: sttProvider,
          error: errorMessage,
          channel: speaker,
          reconnectAttempts: _consecutiveErrors,
        } as SttStatusPayload);
      }
    });

    // Deepgram reports a close it is retrying, so a dropped socket no longer leaves the card on 'connected'.
    (stt as NodeJS.EventEmitter).on('reconnecting', () => {
      if (_lastState === 'failed') return;   // refused or given up stays red until words arrive
      _lastState = 'reconnecting';
      sttStatus({ state: 'reconnecting', provider: sttProvider, channel: speaker } as SttStatusPayload);
    });

    // Track successful transcripts — resets consecutive error counter
    // Broadcasts 'connected' whenever we recover from reconnecting/failed
    stt.on('transcript', (segment: { text: string, isFinal: boolean, confidence: number }) => {
      if (segment.isFinal) {
        _consecutiveErrors = 0; // Success — reset counter
        if (_lastState !== 'connected') {
          _lastState = 'connected';
          sttStatus({
            state: 'connected',
            provider: sttProvider,
            channel: speaker,
          } as SttStatusPayload);
        }
      }
    });

    // Auto language detection: NativelyProSTT emits 'languageDetected' when the
    // backend resolves the language from the first audio batch. Notify the renderer
    // so the settings UI can show what was detected.
    if (stt instanceof NativelyProSTT) {
      stt.on('languageDetected', (bcp47: string) => {
        console.log(`[Main] STT language auto-detected (${speaker}): ${bcp47}`);
        const helper = this.getWindowHelper();
        helper.getMainWindow()?.webContents.send('stt-language-auto-detected', bcp47);
        helper.getLauncherWindow()?.webContents.send('stt-language-auto-detected', bcp47);
      });
    }

    return stt;
  }

  private setupSystemAudioPipeline(): void {
    // REMOVED EARLY RETURN: if (this.systemAudioCapture && this.microphoneCapture) return; // Already initialized

    try {
      // 1. Initialize Captures if missing
      // If they already exist (e.g. from reconfigureAudio), they are already wired to write to this.googleSTT/User
      if (!this.systemAudioCapture) {
        this.systemAudioCapture = new SystemAudioCapture();
        // Wire Capture -> STT
        let _sysChunkCount = 0;
        this.systemAudioCapture.on('data', (chunk: Buffer) => {
          _sysChunkCount++;
          // Lazy STT rate configuration on first chunk. By the time data
          // arrives the native module has published the real device rate
          // (Windows: synchronously after stream() returns; macOS CoreAudio
          // Tap: once the bg init thread populates the atomic). This avoids
          // the race where setupSystemAudioPipeline ran before start() and
          // saw the constructor default 48000.
          if (!this._sysSttRateApplied && this.googleSTT && this.systemAudioCapture) {
            const rate = this.systemAudioCapture.getSampleRate();
            this.googleSTT.setSampleRate(rate);
            this.googleSTT.setAudioChannelCount?.(1);
            this._sysSttRateApplied = true;
            console.log(`[Main] Interviewer STT rate locked from first capture chunk: ${rate}Hz`);
          }
          if (_sysChunkCount <= 3 || _sysChunkCount % 500 === 0) {
            console.log(`[Main] SystemAudio->STT: chunk #${_sysChunkCount}, ${chunk.length}B, googleSTT=${this.googleSTT ? 'active' : 'NULL'}`);
          }
          this.writeInterviewerStt(chunk);
          this.onInterviewerAudio(chunk);
          // Live Mode tee — no-ops unless the live router is connected.
          this.liveRouter?.write(this.earPcm(chunk), this.systemAudioCapture?.getSampleRate() ?? 16000);
          this.routerSession?.write(this.routerPcm(chunk), this.systemAudioCapture?.getSampleRate() ?? 16000);   // the 3.8 router's own tee (flag on only)
          this.archiveAudio('interviewer', chunk);   // after every other consumer; the raw chunk (not earPcm) so a fault drill's ear mute never reaches the archive
        });
        this.systemAudioCapture.on('sample_rate_changed', (rate: number) => {
          console.log(`[Main] SystemAudioCapture rate updated dynamically to ${rate}Hz`);
          // Forward to ALL active STT providers — STTProvider union includes setSampleRate
          this.googleSTT?.setSampleRate(rate);
          this.spotVadDropped();
          this.interviewerVad = null;
        });
        this.systemAudioCapture.on('speech_ended', () => {
          this.googleSTT?.notifySpeechEnded?.();
        });
        // PR #173: Wire audio recovery handler — handles both logging and auto-restart.
        // NOTE: Do NOT add a separate 'error' listener here; setupAudioRecoveryHandler
        // registers its own which logs + recovers. Dual listeners would double-fire.
        this.setupAudioRecoveryHandler();
      }

      if (!this.microphoneCapture) {
        // Its own catch: the mic only feeds the recording. With no openable mic the STT below must still be created
        // (no transcript and no answers otherwise). The recovery, armed at meeting start, keeps trying to open one.
        try {
          this.microphoneCapture = new MicrophoneCapture();
          this.microphoneCapture.on('data', (chunk: Buffer) => {
            // Mic audio not routed to STT — interviewer channel only
            this.archiveAudio('me', chunk);
          });
          this.microphoneCapture.on('sample_rate_changed', (rate: number) => {
            console.log(`[Main] MicrophoneCapture rate updated dynamically to ${rate}Hz`);
          });
          this.microphoneCapture.on('speech_ended', () => {
            // no-op: mic STT disabled
          });
          // Recovery handler also subscribes to 'error'; gives us auto-restart
          // when the cpal err_fn fires (USB unplug, format change, etc.).
          this.setupMicRecoveryHandler();
        } catch (err) {
          console.error('[Main] Failed to initialize MicrophoneCapture:', err);
          this.interviewArchive?.captureError('me', (err as Error)?.message ?? 'no microphone capture');
        }
      }

      // 2. Initialize STT Services if missing
      if (!this.googleSTT) {
        const { CredentialsManager } = require('./services/CredentialsManager');
        const sttProv = resolveSttProvider(CredentialsManager.getInstance().getSttProvider(), process.env.NATIVELY_STT_PROVIDER, app.isPackaged).provider;
        console.log(`[Main] Creating interviewer STT provider: ${sttProv}`);
        this.googleSTT = this.createSTTProvider('interviewer');
      }

      // Mic STT intentionally disabled — question detection only needs interviewer
      // (system audio) channel. Removing user-channel uploads halves Groq STT rate.

      // STT sample rate is now applied lazily on the first chunk arrival
      // (see the 'data' handlers above). Pre-configuring here was racy because
      // SystemAudioCapture's monitor doesn't exist until start() and returns
      // the constructor default (48000) until the native bg-init thread
      // publishes the real rate — which on Windows after Fix #2 is known
      // synchronously, but on macOS CoreAudio Tap takes ~5-7s to propagate.
      this._sysSttRateApplied = false;
      this._micSttRateApplied = false;

      if (this._verboseLogging) console.log('[Main] Full Audio Pipeline (System + Mic) Initialized (Ready)');

    } catch (err) {
      console.error('[Main] Failed to setup System Audio Pipeline:', err);
    }
  }

  /**
   * Broadcast which device the main process actually opened, vs what the
   * renderer requested. Renderer subscribes to this so it can show a banner
   * when fallback to default occurred (e.g. saved AirPods name no longer in
   * the cpal list because they're disconnected). Without this signal the UI
   * shows "AirPods selected" but capture is silently using built-in mic.
   */
  private broadcastDeviceSelection(payload: {
    kind: 'input' | 'output';
    requested: string | null;
    actual: string | null;
    fellBack: boolean;
    reason?: string;
  }): void {
    console.log(`[Main] device-selection-applied:`, payload);
    this.broadcast('device-selection-applied', payload);
  }

  private async reconfigureAudio(inputDeviceId?: string, outputDeviceId?: string): Promise<void> {
    console.log(`[Main] Reconfiguring Audio: Input=${inputDeviceId}, Output=${outputDeviceId}`);
    // Remember the input id so the mic-recovery handler can recreate with the
    // same selection if the cpal stream errors out mid-meeting.
    this._lastRequestedInputDeviceId = inputDeviceId || undefined;
    this._lastRequestedOutputDeviceId = outputDeviceId || undefined;

    // 1. System Audio (Output Capture)
    if (this.systemAudioCapture) {
      // destroy() calls stop() AND removeAllListeners(), preventing EventEmitter listener leaks.
      // Using stop()+null would orphan all 'data', 'speech_ended', 'sample_rate_changed'
      // closures (they still hold a ref to `this`) and trigger them on the next meeting.
      this.systemAudioCapture.destroy();
      this.systemAudioCapture = null;
    }

    try {
      console.log('[Main] Initializing SystemAudioCapture...');
      this.systemAudioCapture = new SystemAudioCapture(outputDeviceId || undefined);
      // Defer rate sync to first-chunk handler — see setupSystemAudioPipeline.
      this._sysSttRateApplied = false;

      let _rcfgSysChunkCount = 0;
      this.systemAudioCapture.on('data', (chunk: Buffer) => {
        _rcfgSysChunkCount++;
        if (!this._sysSttRateApplied && this.googleSTT && this.systemAudioCapture) {
          const r = this.systemAudioCapture.getSampleRate();
          this.googleSTT.setSampleRate(r);
          this.googleSTT.setAudioChannelCount?.(1);
          this._sysSttRateApplied = true;
          console.log(`[Main] (Reconfigured) Interviewer STT rate locked from first chunk: ${r}Hz`);
        }
        if (_rcfgSysChunkCount <= 3 || _rcfgSysChunkCount % 500 === 0) {
          console.log(`[Main] (Reconfigured) SystemAudio->STT: chunk #${_rcfgSysChunkCount}, ${chunk.length}B, googleSTT=${this.googleSTT ? 'active' : 'NULL'}`);
        }
        this.writeInterviewerStt(chunk);
        this.onInterviewerAudio(chunk);
        // Live Mode tee — no-ops unless the live router is connected.
        this.liveRouter?.write(this.earPcm(chunk), this.systemAudioCapture?.getSampleRate() ?? 16000);
        this.routerSession?.write(this.routerPcm(chunk), this.systemAudioCapture?.getSampleRate() ?? 16000);   // the 3.8 router's own tee (flag on only)
        this.archiveAudio('interviewer', chunk);   // after every other consumer; the raw chunk (not earPcm) so a fault drill's ear mute never reaches the archive
      });
      this.systemAudioCapture.on('sample_rate_changed', (rate: number) => {
        console.log(`[Main] (Reconfigured) SystemAudioCapture rate updated dynamically to ${rate}Hz`);
        this.googleSTT?.setSampleRate(rate);
        this.spotVadDropped();
        this.interviewerVad = null;
      });
      this.systemAudioCapture.on('speech_ended', () => {
        this.googleSTT?.notifySpeechEnded?.();
      });
      // PR #173: Re-wire recovery handler on the new capture instance after device reconfigure.
      // Without this, audio recovery is lost whenever the user changes their output device.
      this.setupAudioRecoveryHandler();
      console.log('[Main] SystemAudioCapture initialized.');
      this.broadcastDeviceSelection({
        kind: 'output',
        requested: outputDeviceId || null,
        actual: outputDeviceId || 'default',
        fellBack: false,
      });
    } catch (err) {
      console.warn('[Main] Failed to initialize SystemAudioCapture with preferred ID. Falling back to default.', err);
      try {
        this.systemAudioCapture = new SystemAudioCapture(); // Default
        this._sysSttRateApplied = false;

        let _dfltSysChunkCount = 0;
        this.systemAudioCapture.on('data', (chunk: Buffer) => {
          _dfltSysChunkCount++;
          if (!this._sysSttRateApplied && this.googleSTT && this.systemAudioCapture) {
            const r = this.systemAudioCapture.getSampleRate();
            this.googleSTT.setSampleRate(r);
            this.googleSTT.setAudioChannelCount?.(1);
            this._sysSttRateApplied = true;
            console.log(`[Main] (Default) Interviewer STT rate locked from first chunk: ${r}Hz`);
          }
          if (_dfltSysChunkCount <= 3 || _dfltSysChunkCount % 500 === 0) {
            console.log(`[Main] (Default) SystemAudio->STT: chunk #${_dfltSysChunkCount}, ${chunk.length}B, googleSTT=${this.googleSTT ? 'active' : 'NULL'}`);
          }
          this.writeInterviewerStt(chunk);
          this.onInterviewerAudio(chunk);
          // Live Mode tee — no-ops unless the live router is connected.
          this.liveRouter?.write(this.earPcm(chunk), this.systemAudioCapture?.getSampleRate() ?? 16000);
          this.routerSession?.write(this.routerPcm(chunk), this.systemAudioCapture?.getSampleRate() ?? 16000);   // the 3.8 router's own tee (flag on only)
          this.archiveAudio('interviewer', chunk);   // after every other consumer; the raw chunk (not earPcm) so a fault drill's ear mute never reaches the archive
        });
        this.systemAudioCapture.on('sample_rate_changed', (rate: number) => {
          console.log(`[Main] (Reconfigured Default) SystemAudioCapture rate updated dynamically to ${rate}Hz`);
          this.googleSTT?.setSampleRate(rate);
          this.spotVadDropped();
          this.interviewerVad = null;
        });
        this.systemAudioCapture.on('speech_ended', () => {
          this.googleSTT?.notifySpeechEnded?.();
        });
        // PR #173: Recovery handler on fallback path too
        this.setupAudioRecoveryHandler();
        this.broadcastDeviceSelection({
          kind: 'output',
          requested: outputDeviceId || null,
          actual: 'default',
          fellBack: true,
          reason: (err as Error)?.message || 'unknown',
        });
      } catch (err2) {
        console.error('[Main] Failed to initialize SystemAudioCapture (Default):', err2);
        this.interviewArchive?.captureError('interviewer', (err2 as Error)?.message ?? 'no system audio capture');
        this.broadcastDeviceSelection({
          kind: 'output',
          requested: outputDeviceId || null,
          actual: null,
          fellBack: true,
          reason: `Both preferred and default failed: ${(err2 as Error)?.message || 'unknown'}`,
        });
      }
    }

    // 2. Microphone (Input Capture)
    if (this.microphoneCapture) {
      // destroy() calls stop() AND removeAllListeners(), preventing EventEmitter listener leaks.
      this.microphoneCapture.destroy();
      this.microphoneCapture = null;
    }

    try {
      console.log('[Main] Initializing MicrophoneCapture...');
      this.microphoneCapture = new MicrophoneCapture(inputDeviceId || undefined);
      this._micSttRateApplied = false;

      this.microphoneCapture.on('data', (chunk: Buffer) => {
        // Mic audio not routed to STT — interviewer channel only
        this.archiveAudio('me', chunk);
      });
      this.microphoneCapture.on('sample_rate_changed', (rate: number) => {
        console.log(`[Main] (Reconfigured) MicrophoneCapture rate updated dynamically to ${rate}Hz`);
      });
      this.microphoneCapture.on('speech_ended', () => {
        // no-op: mic STT disabled
      });
      // Recovery handler attaches its own 'error' listener; do not add a
      // duplicate logger here or the same error will be reported twice.
      this.setupMicRecoveryHandler();
      console.log('[Main] MicrophoneCapture initialized.');
      this.broadcastDeviceSelection({
        kind: 'input',
        requested: inputDeviceId || null,
        actual: inputDeviceId || 'default',
        fellBack: false,
      });
    } catch (err) {
      console.warn('[Main] Failed to initialize MicrophoneCapture with preferred ID. Falling back to default.', err);
      try {
        this.microphoneCapture = new MicrophoneCapture(); // Default
        this._micSttRateApplied = false;

        this.microphoneCapture.on('data', (chunk: Buffer) => {
          // Mic audio not routed to STT — interviewer channel only
          this.archiveAudio('me', chunk);
        });
        this.microphoneCapture.on('sample_rate_changed', (rate: number) => {
          console.log(`[Main] (Reconfigured Default) MicrophoneCapture rate updated dynamically to ${rate}Hz`);
        });
        this.microphoneCapture.on('speech_ended', () => {
          // no-op: mic STT disabled
        });
        this.setupMicRecoveryHandler();
        this.broadcastDeviceSelection({
          kind: 'input',
          requested: inputDeviceId || null,
          actual: 'default',
          fellBack: true,
          reason: (err as Error)?.message || 'unknown',
        });
      } catch (err2) {
        console.error('[Main] Failed to initialize MicrophoneCapture (Default):', err2);
        this.interviewArchive?.captureError('me', (err2 as Error)?.message ?? 'no microphone capture');
        this.broadcastDeviceSelection({
          kind: 'input',
          requested: inputDeviceId || null,
          actual: null,
          fellBack: true,
          reason: `Both preferred and default failed: ${(err2 as Error)?.message || 'unknown'}`,
        });
      }
    }
  }

  /**
   * Reconfigure STT provider mid-session (called from IPC when user changes provider)
   * Destroys existing STT instances and recreates them with the new provider
   */
  public async reconfigureSttProvider(): Promise<void> {
    console.log('[Main] Reconfiguring STT Provider...');

    // RC-01 fix: pause audio captures FIRST so their EventEmitter queues drain
    // before we null-out the STT instances. Without this, buffered 'data' events
    // still in-flight call this.googleSTT?.write() while googleSTT is already null.
    if (this.isMeetingActive) {
      this.systemAudioCapture?.stop();
      this.microphoneCapture?.stop();
    }

    // Now safe to destroy STT instances — no more audio events incoming
    if (this.googleSTT) {
      this.googleSTT.stop();
      this.googleSTT.removeAllListeners();
      this.googleSTT = null;
      this.sttBackup?.reset();   // the next provider may have none ('none', or not Deepgram)
      this.sttBackup = null;
    }
    if (this.googleSTT_User) {
      this.googleSTT_User.stop();
      this.googleSTT_User.removeAllListeners();
      this.googleSTT_User = null;
    }

    // Only reinitialize the pipeline when a meeting is already active.
    // Outside a meeting, defer pipeline creation to startMeeting() so we never
    // eagerly construct a MicrophoneCapture (which calls build_input_stream on
    // macOS and immediately triggers the orange mic indicator even without .play()).
    if (this.isMeetingActive) {
      this.setupSystemAudioPipeline();
      this.systemAudioCapture?.start();
      this.microphoneCapture?.start();
      this.googleSTT?.start();
      this.googleSTT_User?.start();
    }

    console.log('[Main] STT Provider reconfigured');

    // Broadcast the new STT config state to all windows so they can update banners / warnings
    const { CredentialsManager: CM } = require('./services/CredentialsManager');
    const newProvider = CM.getInstance().getSttProvider();
    this.broadcast('stt-config-changed', { configured: newProvider !== 'none', provider: newProvider });
  }

  /**
   * PR #173: Audio Recovery Handler
   *
   * Listens for 'audio-capture-failed' emit from SystemAudioCapture and
   * transparently restarts the full capture + STT pipeline without ending the
   * meeting session. Prevents silent audio loss when macOS CoreAudio or SCK
   * drops the capture stream mid-session (e.g. device re-plug, Display Sleep).
   */
  private _systemAudioRecoveryInProgress = false;
  private _systemAudioRecoveryAttempts = 0;
  private _systemAudioRecoveryTimer: NodeJS.Timeout | null = null;
  private _systemAudioLastFailureAt: number | null = null;
  private _systemAudioSuccessfulRestarts = 0;
  private _systemAudioConsecutiveFailures = 0;

  private setupAudioRecoveryHandler(): void {
    if (!this.systemAudioCapture) return;

    this.systemAudioCapture.on('error', async (err: Error) => {
      if (!this.isMeetingActive) return; // Only attempt recovery during active meetings
      this.interviewArchive?.captureError('interviewer', err.message);

      const now = Date.now();
      this._systemAudioLastFailureAt = now;
      this._systemAudioConsecutiveFailures++;

      // Cap at 3 consecutive recovery attempts to avoid infinite restart loops
      if (this._systemAudioRecoveryInProgress || this._systemAudioRecoveryAttempts >= 3) {
        console.warn(
          `[AudioRecovery] Skipping recovery — already in progress or max attempts (${this._systemAudioRecoveryAttempts}/3) reached.`,
        );
        return;
      }

      this._systemAudioRecoveryInProgress = true;
      this._systemAudioRecoveryAttempts++;
      console.warn(
        `[AudioRecovery] SystemAudioCapture error — attempting recovery #${this._systemAudioRecoveryAttempts}: ${err.message}`,
      );

      try {
        // Brief delay so the OS can release the device before re-acquisition
        await new Promise<void>(resolve => {
          this._systemAudioRecoveryTimer = setTimeout(resolve, 1500);
        });
        this._systemAudioRecoveryTimer = null;

        if (!this.outputFollow.isArmed()) return;   // the meeting ended during the delay
        // Restart the audio captures without disturbing the STT provider or the session
        this.restartSystemCapture();

        this._systemAudioSuccessfulRestarts++;
        this._systemAudioConsecutiveFailures = 0;
        console.log(
          `[AudioRecovery] SystemAudioCapture restarted successfully (total restarts: ${this._systemAudioSuccessfulRestarts}).`,
        );
      } catch (recoveryErr: any) {
        console.error(`[AudioRecovery] Recovery attempt #${this._systemAudioRecoveryAttempts} failed:`, recoveryErr);
      } finally {
        this._systemAudioRecoveryInProgress = false;
      }
    });
  }

  /** Stop + start of the system capture, for the error recovery and a change of the output device. */
  private restartSystemCapture(): void {
    // The new device may have another rate, and a VAD rebuilt at it never reports the old voice segment's stop.
    this.spotVadDropped();
    if (this.interviewerVad?.speaking()) {
      const at = Date.now();
      this.lastVoiceOffAt = at;
      this.googleSTT?.notifyVoice?.(false);
      this.sttBackup?.voice(false, at);
      this.turn.speech(false, at);
      this.turnTick();
    }
    this.interviewerVad = null;
    this.googleSTT?.notifySpeechEnded?.();   // a batching STT sends what it holds while the rate is still the old one
    this.interviewArchive?.markGap('interviewer');   // pad the hole at the next chunk, also when it is under 2 s
    this.systemAudioCapture?.restart();   // a changed rate arrives as 'sample_rate_changed' before the first chunk
  }

  private outputFollow = new OutputFollow({
    chosenId: () => this._lastRequestedOutputDeviceId,
    listOutputIds: () => AudioDevices.getOutputDevices().map(d => d.id),
    recoveryPending: () => this._systemAudioRecoveryInProgress,
    resetRecoveryBudget: () => { this._systemAudioRecoveryAttempts = 0; },
    restart: () => this.restartSystemCapture(),
    log: line => console.log(line),
  });

  /** The overlay saw the default output or the set of outputs change. */
  public onOutputDevicesChanged(reason: unknown): void {
    if (reason !== 'replug' && reason !== 'default' && reason !== 'outputs') {
      console.warn('[AudioRecovery] refused an output-device report with an unknown reason');
      return;
    }
    this.outputFollow.changed(reason);
  }

  // Mic-side equivalent of setupAudioRecoveryHandler. Pre-fix the cpal err_fn
  // (USB unplug, device-format change, exclusive-mode steal) only logged to
  // stderr — JS never learned the mic stream had stopped producing samples
  // and the user's voice silently disappeared from the transcript.
  private micRecovery = new MicRecovery({
    // Not outside a meeting, and not beside an audio test's own capture. reconfigureAudio runs only before arm().
    blocked: () => !this.isMeetingActive || this._audioTestStarting || this.audioTestCapture !== null,
    reopen: () => {
      try { this.reopenMicrophone(); }
      catch (err) { this.interviewArchive?.captureError('me', (err as Error)?.message ?? 'no microphone capture'); throw err; }
    },
    log: (line, err) => err === undefined ? console.warn(line) : console.warn(line, err),
  });
  /** Last input device id passed to reconfigureAudio; used by mic recovery. */
  private _lastRequestedInputDeviceId: string | undefined = undefined;
  private _lastRequestedOutputDeviceId: string | undefined = undefined;

  private setupMicRecoveryHandler(): void {
    if (!this.microphoneCapture) return;

    this.microphoneCapture.on('data', () => this.micRecovery.chunk());
    this.microphoneCapture.on('error', (err: Error) => {
      if (!this.isMeetingActive) return;
      this.interviewArchive?.captureError('me', err.message);
      this.micRecovery.failed(err.message);
    });
  }

  /** A new mic capture in place of the dead one (saved device, else default); the system-audio capture is not touched. */
  private reopenMicrophone(): void {
    // Asked without a prompt: a retry every half minute must not raise one (macOS).
    if (process.platform === 'darwin' && systemPreferences.getMediaAccessStatus('microphone') !== 'granted') {
      throw new Error('microphone permission is not granted');
    }
    if (this.microphoneCapture) {
      this.microphoneCapture.destroy();
      this.microphoneCapture = null;
    }
    this._micSttRateApplied = false;

    try {
      this.microphoneCapture = new MicrophoneCapture(this._lastRequestedInputDeviceId);
    } catch {
      console.warn('[MicRecovery] Saved device unavailable on recovery, falling back to default.');
      this.microphoneCapture = new MicrophoneCapture();
    }

    // Re-wire the listeners that reconfigureAudio normally sets up.
    this.microphoneCapture.on('data', (chunk: Buffer) => {
      // Mic audio not routed to STT — interviewer channel only
      this.archiveAudio('me', chunk);
    });
    this.microphoneCapture.on('sample_rate_changed', () => { });
    this.microphoneCapture.on('speech_ended', () => { });
    this.interviewArchive?.markGap('me');   // pad the hole at the next chunk, also when it is under 2 s
    this.setupMicRecoveryHandler(); // re-attach on the new instance
    this.microphoneCapture.start();
  }


  public async startAudioTest(deviceId?: string): Promise<void> {
    // P2-12: guard against two concurrent calls both passing the async permission check
    // before either has created a capture — the second call would orphan the first capture.
    if (this._audioTestStarting) return;
    this._audioTestStarting = true;
    try {
      await this._startAudioTestImpl(deviceId);
    } finally {
      this._audioTestStarting = false;
    }
  }

  private async _startAudioTestImpl(deviceId?: string): Promise<void> {
    console.log(`[Main] Starting Audio Test on device: ${deviceId || 'default'}`);
    this.stopAudioTest(); // Stop any existing test

    if (!(await ensureMacMicrophoneAccess('audio test'))) {
      throw new Error('Microphone access denied. Please allow microphone access in System Settings and try again.');
    }

    const attachAudioTestListeners = (capture: MicrophoneCapture) => {
      capture.on('data', (chunk: Buffer) => {
        const targets = [
          this.settingsWindowHelper.getSettingsWindow(),
          this.getWindowHelper().getLauncherWindow(),
          this.getWindowHelper().getOverlayWindow(),
        ].filter((win): win is BrowserWindow => !!win && !win.isDestroyed());

        if (targets.length === 0) return;

        let sum = 0;
        const step = 10;
        const len = chunk.length;

        for (let i = 0; i < len; i += 2 * step) {
          const val = chunk.readInt16LE(i);
          sum += val * val;
        }

        const count = len / (2 * step);
        if (count > 0) {
          const rms = Math.sqrt(sum / count);
          const level = Math.min(rms / 10000, 1.0);
          for (const target of targets) {
            target.webContents.send('audio-test-level', level);
          }
        }
      });

      capture.on('error', (err: Error) => {
        console.error('[Main] AudioTest Error:', err);
      });
    };

    try {
      this.audioTestCapture = new MicrophoneCapture(deviceId || undefined);
      attachAudioTestListeners(this.audioTestCapture);
      this.audioTestCapture.start();
    } catch (err) {
      console.warn('[Main] Failed to start audio test on preferred device. Falling back to default.', err);
      // RC-02 fix: explicitly stop and null the failed capture before creating
      // the fallback to prevent a brief double-microphone-capture window.
      try { this.audioTestCapture?.stop(); } catch { /* ignore errors on already-failed capture */ }
      this.audioTestCapture = null;
      try {
        this.audioTestCapture = new MicrophoneCapture();
        attachAudioTestListeners(this.audioTestCapture);
        this.audioTestCapture.start();
      } catch (fallbackErr) {
        console.error('[Main] Failed to start audio test:', fallbackErr);
        throw fallbackErr;
      }
    }
  }

  public stopAudioTest(): void {
    if (this.audioTestCapture) {
      console.log('[Main] Stopping Audio Test');
      this.audioTestCapture.stop();
      this.audioTestCapture = null;
    }
  }

  public finalizeMicSTT(): void {
    // We only want to finalize the user microphone, because the context is Manual Answer
    if (this.googleSTT_User?.finalize) {
      console.log('[Main] Finalizing STT');
      this.googleSTT_User.finalize();
    }
  }

  public async startMeeting(metadata?: any): Promise<void> {
    console.log('[Main] Starting Meeting...', metadata);
    this.outputFollow.disarm();   // armed again once this meeting's capture has started
    this.micRecovery.disarm();
    this.stopAudioTest();   // one left running (Settings open while a calendar starts the meeting) would hold the recovery off

    // PR #173: Reset audio recovery state for fresh session
    this._systemAudioRecoveryInProgress = false;
    this._systemAudioRecoveryAttempts = 0;
    this._systemAudioConsecutiveFailures = 0;
    if (this._systemAudioRecoveryTimer) {
      clearTimeout(this._systemAudioRecoveryTimer);
      this._systemAudioRecoveryTimer = null;
    }

    if (!(await ensureMacMicrophoneAccess('meeting start'))) {
      const message = 'Microphone access denied. Please allow microphone access in System Settings.';
      this.broadcast('meeting-audio-error', message);
      throw new Error(message);
    }

    // Check Screen Recording permission required for system audio capture
    // (CoreAudio Global Process Tap + ScreenCaptureKit both need this).
    // NOTE: The 'not-determined' TCC dialog is triggered once at app startup
    // (in initializeApp) so it never pops up mid-meeting here. We only act on
    // explicit 'denied' — in that case warn the user but let the meeting continue
    // with microphone-only transcription.
    if (process.platform === 'darwin') {
      const screenStatus = getMacScreenCaptureStatus();
      console.log(`[Main] macOS screen recording permission status: ${screenStatus}`);
      if (screenStatus === 'denied') {
        // Permission was explicitly denied — warn the user via the UI but do NOT
        // auto-open System Settings. Forcing that window open every meeting start
        // is extremely disruptive, especially when mic transcription is still working.
        // The UI will show a non-blocking banner; the user can fix it deliberately.
        const message = 'Screen Recording permission denied. System audio will not be captured. To fix: System Settings → Privacy & Security → Screen Recording → enable Natively.';
        console.warn('[Main]', message);
        this.broadcast('system-audio-permission-denied', message);
        // NOTE: Do NOT call shell.openExternal() here — it hijacks focus on every meeting
        // start. The UI banner (system-audio-permission-denied IPC event) handles this.
      }
      // 'not-determined': Handled at startup. SCK/CoreAudio will trigger the TCC
      // dialog itself when it first attempts to access screen content.
    }

    this.isMeetingActive = true;
    // NATIVELY_DRILL_OUT (harness only): parts taken out for the whole meeting. Armed before anything asks Google.
    if (process.env.NATIVELY_DRILL_OUT) armDrillOut(process.env.NATIVELY_DRILL_OUT, { packaged: app.isPackaged, harness: process.env.NATIVELY_AUTOSTART_MEETING === '1' });
    // Fresh meeting, fresh dedup history — a question asked in a previous
    // meeting must not suppress the same question in this one.
    this.chipDeduper.reset();
    this.liveHold.cancel();
    this.fragmentHold.cancel();
    this.resetTurn();

    // Live mode is not restored from the stored value here: it starts as 'auto' at every launch
    // (field initialiser, user ruling 2026-10-18) and then follows the user's choice in the session.
    this.broadcastMeetingState()

    // Keep the coding model (Gemma) + verbal fallback (Flash) hot for the whole
    // meeting. Fires an immediate warmup so the first coding answer doesn't pay a
    // scale-to-zero cold start, then re-pings periodically. Stopped in endMeeting().
    this.processingHelper.getLLMHelper().startWarmthHeartbeat();

    // q4-default C8: commit and free VRAM at EVERY meeting start (fallback on or off), so a refused llama start or a pagefile growth shows in the log.
    // Fire-and-forget (a PowerShell + nvidia-smi probe, ~1 s); a failed probe is a `probe failed` line, never a throw.
    void meetingResourcesLine().then((line) => console.log(line));
    // NATIVELY_QWEN_FALLBACK on by default (a no-op with it '0'): reset the breaker and pick + load the local backup (llama-server, else Ollama).
    // Fire-and-forget: Gemini never waits on it, and it never throws.
    void qwenMeetingStart();
    // NATIVELY_DRILL_GEMINI_FAIL (harness only; refused unless the fallback is on): armed for every live mode, ordinal back to 0.
    if (process.env.NATIVELY_DRILL_GEMINI_FAIL) {
      armGeminiFailDrill(process.env.NATIVELY_DRILL_GEMINI_FAIL, { packaged: app.isPackaged, harness: process.env.NATIVELY_AUTOSTART_MEETING === '1', qwenOn: qwenFallbackEnabled(), breakerN: qwenBreakerN() });
    }
    // NATIVELY_DRILL_GUARD (harness only): an answer's guard input is made to look like a planning or error-object answer.
    if (process.env.NATIVELY_DRILL_GUARD) {
      armGuardDrill(process.env.NATIVELY_DRILL_GUARD, { packaged: app.isPackaged, harness: process.env.NATIVELY_AUTOSTART_MEETING === '1' });
    }

    if (metadata) {
      this.intelligenceManager.setMeetingMetadata(metadata);
    }

    // Known before the archive's first setup read (reconfigureAudio, which also sets them, runs later).
    if (metadata?.audio) {
      this._lastRequestedInputDeviceId = metadata.audio.inputDeviceId || undefined;
      this._lastRequestedOutputDeviceId = metadata.audio.outputDeviceId || undefined;
    }

    // Persist the interview every 60 s from here on, so a crash, kill or quit does not lose it.
    this.intelligenceManager.startMeetingAutosave();

    // Reset overlay position to default center so each new meeting starts
    // with the overlay in a predictable centered position, regardless of where
    // the user moved it during the previous meeting session.
    this.windowHelper.resetOverlayPosition();

    // Emit session reset to clear UI state immediately
    this.getWindowHelper().getOverlayWindow()?.webContents.send('session-reset');
    this.getWindowHelper().getLauncherWindow()?.webContents.send('session-reset');

    // ★ ASYNC AUDIO INIT: Return INSTANTLY so the IPC response goes back
    // to the renderer immediately, allowing the UI to switch to overlay
    // without waiting for SCK/audio initialization (which takes 5-7 seconds).
    // setTimeout(0) ensures setWindowMode IPC is processed first.
    setTimeout(async () => {
      // BUG-02 fix: a fast start→stop sequence can call endMeeting() before
      // this callback fires, leaving isMeetingActive=false. If that happened,
      // do NOT boot the audio pipeline — it would run forever with no stop signal.
      if (!this.isMeetingActive) {
        console.warn('[Main] Meeting was cancelled before audio pipeline could start — aborting init.');
        return;
      }
      try {
        // Check for audio configuration preference
        if (metadata?.audio) {
          await this.reconfigureAudio(metadata.audio.inputDeviceId, metadata.audio.outputDeviceId);
        }

        // LAZY INIT: Ensure pipeline is ready (if not reconfigured above)
        this.setupSystemAudioPipeline();

        // Start System Audio
        this.systemAudioCapture?.start();
        this.googleSTT?.start();
        this.outputFollow.arm();

        // Live Mode (optional): Gemini Live listener on the same interviewer
        // channel. Failure policy is hard-fail VISIBLE — status broadcasts to
        // the UI; the whisper→detector→chip chain keeps running regardless.
        if (this.liveMode !== 'off') {
          this.applyPipeline();   // before the session: the spotter must hear its `up`
          this.startLiveRouter();
          this.startRouterSession();
          this.armFaultDrill();
        }

        // Start Microphone
        this.micRecovery.arm();   // before start(), which reports a failure by emitting 'error'
        this.microphoneCapture?.start();
        this.googleSTT_User?.start();

        // Start JIT RAG live indexing
        if (this.ragManager) {
          this.ragManager.startLiveIndexing('live-meeting-current');
        }

        if (this._verboseLogging) {
          const requestedInput = metadata?.audio?.inputDeviceId || 'default';
          const requestedOutput = metadata?.audio?.outputDeviceId || 'default';
          const backend = requestedOutput === 'sck' ? 'sck' : 'coreaudio';
          const sysRate = this.systemAudioCapture?.getSampleRate() || 48000;
          const micRate = this.microphoneCapture?.getSampleRate() || 48000;
          console.log(`[Main][debug] Audio pipeline: input=${requestedInput} output=${requestedOutput} backend=${backend} sysRate=${sysRate}Hz micRate=${micRate}Hz`);
        }
        console.log('[Main] Audio pipeline started successfully.');
      } catch (err) {
        console.error('[Main] Error initializing audio pipeline:', err);
        this.interviewArchive?.captureError('interviewer', (err as Error).message);
        this.interviewArchive?.captureError('me', (err as Error).message);
        // Notify UI so user knows microphone/audio failed to start
        this.broadcast('meeting-audio-error', (err as Error).message || 'Audio pipeline failed to start');
      }
    }, 0); // Defer to next event loop tick — ensures IPC response reaches renderer before audio init
  }

  // ── Live Mode (Gemini Live listener) ────────────────────────────────────

  public setLiveMode(mode: 'off' | 'suggest' | 'auto'): void {
    const next = mode === 'suggest' || mode === 'auto' ? mode : 'off';
    const wasRunning = this.liveMode !== 'off';
    const spotted = this.spotter !== null;
    this.liveMode = next;
    const { CredentialsManager } = require('./services/CredentialsManager');
    CredentialsManager.getInstance().setLiveMode(next);
    console.log(`[Main] Live Mode → ${next}`);
    // M2: leaving 'auto' — any switch away from it, not only to 'off' — drops
    // whatever turn state was accumulating. Its VAD/final feeds stop the instant
    // the mode isn't 'auto', but an already-armed timer would otherwise still
    // fire into a mode that no longer wants the answer.
    if (next !== 'auto') this.resetTurn();
    this.sttBackup?.expect(this.backupExpected());
    if (next !== 'auto') this.sttBackup?.flush();   // held Deepgram words are not lost with the detector
    // The detector stops with the mode; a voice segment left open would read to Deepgram as silence.
    if (next !== 'auto') this.googleSTT?.notifyVoice?.(false);
    // resetTurn dropped the spotter, so applyPipeline below sees no change: the session still needs Version 1's instruction
    if (spotted && next !== 'auto') this.askVersionRefresh();
    this.applyPipeline();   // before a session start below, so the spotter hears its `up`
    if (next === 'off') {
      this.stopLiveRouter();
      this.stopRouterSession();
      this.liveHold.cancel();
      this.fragmentHold.cancel();
      this.broadcast('live-mode-status', { state: 'idle' });
    } else if (this.isMeetingActive && !wasRunning) {
      // off → suggest/auto during a meeting: bring the router up. suggest↔auto
      // needs no reconnect — the mode is read live in the question handler.
      this.startLiveRouter();
      this.startRouterSession();
    }
  }

  public getPipelineStatus(): PipelineStatus {
    if (this.spotterDown) return { ...this.pipeline, spotterDown: true };
    return { ...this.pipeline };
  }

  /** Saves the choice, resolves it again and tells every window; a NATIVELY_PIPELINE value wins over it. */
  public setPipelineVersion(v: PipelineVersion): PipelineStatus {
    SettingsManager.getInstance().set('pipelineVersion', v);
    this.pipeline = readPipelineChoice(this.routerModel.model);
    console.log(describePipeline(this.pipeline));
    this.applyPipeline();
    this.broadcast('pipeline-status', this.getPipelineStatus());
    return this.getPipelineStatus();
  }

  public getLiveMode(): 'off' | 'suggest' | 'auto' {
    return this.liveMode;
  }

  public getLiveRouterState(): string {
    return this.liveRouter?.getState() ?? 'idle';
  }

  /**
   * One path for both detectors. The deduper decides identity; decideDispatch
   * decides the action; Auto answers exactly once per question from whichever
   * detector fired first (the STT detector could never answer before this).
   */
  private dispatchDetection(d: DetectionInput): void {
    // A Live claim under 4 words is never worth admitting, holding, or
    // answering (R36 round 3). Text-shape only, checked before the reconcile
    // verdict is trusted, regardless of mode or resolving.
    if (isTurnFinalsExempt(d) && isFragment(d.question) && d.source === 'live' && !d.followUp) {
      console.log(`[Main] dispatch: fragment exempt source=live reason=turn-finals words=${d.question.trim().split(/\s+/).filter(Boolean).length}`);
    }
    if (dropsAsLiveFragment(d)) {
      const anchorLog = JSON.stringify((d.anchor ?? d.question).slice(0, 80));
      console.log(`[Main] dispatch: drop source=live anchor=${anchorLog} verdict=fragment question=${JSON.stringify(d.question)}`);
      return;
    }
    // Small talk ("Can you hear me okay?", "How are you doing today?") is never answered, whichever
    // ear or stage it arrives at (mark, turn dispatch, hold resolution). Whole-text check: a real
    // question in the same breath keeps the text alive (smallTalk.ts).
    if (isSmallTalk(d.question)) {
      console.log(`[Main] dispatch: drop source=${d.source} anchor=${JSON.stringify((d.anchor ?? d.question).slice(0, 80))} verdict=${d.verdict} reason=smalltalk question=${JSON.stringify(d.question)}`);
      return;
    }
    // Hands-free: the interviewer turn decides WHEN to answer (spec 2026-09-09 §3.3).
    // A detection from either ear only marks the open turn; the turn dispatches the
    // joined transcript once the voice has stopped, through the tail of this method.
    if (this.liveMode === 'auto' && !d.turnDispatch) {
      const now = Date.now();
      // D2: the whisper chip of a final the machine absorbed (the tail of an answered turn) must not mark the next turn.
      if (d.source === 'whisper' && isLateFinalChip(d.question, this.absorbedFinals, now)) {
        console.log(`[Main] dispatch: drop source=whisper anchor=${JSON.stringify((d.anchor ?? d.question).slice(0, 80))} verdict=late-final question=${JSON.stringify(d.question)}`);
        return;
      }
      // F3/F3b: a re-emission (the detector's "chip updated", or a Live re-announcement, any verdict) of the question that was
      // just answered would make the next statement (small talk, a thank-you) dispatchable, or answer it twice. Both ears. Only the
      // latest answered question counts as stale, so a short follow-up ("Why that one?") still marks.
      const dup = this.chipDeduper.answeredDuplicate({ question: d.question, source: d.source, anchor: d.anchor });
      if (dup) {
        console.log(`[Main] dispatch: drop source=${d.source} anchor=${JSON.stringify((d.anchor ?? d.question).slice(0, 80))} verdict=${d.verdict} reason=${dup.reason}${'ageMs' in dup ? ` age=${dup.ageMs}` : ''} question=${JSON.stringify(d.question)}`);
        // Bundle-2 R11: a whisper positive worded like the question just answered may still be a declined turn's own question (RH19).
        if (dup.reason === 'stale-mark' && staleDrop(this.turn, d, this.turnRescueOn, now, (line) => console.log(line)).tick) {
          this.syncTurnIdentity();   // a rescue may reopen an earlier turn
          this.turnTick();
        }
        return;
      }
      // D1: the ear reporting an answered question again, after its turn closed and with nothing heard since, opens no new turn.
      if (lateReportDrop(this.turn, d, now, (line) => console.log(line))) return;
      // Version 2 (rule 5, shadow for now): a 3.1 report the words do not support, on a turn 4 Live said "no" to.
      if (d.source === 'live' && this.spotter?.report31(d.verdict, now) === 'ignore') return;
      if (d.source === 'live') this.turn.liveClaim(d.liveText ?? d.question, now);
      // The text lets a parked ("declined") turn tell whether this positive quotes it (turn revive); the machine ignores it otherwise.
      const out = this.turn.detected(d.source, now, undefined, undefined, undefined, undefined, d.source === 'live' ? (d.liveText ?? d.question) : d.question);
      if (out && out.outcome === 'stepped-aside') console.log(`[Main] turn: close reason=not-a-question`);
      if (out && out.outcome === 'revived') console.log(`[Main] turn: revived source=${d.source} score=${out.score.toFixed(2)} finals=${out.finals} turn=${out.turn}`);
      // R26: liveClaim/detected may have silently replaced a stale turn (reopenIfStale) —
      // sync before merging this detection in, so a fresh turn's state is not carried
      // over from the one it replaced.
      this.syncTurnIdentity();
      const verified = d.verdict === 'match' || d.verdict === 'paraphrase';
      this.turnDetection = this.turnDetection?.standIn && verified ? d : pickTurnDetection(this.turnDetection, d);
      this.spotter?.marked(this.turnSeenId, d.source === 'live' ? '3.1' : 'rule', now);
      console.log(`[Main] dispatch: mark source=${d.source} anchor=${JSON.stringify((d.anchor ?? d.question).slice(0, 80))} verdict=${d.verdict} question=${JSON.stringify(d.question)}`);
      this.turnTick();
      return;
    }
    // An unverifiable Live claim (nothing heard from the interviewer STT in
    // the last 15s to check it against) is held rather than dispatched blind
    // — R37. Resolved by the next interviewer final or a timeout, whichever
    // comes first; see liveHold.ts and resolveLiveHold's caller. `resolving`
    // means this call IS that resolution — never re-hold, even if the fresh
    // verdict is still unverifiable, or the hold never terminates.
    if (this.liveMode !== 'off' && d.source === 'live' && d.verdict === 'unverifiable' && !d.resolving) {
      const previous = this.liveHold.offer(d);
      if (previous) {
        const prevAnchorLog = JSON.stringify((previous.anchor ?? previous.question).slice(0, 80));
        console.log(`[Main] dispatch: drop source=live anchor=${prevAnchorLog} verdict=unverifiable duplicateOf=live answered=false question=${JSON.stringify(previous.question)}`);
      }
      return;
    }
    // Not a whole question ("And when would you not?"): hold for the other ear
    // instead of answering the tail — spec 2026-09-04 §3. Text shape only,
    // either source; never when Live is off (no other ear), never for a hold's
    // own resolution.
    if (this.liveMode !== 'off' && !d.resolving && looksFragmentary(d.question)) {
      const previous = this.fragmentHold.offer(d);
      if (previous) {
        const prevAnchorLog = JSON.stringify((previous.anchor ?? previous.question).slice(0, 80));
        console.log(`[Main] dispatch: drop source=${previous.source} anchor=${prevAnchorLog} verdict=${previous.verdict} duplicateOf=${d.source} answered=false question=${JSON.stringify(previous.question)}`);
      }
      const heldAnchorLog = JSON.stringify((d.anchor ?? d.question).slice(0, 80));
      console.log(`[Main] dispatch: hold source=${d.source} anchor=${heldAnchorLog} verdict=${d.verdict} reason=fragmentary question=${JSON.stringify(d.question)}`);
      return;
    }
    const candidate = { question: d.question, source: d.source, anchor: d.anchor };
    const verdict = d.follower ? this.chipDeduper.admitFollower(candidate) : this.chipDeduper.admit(candidate);
    const action = this.liveMode === 'off' && d.source === 'whisper' ? (verdict.admitted ? 'chip' : 'drop') : decideDispatch(this.liveMode, verdict);
    const anchorLog = JSON.stringify((d.anchor ?? d.question).slice(0, 80));
    if (action === 'drop') {
      console.log(`[Main] dispatch: drop source=${d.source} anchor=${anchorLog} verdict=${d.verdict} duplicateOf=${verdict.duplicateOfSource ?? 'none'} answered=${verdict.alreadyAnswered === true} question=${JSON.stringify(d.question)}`);
      return;
    }
    console.log(`[Main] dispatch: ${action} source=${d.source} anchor=${anchorLog} verdict=${d.verdict} question=${JSON.stringify(d.question)}`);
    if (action === 'chip') {
      let contextSnapshot = '';
      try { contextSnapshot = this.intelligenceManager.getFormattedContext(60) ?? ''; } catch { /* chip still works */ }
      const chip = d.chip ?? {
        id: `live-${Date.now()}-${++this.liveChipSeq}`,
        question: d.question,
        intent: d.intent,
        confidence: 1.0,
        contextSnapshot,
        detectedAt: Date.now(),
        source: 'live' as const,
      };
      this.broadcast('detected-question', chip);
      return;
    }
    // answer — mark first so a duplicate arriving during generation is dropped
    this.turnDedupId = verdict.id;
    this.chipDeduper.markAnswered(verdict.id);
    if (d.turnDispatch && d.turnId != null) this.answeredTurn = d.turnId;
    // Bundle-2 R22/R23: the commit (live-question broadcast, turn.answered, noteAnswered, routerWiring.answered, answerOutcome.dispatched,
    // answerDetection) runs when the answer queue starts this turn: at once when idle, else when the answer in front of it ends.
    // The mark above stays at submit, so a duplicate is still dropped while its turn waits; a dropped entry un-marks (clear()).
    const dedupId = verdict.id;
    // D1: only a committed answer makes the ear's next report of this question a late one.
    if (d.turnId != null) this.turn.answerDue(d.turnId, Date.now());
    if (d.turnId != null) this.spotter?.answered(d.turnId, Date.now());
    if (d.turnId != null) this.noteDecided(d.turnId);
    if (d.turnId != null && d.replacesTurn !== undefined) this.callTimings?.mergedInto(d.replacesTurn, d.turnId);
    commitAnswer(this.answerQueue, d.turnId, answerStart(this.commitDeps(), d, dedupId, 'fresh'), () => {
      this.chipDeduper.unmarkAnswered(dedupId);
      if (d.turnId != null) this.turn.answerFailed(d.turnId, Date.now());
      if (d.turnId != null) this.spotter?.answerFailed(d.turnId, Date.now());
      console.log(`[Main] answer queue: question un-marked answered turn=${d.turnId} (dropped before it started; a re-ask is answered)`);
    }, d.replacesTurn);
  }

  /**
   * Hands-free answer for an admitted detection. When the interviewer points at the
   * screen ("take a look at this problem on screen"), capture it first and answer on
   * the coding path with the image — after8 (2026-09-07) answered all three screenshot
   * cues from the transcript, one of them with the previous question's answer. A
   * failed capture answers from the transcript as before, and says so in the log.
   *
   * `opts.replace` is set only by the turn's own supersede (main.ts turn: supersede):
   * the answer already on screen for this turn is replaced in place rather than
   * appended as a second bubble — the flag rides the suggested_answer* events to the
   * renderer (Task 9). `d.liveTexts`, when the turn set them, are the Live ear's texts
   * for the same turn, passed through to the answer prompt's both-ears block.
   */
  private async answerDetection(d: DetectionInput, opts: { replace?: boolean } = {}): Promise<void> {
    let imagePaths: string[] | undefined;
    let intent = d.intent;
    if (mentionsScreen(d.question)) {
      try {
        imagePaths = [await this.takeScreenshot(false)];
        intent = 'coding';
        console.log(`[Main] screen reference: captured ${imagePaths[0]} for ${JSON.stringify(d.question.slice(0, 60))}`);
      } catch (err: any) {
        console.warn(`[Main] screen reference: capture failed (${err?.message ?? err}); answering from the transcript`);
      }
    }
    await this.intelligenceManager.runWhatShouldISay(d.question, 1.0, imagePaths, { intentOverride: intent, bypassCooldown: true, ...(d.liveTexts?.length ? { liveTexts: d.liveTexts } : {}), ...(opts.replace ? { replaceAnswer: true } : {}), ...(d.turnId != null ? { turnId: d.turnId } : {}) });
  }

  private startLiveRouter(model?: string): void {
    this.stopLiveRouter();
    const { CredentialsManager } = require('./services/CredentialsManager');
    const router = new GeminiLiveRouter(
      () => CredentialsManager.getInstance().getGeminiApiKey() || process.env.GEMINI_API_KEY,
      undefined,   // connectFn: the default
      model ?? (this.earFailedOver ? EAR_FAILOVER_MODEL : undefined)   // no fail-back: a mode-change restart after the failover stays on 2.5; undefined = today's LIVE_ROUTER_MODEL
    );
    // A NATIVELY_LIVE_MODEL override means the user picked the ear: the failover never swaps it.
    const modelOverridden = !!process.env.NATIVELY_LIVE_MODEL;
    if (this.routerEnabled && modelOverridden && !this.earOverrideLogged) {
      this.earOverrideLogged = true;
      routerDiag(`[Router] ear failover disabled reason=NATIVELY_LIVE_MODEL model=${router.getModel()}`);
    }
    // Silent-listener watch (bundle-1 SPEC 5): a fresh one per ear instance, counting from this ear's first `connected` status.
    const silence = this.routerEnabled ? createEarSilenceWatch({ tailMs: earSilenceTailMsFromEnv() }) : null;
    this.earSilence = silence;
    router.on('status', (s: { state: string; reason?: string }) => {
      console.log(`[Main] Live Mode status: ${s.state}${s.reason ? ` (${s.reason})` : ''}`);
      this.broadcast('live-mode-status', s);
      if (s.state === 'connected') silence?.arm();
      if (this.liveRouter === router && shouldFailOver({
        flag: this.routerEnabled, model: router.getModel(), state: s.state, reason: s.reason,
        alreadyFailedOver: this.earFailedOver, modelOverridden,
      })) {
        this.failOverEar(router, s.reason);
      }
    });
    router.on('question', (q: { question: string; intent: 'verbal' | 'coding' | 'behavioral'; followUp?: true; src?: 'drain' }) => {
      if (!this.isMeetingActive || this.liveMode === 'off') return;
      console.log(`[Main] Live question (${q.intent}, mode=${this.liveMode}${q.followUp ? ', follow-up' : ''}${q.src ? `, src=${q.src}` : ''}): "${q.question.slice(0, 80)}"`);
      this.reconcileAndDispatchLive(q.question, q.intent, false, q.followUp === true);
    });
    // Shadow captions: Live's own transcription of the interviewer channel,
    // logged verbatim so the flight test can score it against the script and
    // the STT transcript (interview60 harness). Not fed anywhere; the
    // transcript still comes from STT. Fragments, not sentences — join offline.
    router.on('caption', (c: { text: string }) => {
      silence?.caption(Date.now());
      if (this.isMeetingActive) console.log(`[LiveCaption] fragment ${JSON.stringify(c.text)}`);
    });
    this.liveRouter = router;
    this.routerWiring.onEarModel(router.getModel());   // M5: `[Router] ear model=<id>` (Task 13's preflight) + the arbiter's ear for the log
    void router.start();
  }

  /**
   * The one-time ear failover 3.1 -> 2.5, shared by the ear's `failed` status and the silent-listener watch.
   * The caller has already passed shouldFailOver.
   */
  private failOverEar(router: GeminiLiveRouter, reason: string | undefined): void {
    this.earFailedOver = true;
    routerDiag(`[Router] ear failover from=3.1 to=2.5 reason=${reason ?? '-'} dispatches_before=${this.routerArbiter.dispatchCount()}`);
    // Deferred a tick. The restart (and the arbiter's ear) happen only if the failed ear is still THE ear: endMeeting,
    // a mode toggle or any other restart replaces/nulls this.liveRouter before this runs, and must not be undone.
    // startLiveRouter -> onEarModel then writes `[Router] ear model=<2.5 id>` and sets the arbiter's ear.
    setImmediate(() => {
      if (!shouldRestartEar({ failedEarIsCurrent: this.liveRouter === router, meetingActive: this.isMeetingActive, liveModeOff: this.liveMode === 'off' })) return;
      this.routerArbiter.setEar('2.5');
      this.startLiveRouter(EAR_FAILOVER_MODEL);
    });
  }

  /**
   * Silent-listener failover (bundle-1 SPEC 5.2), router flag on only. Runs shortly after each interviewer utterance ends;
   * the watch judges only utterances whose caption window has closed and answers 'silent' once per ear instance.
   * Through shouldFailOver (same guards as the `failed` path); on 2.5, already failed over or an overridden ear there is
   * nothing left to fall back to, so it is logged once and nothing else happens.
   */
  private checkEarSilence(): void {
    const router = this.liveRouter;
    if (!router || !this.earSilence || this.earSilence.tick(Date.now()) !== 'silent') return;
    if (shouldFailOver({
      flag: this.routerEnabled, model: router.getModel(), state: 'failed', reason: 'silent-listener',
      alreadyFailedOver: this.earFailedOver, modelOverridden: !!process.env.NATIVELY_LIVE_MODEL,
    })) {
      this.failOverEar(router, 'silent-listener');
    } else {
      routerDiag(`[Router] ear silent model=${router.getModel() === EAR_FAILOVER_MODEL ? '2.5' : '3.1'} no-failover-left`);
    }
  }

  /** The ear's PCM: zero PCM of the same length while the fault drill has muted THIS ear instance, else the chunk (bundle-1 SPEC 7.2). */
  private earPcm(chunk: Buffer): Buffer {
    return muteChunk(chunk, this.drillMutedEar !== null && this.drillMutedEar === this.liveRouter);
  }

  /** The router session's PCM: zeros while the fault drill has muted it (until its next session event). */
  private routerPcm(chunk: Buffer): Buffer {
    return muteChunk(chunk, this.drillMutedRouter);
  }

  /**
   * Fault drill (bundle-1 SPEC 7), armed at meeting start. parseDrill refuses unless unpackaged + harness start + router flag;
   * a refusal arms nothing and says why. router-drop closes the router session's socket; ear-mute feeds the current ear zeros;
   * mic-stall silences the current microphone capture; stt-* break the interviewer's Deepgram.
   */
  private armFaultDrill(): void {
    const spec = process.env.NATIVELY_FAULT_DRILL;
    if (!spec) return;
    const r = parseDrill(spec, { packaged: app.isPackaged, harness: process.env.NATIVELY_AUTOSTART_MEETING === '1', routerOn: this.routerEnabled });
    if (!r.ok || !r.faults) {
      console.log(`[Drill] refused reason=${r.reason}${r.reason === 'parse' ? ` ${r.token}` : ''}`);
      return;
    }
    this.clearFaultDrill();
    console.log(`[Drill] armed ${spec}`);
    for (const f of r.faults) {
      const t = setTimeout(() => {
        if (!this.isMeetingActive) return;
        if (f.kind.startsWith('stt-')) {
          if (this.googleSTT instanceof DeepgramStreamingSTT) this.googleSTT.drill(f.kind as SttDrillKind);
          else console.log(`[Drill] ${f.kind} skipped: the interviewer STT is not Deepgram`);
        } else if (f.kind === 'router-drop') {
          if (this.routerSession) this.routerSession.drillDrop();
          else console.log('[Drill] router-drop skipped: no router session');
        } else if (f.kind === 'router-mute') {
          // Only a 4 Live session sends the session event that ends the mute.
          if (!this.routerSession || this.routerModel.model !== ROUTER4_MODEL) console.log('[Drill] router-mute skipped: no 4 Live session');
          else { this.drillMutedRouter = true; console.log('[Drill] router-mute'); }
        } else if (f.kind === 'mic-stall') {
          this.microphoneCapture?.drillStall();
          console.log('[Drill] mic-stall');
        } else {
          this.drillMutedEar = this.liveRouter;
          console.log(`[Drill] ear-mute model=${this.liveRouter?.getModel() ?? '-'}`);
        }
      }, f.atSec * 1000);
      t.unref?.();
      this.drillTimers.push(t);
    }
  }

  private clearFaultDrill(): void {
    for (const t of this.drillTimers) clearTimeout(t);
    this.drillTimers = [];
    this.drillMutedEar = null;
    this.drillMutedRouter = false;
  }

  /**
   * The 3.8 Live router session (flag on only). Started and stopped beside the ear at meeting start, mode change and
   * endMeeting, but never inside startLiveRouter: the ear's failover (Task 11) restarts the ear and must not restart this.
   */
  private startRouterSession(): void {
    if (!this.routerEnabled || this.routerSession) return;
    const { CredentialsManager } = require('./services/CredentialsManager');
    const s = new LiveRouterSession({
      getApiKey: () => CredentialsManager.getInstance().getGeminiApiKey() || process.env.GEMINI_API_KEY,
      getContext: () => { try { return this.knowledgeOrchestrator?.getRouterProfileSummary?.() ?? ''; } catch { return ''; } },
      model: this.routerModel.model,
      log: routerDiag,
      // Given in both versions (else no switch mid-meeting), and only on 4 Live: a 3.8 session refuses to start with it.
      ...(this.routerModel.model === ROUTER4_MODEL ? { spot: {
        enabled: () => this.spotter !== null,
        logAdvice: (a: SpotAdvice) => console.log(`[Spot] advice id=${a.gen}:${a.id} status=${a.status} relation=${a.relation} at=${a.at}`),
      } } : {}),
    });
    s.on('state', (e: { up: boolean; at: number }) => {
      this.routerWiring.onRouterState(e.up, e.at);
      this.sttBackupLiveUp = e.up && this.routerModel.model === ROUTER4_MODEL;
      this.sttBackup?.liveUp(this.sttBackupLiveUp);
    });
    // Before 'turn' below in the same message: 4 Live's words reach the transcript ahead of its call.
    s.on('heard', (e: { text: string }) => { if (this.isMeetingActive && this.sttChannel.isEnabled()) this.sttBackup?.heard(e.text); });
    s.on('turn', (ev) => this.routerWiring.onRouterTurn(ev));
    s.on('failed', (e: { reason: string }) => this.routerWiring.onRouterFailed(e.reason));
    s.on('spot', (e: SpotEvent) => this.spotter?.spot(e));
    s.on('spotVoid', (e: SpotVoidEvent) => this.spotter?.spotVoid(e));
    s.on('session', (e: RouterSessionEvent) => this.onRouterSession(e));
    this.routerSession = s;
    void s.start();
    this.watchSpotter();
  }

  private stopRouterSession(): void {
    const s = this.routerSession;
    if (!s) return;
    s.stop();                 // closes the open router turn and reports down before its listeners go
    s.removeAllListeners();
    this.routerSession = null;
    this.routerWiring.onRouterState(false, Date.now());
  }

  /**
   * Reconcile a Live-claimed question against what the interviewer STT
   * actually heard, then run it through dispatchDetection. Shared by the
   * router's 'question' event and liveHold's onResolve — resolving a held
   * detection re-reconciles with a fresh transcript window rather than
   * reusing the (already known unverifiable) first verdict. `resolving` must
   * be true only for the liveHold call site: it tells dispatchDetection this
   * IS the hold's resolution, so a still-unverifiable verdict is dispatched
   * rather than re-held (see DetectionInput.resolving).
   */
  private reconcileAndDispatchLive(question: string, intent: 'verbal' | 'coding' | 'behavioral', resolving = false, followUp = false): void {
    const r = reconcileLiveQuestion(question, this.intelligenceManager.getRecentInterviewerSpeech(reconcileWindowMs(question)));
    if (r.verdict === 'replaced') {
      console.log(`[Main] Live question replaced by transcript: live=${JSON.stringify(question.slice(0, 80))} said=${JSON.stringify(r.text.slice(0, 80))}`);
    }
    this.dispatchDetection({
      question: r.text,
      intent: r.verdict === 'replaced' ? 'verbal' : intent,
      source: 'live',
      anchor: r.anchor ?? undefined,
      verdict: r.verdict,
      resolving,
      liveText: question,
      ...(followUp ? { followUp: true as const } : {}),
    });
  }

  /**
   * Interviewer PCM → STT, unless the channel is switched off. Dropping the
   * chunk here stops transcription and its API spend while leaving capture,
   * Live, and the user/mic channel running.
   */
  private writeInterviewerStt(chunk: Buffer): void {
    this.sttChannel.write(chunk);
  }

  /** Tee of one raw capture chunk into the interview archive (no-op when the archive is off or no meeting is recording). */
  private archiveAudio(track: 'interviewer' | 'me', chunk: Buffer): void {
    this.interviewArchive?.writeAudio(
      track,
      chunk,
      (track === 'interviewer' ? this.systemAudioCapture : this.microphoneCapture)?.getSampleRate() ?? 48000,
    )
  }

  public getArchiveStatus(): ArchiveStatus {
    return this.interviewArchive?.status() ?? { state: 'off', detail: 'recording is not available here' }
  }

  private buildInfo: ReturnType<typeof readBuildInfo> | null = null

  private archiveDeviceNames: { inputs: string[]; outputs: string[] } | null = null   // listed once per run: a native call

  /** The run's setup for the archive manifest. No secret: switches by allow-list, models, provider and device names. */
  private archiveSetup(): Record<string, unknown> {
    const { CredentialsManager } = require('./services/CredentialsManager')
    const cm = CredentialsManager.getInstance()
    if (!this.archiveDeviceNames) {
      const t0 = Date.now()   // a synchronous native call on the meeting-start path: its cost is logged
      this.archiveDeviceNames = {
        inputs: AudioDevices.getInputDevices().map(d => d.name),
        outputs: AudioDevices.getOutputDevices().map(d => d.name),
      }
      console.log(`[Archive] device listing took ${Date.now() - t0} ms`)
    }
    return {
      switches: readSwitches(process.env),
      models: {
        answer: this.processingHelper.getLLMHelper().getCurrentModelId(),
        default: cm.getDefaultModel(),
        router: this.routerModel.model,
        detector: process.env.NATIVELY_QUESTION_DETECTION_MODEL ?? 'openai/gpt-oss-20b',
      },
      stt: { provider: resolveSttProvider(cm.getSttProvider(), process.env.NATIVELY_STT_PROVIDER, app.isPackaged).provider, language: cm.getSttLanguage() },
      liveMode: this.liveMode,
      pipelineVersion: this.pipeline.version,
      devices: {
        requestedInput: this._lastRequestedInputDeviceId ?? 'default',
        requestedOutput: this._lastRequestedOutputDeviceId ?? 'default',
        ...this.archiveDeviceNames,
      },
      headMovedAt: this.buildInfo?.headMovedAt ?? null,
      buildOlderThanHead: this.buildInfo?.buildOlderThanHead ?? null,
    }
  }

  /** Startup: archive the interviews a crash, kill or quit left in staging. Runs after recovery has titled their rows. */
  public sweepInterviewArchive(): Promise<void> | undefined {
    return this.interviewArchive?.sweep().catch(err => {
      console.error(`[Archive] FAILED meeting=- step=sweep reason=${(err as Error)?.message ?? err} (meeting unaffected; staging kept)`)
    })
  }

  public setSttEnabled(enabled: boolean): void {
    if (this.sttChannel.isEnabled() === enabled) return;
    console.log(`[Main] interviewer STT channel ${enabled ? 'ENABLED' : 'DISABLED'}`);
    this.sttChannel.setEnabled(enabled);
  }

  public getSttEnabled(): boolean {
    return this.sttChannel.isEnabled();
  }

  private stopLiveRouter(): void {
    if (!this.liveRouter) return;
    this.liveRouter.stop();
    this.liveRouter.removeAllListeners();
    this.liveRouter = null;
    this.earSilence = null;
  }

  public async endMeeting(): Promise<void> {
    console.log('[Main] Ending Meeting...');

    // Stop keeping the models warm — no meeting, no need to hold the GPUs hot.
    this.processingHelper.getLLMHelper().stopWarmthHeartbeat();
    // NATIVELY_QWEN_FALLBACK on by default (a no-op with it '0'): release the local model held for the meeting. Fire-and-forget.
    void qwenMeetingEnd();
    clearGeminiFailDrill();
    clearGuardDrill();

    // Reset Mouse Passthrough so the next meeting overlay starts fresh and focusable
    if (this.overlayMousePassthrough) {
      this.setOverlayMousePassthrough(false);
    }

    // Stop the native captures first so no new audio enters the STT pipeline,
    // then finalize the STT sessions so any trailing audio gets transcribed.
    // Only after a brief grace window do we flip isMeetingActive=false — otherwise
    // late-arriving final transcripts get filtered out by isActive guards downstream
    // and the user sees their last words vanish.
    this.outputFollow.disarm();   // before the stop: a device report during the grace window must not restart it
    this.micRecovery.disarm();
    this.systemAudioCapture?.stop();
    this.microphoneCapture?.stop();
    this.stopLiveRouter();
    this.sttBackup?.flush();   // Deepgram words still held are the last words of the meeting
    this.sttBackup?.reset();   // before the router stops: a meeting's end is not '4 Live down'
    this.stopRouterSession();
    this.clearFaultDrill();
    clearDrillOut();
    this.earFailedOver = false;
    this.liveHold.cancel();
    this.fragmentHold.cancel();
    this.resetTurn();
    this.googleSTT?.finalize?.();
    this.googleSTT_User?.finalize?.();
    await new Promise(resolve => setTimeout(resolve, 250));
    this.googleSTT?.stop();
    this.googleSTT_User?.stop();

    this.isMeetingActive = false;
    this.broadcastMeetingState();

    // Save session state and reset context — MeetingPersistence.stopMeeting() is
    // already fire-and-forget internally (processAndSaveMeeting runs in background).
    // Capture the meetingId NOW so the background IIFE uses a deterministic ID
    // rather than getRecentMeetings(1) which could return a different meeting if the
    // user starts a new session before background processing finishes.
    const meetingId = await this.intelligenceManager.stopMeeting();

    // Revert to Default Model — synchronous, no blocking I/O
    try {
      const { CredentialsManager } = require('./services/CredentialsManager');
      const cm = CredentialsManager.getInstance();
      const defaultModel = cm.getDefaultModel();
      const all = [...(cm.getCurlProviders() || []), ...(cm.getCustomProviders() || [])];
      console.log(`[Main] Reverting model to default: ${defaultModel}`);
      this.processingHelper.getLLMHelper().setModel(defaultModel, all);
      BrowserWindow.getAllWindows().forEach(win => {
        if (!win.isDestroyed()) win.webContents.send('model-changed', defaultModel);
      });
    } catch (e) {
      console.error('[Main] Failed to revert model:', e);
    }

    // ─── Background post-processing ──────────────────────────────────────────
    // These are the previously blocking operations that caused the stop-button
    // delay. They are pure background tasks with no UI dependency:
    //   • stopLiveIndexing flushes the JIT RAG live stream
    //   • processCompletedMeetingForRAG embeds the full meeting into the vector store
    //   • deleteMeetingData cleans up provisional JIT chunks
    // Chain them sequentially in the background so ordering is preserved,
    // but the IPC call returns immediately and the UI transitions without delay.
    const ragManager = this.ragManager;
    if (meetingId) {
      (async () => {
        try {
          if (ragManager) {
            await ragManager.stopLiveIndexing();
            console.log('[Main] Live RAG indexing stopped.');
          }
          await this.processCompletedMeetingForRAG(meetingId);
          // Guard: only delete live-meeting-current provisional chunks if no new
          // meeting has started while we were processing. If a new meeting IS active,
          // 'live-meeting-current' now belongs to that session — leave it alone.
          if (ragManager && !this.isMeetingActive) {
            ragManager.deleteMeetingData('live-meeting-current');
            console.log('[Main] JIT RAG provisional chunks cleaned up.');
          } else if (this.isMeetingActive) {
            console.log('[Main] New meeting started during cleanup — skipping live-meeting-current deletion.');
          }
        } catch (err) {
          console.error('[Main] Background post-meeting RAG processing failed:', err);
        }
      })();
    } else {
      // Meeting was too short — still flush the live indexer and clean up
      if (ragManager) {
        ragManager.stopLiveIndexing().catch(() => {});
        if (!this.isMeetingActive) ragManager.deleteMeetingData('live-meeting-current');
      }
    }
    // ─────────────────────────────────────────────────────────────────────────
  }

  private async processCompletedMeetingForRAG(meetingId: string): Promise<void> {
    if (!this.ragManager) return;

    try {
      // Use the explicit meetingId passed from endMeeting() — deterministic, never
      // picks up a concurrently started meeting the way getRecentMeetings(1) could.
      const meeting = DatabaseManager.getInstance().getMeetingDetails(meetingId);
      if (!meeting || !meeting.transcript || meeting.transcript.length === 0) return;

      // Convert transcript to RAG format
      const segments = meeting.transcript.map(t => ({
        speaker: t.speaker,
        text: t.text,
        timestamp: t.timestamp
      }));

      // Generate summary from detailedSummary if available
      let summary: string | undefined;
      if (meeting.detailedSummary) {
        summary = [
          ...(meeting.detailedSummary.keyPoints || []),
          ...(meeting.detailedSummary.actionItems || []).map(a => `Action: ${a}`)
        ].join('. ');
      }

      const result = await this.ragManager.processMeeting(meeting.id, segments, summary);
      console.log(`[AppState] RAG processed meeting ${meeting.id}: ${result.chunkCount} chunks`);

    } catch (error) {
      console.error('[AppState] Failed to process meeting for RAG:', error);
    }
  }

  private setupIntelligenceEvents(): void {
    // The meeting UI is the overlay: while a meeting is active the events go there even when
    // currentWindowMode names the launcher (autostart never switches the mode; the launcher's
    // ready-to-show and the overlay's logo click switch back to it). See intelligenceSurface.ts.
    const mainWindow = (): BrowserWindow | null => pickIntelligenceSurface(
      this.isMeetingActive, this.windowHelper.getOverlayWindow(), this.getMainWindow())

    // Forward intelligence events to renderer
    this.intelligenceManager.on('assist_update', (insight: string) => {
      // Send to both if both exist, though mostly overlay needs it
      const helper = this.getWindowHelper();
      helper.getLauncherWindow()?.webContents.send('intelligence-assist-update', { insight });
      helper.getOverlayWindow()?.webContents.send('intelligence-assist-update', { insight });
    })

    // router-default: every pipeline answer event goes through the arbiter. Flag off, the arbiter is built
    // `enabled: false` and passes each one straight to `send` — today's payload, plus turnId/origin when the engine gave a turnId.
    const send = (o: Outbound) => {
      const win = mainWindow()
      if (!win) return
      if (o.ch !== 'source' && o.p.turnId !== undefined) this.turn.answerShown(o.p.turnId)   // Version 2 (R2''): its text is on screen
      if (o.ch !== 'source' && o.p.turnId !== undefined) this.callTimings?.shown(o.p.turnId, o.p.origin, this.routerModel.model, o.ch === 'final')
      if (o.ch === 'token') win.webContents.send('intelligence-suggested-answer-token', o.p)
      else if (o.ch === 'final') win.webContents.send('intelligence-suggested-answer', o.p)
      else if (o.turnId !== undefined) win.webContents.send('intelligence-suggested-answer-source', o.label, o.turnId)
      else win.webContents.send('intelligence-suggested-answer-source', o.label)   // today's call, byte for byte
    }
    this.routerArbiter = new RouterArbiter({
      enabled: this.routerEnabled, now: Date.now,
      setTimer: (fn, ms) => setTimeout(fn, ms), clearTimer: (h) => clearTimeout(h as NodeJS.Timeout),
      send, addHistory: (text, q) => this.intelligenceManager.addAssistantMessage(text, q),
      diag: routerDiag, capture: (line) => console.log(line), hidden: (line) => console.log(line),
      markShown: (turnId, shown, past) => this.intelligenceManager.markTurnShown(turnId, shown, past),
      liveAnswer: (turnId, text, q) => this.intelligenceManager.logLiveAnswer(turnId, q ?? 'What to Answer', text, this.routerModel.model),
      liveLabel: this.routerModel.model,
      toolMode: this.routerModel.model === ROUTER4_MODEL,
      wideGuards: () => this.spotter !== null,
    })
    this.routerWiring = createRouterWiring({ arbiter: this.routerArbiter, now: Date.now, speechEnd: () => this.turn.speechEnd(), currentTurnId: () => this.turn.snapshot().id, diag: routerDiag })
    console.log(`[Router] flag NATIVELY_LIVE_ROUTER=${this.routerEnabled ? 'on' : 'off'}`)
    console.log(`[Main] live router model: ${this.routerModel.model} (${this.routerModel.source})`)   // always: the judge labels Live answers from it
    // Flag on: the engine hands each turn's history text to the arbiter, which adds it to the session only when its turn shows the pipeline answer.
    if (this.routerEnabled) this.intelligenceManager.setTurnHistorySink((turnId, text, q) => this.routerArbiter.forward({ ch: 'history', turnId, text, question: q }))

    this.intelligenceManager.on('suggested_answer', (answer: string, question: string, confidence: number, replace?: boolean, turnId?: number) => {
      this.routerWiring.onFinal(answer, question, confidence, replace, turnId)
    })

    this.intelligenceManager.on('suggested_answer_token', (token: string, question: string, confidence: number, replace?: boolean, cues?: string[], turnId?: number, restart?: boolean) => {
      // `cues` rides the first prose token of a stream that opened with a cue block (cue mode); `restart` (fix-1119 A) the first token of a re-asked answer.
      this.routerWiring.onToken(token, question, confidence, replace, cues, turnId, restart)
      if (turnId != null) this.answerQueue?.token(turnId)   // QB1: the stall bound counts from the last token
    })

    // Which model actually produced the verbal answer. The renderer used to
    // hardcode "Gemini Flash 3.1" here, so a fallback redirect was invisible.
    this.intelligenceManager.on('suggested_answer_source', (label: string, turnId?: number) => {
      // The only place the label the renderer receives is visible to a log reader — the h40c
      // smoke check and a flight both read it off natively_debug.log.
      console.log(`[Main] answer source: ${label}`)
      this.routerWiring.onSource(label, turnId)
    })

    this.intelligenceManager.on('suggested_answer_end', (turnId: number | null, kind: 'completed' | 'aborted' | 'failed', generationId?: number | null) => {
      // Version 2: before the arbiter, which may put a held failure text on screen (also when it has not decided yet).
      if (turnId != null && kind !== 'completed') this.turn.answerNeverShown(turnId)   // failed or cut: its text is not an answer on screen
      this.routerWiring.onEnd(turnId, kind)
      // Version 2: a failure reaches the spotter before the queue starts the next turn below.
      if (this.spotter && turnId != null && isAnswerFailure(kind, generationId) && this.routerArbiter.pipelineDecided(turnId)) this.spotter?.answerFailed(turnId, Date.now());
      if (turnId != null) this.answerQueue?.ended(turnId, kind)   // R22: the next queued turn starts when the last generation of this one ends
      // S2: a FAILED answer (error, empty, all legs failed, no stream) must not leave its question marked answered.
      const unmarkId = this.answerOutcome.ended(turnId, kind, generationId, turnId != null && !this.routerArbiter.pipelineDecided(turnId));   // keep the mark while Live may still be shown
      if (unmarkId !== undefined) {
        this.chipDeduper.unmarkAnswered(unmarkId);
        if (turnId != null) this.turn.answerFailed(turnId, Date.now());
        console.log(`[Main] answer failed turn=${turnId} kind=${kind}: question un-marked answered (a re-ask is answered)`);
      }
    })

    this.intelligenceManager.on('refined_answer_token', (token: string, intent: string) => {
      const win = mainWindow()
      if (win) {
        win.webContents.send('intelligence-refined-answer-token', { token, intent })
      }
    })

    this.intelligenceManager.on('refined_answer', (answer: string, intent: string) => {
      const win = mainWindow()
      if (win) {
        win.webContents.send('intelligence-refined-answer', { answer, intent })
      }

    })

    this.intelligenceManager.on('recap', (summary: string) => {
      const win = mainWindow()
      if (win) {
        win.webContents.send('intelligence-recap', { summary })
      }
    })

    this.intelligenceManager.on('recap_token', (token: string) => {
      const win = mainWindow()
      if (win) {
        win.webContents.send('intelligence-recap-token', { token })
      }
    })

    this.intelligenceManager.on('clarify', (clarification: string) => {
      const win = mainWindow()
      if (win) {
        win.webContents.send('intelligence-clarify', { clarification })
      }
    })

    this.intelligenceManager.on('clarify_token', (token: string) => {
      const win = mainWindow()
      if (win) {
        win.webContents.send('intelligence-clarify-token', { token })
      }
    })

    this.intelligenceManager.on('follow_up_questions_update', (questions: string) => {
      const win = mainWindow()
      if (win) {
        win.webContents.send('intelligence-follow-up-questions-update', { questions })
      }
    })

    this.intelligenceManager.on('follow_up_questions_token', (token: string) => {
      const win = mainWindow()
      if (win) {
        win.webContents.send('intelligence-follow-up-questions-token', { token })
      }
    })

    this.intelligenceManager.on('manual_answer_started', () => {
      const win = mainWindow()
      if (win) {
        win.webContents.send('intelligence-manual-started')
      }
    })

    this.intelligenceManager.on('manual_answer_result', (answer: string, question: string) => {
      const win = mainWindow()
      if (win) {
        win.webContents.send('intelligence-manual-result', { answer, question })
      }

    })

    this.intelligenceManager.on('mode_changed', (mode: string) => {
      const win = mainWindow()
      if (win) {
        win.webContents.send('intelligence-mode-changed', { mode })
      }
    })

    this.intelligenceManager.on('error', (error: Error, mode: string) => {
      console.error(`[IntelligenceManager] Error in ${mode}:`, error)
      const win = mainWindow()
      if (win) {
        win.webContents.send('intelligence-error', { error: error.message, mode })
      }
    })

    this.intelligenceManager.on('question-detected', (chip: any) => {
      const question = String(chip?.question ?? '');
      this.dispatchDetection({
        question,
        intent: chip?.intent ?? 'verbal',
        source: 'whisper',
        anchor: question,
        verdict: 'match',
        chip,
      });
    })

    this.intelligenceManager.on('question-detected-update', (chip: any) => {
      const question = String(chip?.question ?? '');
      // R29 (final review I1): in Auto the detector's own re-fire (a growing chip, or the
      // dedup branch's onChipUpdate) is a real detection with a real intent — route it into
      // the turn's mark block the same way question-detected does. Auto's mark block returns
      // before the fragmentHold branch below ever runs, so a fragmentHold can never be
      // pending there — an update that only reached dispatch through that branch was
      // silently dropped in Auto until now.
      if (this.liveMode === 'auto' && question) {
        this.dispatchDetection({ question, intent: chip?.intent ?? 'verbal', source: 'whisper', anchor: question, verdict: 'match', chip });
        return;
      }
      // A held fragment whose chip just grew (the detector joined more speech
      // onto it) is re-dispatched with the new text: whole → admitted now,
      // still fragmentary → held again with a fresh timer. Before this an
      // update never reached dispatch at all.
      //
      // Only when the text actually CHANGED: QuestionDetector emits an update
      // even when it did not, and cancel + re-dispatch restarts the 2.5 s
      // timer, so a chip re-emitted unchanged pushed its own deadline out
      // indefinitely. An unchanged update leaves the hold exactly as it is.
      const held = this.fragmentHold.peek();
      if (held?.chip?.id && chip?.id === held.chip.id && question !== held.question) {
        this.fragmentHold.cancel();
        this.dispatchDetection({ ...held, question, anchor: question, chip });
      }
      const win = mainWindow()
      if (win) {
        win.webContents.send('detected-question-update', chip)
      }
    })
  }





  public updateGoogleCredentials(keyPath: string): void {
    console.log(`[AppState] Updating Google Credentials to: ${keyPath}`);
    // Set global environment variable so new instances pick it up
    process.env.GOOGLE_APPLICATION_CREDENTIALS = keyPath;

    if (this.googleSTT) {
      this.googleSTT.setCredentials(keyPath);
    }

    if (this.googleSTT_User) {
      this.googleSTT_User.setCredentials(keyPath);
    }
  }

  public setRecognitionLanguage(key: string): void {
    console.log(`[AppState] Setting recognition language to: ${key}`);
    const { CredentialsManager } = require('./services/CredentialsManager');
    CredentialsManager.getInstance().setSttLanguage(key);

    // 'auto' is only meaningful for NativelyProSTT — other providers fall back to en-US.
    const sttProvider = CredentialsManager.getInstance().getSttProvider();
    const effectiveKey = (key === 'auto' && sttProvider !== 'natively') ? 'english-us' : key;

    this.googleSTT?.setRecognitionLanguage(effectiveKey);
    this.googleSTT_User?.setRecognitionLanguage(effectiveKey);
    this.processingHelper.getLLMHelper().setSttLanguage(effectiveKey);
  }

  public static getInstance(): AppState {
    if (!AppState.instance) {
      AppState.instance = new AppState()
    }
    return AppState.instance
  }

  // Getters and Setters
  public getMainWindow(): BrowserWindow | null {
    return this.windowHelper.getMainWindow()
  }

  public getWindowHelper(): WindowHelper {
    return this.windowHelper
  }

  public getIntelligenceManager(): IntelligenceManager {
    return this.intelligenceManager
  }

  public getThemeManager(): ThemeManager {
    return this.themeManager
  }

  public getRAGManager(): RAGManager | null {
    return this.ragManager;
  }

  public getKnowledgeOrchestrator(): any {
    return this.knowledgeOrchestrator;
  }

  public getView(): "queue" | "solutions" {
    return this.view
  }

  public setView(view: "queue" | "solutions"): void {
    this.view = view
    this.screenshotHelper.setView(view)
  }

  public isVisible(): boolean {
    return this.windowHelper.isVisible()
  }

  public getScreenshotHelper(): ScreenshotHelper {
    return this.screenshotHelper
  }

  public getProblemInfo(): any {
    return this.problemInfo
  }

  public setProblemInfo(problemInfo: any): void {
    this.problemInfo = problemInfo
  }

  public getScreenshotQueue(): string[] {
    return this.screenshotHelper.getScreenshotQueue()
  }

  public getExtraScreenshotQueue(): string[] {
    return this.screenshotHelper.getExtraScreenshotQueue()
  }

  // Window management methods
  public setupOllamaIpcHandlers(): void {
    ipcMain.handle('get-ollama-models', async () => {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 2000); // 2s timeout for detection

        const response = await fetch('http://localhost:11434/api/tags', {
          signal: controller.signal
        });
        clearTimeout(timeoutId);

        if (response.ok) {
          const data = await response.json();
          // data.models is an array of objects: { name: "llama3:latest", ... }
          return data.models.map((m: any) => m.name);
        }
        return [];
      } catch (error) {
        // console.warn("Ollama detection failed:", error);
        return [];
      }
    });
  }

  public createWindow(): void {
    this.windowHelper.createWindow()
  }

  public hideMainWindow(): void {
    this.windowHelper.hideMainWindow()
  }

  public showMainWindow(inactive?: boolean): void {
    if (this.windowHelper) {
      this.windowHelper.showMainWindow(inactive)
    }
  }

  public toggleMainWindow(): void {
    console.log(
      "Screenshots: ",
      this.screenshotHelper.getScreenshotQueue().length,
      "Extra screenshots: ",
      this.screenshotHelper.getExtraScreenshotQueue().length
    )
    
    const mode = this.windowHelper.getCurrentWindowMode();
    
    if (mode === 'launcher') {
      // In launcher mode, just physically hide/show the window
      this.windowHelper.toggleMainWindow();
    } else {
      // In overlay mode, send toggle-expand IPC to expand/collapse the UI
      const targetWindow = this.windowHelper.getOverlayWindow();
      if (targetWindow && !targetWindow.isDestroyed()) {
        targetWindow.webContents.send('toggle-expand');
      }
    }
  }

  public setWindowDimensions(width: number, height: number): void {
    this.windowHelper.setWindowDimensions(width, height)
  }

  public clearQueues(): void {
    this.screenshotHelper.clearQueues()

    // Clear problem info
    this.problemInfo = null

    // Reset view to initial state
    this.setView("queue")
  }

  private createScreenshotCaptureSession(
    captureKind: ScreenshotCaptureKind,
    restoreFocus: boolean
  ): ScreenshotCaptureSession {
    const settingsWindow = this.settingsWindowHelper.getSettingsWindow();
    const modelSelectorWindow = this.modelSelectorWindowHelper.getWindow();

    return {
      captureKind,
      wasMainWindowVisible: this.windowHelper.isVisible(),
      windowMode: this.windowHelper.getCurrentWindowMode(),
      wasSettingsVisible: !!settingsWindow && !settingsWindow.isDestroyed() && settingsWindow.isVisible(),
      wasModelSelectorVisible: !!modelSelectorWindow && !modelSelectorWindow.isDestroyed() && modelSelectorWindow.isVisible(),
      overlayBounds: this.windowHelper.getLastOverlayBounds(),
      overlayDisplayId: this.windowHelper.getLastOverlayDisplayId(),
      restoreWithoutFocus: process.platform === 'darwin' || !restoreFocus
    };
  }

  private getDisplayById(displayId: number | null): Electron.Display | undefined {
    if (displayId === null) return undefined;
    return screen.getAllDisplays().find(display => display.id === displayId);
  }

  private getTargetDisplayForFullScreenshot(session: ScreenshotCaptureSession): Electron.Display {
    if (session.windowMode === 'overlay' && session.overlayBounds) {
      return screen.getDisplayMatching(session.overlayBounds);
    }

    const lastOverlayDisplay = this.getDisplayById(session.overlayDisplayId);
    if (lastOverlayDisplay) {
      return lastOverlayDisplay;
    }

    return screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  }

  private hideWindowsForScreenshot(session: ScreenshotCaptureSession): void {
    if (session.wasModelSelectorVisible) {
      this.modelSelectorWindowHelper.hideWindow();
    }

    if (session.wasSettingsVisible) {
      this.settingsWindowHelper.closeWindow();
    }

    if (session.wasMainWindowVisible) {
      this.hideMainWindow();
    }
  }

  private restoreWindowsAfterScreenshot(session: ScreenshotCaptureSession): void {
    const activate = !session.restoreWithoutFocus;
    const shouldRestoreMainWindow = session.wasMainWindowVisible;

    if (shouldRestoreMainWindow) {
      if (session.windowMode === 'overlay') {
        this.windowHelper.switchToOverlay(!activate);
      } else {
        this.windowHelper.switchToLauncher(!activate);
      }
    }

    if (session.wasSettingsVisible) {
      const settingsWindow = this.settingsWindowHelper.getSettingsWindow();
      if (settingsWindow && !settingsWindow.isDestroyed()) {
        const { x, y } = settingsWindow.getBounds();
        this.settingsWindowHelper.showWindow(x, y, { activate });
      }
    }

    if (session.wasModelSelectorVisible) {
      const modelSelectorWindow = this.modelSelectorWindowHelper.getWindow();
      if (modelSelectorWindow && !modelSelectorWindow.isDestroyed()) {
        const { x, y } = modelSelectorWindow.getBounds();
        this.modelSelectorWindowHelper.showWindow(x, y, { activate });
      }
    }
  }

  private async withScreenshotCaptureSession<T>(
    captureKind: ScreenshotCaptureKind,
    restoreFocus: boolean,
    capture: (session: ScreenshotCaptureSession) => Promise<T>
  ): Promise<T> {
    if (!this.getMainWindow()) {
      throw new Error("No main window available");
    }

    if (this.screenshotCaptureInProgress) {
      throw new Error("Screenshot capture already in progress");
    }

    const session = this.createScreenshotCaptureSession(captureKind, restoreFocus);
    this.screenshotCaptureInProgress = true;

    try {
      this.hideWindowsForScreenshot(session);
      // setOpacity(0) makes the window invisible to the compositor immediately
      // (within the current frame). hide() removes it from the event dispatch
      // tree synchronously. One compositor frame flush (~16ms) is enough for
      // macOS to stop including the window in the next capture frame. We wait
      // 80ms to give the GPU render server one full v-sync cycle + overhead,
      // which consistently avoids the black-frame artifact without the
      // excessive 150ms latency the old value imposed.
      await new Promise(resolve => setTimeout(resolve, process.platform === 'darwin' ? 80 : 40));
      return await capture(session);
    } finally {
      try {
        this.restoreWindowsAfterScreenshot(session);
      } finally {
        this.screenshotCaptureInProgress = false;
      }
    }
  }

  // Screenshot management methods
  public async takeScreenshot(restoreFocus: boolean = true): Promise<string> {
    return this.withScreenshotCaptureSession('full', restoreFocus, (session) =>
      this.screenshotHelper.takeScreenshot(this.getTargetDisplayForFullScreenshot(session))
    )
  }

  public async takeSelectiveScreenshot(restoreFocus: boolean = true): Promise<string> {
    return this.withScreenshotCaptureSession('selective', restoreFocus, async () => {
      let captureArea: Electron.Rectangle | undefined;

      if (process.platform === 'win32' || process.platform === 'darwin') {
        captureArea = await this.cropperWindowHelper.showCropper();

        if (!captureArea) {
          throw new Error("Selection cancelled");
        }
      }

      return this.screenshotHelper.takeSelectiveScreenshot(captureArea)
    })
  }

  public async getImagePreview(filepath: string): Promise<string> {
    return this.screenshotHelper.getImagePreview(filepath)
  }

  public async deleteScreenshot(
    path: string
  ): Promise<{ success: boolean; error?: string }> {
    return this.screenshotHelper.deleteScreenshot(path)
  }

  // New methods to move the window
  public moveWindowLeft(): void {
    this.windowHelper.moveWindowLeft()
  }

  public moveWindowRight(): void {
    this.windowHelper.moveWindowRight()
  }
  public moveWindowDown(): void {
    this.windowHelper.moveWindowDown()
  }
  public moveWindowUp(): void {
    this.windowHelper.moveWindowUp()
  }

  public centerAndShowWindow(): void {
    // Relaunch restores window access without changing shell icon visibility.
    this.windowHelper.centerAndShowWindow()
  }

  public createTray(): void {
    this.showTray();
  }

  public showTray(): void {
    if (this.backgroundVisibility?.active) return;
    if (this.tray) return;

    // Try to find a template image first for macOS
    const resourcesPath = app.isPackaged ? process.resourcesPath : app.getAppPath();

    // Potential paths for tray icon
    const templatePath = path.join(resourcesPath, 'assets', 'iconTemplate.png');
    const defaultIconPath = app.isPackaged
      ? path.join(resourcesPath, 'src/components/icon.png')
      : path.join(app.getAppPath(), 'src/components/icon.png');

    let iconToUse = defaultIconPath;

    // Check if template exists (sync check is fine for startup/rare toggle)
    try {
      if (require('fs').existsSync(templatePath)) {
        iconToUse = templatePath;
        console.log('[Tray] Using template icon:', templatePath);
      } else {
        // Also check src/components for dev
        const devTemplatePath = path.join(app.getAppPath(), 'src/components/iconTemplate.png');
        if (require('fs').existsSync(devTemplatePath)) {
          iconToUse = devTemplatePath;
          console.log('[Tray] Using dev template icon:', devTemplatePath);
        } else {
          console.log('[Tray] Template icon not found, using default:', defaultIconPath);
        }
      }
    } catch (e) {
      console.error('[Tray] Error checking for icon:', e);
    }

    const trayIcon = nativeImage.createFromPath(iconToUse).resize({ width: 16, height: 16 });
    // IMPORTANT: specific template settings for macOS if needed, but 'Template' in name usually suffices
    trayIcon.setTemplateImage(iconToUse.endsWith('Template.png'));

    this.tray = new Tray(trayIcon)
    this.tray.setToolTip('Natively') // This tooltip might also need update if we change global shortcut, but global shortcut is removed.
    this.updateTrayMenu();

    // Double-click to show window
    this.tray.on('double-click', () => {
      this.centerAndShowWindow()
    })
  }

  public updateTrayMenu() {
    if (!this.tray) return;

    const keybindManager = KeybindManager.getInstance();
    const screenshotAccel = keybindManager.getKeybind('general:take-screenshot') || 'CommandOrControl+H';

    console.log('[Main] updateTrayMenu called. Screenshot Accelerator:', screenshotAccel);

    // Update tooltip for verification
    this.tray.setToolTip('Natively');

    // Helper to format accelerator for display (e.g. CommandOrControl+H -> Cmd+H)
    const formatAccel = (accel: string) => {
      return accel
        .replace('CommandOrControl', 'Cmd')
        .replace('Command', 'Cmd')
        .replace('Control', 'Ctrl')
        .replace('OrControl', '') // Cleanup just in case
        .replace(/\+/g, '+');
    };

    const displayScreenshot = formatAccel(screenshotAccel);
    // We can also get the toggle visibility shortcut if desired
    const toggleKb = keybindManager.getKeybind('general:toggle-visibility');
    const toggleAccel = toggleKb || 'CommandOrControl+B';
    const displayToggle = formatAccel(toggleAccel);

    const contextMenu = Menu.buildFromTemplate([
      {
        label: 'Show Natively',
        click: () => {
          this.centerAndShowWindow()
        }
      },
      {
        label: `Toggle Window (${displayToggle})`,
        click: () => {
          this.toggleMainWindow()
        }
      },
      {
        type: 'separator'
      },
      {
        label: `Take Screenshot (${displayScreenshot})`,
        accelerator: screenshotAccel,
        click: async () => {
          try {
            const screenshotPath = await this.takeScreenshot()
            const preview = await this.getImagePreview(screenshotPath)
            const mainWindow = this.getMainWindow()
            if (mainWindow) {
              mainWindow.webContents.send("screenshot-taken", {
                path: screenshotPath,
                preview
              })
            }
          } catch (error) {
            console.error("Error taking screenshot from tray:", error)
          }
        }
      },
      {
        type: 'separator'
      },
      {
        label: 'Quit',
        accelerator: 'Command+Q',
        click: () => {
          app.quit()
        }
      }
    ])

    this.tray.setContextMenu(contextMenu)
  }

  public hideTray(): void {
    if (this.tray) {
      this.tray.destroy();
      this.tray = null;
    }
  }

  public setHasDebugged(value: boolean): void {
    this.hasDebugged = value
  }

  public getHasDebugged(): boolean {
    return this.hasDebugged
  }

  public setUndetectable(state: boolean): void {
    // Guard: skip if state hasn't actually changed to prevent
    // duplicate dock hide/show cycles from renderer feedback loops
    if (this.isUndetectable === state) return;

    console.log(`[Stealth] setUndetectable(${state}) called`);

    if (this.backgroundVisibility) {
      if (state) this.backgroundVisibility.hide(); else this.backgroundVisibility.show();
    }
    this.isUndetectable = state
    this.windowHelper.setContentProtection(state)
    this.settingsWindowHelper.setContentProtection(state)
    this.modelSelectorWindowHelper.setContentProtection(state)
    this.cropperWindowHelper.setContentProtection(state)

    // Persist state via SettingsManager
    SettingsManager.getInstance().set('isUndetectable', state);

    // Cancel all pending disguise timers to prevent their app.setName() calls
    // from re-registering the dock icon after we hide it
    if (state) {
      for (const timer of this._disguiseTimers) {
        clearTimeout(timer);
      }
      this._disguiseTimers = [];
    }

    // Broadcast state change to all relevant windows
    this._broadcastToAllWindows('undetectable-changed', state);

    // --- STEALTH MODE LOGIC ---
    // The dock hide/show is debounced: rapid toggles update isUndetectable immediately
    // (so content protection, IPC broadcasts and the guard above are always current),
    // but the actual macOS dock/tray/focus operation only fires once the user stops
    // toggling. This eliminates the race where dock.show() + NSApp.activate() lingers
    // after a subsequent dock.hide() call.
    if (process.platform === 'darwin') {
      if (this._dockDebounceTimer) {
        clearTimeout(this._dockDebounceTimer);
        this._dockDebounceTimer = null;
      }

      this._dockDebounceTimer = setTimeout(() => {
        this._dockDebounceTimer = null;

        // Read the settled state — may differ from the `state` captured above
        // if the user toggled again before the timer fired.
        const settled = this.isUndetectable;

        const activeWindow = this.windowHelper.getMainWindow();
        const settingsWindow = this.settingsWindowHelper.getSettingsWindow();
        let targetFocusWindow = activeWindow;
        if (settingsWindow && !settingsWindow.isDestroyed() && settingsWindow.isVisible()) {
          targetFocusWindow = settingsWindow;
        }

        const modelSelectorWindow = this.modelSelectorWindowHelper.getWindow();
        const isModelSelectorVisible = modelSelectorWindow && !modelSelectorWindow.isDestroyed() && modelSelectorWindow.isVisible();

        if (targetFocusWindow && targetFocusWindow === settingsWindow) {
          this.settingsWindowHelper.setIgnoreBlur(true);
        }
        if (isModelSelectorVisible) {
          this.modelSelectorWindowHelper.setIgnoreBlur(true);
        }

        if (settled) {
          // Capture whether Natively is currently the frontmost app BEFORE
          // dock.hide() — that call triggers an implicit macOS app-deactivation
          // which shifts keyboard focus to the next frontmost app (Chrome, etc.).
          const nativelyWasFocused =
            targetFocusWindow != null &&
            !targetFocusWindow.isDestroyed() &&
            targetFocusWindow.isFocused();

          console.log('[Stealth] Calling app.dock.hide()');
          app.dock.hide();
          this.hideTray();

          // If Natively was the focused window when the user toggled stealth,
          // restore focus to our window after dock.hide() so macOS does not
          // hand control to Chrome / whatever is behind us.
          // We use win.focus() (not app.focus()) to avoid the heavy-handed
          // [NSApp activateIgnoringOtherApps:YES] side-effect.
          if (nativelyWasFocused && targetFocusWindow && !targetFocusWindow.isDestroyed()) {
            targetFocusWindow.focus();
          }
        } else {
          console.log('[Stealth] Calling app.dock.show()');
          app.dock.show();
          this.showTray();
          // Do NOT call focus() — let the user's current app retain focus
        }

        if (targetFocusWindow && targetFocusWindow === settingsWindow) {
          setTimeout(() => { this.settingsWindowHelper.setIgnoreBlur(false); }, 500);
        }
        if (isModelSelectorVisible) {
          setTimeout(() => { this.modelSelectorWindowHelper.setIgnoreBlur(false); }, 500);
        }
      }, 150);
    }
  }

  public getBackgroundMode(): boolean {
    return this.backgroundVisibility?.active ?? false;
  }

  public getUndetectable(): boolean {
    return this.isUndetectable
  }

  // --- Mouse Passthrough (Adapted from public PR #113 — verify premium interaction) ---
  private overlayMousePassthrough: boolean = false;

  public setOverlayMousePassthrough(state: boolean): void {
    if (this.overlayMousePassthrough === state) return;

    console.log(`[Overlay] setOverlayMousePassthrough(${state}) called`);

    this.overlayMousePassthrough = state;
    this.windowHelper.syncOverlayInteractionPolicy();

    // Immediately revalidate global shortcuts after the window interaction-policy
    // changes.  The OS can silently drop Carbon/IOKit hotkey registrations when
    // window focusability or visibility changes; revalidating surgically
    // re-registers any that were lost without clobbering the others.
    KeybindManager.getInstance().revalidateShortcuts();

    this._broadcastToAllWindows('overlay-mouse-passthrough-changed', state);
  }

  public toggleOverlayMousePassthrough(): boolean {
    const next = !this.overlayMousePassthrough;
    this.setOverlayMousePassthrough(next);
    return next;
  }

  public getOverlayMousePassthrough(): boolean {
    return this.overlayMousePassthrough;
  }

  public getVerboseLogging(): boolean {
    return this._verboseLogging;
  }

  public setVerboseLogging(enabled: boolean): void {
    this._verboseLogging = enabled;
    setVerboseLoggingFlag(enabled);
    SettingsManager.getInstance().set('verboseLogging', enabled);
    console.log(`[AppState] verboseLogging set to ${enabled}`);
    // Notify all renderer windows so they can start/stop forwarding their console output
    this.broadcast('verbose-logging-changed', enabled);
  }

  public setDisguise(mode: 'terminal' | 'settings' | 'activity' | 'none'): void {
    this.disguiseMode = mode;
    SettingsManager.getInstance().set('disguiseMode', mode);

    // Apply the disguise regardless of undetectable state
    // (disguise affects Activity Monitor name via process.title,
    //  dock icon only updates when NOT in stealth)
    this._applyDisguise(mode);
  }

  public applyInitialDisguise(): void {
    this._applyDisguise(this.disguiseMode);
  }

  private _applyDisguise(mode: 'terminal' | 'settings' | 'activity' | 'none'): void {
    let appName = "Natively";
    let iconPath = "";

    const isWin = process.platform === 'win32';
    const isMac = process.platform === 'darwin';

    switch (mode) {
      case 'terminal':
        appName = isWin ? "Command Prompt " : "Terminal ";
        if (isWin) {
          iconPath = app.isPackaged
            ? path.join(process.resourcesPath, "assets/fakeicon/win/terminal.png")
            : path.join(app.getAppPath(), "assets/fakeicon/win/terminal.png");
        } else {
          iconPath = app.isPackaged
            ? path.join(process.resourcesPath, "assets/fakeicon/mac/terminal.png")
            : path.join(app.getAppPath(), "assets/fakeicon/mac/terminal.png");
        }
        break;
      case 'settings':
        appName = isWin ? "Settings " : "System Settings ";
        if (isWin) {
          iconPath = app.isPackaged
            ? path.join(process.resourcesPath, "assets/fakeicon/win/settings.png")
            : path.join(app.getAppPath(), "assets/fakeicon/win/settings.png");
        } else {
          iconPath = app.isPackaged
            ? path.join(process.resourcesPath, "assets/fakeicon/mac/settings.png")
            : path.join(app.getAppPath(), "assets/fakeicon/mac/settings.png");
        }
        break;
      case 'activity':
        appName = isWin ? "Task Manager " : "Activity Monitor ";
        if (isWin) {
          iconPath = app.isPackaged
            ? path.join(process.resourcesPath, "assets/fakeicon/win/activity.png")
            : path.join(app.getAppPath(), "assets/fakeicon/win/activity.png");
        } else {
          iconPath = app.isPackaged
            ? path.join(process.resourcesPath, "assets/fakeicon/mac/activity.png")
            : path.join(app.getAppPath(), "assets/fakeicon/mac/activity.png");
        }
        break;
      case 'none':
        appName = "Natively";
        if (isMac) {
          iconPath = app.isPackaged
            ? path.join(process.resourcesPath, "natively.icns")
            : path.join(app.getAppPath(), "assets/natively.icns");
        } else if (isWin) {
          iconPath = app.isPackaged
            ? path.join(process.resourcesPath, "assets/icons/win/icon.ico")
            : path.join(app.getAppPath(), "assets/icons/win/icon.ico");
        } else {
          iconPath = app.isPackaged
            ? path.join(process.resourcesPath, "icon.png")
            : path.join(app.getAppPath(), "assets/icon.png");
        }
        break;
    }

    console.log(`[AppState] Applying disguise: ${mode} (${appName}) on ${process.platform}`);

    // 1. Update process title (affects Activity Monitor / Task Manager)
    process.title = appName;

    // 2. Update app name (affects macOS Menu / Dock)
    // Skip when undetectable — app.setName() causes macOS to re-register
    // the app and re-show the dock icon even after dock.hide()
    if (!this.isUndetectable) {
      app.setName(appName);
    }

    if (isMac) {
      process.env.CFBundleName = appName.trim();
    }

    // 3. Update App User Model ID (Windows Taskbar grouping)
    if (isWin) {
      // Use unique AUMID per disguise to avoid grouping with the real app
      app.setAppUserModelId(`com.natively.assistant.${mode}`);
    }

    // 4. Update Icons
    if (fs.existsSync(iconPath)) {
      const image = nativeImage.createFromPath(iconPath);

      if (isMac) {
        // Skip dock icon update when dock is hidden to avoid potential flicker
        if (!this.isUndetectable) {
          app.dock.setIcon(image);
        }
      } else {
        // Windows/Linux: Update all window icons
        this.windowHelper.getLauncherWindow()?.setIcon(image);
        this.windowHelper.getOverlayWindow()?.setIcon(image);
        this.settingsWindowHelper.getSettingsWindow()?.setIcon(image);
      }
    } else {
      console.warn(`[AppState] Disguise icon not found: ${iconPath}`);
    }

    // 5. Update Window Titles
    const launcher = this.windowHelper.getLauncherWindow();
    if (launcher && !launcher.isDestroyed()) {
      launcher.setTitle(appName.trim());
      launcher.webContents.send('disguise-changed', mode);
    }

    const overlay = this.windowHelper.getOverlayWindow();
    if (overlay && !overlay.isDestroyed()) {
      overlay.setTitle(appName.trim());
      overlay.webContents.send('disguise-changed', mode);
    }

    const settingsWin = this.settingsWindowHelper.getSettingsWindow();
    if (settingsWin && !settingsWin.isDestroyed()) {
      settingsWin.setTitle(appName.trim());
      settingsWin.webContents.send('disguise-changed', mode);
    }

    // Cancel any stale forceUpdate timeouts from previous disguise changes
    for (const timer of this._disguiseTimers) {
      clearTimeout(timer);
    }
    this._disguiseTimers = [];

    // Periodically re-assert process.title only — it can drift on some systems.
    // NOTE: We intentionally do NOT call app.setName() here — it was already called
    // synchronously above, and repeated calls on macOS cause the system to briefly
    // show a second dock tile while re-registering the app identity.
    const scheduleUpdate = (ms: number) => {
      const ts = setTimeout(() => {
        process.title = appName;
        this._disguiseTimers = this._disguiseTimers.filter(t => t !== ts);
      }, ms);
      this._disguiseTimers.push(ts);
    };

    scheduleUpdate(200);
    scheduleUpdate(1000);
    scheduleUpdate(5000);
  }

  // Helper: broadcast an IPC event to all windows
  private _broadcastToAllWindows(channel: string, ...args: any[]): void {
    const windows = [
      this.windowHelper.getMainWindow(),
      this.windowHelper.getLauncherWindow(),
      this.windowHelper.getOverlayWindow(),
      this.settingsWindowHelper.getSettingsWindow(),
      this.modelSelectorWindowHelper.getWindow(),
    ];
    const sent = new Set<number>();
    for (const win of windows) {
      if (win && !win.isDestroyed() && !sent.has(win.id)) {
        sent.add(win.id);
        win.webContents.send(channel, ...args);
      }
    }
  }

  public getDisguise(): string {
    return this.disguiseMode;
  }
}

// Application initialization

async function initializeApp() {
  // 1. Enforce single instance — prevent duplicate dock icons from leftover processes.
  // In development mode with hot-reload this is still safe because electron is restarted
  // by the build step, not re-launched by concurrently while the old process is alive.
  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) {
    console.log('[Main] Another instance is already running. Exiting this instance.');
    // Use app.exit(0) — app.quit() before whenReady can be deferred or no-op'd
    // (it tries to close all windows first, but none exist yet), leaving the
    // duplicate process alive long enough to register a second tray icon on
    // macOS Tahoe + Spotlight launches. exit() terminates immediately and
    // cannot be intercepted by before-quit handlers.
    app.exit(0);
    return;
  }

  // When a duplicate launch is attempted (e.g. user invokes Spotlight again
  // while Natively is running), focus and recenter the existing window so the
  // launch is visibly handled instead of silently absorbed.
  app.on('second-instance', () => {
    try {
      const appState = AppState.getInstance();
      appState.centerAndShowWindow();
    } catch (err) {
      console.error('[Main] second-instance handler failed:', err);
    }
  });

  // NATIVELY_DEBUG_PORT (harness only): the page port, for the runner's screen record. A switch of Chromium, so set before ready.
  const debugPort = drillDebugPort(process.env.NATIVELY_DEBUG_PORT, { packaged: app.isPackaged, harness: process.env.NATIVELY_AUTOSTART_MEETING === '1' });
  if (debugPort) app.commandLine.appendSwitch('remote-debugging-port', debugPort);
  // 2. Wait for app to be ready
  await app.whenReady()

  // Reset the log file on every startup so each run starts clean.
  // The previous session's log is preserved as .log.1 for post-mortem use.
  let preserved: string[] = []
  try {
    const logFile = getLogFile();
    if (logFile) {
      const root = archiveRoot()
      if (root) preserved = preserveCrashLogs(root, logFile)   // before the rename below: a crashed meeting keeps its log
      if (fs.existsSync(logFile)) {
        const prev = logFile + '.1';
        if (fs.existsSync(prev)) fs.unlinkSync(prev);
        fs.renameSync(logFile, prev);
      }
      fs.writeFileSync(logFile, `=== Natively session started ${new Date().toISOString()} ===\n`);
    }
  } catch { /* non-fatal */ }
  for (const line of preserved) console.log(line)

  // Validate the verbal hedge's env once, here — after whenReady (so the log file above already
  // exists) and before credentials, IPC or any window. h40c re-review N1: this used to run right
  // before createWindow(), inside this same async function; a throw there skipped createWindow(),
  // the tray, global shortcuts and the quit-time handlers, leaving a windowless process that
  // still held the single-instance lock until killed — a silent hang, not the loud, clean refusal
  // rule 11 asks for. A bad value now exits the process outright; no modal dialog (one would
  // block an unattended flight's scheduled task).
  // The follow-up flag gets the same check (h40c review M4): unvalidated, a junk value threw
  // inside every hands-free answer, mid-interview, instead of refusing to start.
  try {
    console.log(describeVerbalHedgeAtStartup())
    for (const line of describeQwenFallbackAtStartup()) console.log(line)
    for (const line of describeAnswerGuardAtStartup()) console.log(line)
    for (const line of describeLocalLlamaAtStartup()) console.log(line)
    console.log(`[Main] ${describeFollowUpParentAtStartup()}`)
    console.log(`[Main] ${describeEarlierQuestionAtStartup()}`)
    console.log(describeTurnReviveAtStartup())
    console.log(describeTurnSealAtStartup())
    console.log(describeTurnRescueAtStartup())
    console.log(describeLateEchoParaphraseAtStartup())
    console.log(describeAnswerQueueAtStartup())
    console.log(describeAnswerCapAtStartup())
    console.log(describeAnswerStallAtStartup())
    console.log(describeAnswerStartStallAtStartup())
    console.log(describeEarSilenceAtStartup())
    console.log(describeArchiveAtStartup(process.env, app.isPackaged, archiveRoot()))
    console.log(describeCallTimingsAtStartup())
    const router = readRouterModel(process.env.NATIVELY_LIVE_ROUTER_MODEL);   // refuses a bad value here; unset logs nothing
    console.log(describePipeline(readPipelineChoice(router.model)))   // after the router and revive checks above, so a bad value there is named as itself
  } catch (e) {
    console.error(`[Main] ${(e as Error).message} — refusing to start`)
    app.exit(1)
    return
  }

  // q4-1210: a llama-server a crashed run left (pid file, or ours on the port) is killed now, not awaited; a hard exit kills the live one.
  // Both are no-ops with NATIVELY_LOCAL_LLAMA '0' (or the Qwen fallback off) and no pid file; with the default (unset) the cleanup runs netstat + a CIM lookup at every app start.
  void llamaStartupCleanup()
  process.on('exit', () => killLlamaSync())

  // 2a. PRE-EMPTIVE dock hide: must happen before ANY operation that causes macOS to
  // register a dock entry (app.setName, BrowserWindow creation, etc.).
  // We read isUndetectable directly from settings here — AppState singleton isn't
  // constructed yet, so we cannot call appState.getUndetectable().
  if (process.platform === 'darwin') {
    // SettingsManager is already statically imported — no require() needed.
    const isUndetectableOnStartup = SettingsManager.getInstance().get('isUndetectable') ?? false;
    if (isUndetectableOnStartup) {
      app.dock.hide();
    }
  }

  // 3. Initialize Managers
  // Initialize CredentialsManager and load keys explicitly
  // This fixes the issue where keys (especially in production) aren't loaded in time for RAG/LLM
  const { CredentialsManager } = require('./services/CredentialsManager');
  CredentialsManager.getInstance().init();

  // 4. Initialize State
  const appState = AppState.getInstance()

  // Explicitly load credentials into helpers
  appState.processingHelper.loadStoredCredentials();

  // Initialize the privacy fade manager BEFORE IPC handlers so the IPC layer can
  // subscribe to its state-change events at registration time.
  appState.initFadeManager();

  // Initialize IPC handlers before window creation
  initializeIpcHandlers(appState)

  try {
    const { SettingsManager } = require('./services/SettingsManager');
    // Read fade.enabled, falling back to the legacy stealthMode.enabled key so a
    // user who had it enabled before the rename keeps it on.
    const sm = SettingsManager.getInstance();
    const persisted = sm.get('fade.enabled') ?? sm.get('stealthMode.enabled');
    if (persisted === true) {
      appState.getFadeManager()?.enable();
    }
  } catch (e) {
    console.error('[fade] could not apply persisted state', e);
  }

  // Apply the full disguise payload (names, dock icon, AUMID) early
  appState.applyInitialDisguise();

  // Start the Ollama lifecycle manager (used for embeddings / RAG).
  OllamaManager.getInstance().init().catch(console.error);

  // NOTE: CredentialsManager.init() and loadStoredCredentials() are already called
  // above before this block — do NOT call them again here to avoid double key-load.

  // Anonymous install ping - one-time, non-blocking
  // See electron/services/InstallPingManager.ts for privacy details
  const { sendAnonymousInstallPing } = require('./services/InstallPingManager');
  sendAnonymousInstallPing();

  // Load stored Google Service Account path (for Speech-to-Text)
  // Fall back to GOOGLE_APPLICATION_CREDENTIALS env var (set in terminal but not Spotlight)
  const storedServiceAccountPath = CredentialsManager.getInstance().getGoogleServiceAccountPath()
    || process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (storedServiceAccountPath) {
    console.log("[Init] Loading stored Google Service Account path");
    appState.updateGoogleCredentials(storedServiceAccountPath);
    // Persist env-var path so Spotlight launches also work going forward
    if (!CredentialsManager.getInstance().getGoogleServiceAccountPath()) {
      CredentialsManager.getInstance().setGoogleServiceAccountPath(storedServiceAccountPath);
    }
  }

  console.log("App is ready")

  appState.createWindow()

  // Dev-only: the interview60 harness relaunches the app unattended and needs a
  // meeting running without a click. Same env-gate pattern as
  // NATIVELY_DETECTOR_CHAIN_TEST; production never sets either variable — also
  // gated on !app.isPackaged so a packaged build can't be made to autostart by
  // an environment variable regardless.
  // NATIVELY_LIVE_MODE seeds (and, via setLiveMode, persists) the Live mode so the
  // very first unattended launch comes up listening in Auto.
  if (!app.isPackaged && process.env.NATIVELY_AUTOSTART_MEETING === '1') {
    setTimeout(() => {
      const seeded = process.env.NATIVELY_LIVE_MODE;
      if (seeded) {
        console.log(`[Init] NATIVELY_LIVE_MODE=${seeded} — seeding Live mode before the meeting starts`);
        appState.setLiveMode(normalizeLiveMode(seeded));
      }
      console.log('[Init] NATIVELY_AUTOSTART_MEETING=1 — starting a meeting automatically');
      appState.startMeeting({ title: 'autostart', source: 'env' })
        .then(() => appState.getWindowHelper().setWindowMode('overlay', true))
        .catch((err: any) => console.error('[Init] autostart meeting failed:', err?.message ?? err));
    }, 1500);
  }

  // Apply initial stealth state based on isUndetectable setting.
  // NOTE: app.dock.hide() was already called pre-emptively before createWindow()
  // when isUndetectable=true. Here we only need to initialize the tray for non-stealth mode.
  if (!appState.getUndetectable()) {
    // Normal mode: show tray (dock is already showing — no need to call dock.show() again)
    appState.showTray();
  }
  // Stealth mode: dock is already hidden, tray stays hidden, no action needed here.
  // Register global shortcuts using KeybindManager
  KeybindManager.getInstance().registerGlobalShortcuts()

  // Pre-create settings window in background for faster first open
  appState.settingsWindowHelper.preloadWindow()

  // Restore Phone Mirror service if it was enabled in a previous session.
  // Failure here is non-fatal — the user can re-enable from Settings.
  if (SettingsManager.getInstance().get('phoneMirrorEnabled')) {
    PhoneMirrorService.getInstance()
      .start({ exposeOnLan: !!SettingsManager.getInstance().get('phoneMirrorExposeOnLan'), persist: false })
      .catch((err) => console.error('[Init] PhoneMirror auto-start failed:', err));
  }

  // One-time macOS screen recording permission prompt.
  //
  // We must fire this AFTER createWindow() so that:
  //   1. The Natively launcher window is visible and focused when the TCC dialog
  //      appears — macOS anchors the dialog to the frontmost app window on Ventura+.
  //      Without a visible window the dialog can appear behind other apps (Sequoia).
  //   2. In stealth/undetectable mode the dock icon is hidden, but the window is
  //      still visible — the dialog still has a surface to attach to.
  //
  // The 800ms delay lets the launcher's ready-to-show animation complete so the
  // window is fully composited before the system sheet appears above it.
  //
  // TCC caches the decision permanently after the first response — this block
  // runs exactly ONCE on the first launch of each unique packaged binary.
  // On every subsequent launch the status is 'granted' or 'denied', and we skip.
  if (process.platform === 'darwin') {
    setTimeout(async () => {
      try {
        const screenStatus = systemPreferences.getMediaAccessStatus('screen');
        console.log(`[Init] Screen recording permission status at startup: ${screenStatus}`);

        if (!app.isPackaged) {
          console.log('[Init] Ignoring screen recording permission check in development mode');
          return;
        }

        if (screenStatus === 'not-determined') {
          // First launch: trigger the one-time TCC dialog by making a minimal
          // desktopCapturer call. macOS will show the permission sheet anchored
          // to our window. The user's response is stored permanently in the TCC
          // database — we do NOT check status immediately after because the dialog
          // is still open; the status will be read correctly next time `startMeeting`
          // is called (which is the correct gate for system audio access).
          console.log('[Init] Screen recording not-determined — showing one-time TCC dialog...');
          try {
            await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1, height: 1 } });
          } catch (e) {
            // On some Electron builds getSources throws when permission is pending —
            // that's fine; the TCC dialog has still been triggered.
            console.log('[Init] getSources threw (expected during TCC pending state):', (e as Error).message);
          }
          // NOTE: Do NOT read afterStatus here — TCC response is async (dialog still open).
          // startMeeting() reads the status when the user actually tries to use audio.

        } else if (screenStatus === 'denied') {
          // Returning user who previously denied — show the banner immediately at startup
          // so they know system audio won't work before they even start a meeting.
          console.warn('[Init] Screen recording was previously denied — notifying UI banner.');
          const { BrowserWindow } = require('electron');
          BrowserWindow.getAllWindows().forEach((win: Electron.BrowserWindow) => {
            if (!win.isDestroyed()) {
              win.webContents.send(
                'system-audio-permission-denied',
                'Screen Recording is disabled. System audio capture will not work. Click "Open Settings" to enable it, then restart Natively.'
              );
            }
          });
        } else {
          // 'granted' or 'restricted' — nothing to do.
          console.log(`[Init] Screen recording permission already resolved: ${screenStatus}`);
        }
      } catch (e) {
        console.warn('[Init] Startup screen recording permission check failed:', e);
      }
    }, 800);
  }

  // Initialize CalendarManager
  try {
    const { CalendarManager } = require('./services/CalendarManager');
    const calMgr = CalendarManager.getInstance();
    calMgr.init();

    calMgr.on('start-meeting-requested', (event: any) => {
      console.log('[Main] Start meeting requested from calendar notification', event);
      appState.centerAndShowWindow();
      appState.startMeeting({
        title: event.title,
        calendarEventId: event.id,
        source: 'calendar'
      });
    });

    calMgr.on('open-requested', () => {
      appState.centerAndShowWindow();
    });

    console.log('[Main] CalendarManager initialized');
  } catch (e) {
    console.error('[Main] Failed to initialize CalendarManager:', e);
  }

  // Recover unprocessed meetings (persistence check)
  const recovery = appState.getIntelligenceManager().recoverUnprocessedMeetings().catch(err => {
    console.error('[Main] Failed to recover unprocessed meetings:', err);
  });
  // The interview archive sweep waits for recovery (it needs the recovered rows), but at most 120 s: a hung recovery must
  // not keep a crashed meeting's log from being archived before the next start rotates it away.
  waitAtMost(recovery, 120_000, () => console.warn('[Archive] WARNING recovery has not finished after 120 s: sweeping anyway'))
    .then(() => appState.sweepInterviewArchive());

  // Note: We do NOT force dock show here anymore, respecting stealth mode.

  app.on("activate", () => {
    console.log("App activated")
    if (process.platform === 'darwin') {
      // Do NOT call dock.show() while a meeting is running — the dock icon
      // appearing mid-meeting is a critical stealth failure.
      if (!appState.getUndetectable() && !appState.getIsMeetingActive()) {
        app.dock.show();
      }
    }
    
    // If no window exists, create it
    if (appState.getMainWindow() === null) {
      appState.createWindow()
    } else {
      // If the window exists but is hidden, clicking the dock icon should restore it
      if (!appState.isVisible()) {
        appState.toggleMainWindow();
      }
    }
  })

  // Quit when all windows are closed, except on macOS
  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
      app.quit()
    }
  })

  // Scrub API keys from memory on quit to minimize exposure window
  app.on("before-quit", (event) => {
    // First: a quit with a meeting open never reaches endMeeting, and the process exits before a fire-and-forget Qwen release lands.
    // Holds the quit up to 3 s for the release, then quits again; this handler then runs once more and carries on (flag-gated inside).
    if (qwenQuitRelease(event, () => app.quit())) return;
    console.log("App is quitting, cleaning up resources...");
    appState.setQuitting(true);
    clearDrillOut();   // a quit with a meeting open never reaches endMeeting: its totals are written here

    // A meeting still open at quit is written now (synchronous); recoverUnprocessedMeetings finishes it next start.
    try {
      appState.getIntelligenceManager().saveActiveMeetingOnQuit();
    } catch (e) {
      console.error('[Main] Failed to save active meeting on quit:', e);
    }

    // Dispose CropperWindowHelper to clean up IPC listeners and prevent memory leaks
    // This is critical to prevent resource leaks and ensure proper cleanup
    if (appState?.cropperWindowHelper) {
      appState.cropperWindowHelper.dispose();
    }

    // Kill Ollama if we started it
    OllamaManager.getInstance().stop();

    // Tear down the Phone Mirror service so the OS port is freed cleanly.
    PhoneMirrorService.getInstance().dispose().catch((err) =>
      console.error('[Main] PhoneMirror dispose failed:', err)
    );

    try {
      const { CredentialsManager } = require('./services/CredentialsManager');
      CredentialsManager.getInstance().scrubMemory();
      appState.processingHelper.getLLMHelper().scrubKeys();
      console.log('[Main] Credentials scrubbed from memory on quit');
    } catch (e) {
      console.error('[Main] Failed to scrub credentials on quit:', e);
    }
  })



  // app.dock?.hide() // REMOVED: User wants Dock icon visible
  app.commandLine.appendSwitch("disable-background-timer-throttling")
}

// Start the application
initializeApp().catch(console.error)
