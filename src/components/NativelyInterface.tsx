import { BackgroundModeNotice } from './BackgroundModeNotice';
import React, { useState, useEffect, useRef, useLayoutEffect, useMemo, useCallback } from 'react';
import {
    Sparkles,
    Pencil,
    MessageSquare,
    RefreshCw,
    Settings,
    ArrowUp,
    ArrowRight,
    HelpCircle,
    ChevronUp,
    ChevronDown,
    Lightbulb,
    CornerDownLeft,
    Mic,
    MicOff,
    Image,
    Camera,
    X,
    LogOut,
    Zap,
    Edit3,
    SlidersHorizontal,
    LayoutGrid,
    Ghost,
    Link,
    Code,
    Copy,
    Check,
    PointerOff,
    ArrowDownToLine
} from 'lucide-react';
import { motion, AnimatePresence, useMotionValue, useTransform, animate } from 'framer-motion';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { oneLight, vscDarkPlus } from 'react-syntax-highlighter/dist/esm/styles/prism';
// import { ModelSelector } from './ui/ModelSelector'; // REMOVED
import TopPill from './ui/TopPill';
import RollingTranscript from './ui/RollingTranscript';
import { NegotiationCoachingCard } from '../premium';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';
import { analytics, detectProviderType } from '../lib/analytics/analytics.service';
import { useShortcuts } from '../hooks/useShortcuts';
import { useResolvedTheme } from '../hooks/useResolvedTheme';
import { getOverlayAppearance, OVERLAY_OPACITY_DEFAULT } from '../lib/overlayAppearance';
import { applyAnswerToken, applyFinalAnswer, applyLiveQuestion, usesKeyedPathFor, usesKeyedSourceFor, isLiveSourceLabel, type AnswerMessage, type BubbleMeta } from '../lib/answerMessages';
import { bubbleKey, createBubbleMetrics } from '../lib/bubbleMetrics';
import { useStreamMetrics, type StreamMetrics } from '../hooks/useStreamMetrics';
import { MessageMetricsBar } from './MessageMetricsBar';
import { CueBlock } from './CueBlock';
import { DetectedQuestionsPanel } from './DetectedQuestionsPanel';
import { CURATED_GEMINI_MODELS, curatedModelLabel } from '../utils/curatedModels';

interface Message {
    id: string;
    role: 'user' | 'system' | 'interviewer';
    text: string;
    isStreaming?: boolean;
    cues?: string[];
    /** Router-default (spec §4.5): the interviewer turn, who produced the bubble, and its header/source. */
    turnId?: number;
    origin?: 'live' | 'pipeline';
    append?: boolean;
    label?: string;
    sourceLabel?: string;
    metrics?: StreamMetrics;
    hasScreenshot?: boolean;
    screenshotPreview?: string;
    joined?: true;
    isCode?: boolean;
    intent?: string;
    isNegotiationCoaching?: boolean;
    negotiationCoachingData?: {
        tacticalNote: string;
        exactScript: string;
        showSilenceTimer: boolean;
        phase: string;
        theirOffer: number | null;
        yourTarget: number | null;
        currency: string;
    };
}

interface NativelyInterfaceProps {
    onEndMeeting?: () => void;
    overlayOpacity?: number;
}

const NativelyInterface: React.FC<NativelyInterfaceProps> = ({ onEndMeeting, overlayOpacity = OVERLAY_OPACITY_DEFAULT }) => {
    const isLightTheme = useResolvedTheme() === 'light';
    const [isExpanded, setIsExpanded] = useState(true);
    const [inputValue, setInputValue] = useState('');
    const { shortcuts, isShortcutPressed } = useShortcuts();
    const [messages, setMessages] = useState<Message[]>([]);
    const [isConnected, setIsConnected] = useState(false);
    const [sttUserStatus, setSttUserStatus] = useState<'connected' | 'reconnecting' | 'failed'>('connected');
    const [sttUserError, setSttUserError] = useState<string>('');
    const [sttUserProvider, setSttUserProvider] = useState<string>('');
    const [sttInterviewerStatus, setSttInterviewerStatus] = useState<'connected' | 'reconnecting' | 'failed'>('connected');
    const [sttInterviewerError, setSttInterviewerError] = useState<string>('');
    const [sttInterviewerProvider, setSttInterviewerProvider] = useState<string>('');
    const [sttInterviewerNote, setSttInterviewerNote] = useState<string>('');
    const [sttInterviewerStandIn, setSttInterviewerStandIn] = useState(false);
    const [isProcessing, setIsProcessing] = useState(false);
    // Question currently being answered by the deep model (Gemma). Kept so the
    // "Answer now with Flash Lite" escape hatch can re-run the SAME question on
    // the fast path when the 30s budget is more patience than the moment allows.
    const [inFlightQuestion, setInFlightQuestion] = useState<{
        question: string;
        intent?: 'verbal' | 'coding' | 'behavioral';
        contextSnapshot?: string;
    } | null>(null);
    const [answeringFast, setAnsweringFast] = useState(false);
    const [isSettingsOpen, setIsSettingsOpen] = useState(false);
    const [conversationContext, setConversationContext] = useState<string>('');
    const [isManualRecording, setIsManualRecording] = useState(false);
    const isRecordingRef = useRef(false);  // Ref to track recording state (avoids stale closure)
    const [manualTranscript, setManualTranscript] = useState('');
    const manualTranscriptRef = useRef<string>('');
    const [showTranscript, setShowTranscript] = useState(() => {
        const stored = localStorage.getItem('natively_interviewer_transcript');
        return stored !== 'false';
    });
    const [autoScroll, setAutoScroll] = useState(() => {
        const stored = localStorage.getItem('natively_auto_scroll');
        return stored === 'true';
    });

    // Analytics State
    const requestStartTimeRef = useRef<number | null>(null);

    // Streaming metrics
    const sm = useStreamMetrics();
    const streamingMsgIdRef = useRef<string | null>(null);
    const smAccumRef = useRef<string>('');

    // Router-default (spec §4.5), the keyed path's bookkeeping. Kept in refs, updated synchronously when an
    // event arrives, because the choice between `sm` and `bubbleMetrics` is made before React applies the
    // event to `messages`.
    const bubbleMetricsRef = useRef<ReturnType<typeof createBubbleMetrics> | null>(null);
    if (!bubbleMetricsRef.current) bubbleMetricsRef.current = createBubbleMetrics(() => performance.now());
    /** Turns that hold a Live bubble: a mirror of `usesKeyedPath`'s third condition. */
    const liveTurnsRef = useRef<Set<number>>(new Set());
    /** The latest source label per turn; a bubble takes it at creation. */
    const pendingSourceByTurnRef = useRef<Map<number, string>>(new Map());
    /** The source label each keyed bubble took at creation, until its final reads it for the metrics. */
    const bubbleSourceRef = useRef<Map<string, string | undefined>>(new Map());
    /**
     * The source label a keyed bubble takes at creation (once per key). A supersede (replace, non-Live origin)
     * starts a new stream: the Live label no longer applies, so it is dropped, and the pending label is consumed
     * (fix1 I2). Without a source event the bubble has no label (the bar shows today's neutral "…").
     */
    const sourceForBubble = (key: string, turnId: number, supersede: boolean): string | undefined => {
        if (!bubbleSourceRef.current.has(key)) {
            let label = pendingSourceByTurnRef.current.get(turnId);
            // A pending label is consumed by the bubble that takes it (fix2 N2), so a later stream sees only a
            // source sent after this bubble opened; "no source" then means the neutral placeholder.
            if (supersede && isLiveSourceLabel(label)) label = undefined;
            pendingSourceByTurnRef.current.delete(turnId);
            bubbleSourceRef.current.set(key, label);
        }
        return bubbleSourceRef.current.get(key);
    };

    // Sync transcript setting
    useEffect(() => {
        const handleStorage = () => {
            const stored = localStorage.getItem('natively_interviewer_transcript');
            setShowTranscript(stored !== 'false');
        };
        window.addEventListener('storage', handleStorage);
        return () => window.removeEventListener('storage', handleStorage);
    }, []);

    // Sync auto-scroll setting
    useEffect(() => {
        const handleStorage = () => {
            const stored = localStorage.getItem('natively_auto_scroll');
            setAutoScroll(stored === 'true');
        };
        window.addEventListener('storage', handleStorage);
        return () => window.removeEventListener('storage', handleStorage);
    }, []);

    // Mirror live streaming metrics onto the in-flight system message
    useEffect(() => {
        const id = streamingMsgIdRef.current;
        if (!id) return;
        setMessages(prev => prev.map(msg =>
            msg.id === id ? { ...msg, metrics: sm.metrics } : msg
        ));
    }, [sm.metrics]);

    // A cleared chat holds no Live bubbles (turn ids may restart in the next meeting).
    useEffect(() => {
        if (messages.length === 0) liveTurnsRef.current.clear();
    }, [messages]);

    const [rollingTranscript, setRollingTranscript] = useState('');  // For interviewer rolling text bar
    const [isInterviewerSpeaking, setIsInterviewerSpeaking] = useState(false);  // Track if actively speaking
    const [voiceInput, setVoiceInput] = useState('');  // Accumulated user voice input
    const voiceInputRef = useRef<string>('');  // Ref for capturing in async handlers
    const textInputRef = useRef<HTMLInputElement>(null); // Ref for input focus
    const isStealthRef = useRef<boolean>(false); // Tracks if the next expansion should be stealthy
    const messagesEndRef = useRef<HTMLDivElement>(null);
    const contentRef = useRef<HTMLDivElement>(null);
    const scrollContainerRef = useRef<HTMLDivElement>(null);
    const rafDimUpdateRef = useRef<number | null>(null);
    const codeExpandedRef = useRef(false);
    const animationControlsRef = useRef<ReturnType<typeof animate> | null>(null);
    // Stability gate for code-visibility transitions. Scroll fires at ~60Hz;
    // without this, fast scrolls cancel and restart the 0.7s tween repeatedly,
    // producing stutter (and sometimes a snap when start≈target). The pending
    // visibility must hold its new state for STABILITY_MS before we commit to
    // a transition.
    const stableVisibilityTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const pendingVisibilityRef = useRef<boolean | null>(null);
    // Sticky-bottom across expand/contract. Captured at the start of each
    // transition: if the chat was scrolled to (or within 8 px of) the bottom,
    // the rAF loop pins scrollTop to bottom on every spring frame so the
    // bottom of the conversation stays visually pinned as scrollMaxH grows.
    // iMessage does the same when its window resizes.
    const wasAtBottomRef = useRef<boolean>(true);

    // Auto-scroll. `followingRef` = toggle on AND the user has not scrolled up. Only an upward move that
    // leaves the bottom is the user's: text growth moves nothing and our own scrolls only go down.
    const followingRef = useRef(autoScroll);
    const lastScrollRef = useRef<{ el: Element | null; top: number }>({ el: null, top: 0 });
    const seenAnswerIdsRef = useRef<Set<string>>(new Set());
    const [answerBelow, setAnswerBelow] = useState(false);
    const BOTTOM_TOLERANCE_PX = 40;
    const bottomGap = (el: Element) => el.scrollHeight - el.scrollTop - el.clientHeight;

    const readUserScroll = () => {
        const el = scrollContainerRef.current;
        if (!el) return;
        // A remounted container starts at 0: not a scroll up.
        const last = lastScrollRef.current.el === el ? lastScrollRef.current.top : el.scrollTop;
        const movedUp = el.scrollTop < last;
        const movedDown = el.scrollTop > last;
        lastScrollRef.current = { el, top: el.scrollTop };
        const gap = bottomGap(el);
        // gap <= 1 is at the bottom, also when the browser clamped there after content shrank. Standing still
        // near the bottom resumes nothing: a gentle scroll up stays within the tolerance.
        if (movedUp && gap > 1) {
            followingRef.current = false;
        } else if (gap <= 1 || (movedDown && gap <= BOTTOM_TOLERANCE_PX)) {
            followingRef.current = autoScroll;
        }
    };

    const handleChatScroll = () => {
        readUserScroll();
        const el = scrollContainerRef.current;
        if (el && bottomGap(el) <= BOTTOM_TOLERANCE_PX) setAnswerBelow(false);
    };

    const jumpToNewest = () => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'auto' });
        const el = scrollContainerRef.current;
        if (el) lastScrollRef.current = { el, top: el.scrollTop };
    };

    // Turning the toggle on follows (the effect below then jumps); off stops.
    useEffect(() => {
        followingRef.current = autoScroll;
    }, [autoScroll]);

    // 'auto' (instant) instead of 'smooth' is intentional: streaming tokens fire
    // this effect tens of times per second; smooth would restart the animation
    // each time and never reach bottom, producing visible chase/jitter.
    useEffect(() => {
        if (messages.length === 0) {
            followingRef.current = autoScroll;
            lastScrollRef.current = { el: null, top: 0 };
            seenAnswerIdsRef.current.clear();
            setAnswerBelow(false);
            return;
        }
        // The user's scroll event may still be queued: read the position before moving it.
        readUserScroll();
        const fresh = messages.filter((m) => m.role === 'system' && !seenAnswerIdsRef.current.has(m.id));
        fresh.forEach((m) => seenAnswerIdsRef.current.add(m.id));
        if (followingRef.current) {
            jumpToNewest();
            setAnswerBelow(false);
            return;
        }
        const el = scrollContainerRef.current;
        if (!el) return;
        if (bottomGap(el) <= 1) {
            setAnswerBelow(false);
        } else {
            const row = el.children[messages.indexOf(fresh[0])];   // one row per message, in order; none when nothing is new
            // "Below" = less than the tolerance of its start is in view.
            if (row && row.getBoundingClientRect().top >= el.getBoundingClientRect().top + el.clientHeight - BOTTOM_TOLERANCE_PX) {
                setAnswerBelow(true);
            }
        }
    }, [messages, autoScroll]);
    // Captures data from onCaptureAndProcess before the React state flush so
    // handleWhatToSay() can access it even in React 18 concurrent mode (where
    // a plain setTimeout(0) may fire before setAttachedContext flushes).
    const pendingCaptureRef = useRef<{ path: string; preview: string } | null>(null);

    // Latent Context State (Screenshots attached but not sent)
    const [attachedContext, setAttachedContext] = useState<Array<{ path: string, preview: string }>>([]);

    // Settings State with Persistence
    const [isUndetectable, setIsUndetectable] = useState(false);
    const [hideChatHidesWidget, setHideChatHidesWidget] = useState(() => {
        const stored = localStorage.getItem('natively_hideChatHidesWidget');
        return stored ? stored === 'true' : true;
    });

    // Active mode name (shown as a badge near the Modes button)
    const [activeModeLabel, setActiveModeLabel] = useState<string | null>(null);

    useEffect(() => {
        // Load initial active mode name
        window.electronAPI?.modesGetActive?.()
            .then((mode: { name: string } | null) => setActiveModeLabel(mode?.name ?? null))
            .catch(() => { });
        // Live-update whenever mode is activated/deactivated
        const unsub = window.electronAPI?.onModeChanged?.((data: { id: string | null; name: string | null }) => {
            setActiveModeLabel(data.name);
        });
        return () => unsub?.();
    }, []);

    // Model Selection State
    const [currentModel, setCurrentModel] = useState<string>('gemini-3-flash-preview');
    const [ollamaWarmUpStatus, setOllamaWarmUpStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');

    // Dynamic Action Button Mode (Recap vs Brainstorm)
    const [actionButtonMode, setActionButtonMode] = useState<'recap' | 'brainstorm'>('recap');

    useEffect(() => {
        // Load persisted mode
        window.electronAPI?.getActionButtonMode?.()?.then((mode: 'recap' | 'brainstorm') => {
            if (mode) setActionButtonMode(mode);
        }).catch(() => { });

        // Listen for live changes from SettingsPopup / IPC
        const unsubscribe = window.electronAPI?.onActionButtonModeChanged?.((mode: 'recap' | 'brainstorm') => {
            setActionButtonMode(mode);
        });
        return () => { unsubscribe?.(); };
    }, []);

    const codeTheme = isLightTheme ? oneLight : vscDarkPlus;
    const codeLineNumberColor = isLightTheme ? 'rgba(15,23,42,0.35)' : 'rgba(255,255,255,0.2)';
    const appearance = useMemo(
        () => getOverlayAppearance(overlayOpacity, isLightTheme ? 'light' : 'dark'),
        [overlayOpacity, isLightTheme]
    );
    const overlayPanelClass = 'overlay-text-primary';
    const subtleSurfaceClass = 'overlay-subtle-surface';
    const codeBlockClass = 'overlay-code-block-surface';
    const codeHeaderClass = 'overlay-code-header-surface';
    const codeHeaderTextClass = 'overlay-text-muted';
    const quickActionClass = 'overlay-chip-surface overlay-text-interactive';
    const inputClass = `${isLightTheme ? 'focus:ring-black/10' : 'focus:ring-white/10'} overlay-input-surface overlay-input-text`;
    const controlSurfaceClass = 'overlay-control-surface overlay-text-interactive';

    // ── Code-expansion spring ────────────────────────────────────────────────
    // Architecture: stable canvas, renderer-only animation.
    //
    // The OS window is pinned to STABLE_OVERLAY_WIDTH for the entire chat-
    // expanded session — its width never changes when code becomes visible or
    // hidden. The shell width animates 600 ↔ 780 purely in renderer CSS via a
    // Framer spring. mx-auto centers the shell against a STABLE 780 parent, so
    // its margin animates symmetrically (90 → 0 on expand, 0 → 90 on contract).
    //
    // Why this anchors the TopPill to its screen position:
    //   • OS window X never moves during code expand/contract (no IPC).
    //   • OS window content area is always 780 wide.
    //   • TopPill and shell sit in a flex column centered horizontally inside
    //     that stable canvas → TopPill's screen X is invariant of the spring.
    //   • OS window Y is preserved by setBounds → TopPill's screen Y is fixed.
    //   • Shell height growth is driven by content; ResizeObserver feeds height
    //     (only) to the OS, which extends downward (Y preserved).
    //
    // The 90px transparent gutters on each side when shellWidth == 600 are
    // invisible (window background is transparent) and click-through.
    const SHELL_WIDTH_COLLAPSED = 600;
    const SHELL_WIDTH_EXPANDED = 780;
    const STABLE_OVERLAY_WIDTH = SHELL_WIDTH_EXPANDED;
    const shellWidth = useMotionValue(SHELL_WIDTH_COLLAPSED);
    // Scroll container is now sized via CSS flex (`flex-1 min-h-0`) so it
    // takes whatever vertical space remains after the surrounding chrome
    // (TopPill, RollingTranscript, DetectedQuestionsPanel, warnings, input
    // row). No JS-driven maxHeight — that was racing the main process's
    // 90% screen-height clamp.

    // isExpanded mirror for closures inside refs/observers that must not
    // re-bind on every toggle.
    const isExpandedRef = useRef(true);

    useEffect(() => {
        // Load the persisted default model (not the runtime model)
        // Each new meeting starts with the default from settings
        if (window.electronAPI?.getDefaultModel) {
            window.electronAPI.getDefaultModel()
                .then((result: any) => {
                    if (result && result.model) {
                        setCurrentModel(result.model);
                        // Also set the runtime model to the default
                        window.electronAPI.setModel(result.model).catch(() => { });
                    }
                })
                .catch((err: any) => console.error("Failed to fetch default model:", err));
        }
    }, []);

    const handleModelSelect = (modelId: string) => {
        setCurrentModel(modelId);
        // Session-only: update runtime but don't persist as default
        window.electronAPI.setModel(modelId)
            .catch((err: any) => console.error("Failed to set model:", err));
    };

    // Listen for default model changes from Settings
    useEffect(() => {
        if (!window.electronAPI?.onModelChanged) return;
        const unsubscribe = window.electronAPI.onModelChanged((modelId: string) => {
            setCurrentModel(prev => prev === modelId ? prev : modelId);
            if (!modelId.startsWith('ollama-')) setOllamaWarmUpStatus('idle');
        });
        const unsubscribeWarmUp = window.electronAPI?.onOllamaWarmUpStatus?.((data) => {
            setOllamaWarmUpStatus(data.status);
        });
        return () => { unsubscribe(); unsubscribeWarmUp?.(); };
    }, []);

    // Global State Sync
    useEffect(() => {
        // Fetch initial state
        if (window.electronAPI?.getUndetectable) {
            window.electronAPI.getUndetectable().then(setIsUndetectable);
        }

        if (window.electronAPI?.onUndetectableChanged) {
            const unsubscribe = window.electronAPI.onUndetectableChanged((state) => {
                setIsUndetectable(state);
            });
            return () => unsubscribe();
        }
    }, []);

    // Persist Settings
    useEffect(() => {
        localStorage.setItem('natively_undetectable', String(isUndetectable));
        localStorage.setItem('natively_hideChatHidesWidget', String(hideChatHidesWidget));
    }, [isUndetectable, hideChatHidesWidget]);

    // Mouse Passthrough State
    const [isMousePassthrough, setIsMousePassthrough] = useState(false);
    useEffect(() => {
        window.electronAPI?.getOverlayMousePassthrough?.().then(setIsMousePassthrough).catch(() => { });
        const unsub = window.electronAPI?.onOverlayMousePassthroughChanged?.((v) => setIsMousePassthrough(v));
        return () => unsub?.();
    }, []);

    // Screen Recording Permission Warning Banner
    const [systemAudioWarning, setSystemAudioWarning] = useState<string | null>(null);
    useEffect(() => {
        const unsub = window.electronAPI?.onSystemAudioPermissionDenied?.((message: string) => {
            setSystemAudioWarning(message);
            setIsExpanded(true); // Force overlay open so user sees the warning
        });
        return () => unsub?.();
    }, []);

    // PR #173: STT not configured warning — shown when provider is 'none' during a meeting
    const [sttNotConfigured, setSttNotConfigured] = useState(false);
    useEffect(() => {
        let mounted = true;
        // Check current STT config on mount
        window.electronAPI?.getSttProvider?.().then((provider: string) => {
            if (mounted) setSttNotConfigured(provider === 'none');
        }).catch(() => { });

        // Listen for live config changes (e.g. user saves a key in Settings while meeting is active)
        const unsub = window.electronAPI?.onSttConfigChanged?.((data: { configured: boolean; provider: string }) => {
            if (mounted) setSttNotConfigured(!data.configured);
        });
        return () => {
            mounted = false;
            unsub?.();
        };
    }, []);

    // Keep the closure-free isExpanded mirror in sync.
    useEffect(() => { isExpandedRef.current = isExpanded; }, [isExpanded]);

    // Single canonical size-reporter. While the chat overlay is expanded we
    // pin the OS window to STABLE_OVERLAY_WIDTH (=SHELL_WIDTH_EXPANDED) so the
    // shell can spring 600↔780 in renderer CSS without ever resizing the OS
    // window — no IPC race, no clip, no jump. Centered IPC is used so the
    // first chat-mode entry (when the OS window may grow from a smaller mode
    // into the stable canvas) keeps the TopPill's center fixed; subsequent
    // height-only updates have widthDelta=0 and don't shift X.
    const reportShellSize = useCallback(() => {
        if (!contentRef.current) return;
        const rect = contentRef.current.getBoundingClientRect();
        const width = isExpandedRef.current ? STABLE_OVERLAY_WIDTH : Math.ceil(rect.width);
        const height = Math.ceil(rect.height);
        const api = window.electronAPI as any;
        if (api?.updateContentDimensionsCentered) {
            api.updateContentDimensionsCentered({ width, height });
        } else {
            window.electronAPI?.updateContentDimensions({ width, height });
        }
    }, [STABLE_OVERLAY_WIDTH]);

    // ResizeObserver: rAF-debounced so the spring can update height without
    // flooding IPC. Width is constant in expanded mode, so per-frame updates
    // only carry height changes — no race with the renderer's CSS spring.
    useLayoutEffect(() => {
        if (!contentRef.current) return;

        const observer = new ResizeObserver(() => {
            if (rafDimUpdateRef.current) cancelAnimationFrame(rafDimUpdateRef.current);
            rafDimUpdateRef.current = requestAnimationFrame(() => {
                rafDimUpdateRef.current = null;
                reportShellSize();
            });
        });

        observer.observe(contentRef.current);
        return () => {
            observer.disconnect();
            if (rafDimUpdateRef.current) {
                cancelAnimationFrame(rafDimUpdateRef.current);
                rafDimUpdateRef.current = null;
            }
        };
    }, [reportShellSize]);

    // attachedContext (screenshots add/remove) and initial-sizing safety:
    // both just re-run the canonical reporter — no more "what width should I
    // use right now?" branching against animation flags.
    useEffect(() => {
        const id = requestAnimationFrame(reportShellSize);
        return () => cancelAnimationFrame(id);
    }, [attachedContext, reportShellSize]);

    useEffect(() => {
        const timer = setTimeout(reportShellSize, 600);
        return () => clearTimeout(timer);
    }, [reportShellSize]);

    // ── Code-expansion ──────────────────────────────────────────────────────
    // The shell's width animates 600↔780 with a renderer-only spring against a
    // STABLE 780-wide OS canvas. mx-auto on the wrapper distributes the width
    // delta as symmetric horizontal margin → expansion grows from the center,
    // TopPill stays anchored, no IPC during the animation. Height growth is
    // picked up by the ResizeObserver and forwarded to the OS as height-only
    // updates (width is unchanged so no X shift, no jump).
    const startTransition = useCallback((targetWidth: number) => {
        codeExpandedRef.current = targetWidth === SHELL_WIDTH_EXPANDED;
        if (animationControlsRef.current) animationControlsRef.current.stop();

        // iMessage-style sticky bottom. Capture the user's scroll intent now,
        // before scrollMaxH starts changing. If they were at (or near) the
        // bottom, we keep them pinned there throughout the spring so growing
        // viewport height doesn't reveal stale history below the visible chat.
        // If they were scrolled up to read history, we leave their position
        // alone — the extra viewport extends downward into empty space, which
        // is the correct behavior for a reader.
        const container = scrollContainerRef.current;
        if (container) {
            const distanceFromBottom = container.scrollHeight - (container.scrollTop + container.clientHeight);
            wasAtBottomRef.current = distanceFromBottom <= 8;
        }

        // Symmetric ease-in-out-cubic. Smooth ramp on both ends — no perceived
        // velocity break at the start or finish, which is what makes a width
        // animation read as "buttery" rather than "snappy". The cubic poly
        // is gentle enough that the 1px-per-frame motion at the edges is
        // visually subliminal at 60Hz, eliminating the "settle" jitter you
        // get with steeper ease-out curves on width-driven reflow.
        animationControlsRef.current = animate(shellWidth, targetWidth, {
            type: 'tween' as const,
            ease: [0.65, 0, 0.35, 1],
            duration: 0.7,
            onUpdate: () => {
                if (!wasAtBottomRef.current || !followingRef.current) return;
                const c = scrollContainerRef.current;
                if (!c) return;
                // scrollMaxH is derived from shellWidth, so on every tick the
                // viewport height has just changed. Re-pin to bottom in the
                // SAME frame — single layout read, single write, no flush.
                c.scrollTop = c.scrollHeight - c.clientHeight;
            },
            onComplete: () => { animationControlsRef.current = null; },
        });
    }, [shellWidth, SHELL_WIDTH_EXPANDED]);

    // Scan [data-code-msg] elements and check if any intersect the scroll container
    // viewport. Called on every scroll event and after every messages update.
    // Uses a stability gate: the visibility must hold its new state for
    // STABILITY_MS before a transition fires. This filters out the rapid
    // visible↔invisible flicker that occurs when a code block crosses the
    // viewport edge during a fast scroll, which would otherwise interrupt
    // the 0.7s tween mid-flight and cause stutter.
    const STABILITY_MS = 120;
    const checkCodeVisibility = useCallback(() => {
        const container = scrollContainerRef.current;

        // Scroll container unmounted (session reset / messages cleared) — force
        // contraction so the shell returns to its collapsed width.
        if (!container) {
            if (stableVisibilityTimerRef.current) {
                clearTimeout(stableVisibilityTimerRef.current);
                stableVisibilityTimerRef.current = null;
            }
            pendingVisibilityRef.current = null;
            if (codeExpandedRef.current) startTransition(SHELL_WIDTH_COLLAPSED);
            return;
        }

        const codeEls = container.querySelectorAll('[data-code-msg]');
        let visible = false;
        if (codeEls.length > 0) {
            const cRect = container.getBoundingClientRect();
            for (const el of codeEls) {
                const r = el.getBoundingClientRect();
                if (r.bottom > cRect.top && r.top < cRect.bottom) { visible = true; break; }
            }
        }

        // Already in the correct state — clear any pending change so a
        // mid-flight tween isn't interrupted by a stale timer firing.
        if (visible === codeExpandedRef.current) {
            pendingVisibilityRef.current = null;
            if (stableVisibilityTimerRef.current) {
                clearTimeout(stableVisibilityTimerRef.current);
                stableVisibilityTimerRef.current = null;
            }
            return;
        }

        // State change detected. If we're already waiting on the SAME pending
        // change, let the timer continue ticking — don't reset it on every
        // scroll frame, or fast scroll would never let the timer fire.
        if (pendingVisibilityRef.current === visible) return;

        pendingVisibilityRef.current = visible;
        if (stableVisibilityTimerRef.current) clearTimeout(stableVisibilityTimerRef.current);
        stableVisibilityTimerRef.current = setTimeout(() => {
            stableVisibilityTimerRef.current = null;
            const target = pendingVisibilityRef.current;
            pendingVisibilityRef.current = null;
            if (target !== null && target !== codeExpandedRef.current) {
                startTransition(target ? SHELL_WIDTH_EXPANDED : SHELL_WIDTH_COLLAPSED);
            }
        }, STABILITY_MS);
    }, [startTransition, SHELL_WIDTH_COLLAPSED, SHELL_WIDTH_EXPANDED]);

    // Re-check after every messages update (catches mid-stream code fences).
    useEffect(() => {
        const raf = requestAnimationFrame(() => checkCodeVisibility());
        return () => cancelAnimationFrame(raf);
    }, [messages, checkCodeVisibility]);

    // Re-attach scroll listener whenever messages change — the scroll container
    // is conditionally rendered so scrollContainerRef.current is null at mount.
    //
    // The visibility check does layout reads (querySelectorAll +
    // getBoundingClientRect on every code element). Running it synchronously
    // on every scroll event forces a layout flush mid-scroll-frame, which
    // shows up as text jitter during fast scrolls. rAF-coalescing it ensures
    // at most one check per frame and lets the read happen at the natural
    // post-scroll layout point in the frame lifecycle.
    useEffect(() => {
        const container = scrollContainerRef.current;
        if (!container) return;
        let rafId: number | null = null;
        const onScroll = () => {
            if (rafId !== null) return;
            rafId = requestAnimationFrame(() => {
                rafId = null;
                checkCodeVisibility();
            });
        };
        container.addEventListener('scroll', onScroll, { passive: true });
        return () => {
            container.removeEventListener('scroll', onScroll);
            if (rafId !== null) cancelAnimationFrame(rafId);
        };
    }, [messages, checkCodeVisibility]);

    // Cancel all in-flight async work on unmount.
    useEffect(() => {
        return () => {
            animationControlsRef.current?.stop();
            animationControlsRef.current = null;
            if (rafDimUpdateRef.current) {
                cancelAnimationFrame(rafDimUpdateRef.current);
                rafDimUpdateRef.current = null;
            }
            if (stableVisibilityTimerRef.current) {
                clearTimeout(stableVisibilityTimerRef.current);
                stableVisibilityTimerRef.current = null;
            }
            pendingVisibilityRef.current = null;
        };
    }, []);
    // ────────────────────────────────────────────────────────────────────────

    // Build conversation context from messages
    useEffect(() => {
        const context = messages
            .filter(m => m.role !== 'user' || !m.hasScreenshot)
            .map(m => `${m.role === 'interviewer' ? 'Interviewer' : m.role === 'user' ? 'User' : 'Assistant'}: ${m.text}`)
            .slice(-20)
            .join('\n');
        setConversationContext(context);
    }, [messages]);

    // Listen for settings window visibility changes
    useEffect(() => {
        if (!window.electronAPI?.onSettingsVisibilityChange) return;
        const unsubscribe = window.electronAPI.onSettingsVisibilityChange((isVisible) => {
            setIsSettingsOpen(isVisible);
        });
        return () => unsubscribe();
    }, []);

    // Sync Window Visibility with Expanded State
    useEffect(() => {
        if (isExpanded) {
            window.electronAPI.showWindow(isStealthRef.current);
            isStealthRef.current = false; // Reset back to default
        } else {
            // Slight delay to allow animation to clean up if needed, though immediate is safer for click-through
            // Using setTimeout to ensure the render cycle completes first
            // Increased to 400ms to allow "contract to bottom" exit animation to finish
            setTimeout(() => window.electronAPI.hideWindow(), 400);
        }
    }, [isExpanded]);

    // Keyboard shortcut to toggle expanded state (via Main Process)
    useEffect(() => {
        if (!window.electronAPI?.onToggleExpand) return;
        const unsubscribe = window.electronAPI.onToggleExpand(() => {
            setIsExpanded(prev => !prev);
        });
        return () => unsubscribe();
    }, []);

    // Ensure overlay is expanded when requested by main process (e.g. after switching to overlay mode).
    // IMPORTANT: set isStealthRef before setIsExpanded so that if isExpanded was false, the
    // isExpanded effect fires showWindow(true) instead of showWindow(false). Without this,
    // ensure-expanded on a collapsed overlay would trigger show()+focus(), breaking stealth.
    useEffect(() => {
        if (!window.electronAPI?.onEnsureExpanded) return;
        const unsubscribe = window.electronAPI.onEnsureExpanded(() => {
            isStealthRef.current = true;
            setIsExpanded(true);
        });
        return () => unsubscribe();
    }, []);

    // Session Reset Listener - Clears UI when a NEW meeting starts
    useEffect(() => {
        if (!window.electronAPI?.onSessionReset) return;
        const unsubscribe = window.electronAPI.onSessionReset(() => {
            console.log('[NativelyInterface] Resetting session state...');
            setMessages([]);
            setInputValue('');
            setAttachedContext([]);
            setManualTranscript('');
            setVoiceInput('');
            setIsProcessing(false);
            // Optionally reset connection status if needed, but connection persists

            // Track new conversation/session if applicable?
            // Actually 'app_opened' is global, 'assistant_started' is overlay.
            // Maybe 'conversation_started' event?
            analytics.trackConversationStarted();
        });
        return () => unsubscribe();
    }, []);


    const handleScreenshotAttach = (data: { path: string; preview: string }) => {
        setIsExpanded(true);
        setAttachedContext(prev => {
            // Prevent duplicates and cap at 10 (verified safe on gemma-4-31b-it —
            // 10 screenshots answer in ~7s; keep in sync with ScreenshotHelper.MAX_SCREENSHOTS)
            if (prev.some(s => s.path === data.path)) return prev;
            const updated = [...prev, data];
            return updated.slice(-10); // Keep last 10
        });
    };

    // STT Status listener — must survive isExpanded changes.
    // If registered inside the [isExpanded] effect, events are dropped during cleanup.
    useEffect(() => {
        return window.electronAPI.onSttStatusChanged((data) => {
            if (data.channel === 'user') {
                setSttUserStatus(data.state);
                setSttUserProvider(data.provider);
                if (data.error) setSttUserError(data.error);
                if (data.state === 'connected') setSttUserError('');
            } else if (data.channel === 'interviewer') {
                setSttInterviewerStatus(data.state);
                setSttInterviewerProvider(data.provider);
                setSttInterviewerNote(data.note ?? '');
                setSttInterviewerStandIn(data.standIn === true);
                if (data.error) setSttInterviewerError(data.error);
                if (data.state === 'connected') setSttInterviewerError('');
            }
        });
    }, []);

    // Connect to Native Audio Backend
    useEffect(() => {
        const cleanups: (() => void)[] = [];

        // Connection Status
        window.electronAPI.getNativeAudioStatus().then((status) => {
            setIsConnected(status.connected);
        }).catch(() => setIsConnected(false));

        cleanups.push(window.electronAPI.onNativeAudioConnected(() => {
            setIsConnected(true);
        }));
        cleanups.push(window.electronAPI.onNativeAudioDisconnected(() => {
            setIsConnected(false);
        }));

        // Real-time Transcripts
        cleanups.push(window.electronAPI.onNativeAudioTranscript((transcript) => {
            // When Answer button is active, capture USER transcripts for voice input
            // Use ref to avoid stale closure issue
            if (isRecordingRef.current && transcript.speaker === 'user') {
                if (transcript.final) {
                    // Accumulate final transcripts
                    setVoiceInput(prev => {
                        const updated = prev + (prev ? ' ' : '') + transcript.text;
                        voiceInputRef.current = updated;
                        return updated;
                    });
                    setManualTranscript('');  // Clear partial preview
                    manualTranscriptRef.current = '';
                } else {
                    // Show live partial transcript
                    setManualTranscript(transcript.text);
                    manualTranscriptRef.current = transcript.text;
                }
                return;  // Don't add to messages while recording
            }

            // Ignore user mic transcripts when not recording
            // Only interviewer (system audio) transcripts should appear in chat
            if (transcript.speaker === 'user') {
                return;  // Skip user mic input - only relevant when Answer button is active
            }

            // Only show interviewer (system audio) transcripts in rolling bar
            if (transcript.speaker !== 'interviewer') {
                return;  // Safety check for any other speaker types
            }

            // Route to rolling transcript bar - accumulate text continuously
            setIsInterviewerSpeaking(!transcript.final);

            if (transcript.final) {
                // Append finalized text to accumulated transcript
                setRollingTranscript(prev => {
                    const separator = prev ? '  ·  ' : '';
                    return prev + separator + transcript.text;
                });

                // Clear speaking indicator after pause
                setTimeout(() => {
                    setIsInterviewerSpeaking(false);
                }, 3000);
            } else {
                // For partial transcripts, show current segment appended to accumulated
                setRollingTranscript(prev => {
                    // Find where previous finalized content ends (look for last separator)
                    const lastSeparator = prev.lastIndexOf('  ·  ');
                    const accumulated = lastSeparator >= 0 ? prev.substring(0, lastSeparator + 5) : '';
                    return accumulated + transcript.text;
                });
            }
        }));

        // AI Suggestions from native audio (legacy)
        cleanups.push(window.electronAPI.onSuggestionProcessingStart(() => {
            setIsProcessing(true);
            setIsExpanded(true);
        }));

        cleanups.push(window.electronAPI.onSuggestionGenerated((data) => {
            setIsProcessing(false);
            setMessages(prev => [...prev, {
                id: Date.now().toString(),
                role: 'system',
                text: data.suggestion
            }]);
        }));

        cleanups.push(window.electronAPI.onSuggestionError((err) => {
            setIsProcessing(false);
            setMessages(prev => [...prev, {
                id: Date.now().toString(),
                role: 'system',
                text: `Error: ${err.error}`
            }]);
        }));



        // Live Mode: the main process auto-answers questions the Gemini Live
        // listener detects (same engine path as a chip click). Mirror
        // DetectedQuestionsPanel.onChipClickStart so the answer card gets
        // stream metrics, and surface the heard question as a user bubble for
        // visible context.
        if (window.electronAPI.onLiveQuestion) {
            cleanups.push(window.electronAPI.onLiveQuestion((data) => {
                sm.start();
                // Model attribution arrives with the stream's __model_source sentinel (suggested_answer_source); no guessing.
                sm.setSource('…');
                setIsProcessing(true);
                setIsExpanded(true);
                setInFlightQuestion({ question: data.question, intent: data.intent });
                setMessages(prev => applyLiveQuestion(prev as AnswerMessage[], data.question, data.replace === true, () => `live-${Date.now()}`, data.joinsTurn) as Message[]);
            }));
        }

        cleanups.push(window.electronAPI.onIntelligenceSuggestedAnswerToken((data) => {
            // Router-default (spec §4.5): an event takes the keyed path (per-bubble metrics, per-bubble source) only
            // under the B2 gate; every other event runs today's code, `sm` metrics included.
            let meta: BubbleMeta | undefined;
            let key: string | null = null;
            if (data.turnId != null) {
                meta = { turnId: data.turnId, origin: data.origin, append: data.append, label: data.label };
                if (usesKeyedPathFor(liveTurnsRef.current, meta)) {
                    key = bubbleKey(meta);
                    meta.sourceLabel = sourceForBubble(key, data.turnId, data.replace === true && data.origin !== 'live');
                    bubbleMetricsRef.current!.start(key);   // M1: a no-op when the turn's Live source already started it
                    bubbleMetricsRef.current!.first(key);
                    if (data.origin === 'live') liveTurnsRef.current.add(data.turnId);
                    else if (data.replace === true) {
                        liveTurnsRef.current.delete(data.turnId);   // the replace rewrites the Live bubble into a pipeline one
                        // Later tokens and the final of this stream run through `sm` (off the keyed path): give it the
                        // replacing stream's source and first-token time (fix2 N1).
                        sm.setSource(meta.sourceLabel ?? '…');
                        sm.markFirstToken(data.token);
                    }
                }
            }

            // First-token marker for TTFT — fires on the first arriving token of this stream.
            // markFirstToken is idempotent (early-returns if firstTokenTs is already set).
            if (key === null) sm.markFirstToken(data.token);

            // Progressive update for 'what_to_answer' mode
            // Mirrors the guard in onGeminiStreamToken: if this token is the negotiation
            // coaching JSON sentinel, accumulate the raw JSON silently so the Done handler
            // can convert it to the card UI. Without this, the raw JSON leaks into the
            // chat bubble (issue #213).
            try {
                const parsed = JSON.parse(data.token);
                if (parsed?.__negotiationCoaching) {
                    setMessages(prev => {
                        const lastMsg = prev[prev.length - 1];
                        if (lastMsg && lastMsg.isStreaming && lastMsg.intent === 'what_to_answer') {
                            const updated = [...prev];
                            // A reused bubble must not carry a superseded answer's cues onto
                            // a coaching card (mirrors the R23 discipline below).
                            updated[prev.length - 1] = { ...lastMsg, text: data.token, cues: undefined };
                            return updated;
                        }
                        return [...prev, {
                            id: Date.now().toString(),
                            role: 'system',
                            text: data.token,
                            intent: 'what_to_answer',
                            isStreaming: true
                        }];
                    });
                    return;
                }
            } catch {
                // Not JSON — normal token, fall through.
            }

            setMessages(prev => applyAnswerToken(prev as AnswerMessage[], data.token, data.replace === true, () => Date.now().toString(), data.cues, meta, data.restart === true) as Message[]);
        }));

        cleanups.push(window.electronAPI.onIntelligenceSuggestedAnswer((data) => {
            setIsProcessing(false);
            setInFlightQuestion(null);
            setAnsweringFast(false);
            // Finalize stream metrics — TTFT was captured on first token, this gives totalMs/tok/s.
            // markDone returns the computed snapshot synchronously so we can attach to the message
            // without waiting for React state to settle.
            // Router-default (spec §4.5): a keyed bubble closes its own metrics (source = the label it took at creation).
            let meta: BubbleMeta | undefined;
            let key: string | null = null;
            if (data.turnId != null) {
                meta = { turnId: data.turnId, origin: data.origin, append: data.append };
                if (usesKeyedPathFor(liveTurnsRef.current, meta)) {
                    key = bubbleKey(meta);
                    const supersede = data.replace === true && data.origin !== 'live';
                    meta.sourceLabel = sourceForBubble(key, data.turnId, supersede);
                    bubbleMetricsRef.current!.start(key);
                    if (data.origin === 'live') liveTurnsRef.current.add(data.turnId);   // a Live final alone creates a Live bubble too
                    else if (supersede) liveTurnsRef.current.delete(data.turnId);        // the keyed replace branch rewrites the Live bubble into a pipeline one
                }
            }
            const finalMetrics = key !== null
                ? bubbleMetricsRef.current!.done(key, data.answer, bubbleSourceRef.current.get(key) ?? (data.replace === true && data.origin !== 'live' ? '…' : null))
                : sm.markDone(data.answer);
            if (key !== null) bubbleSourceRef.current.delete(key);

            // If the final answer is a negotiation coaching JSON sentinel, route it
            // to the proper card UI instead of dumping raw JSON into the message bubble.
            let isCoaching = false;
            let coachingData: any = null;
            try {
                const parsed = JSON.parse(data.answer);
                if (parsed?.__negotiationCoaching) {
                    isCoaching = true;
                    coachingData = parsed.__negotiationCoaching;
                }
            } catch {
                // Not JSON — normal answer.
            }

            // finalize(streaming) builds the finished message from the streaming one being
            // replaced/finished, or from scratch (streaming === null) when we missed the stream.
            setMessages(prev => applyFinalAnswer(prev as AnswerMessage[], data.replace === true, (streaming) => (streaming
                ? (isCoaching
                    ? {
                        ...streaming,
                        isStreaming: false,
                        isNegotiationCoaching: true,
                        negotiationCoachingData: coachingData,
                        text: '',
                        // A reused streaming bubble must not carry a superseded answer's
                        // cues onto a coaching card (mirrors the R23 discipline below).
                        cues: undefined,
                        metrics: finalMetrics,
                    }
                    : {
                        ...streaming,
                        text: data.answer, // Ensure final consistency
                        isStreaming: false,
                        // R23: a plain answer replacing a finished coaching answer must not
                        // inherit its card — clear both fields rather than leave them spread in.
                        isNegotiationCoaching: undefined,
                        negotiationCoachingData: undefined,
                        metrics: finalMetrics,
                    })
                : (isCoaching
                    ? {
                        id: Date.now().toString(),
                        role: 'system',
                        text: '',
                        intent: 'what_to_answer',
                        isNegotiationCoaching: true,
                        negotiationCoachingData: coachingData,
                        metrics: finalMetrics,
                    }
                    : {
                        id: Date.now().toString(),
                        role: 'system',
                        text: data.answer,  // Plain text, no markdown - ready to speak
                        intent: 'what_to_answer',
                        isNegotiationCoaching: undefined,
                        negotiationCoachingData: undefined,
                        metrics: finalMetrics,
                    })), meta) as Message[]);
        }));

        // STREAMING: Refinement
        cleanups.push(window.electronAPI.onIntelligenceRefinedAnswerToken((data) => {
            setMessages(prev => {
                const lastMsg = prev[prev.length - 1];
                if (lastMsg && lastMsg.isStreaming && lastMsg.intent === data.intent) {
                    const updated = [...prev];
                    updated[prev.length - 1] = {
                        ...lastMsg,
                        text: lastMsg.text + data.token
                    };
                    return updated;
                }
                // New stream start (e.g. user clicked Shorten)
                return [...prev, {
                    id: Date.now().toString(),
                    role: 'system',
                    text: data.token,
                    intent: data.intent,
                    isStreaming: true
                }];
            });
        }));

        cleanups.push(window.electronAPI.onIntelligenceRefinedAnswer((data) => {
            setIsProcessing(false);
            setMessages(prev => {
                const lastMsg = prev[prev.length - 1];
                if (lastMsg && lastMsg.isStreaming && lastMsg.intent === data.intent) {
                    const updated = [...prev];
                    updated[prev.length - 1] = {
                        ...lastMsg,
                        text: data.answer,
                        isStreaming: false
                    };
                    return updated;
                }
                return [...prev, {
                    id: Date.now().toString(),
                    role: 'system',
                    text: data.answer,
                    intent: data.intent
                }];
            });
        }));

        // STREAMING: Recap
        cleanups.push(window.electronAPI.onIntelligenceRecapToken((data) => {
            setMessages(prev => {
                const lastMsg = prev[prev.length - 1];
                if (lastMsg && lastMsg.isStreaming && lastMsg.intent === 'recap') {
                    const updated = [...prev];
                    updated[prev.length - 1] = {
                        ...lastMsg,
                        text: lastMsg.text + data.token
                    };
                    return updated;
                }
                return [...prev, {
                    id: Date.now().toString(),
                    role: 'system',
                    text: data.token,
                    intent: 'recap',
                    isStreaming: true
                }];
            });
        }));

        cleanups.push(window.electronAPI.onIntelligenceRecap((data) => {
            setIsProcessing(false);
            setMessages(prev => {
                const lastMsg = prev[prev.length - 1];
                if (lastMsg && lastMsg.isStreaming && lastMsg.intent === 'recap') {
                    const updated = [...prev];
                    updated[prev.length - 1] = {
                        ...lastMsg,
                        text: data.summary,
                        isStreaming: false
                    };
                    return updated;
                }
                return [...prev, {
                    id: Date.now().toString(),
                    role: 'system',
                    text: data.summary,
                    intent: 'recap'
                }];
            });
        }));

        // STREAMING: Follow-Up Questions (Rendered as message? Or specific UI?)
        // Currently interface typically renders follow-up Qs as a message or button update.
        // Let's assume message for now based on existing 'follow_up_questions_update' handling
        // But wait, existing handle just sets state?
        // Let's check how 'follow_up_questions_update' was handled.
        // It was handled separate locally in this component maybe?
        // Ah, I need to see the existing listener for 'onIntelligenceFollowUpQuestionsUpdate'

        // Let's implemented token streaming for it anyway, likely it updates a message bubble 
        // OR it might update a specialized "Suggested Questions" area.
        // Assuming it's a message for consistency with "Copilot" approach.

        cleanups.push(window.electronAPI.onIntelligenceFollowUpQuestionsToken((data) => {
            setMessages(prev => {
                const lastMsg = prev[prev.length - 1];
                if (lastMsg && lastMsg.isStreaming && lastMsg.intent === 'follow_up_questions') {
                    const updated = [...prev];
                    updated[prev.length - 1] = {
                        ...lastMsg,
                        text: lastMsg.text + data.token
                    };
                    return updated;
                }
                return [...prev, {
                    id: Date.now().toString(),
                    role: 'system',
                    text: data.token,
                    intent: 'follow_up_questions',
                    isStreaming: true
                }];
            });
        }));

        cleanups.push(window.electronAPI.onIntelligenceFollowUpQuestionsUpdate((data) => {
            // This event name is slightly different ('update' vs 'answer')
            setIsProcessing(false);
            setMessages(prev => {
                const lastMsg = prev[prev.length - 1];
                if (lastMsg && lastMsg.isStreaming && lastMsg.intent === 'follow_up_questions') {
                    const updated = [...prev];
                    updated[prev.length - 1] = {
                        ...lastMsg,
                        text: data.questions,
                        isStreaming: false
                    };
                    return updated;
                }
                return [...prev, {
                    id: Date.now().toString(),
                    role: 'system',
                    text: data.questions,
                    intent: 'follow_up_questions'
                }];
            });
        }));

        cleanups.push(window.electronAPI.onIntelligenceManualResult((data) => {
            setIsProcessing(false);
            setMessages(prev => [...prev, {
                id: Date.now().toString(),
                role: 'system',
                text: `🎯 **Answer:**\n\n${data.answer}`
            }]);
        }));

        cleanups.push(window.electronAPI.onIntelligenceError((data) => {
            setIsProcessing(false);
            setMessages(prev => [...prev, {
                id: Date.now().toString(),
                role: 'system',
                text: `❌ Error (${data.mode}): ${data.error}`
            }]);
        }));
        return () => cleanups.forEach(fn => fn());
    }, [isExpanded]);

    // Stable mount-only effect for screenshot listeners.
    // These MUST NOT be inside the [isExpanded] effect — when a screenshot is
    // taken, `switchToOverlay` fires `ensure-expanded` which can flip isExpanded
    // from false→true, triggering the [isExpanded] effect cleanup. If `screenshot-taken`
    // arrives during that teardown gap the event is silently dropped (same issue
    // as clarify streaming listeners below). handleScreenshotAttach only uses stable
    // useState setters so a mount-only closure is safe here.
    useEffect(() => {
        const cleanupTaken = window.electronAPI.onScreenshotTaken(handleScreenshotAttach);
        const cleanupAttached = window.electronAPI.onScreenshotAttached?.(handleScreenshotAttach);
        return () => {
            cleanupTaken?.();
            cleanupAttached?.();
        };
    }, []);

    // Stable mount-only effect for clarify streaming listeners.
    // These MUST NOT be inside the [isExpanded] effect — if the user
    // expands/collapses the panel while a clarify stream is in-flight,
    // the [isExpanded] effect would tear down and re-register listeners,
    // orphaning the final 'clarify' event and leaving isProcessing=true forever.
    useEffect(() => {
        const cleanupToken = window.electronAPI.onIntelligenceClarifyToken((data) => {
            setMessages(prev => {
                const lastMsg = prev[prev.length - 1];
                if (lastMsg && lastMsg.isStreaming && lastMsg.intent === 'clarify') {
                    const updated = [...prev];
                    updated[prev.length - 1] = { ...lastMsg, text: lastMsg.text + data.token };
                    return updated;
                }
                return [...prev, {
                    id: Date.now().toString(),
                    role: 'system' as const,
                    text: data.token,
                    intent: 'clarify',
                    isStreaming: true
                }];
            });
        });

        const cleanupFinal = window.electronAPI.onIntelligenceClarify((data) => {
            setIsProcessing(false);
            setMessages(prev => {
                const lastMsg = prev[prev.length - 1];
                if (lastMsg && lastMsg.isStreaming && lastMsg.intent === 'clarify') {
                    const updated = [...prev];
                    updated[prev.length - 1] = { ...lastMsg, text: data.clarification, isStreaming: false };
                    return updated;
                }
                return [...prev, {
                    id: Date.now().toString(),
                    role: 'system' as const,
                    text: data.clarification,
                    intent: 'clarify'
                }];
            });
        });

        return () => {
            cleanupToken();
            cleanupFinal();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []); // intentionally empty — these listeners must survive isExpanded changes

    // Quick Actions - Updated to use new Intelligence APIs

    const handleCopy = (text: string) => {
        navigator.clipboard.writeText(text);
        analytics.trackCopyAnswer();
        // Optional: Trigger a small toast or state change for visual feedback
    };

    const handleWhatToSay = async () => {
        setIsExpanded(true);
        setIsProcessing(true);
        analytics.trackCommandExecuted('what_to_say');

        // Capture and clear attached image context.
        // Also merge in any screenshot from the capture-and-process shortcut that
        // arrived via pendingCaptureRef before the React state flush (React 18 fix).
        const pending = pendingCaptureRef.current;
        let currentAttachments = attachedContext;
        if (pending && !currentAttachments.some(s => s.path === pending.path)) {
            currentAttachments = [...currentAttachments, pending].slice(-10);
        }

        if (currentAttachments.length > 0) {
            setAttachedContext([]);
            // Show the attached image in chat
            setMessages(prev => [...prev, {
                id: Date.now().toString(),
                role: 'user',
                text: 'What should I say about this?',
                hasScreenshot: true,
                screenshotPreview: currentAttachments[0].preview
            }]);
            // Scroll to bottom when user sends message
            setTimeout(() => {
                messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
            }, 50);
        }

        try {
            // Start stream metrics for the What-to-Answer flow. The label below is
            // only the optimistic default for the dominant path; the real producer
            // arrives on intelligence-suggested-answer-source and overwrites it —
            // which is how a fallback redirect becomes visible instead of silently
            // still reading "Gemini Flash 3.1".
            sm.start();
            sm.setSource('Gemini Flash 3.1');
            // Pass imagePath if attached
            await window.electronAPI.generateWhatToSay(undefined, currentAttachments.length > 0 ? currentAttachments.map(s => s.path) : undefined);
        } catch (err) {
            setMessages(prev => [...prev, {
                id: Date.now().toString(),
                role: 'system',
                text: `Error: ${err}`
            }]);
        } finally {
            setIsProcessing(false);
        }
    };

    const handleFollowUp = async (intent: string = 'rephrase') => {
        setIsExpanded(true);
        setIsProcessing(true);
        analytics.trackCommandExecuted('follow_up_' + intent);

        try {
            await window.electronAPI.generateFollowUp(intent);
        } catch (err) {
            setMessages(prev => [...prev, {
                id: Date.now().toString(),
                role: 'system',
                text: `Error: ${err}`
            }]);
        } finally {
            setIsProcessing(false);
        }
    };

    const handleRecap = async () => {
        setIsExpanded(true);
        setIsProcessing(true);
        analytics.trackCommandExecuted('recap');

        try {
            await window.electronAPI.generateRecap();
        } catch (err) {
            setMessages(prev => [...prev, {
                id: Date.now().toString(),
                role: 'system',
                text: `Error: ${err}`
            }]);
        } finally {
            setIsProcessing(false);
        }
    };

    const handleFollowUpQuestions = async () => {
        setIsExpanded(true);
        setIsProcessing(true);
        analytics.trackCommandExecuted('suggest_questions');

        try {
            await window.electronAPI.generateFollowUpQuestions();
        } catch (err) {
            setMessages(prev => [...prev, {
                id: Date.now().toString(),
                role: 'system',
                text: `Error: ${err}`
            }]);
        } finally {
            setIsProcessing(false);
        }
    };

    const handleClarify = async () => {
        setIsExpanded(true);
        setIsProcessing(true);
        analytics.trackCommandExecuted('clarify');

        try {
            await window.electronAPI.generateClarify();
        } catch (err) {
            setMessages(prev => [...prev, {
                id: Date.now().toString(),
                role: 'system',
                text: `Error: ${err}`
            }]);
        } finally {
            setIsProcessing(false);
        }
    };

    const handleCodeHint = async () => {
        setIsExpanded(true);
        setIsProcessing(true);
        analytics.trackCommandExecuted('code_hint');

        const currentAttachments = attachedContext;
        if (currentAttachments.length > 0) {
            setAttachedContext([]);
            // Show the attached image in chat
            setMessages(prev => [...prev, {
                id: Date.now().toString(),
                role: 'user',
                text: 'Give me a code hint for this',
                hasScreenshot: true,
                screenshotPreview: currentAttachments[0].preview
            }]);
            // Scroll to bottom when user sends message
            setTimeout(() => {
                messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
            }, 50);
        }

        try {
            await window.electronAPI.generateCodeHint(currentAttachments.length > 0 ? currentAttachments.map(s => s.path) : undefined);
        } catch (err) {
            setMessages(prev => [...prev, {
                id: Date.now().toString(),
                role: 'system',
                text: `Error: ${err}`
            }]);
        } finally {
            setIsProcessing(false);
        }
    };

    const handleBrainstorm = async () => {
        setIsExpanded(true);
        setIsProcessing(true);
        analytics.trackCommandExecuted('brainstorm');

        const currentAttachments = attachedContext;
        if (currentAttachments.length > 0) {
            setAttachedContext([]);
            // Show the attached image in chat
            setMessages(prev => [...prev, {
                id: Date.now().toString(),
                role: 'user',
                text: 'Brainstorm with this context',
                hasScreenshot: true,
                screenshotPreview: currentAttachments[0].preview
            }]);
            // Scroll to bottom when user sends message
            setTimeout(() => {
                messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
            }, 50);
        }

        try {
            await window.electronAPI.generateBrainstorm(currentAttachments.length > 0 ? currentAttachments.map(s => s.path) : undefined);
        } catch (err) {
            setMessages(prev => [...prev, {
                id: Date.now().toString(),
                role: 'system',
                text: `Error: ${err}`
            }]);
        } finally {
            setIsProcessing(false);
        }
    };


    // Setup Streaming Listeners
    useEffect(() => {
        const cleanups: (() => void)[] = [];

        // Stream Source (model label for metrics)
        if (window.electronAPI.onGeminiStreamSource) {
            cleanups.push(window.electronAPI.onGeminiStreamSource((label: string) => {
                sm.setSource(label);
            }));
        }

        // Same, for the verbal What-to-Answer path. Fires only when the producer
        // is not the assumed default — i.e. on a fallback redirect — so the bar
        // stops claiming a model that did not answer.
        if (window.electronAPI.onIntelligenceSuggestedAnswerSource) {
            cleanups.push(window.electronAPI.onIntelligenceSuggestedAnswerSource((label: string, turnId?: number) => {
                // Router-default (spec §4.5 rule 3): on the keyed path a source event records the turn's pending label
                // (a bubble takes it at creation; an existing bubble is never relabelled) and starts the turn's bubble
                // metrics (M1). Any other source event is today's `sm.setSource`.
                if (turnId != null && usesKeyedSourceFor(liveTurnsRef.current, label, turnId)) {
                    pendingSourceByTurnRef.current.set(turnId, label);
                    bubbleMetricsRef.current!.start(bubbleKey({ turnId, origin: 'live', append: false }));
                    return;
                }
                sm.setSource(label);
            }));
        }

        // Stream Token
        cleanups.push(window.electronAPI.onGeminiStreamToken((token) => {
            // Guard: if this token is the negotiation coaching JSON sentinel, accumulate it
            // silently. The JSON is always emitted as a single complete `yield JSON.stringify(...)`
            // call, so one parse attempt is sufficient. The onGeminiStreamDone handler will
            // detect the accumulated JSON and render the proper card UI — we just prevent the
            // raw JSON characters from ever appearing in the chat bubble.
            try {
                const parsed = JSON.parse(token);
                if (parsed?.__negotiationCoaching) {
                    // Store the raw JSON text (Done handler needs it) but don't show it.
                    setMessages(prev => {
                        const lastMsg = prev[prev.length - 1];
                        if (lastMsg && lastMsg.isStreaming && lastMsg.role === 'system') {
                            const updated = [...prev];
                            updated[prev.length - 1] = { ...lastMsg, text: token };
                            return updated;
                        }
                        return prev;
                    });
                    return; // Skip the normal append below
                }
            } catch {
                // Not JSON — normal text token, fall through to the standard append.
            }

            sm.markFirstToken(token);
            setMessages(prev => {
                const lastMsg = prev[prev.length - 1];
                if (lastMsg && lastMsg.isStreaming && lastMsg.role === 'system') {
                    const newText = lastMsg.text + token;
                    smAccumRef.current = newText;
                    const updated = [...prev];
                    updated[prev.length - 1] = {
                        ...lastMsg,
                        text: newText,
                        // re-check code status on every token? Expensive but needed for progressive highlighting
                        isCode: newText.includes('```') || newText.includes('def ') || newText.includes('function ')
                    };
                    return updated;
                }
                return prev;
            });
        }));

        // Stream Done
        cleanups.push(window.electronAPI.onGeminiStreamDone(() => {
            setIsProcessing(false);
            sm.markDone(smAccumRef.current);
            streamingMsgIdRef.current = null;
            smAccumRef.current = '';

            // Calculate latency if we have a start time
            let latency = 0;
            if (requestStartTimeRef.current) {
                latency = Date.now() - requestStartTimeRef.current;
                requestStartTimeRef.current = null;
            }

            // Track Usage
            analytics.trackModelUsed({
                model_name: currentModel,
                provider_type: detectProviderType(currentModel),
                latency_ms: latency
            });

            setMessages(prev => {
                const lastMsg = prev[prev.length - 1];
                if (lastMsg && lastMsg.isStreaming && lastMsg.role === 'system') {
                    // Detect negotiation coaching response
                    try {
                        const parsed = JSON.parse(lastMsg.text);
                        if (parsed?.__negotiationCoaching) {
                            const coaching = parsed.__negotiationCoaching;
                            return [...prev.slice(0, -1), {
                                ...lastMsg,
                                isStreaming: false,
                                isNegotiationCoaching: true,
                                negotiationCoachingData: coaching,
                                text: '',
                            }];
                        }
                    } catch { }
                    // Normal completion
                    return [...prev.slice(0, -1), { ...lastMsg, isStreaming: false }];
                }
                return prev;
            });
        }));

        // Stream Error
        cleanups.push(window.electronAPI.onGeminiStreamError((error) => {
            setIsProcessing(false);
            requestStartTimeRef.current = null; // Clear timer on error
            setMessages(prev => {
                // Append error to the current message or add new one?
                // Let's add a new error block if the previous one confusing,
                // or just update status.
                // Ideally we want to show the partial response AND the error.
                const lastMsg = prev[prev.length - 1];
                if (lastMsg && lastMsg.isStreaming) {
                    const updated = [...prev];
                    updated[prev.length - 1] = {
                        ...lastMsg,
                        isStreaming: false,
                        text: lastMsg.text + `\n\n[Error: ${error}]`
                    };
                    return updated;
                }
                return [...prev, {
                    id: Date.now().toString(),
                    role: 'system',
                    text: `❌ Error: ${error}`
                }];
            });
        }));

        return () => cleanups.forEach(fn => fn());
    }, [currentModel]); // Ensure tracking captures correct model


    const handleAnswerNow = async () => {
        if (isManualRecording) {
            // Stop recording - send accumulated voice input to Gemini
            isRecordingRef.current = false;  // Update ref immediately
            setIsManualRecording(false);
            setManualTranscript('');  // Clear live preview

            // Send manual finalization signal to STT Providers
            window.electronAPI.finalizeMicSTT().catch(err => console.error('[NativelyInterface] Failed to send finalizeMicSTT:', err));

            const currentAttachments = attachedContext;
            setAttachedContext([]); // Clear context immediately on send

            const question = (voiceInputRef.current + (manualTranscriptRef.current ? ' ' + manualTranscriptRef.current : '')).trim();
            setVoiceInput('');
            voiceInputRef.current = '';
            setManualTranscript('');
            manualTranscriptRef.current = '';

            if (!question && currentAttachments.length === 0) {
                // No voice input and no image — show real STT error if available
                if (sttUserStatus === 'failed' && sttUserError) {
                    setMessages(prev => [...prev, {
                        id: Date.now().toString(),
                        role: 'system',
                        text: `❌ STT Error: ${sttUserError}`
                    }]);
                } else if (sttUserStatus === 'reconnecting') {
                    setMessages(prev => [...prev, {
                        id: Date.now().toString(),
                        role: 'system',
                        text: '⏳ STT is reconnecting, try again in a moment.'
                    }]);
                } else {
                    setMessages(prev => [...prev, {
                        id: Date.now().toString(),
                        role: 'system',
                        text: '⚠️ No speech detected. Try speaking closer to your microphone.'
                    }]);
                }
                return;
            }

            // Show user's spoken question
            setMessages(prev => [...prev, {
                id: Date.now().toString(),
                role: 'user',
                text: question,
                hasScreenshot: currentAttachments.length > 0,
                screenshotPreview: currentAttachments[0]?.preview
            }]);

            // Scroll to bottom when user sends message
            setTimeout(() => {
                messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
            }, 50);

            // Add placeholder for streaming response
            const recordMsgId = Date.now().toString();
            streamingMsgIdRef.current = recordMsgId;
            smAccumRef.current = '';
            sm.start();
            setMessages(prev => [...prev, {
                id: recordMsgId,
                role: 'system',
                text: '',
                isStreaming: true
            }]);

            setIsProcessing(true);

            try {
                let prompt = '';

                if (currentAttachments.length > 0) {
                    // Image + Voice Context
                    prompt = `You are a helper. The user has provided a screenshot and a spoken question/command.
User said: "${question}"

Instructions:
1. Analyze the screenshot in the context of what the user said.
2. Provide a direct, helpful answer.
3. Be concise.`;
                } else {
                    prompt = `You are a real-time interview assistant. The user just repeated or paraphrased a question from their interviewer.
Instructions:
1. Extract the core question being asked
2. Provide a clear, concise, and professional answer that the user can say out loud
3. Keep the answer conversational but informative (2-4 sentences ideal)
4. Do NOT include phrases like "The question is..." - just give the answer directly
5. Format for speaking out loud, not for reading

Provide only the answer, nothing else.`;
                }

                // Call Streaming API: message = question, context = instructions
                requestStartTimeRef.current = Date.now();
                await window.electronAPI.streamGeminiChat(question, currentAttachments.length > 0 ? currentAttachments.map(s => s.path) : undefined, prompt, { skipSystemPrompt: true });

            } catch (err) {
                // Initial invocation failing (e.g. IPC error before stream starts)
                setIsProcessing(false);
                setMessages(prev => {
                    const last = prev[prev.length - 1];
                    // If we just added the empty streaming placeholder, remove it or fill it with error
                    if (last && last.isStreaming && last.text === '') {
                        return prev.slice(0, -1).concat({
                            id: Date.now().toString(),
                            role: 'system',
                            text: `❌ Error starting stream: ${err}`
                        });
                    }
                    return [...prev, {
                        id: Date.now().toString(),
                        role: 'system',
                        text: `❌ Error: ${err}`
                    }];
                });
            }
        } else {
            // Start recording - reset voice input state
            setVoiceInput('');
            voiceInputRef.current = '';
            setManualTranscript('');
            isRecordingRef.current = true;  // Update ref immediately
            setIsManualRecording(true);


            // Ensure native audio is connected
            try {
                // Native audio is now managed by main process
                // await window.electronAPI.invoke('native-audio-connect');
            } catch (err) {
                // Already connected, that's fine
            }
        }
    };

    const handleManualSubmit = async () => {
        if (!inputValue.trim() && attachedContext.length === 0) return;

        const userText = inputValue;
        const currentAttachments = attachedContext;

        // Clear inputs immediately
        setInputValue('');
        setAttachedContext([]);

        setMessages(prev => [...prev, {
            id: Date.now().toString(),
            role: 'user',
            text: userText || (currentAttachments.length > 0 ? 'Analyze this screenshot' : ''),
            hasScreenshot: currentAttachments.length > 0,
            screenshotPreview: currentAttachments[0]?.preview
        }]);

        // Scroll to bottom when user sends message
        setTimeout(() => {
            messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
        }, 50);

        // Add placeholder for streaming response
        const manualMsgId = Date.now().toString();
        streamingMsgIdRef.current = manualMsgId;
        smAccumRef.current = '';
        sm.start();
        setMessages(prev => [...prev, {
            id: manualMsgId,
            role: 'system',
            text: '',
            isStreaming: true
        }]);

        setIsExpanded(true);
        setIsProcessing(true);

        try {
            // Pass imagePath if attached, AND conversation context.
            // When a screenshot is sent with no text, default to a solve prompt
            // rather than "Analyze this screenshot" so the interview prompt has
            // a concrete task to work from.
            const effectiveQuestion = userText || (currentAttachments.length > 0 ? 'Solve the coding problem shown.' : '');
            requestStartTimeRef.current = Date.now();
            await window.electronAPI.streamGeminiChat(
                effectiveQuestion,
                currentAttachments.length > 0 ? currentAttachments.map(s => s.path) : undefined,
                conversationContext // Pass context so "answer this" works
            );
        } catch (err) {
            setIsProcessing(false);
            setMessages(prev => {
                const last = prev[prev.length - 1];
                if (last && last.isStreaming && last.text === '') {
                    // remove the empty placeholder
                    return prev.slice(0, -1).concat({
                        id: Date.now().toString(),
                        role: 'system',
                        text: `❌ Error starting stream: ${err}`
                    });
                }
                return [...prev, {
                    id: Date.now().toString(),
                    role: 'system',
                    text: `❌ Error: ${err}`
                }];
            });
        }
    };

    const clearChat = () => {
        setMessages([]);
    };




    const renderMessageText = (msg: Message) => {
        // Negotiation coaching card takes priority
        if (msg.isNegotiationCoaching && msg.negotiationCoachingData) {
            return (
                <NegotiationCoachingCard
                    {...msg.negotiationCoachingData}
                    phase={msg.negotiationCoachingData.phase as any}
                    onSilenceTimerEnd={() => {
                        setMessages(prev => prev.map(m =>
                            m.id === msg.id
                                ? { ...m, negotiationCoachingData: m.negotiationCoachingData ? { ...m.negotiationCoachingData, showSilenceTimer: false } : undefined }
                                : m
                        ));
                    }}
                />
            );
        }

        // Code-containing messages get special styling
        // We split by code blocks to keep the "Code Solution" UI intact for the code parts
        // But use ReactMarkdown for the text parts around it
        if (msg.isCode || (msg.role === 'system' && msg.text.includes('```'))) {
            const parts = msg.text.split(/(```[\s\S]*?```)/g);
            return (
                <div className={`rounded-lg p-3 my-1 border ${subtleSurfaceClass}`} style={appearance.subtleStyle}>
                    <div className={`flex items-center gap-2 mb-2 font-semibold text-xs uppercase tracking-wide ${isLightTheme ? 'text-violet-600' : 'text-purple-300'}`}>
                        <Code className="w-3.5 h-3.5" />
                        <span>Code Solution</span>
                    </div>
                    <div className={`space-y-2 text-[13px] leading-relaxed ${isLightTheme ? 'text-slate-800' : 'text-slate-200'}`}>
                        {parts.map((part, i) => {
                            if (part.startsWith('```')) {
                                const match = part.match(/```(\w+)?\n?([\s\S]*?)```/);
                                if (match) {
                                    const lang = match[1] || 'python';
                                    const code = match[2].trim();
                                    return (
                                        <div key={i} className={`my-3 rounded-xl overflow-hidden border shadow-lg ${codeBlockClass}`} style={appearance.codeBlockStyle}>
                                            {/* Minimalist Apple Header */}
                                            <div className={`px-3 py-1.5 border-b ${codeHeaderClass}`} style={appearance.codeHeaderStyle}>
                                                <span className={`text-[10px] uppercase tracking-widest font-semibold font-mono ${codeHeaderTextClass}`}>
                                                    {lang || 'CODE'}
                                                </span>
                                            </div>
                                            {/* No-wrap horizontal scroll: code line layout stays
                                                stable as the canvas grows/shrinks. Without this,
                                                wrapped lines re-flow at every spring tick, the
                                                block height jitters, and content below it shifts. */}
                                            <div className="bg-transparent overflow-x-auto">
                                                <SyntaxHighlighter
                                                    language={lang}
                                                    style={codeTheme}
                                                    customStyle={{
                                                        margin: 0,
                                                        borderRadius: 0,
                                                        fontSize: '13px',
                                                        lineHeight: '1.6',
                                                        background: 'transparent',
                                                        padding: '16px',
                                                        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace'
                                                    }}
                                                    wrapLongLines={false}
                                                    showLineNumbers={true}
                                                    lineNumberStyle={{ minWidth: '2.5em', paddingRight: '1.2em', color: codeLineNumberColor, textAlign: 'right', fontSize: '11px' }}
                                                >
                                                    {code}
                                                </SyntaxHighlighter>
                                            </div>
                                        </div>
                                    );
                                }
                            }
                            // Regular text - Render with Markdown
                            return (
                                <div key={i} className="markdown-content">
                                    <ReactMarkdown
                                        remarkPlugins={[remarkGfm, remarkMath]}
                                        rehypePlugins={[rehypeKatex]}
                                        components={{
                                            p: ({ node, ...props }: any) => <p className="mb-2 last:mb-0 whitespace-pre-wrap" {...props} />,
                                            strong: ({ node, ...props }: any) => <strong className="font-bold overlay-text-strong" {...props} />,
                                            em: ({ node, ...props }: any) => <em className="italic overlay-text-secondary" {...props} />,
                                            ul: ({ node, ...props }: any) => <ul className="list-disc ml-4 mb-2 space-y-1" {...props} />,
                                            ol: ({ node, ...props }: any) => <ol className="list-decimal ml-4 mb-2 space-y-1" {...props} />,
                                            li: ({ node, ...props }: any) => <li className="pl-1" {...props} />,
                                            h1: ({ node, ...props }: any) => <h1 className="text-lg font-bold mb-2 mt-3 overlay-text-strong" {...props} />,
                                            h2: ({ node, ...props }: any) => <h2 className="text-base font-bold mb-2 mt-3 overlay-text-strong" {...props} />,
                                            h3: ({ node, ...props }: any) => <h3 className="text-sm font-bold mb-1 mt-2 overlay-text-primary" {...props} />,
                                            code: ({ node, ...props }: any) => <code className={`overlay-inline-code-surface rounded px-1 py-0.5 text-xs font-mono whitespace-pre-wrap ${isLightTheme ? 'text-violet-700' : 'text-purple-200'}`} {...props} />,
                                            blockquote: ({ node, ...props }: any) => <blockquote className={`border-l-2 pl-3 italic my-2 ${isLightTheme ? 'border-violet-500/30 text-slate-600' : 'border-purple-500/50 text-slate-400'}`} {...props} />,
                                            a: ({ node, ...props }: any) => <a className={`hover:underline ${isLightTheme ? 'text-blue-600 hover:text-blue-700' : 'text-blue-400 hover:text-blue-300'}`} target="_blank" rel="noopener noreferrer" {...props} />,
                                        }}
                                    >
                                        {part}
                                    </ReactMarkdown>
                                </div>
                            );
                        })}
                    </div>
                </div>
            );
        }

        // Custom Styled Labels (Shorten, Recap, Follow-up) - also use Markdown for content
        if (msg.intent === 'shorten') {
            return (
                <div className={`rounded-lg p-3 my-1 border ${subtleSurfaceClass}`} style={appearance.subtleStyle}>
                    <div className={`flex items-center gap-2 mb-2 font-semibold text-xs uppercase tracking-wide ${isLightTheme ? 'text-cyan-700' : 'text-cyan-300'}`}>
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>Shortened</span>
                    </div>
                    <div className={`text-[13px] leading-relaxed markdown-content ${isLightTheme ? 'text-slate-800' : 'text-slate-200'}`}>
                        <ReactMarkdown remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={[rehypeKatex]} components={{
                            p: ({ node, ...props }: any) => <p className="mb-2 last:mb-0" {...props} />,
                            strong: ({ node, ...props }: any) => <strong className={`font-bold ${isLightTheme ? 'text-cyan-800' : 'text-cyan-100'}`} {...props} />,
                            ul: ({ node, ...props }: any) => <ul className="list-disc ml-4 mb-2" {...props} />,
                            li: ({ node, ...props }: any) => <li className="pl-1" {...props} />,
                        }}>
                            {msg.text}
                        </ReactMarkdown>
                    </div>
                </div>
            );
        }

        if (msg.intent === 'recap') {
            return (
                <div className={`rounded-lg p-3 my-1 border ${subtleSurfaceClass}`} style={appearance.subtleStyle}>
                    <div className={`flex items-center gap-2 mb-2 font-semibold text-xs uppercase tracking-wide ${isLightTheme ? 'text-indigo-700' : 'text-indigo-300'}`}>
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Recap</span>
                    </div>
                    <div className={`text-[13px] leading-relaxed markdown-content ${isLightTheme ? 'text-slate-800' : 'text-slate-200'}`}>
                        <ReactMarkdown remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={[rehypeKatex]} components={{
                            p: ({ node, ...props }: any) => <p className="mb-2 last:mb-0" {...props} />,
                            strong: ({ node, ...props }: any) => <strong className={`font-bold ${isLightTheme ? 'text-indigo-800' : 'text-indigo-100'}`} {...props} />,
                            ul: ({ node, ...props }: any) => <ul className="list-disc ml-4 mb-2" {...props} />,
                            li: ({ node, ...props }: any) => <li className="pl-1" {...props} />,
                        }}>
                            {msg.text}
                        </ReactMarkdown>
                    </div>
                </div>
            );
        }

        if (msg.intent === 'follow_up_questions') {
            return (
                <div className={`rounded-lg p-3 my-1 border ${subtleSurfaceClass}`} style={appearance.subtleStyle}>
                    <div className={`flex items-center gap-2 mb-2 font-semibold text-xs uppercase tracking-wide ${isLightTheme ? 'text-amber-700' : 'text-[#FFD60A]'}`}>
                        <HelpCircle className="w-3.5 h-3.5" />
                        <span>Follow-Up Questions</span>
                    </div>
                    <div className={`text-[13px] leading-relaxed markdown-content ${isLightTheme ? 'text-slate-800' : 'text-slate-200'}`}>
                        <ReactMarkdown remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={[rehypeKatex]} components={{
                            p: ({ node, ...props }: any) => <p className="mb-2 last:mb-0" {...props} />,
                            strong: ({ node, ...props }: any) => <strong className={`font-bold ${isLightTheme ? 'text-amber-800' : 'text-[#FFF9C4]'}`} {...props} />,
                            ul: ({ node, ...props }: any) => <ul className="list-disc ml-4 mb-2" {...props} />,
                            li: ({ node, ...props }: any) => <li className="pl-1" {...props} />,
                        }}>
                            {msg.text}
                        </ReactMarkdown>
                    </div>
                </div>
            );
        }

        if (msg.intent === 'what_to_answer') {
            // Split text by code blocks (Handle unclosed blocks at EOF)
            const parts = msg.text.split(/(```[\s\S]*?(?:```|$))/g);

            return (
                <div className={`rounded-lg p-3 my-1 border ${subtleSurfaceClass}`} style={appearance.subtleStyle}>
                    <div className="flex items-center gap-2 mb-2 text-emerald-400 font-semibold text-xs uppercase tracking-wide">
                        <span>Say this</span>
                    </div>
                    <div className="text-[14px] leading-relaxed overlay-text-primary">
                        {parts.map((part, i) => {
                            if (part.startsWith('```')) {
                                // Robust matching: handles unclosed blocks for streaming (```...$)
                                const match = part.match(/```(\w*)\s+([\s\S]*?)(?:```|$)/);

                                // Fallback logic: if it starts with ticks, treat as code (even if unclosed)
                                if (match || part.startsWith('```')) {
                                    const lang = (match && match[1]) ? match[1] : 'python';
                                    let code = '';

                                    if (match && match[2]) {
                                        code = match[2].trim();
                                    } else {
                                        // Manual strip if regex failed
                                        code = part.replace(/^```\w*\s*/, '').replace(/```$/, '').trim();
                                    }

                                    return (
                                        <div key={i} className={`my-3 rounded-xl overflow-hidden border shadow-lg ${codeBlockClass}`} style={appearance.codeBlockStyle}>
                                            {/* Minimalist Apple Header */}
                                            <div className={`px-3 py-1.5 border-b ${codeHeaderClass}`} style={appearance.codeHeaderStyle}>
                                                <span className={`text-[10px] uppercase tracking-widest font-semibold font-mono ${codeHeaderTextClass}`}>
                                                    {lang || 'CODE'}
                                                </span>
                                            </div>

                                            {/* No-wrap horizontal scroll: code line layout stays
                                                stable as the canvas grows/shrinks. Without this,
                                                wrapped lines re-flow at every spring tick, the
                                                block height jitters, and content below it shifts. */}
                                            <div className="bg-transparent overflow-x-auto">
                                                <SyntaxHighlighter
                                                    language={lang}
                                                    style={codeTheme}
                                                    customStyle={{
                                                        margin: 0,
                                                        borderRadius: 0,
                                                        fontSize: '13px',
                                                        lineHeight: '1.6',
                                                        background: 'transparent',
                                                        padding: '16px',
                                                        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace'
                                                    }}
                                                    wrapLongLines={false}
                                                    showLineNumbers={true}
                                                    lineNumberStyle={{ minWidth: '2.5em', paddingRight: '1.2em', color: codeLineNumberColor, textAlign: 'right', fontSize: '11px' }}
                                                >
                                                    {code}
                                                </SyntaxHighlighter>
                                            </div>
                                        </div>
                                    );
                                }
                            }
                            // Regular text - Render Markdown
                            return (
                                <div key={i} className="markdown-content">
                                    <ReactMarkdown
                                        remarkPlugins={[remarkGfm, remarkMath]}
                                        rehypePlugins={[rehypeKatex]}
                                        components={{
                                            p: ({ node, ...props }: any) => <p className="mb-2 last:mb-0" {...props} />,
                                            strong: ({ node, ...props }: any) => <strong className={`font-bold ${isLightTheme ? 'text-emerald-700' : 'text-emerald-100'}`} {...props} />,
                                            em: ({ node, ...props }: any) => <em className={`italic ${isLightTheme ? 'text-emerald-700/80' : 'text-emerald-200/80'}`} {...props} />,
                                            ul: ({ node, ...props }: any) => <ul className="list-disc ml-4 mb-2 space-y-1" {...props} />,
                                            ol: ({ node, ...props }: any) => <ol className="list-decimal ml-4 mb-2 space-y-1" {...props} />,
                                            li: ({ node, ...props }: any) => <li className="pl-1" {...props} />,
                                        }}
                                    >
                                        {part}
                                    </ReactMarkdown>
                                </div>
                            );
                        })}
                    </div>
                </div>
            );
        }

        // Standard Text Messages (e.g. from User or Interviewer)
        // We still want basic markdown support here too
        return (
            <div className="markdown-content">
                <ReactMarkdown
                    remarkPlugins={[remarkGfm, remarkMath]}
                    rehypePlugins={[rehypeKatex]}
                    components={{
                        p: ({ node, ...props }: any) => <p className="mb-2 last:mb-0 whitespace-pre-wrap" {...props} />,
                        strong: ({ node, ...props }: any) => <strong className="font-bold opacity-100 overlay-text-strong" {...props} />,
                        em: ({ node, ...props }: any) => <em className="italic opacity-90 overlay-text-secondary" {...props} />,
                        ul: ({ node, ...props }: any) => <ul className="list-disc ml-4 mb-2 space-y-1" {...props} />,
                        ol: ({ node, ...props }: any) => <ol className="list-decimal ml-4 mb-2 space-y-1" {...props} />,
                        li: ({ node, ...props }: any) => <li className="pl-1" {...props} />,
                        code: ({ node, ...props }: any) => <code className={`overlay-inline-code-surface rounded px-1 py-0.5 text-xs font-mono ${isLightTheme ? 'text-slate-800' : ''}`} {...props} />,
                        a: ({ node, ...props }: any) => <a className="underline hover:opacity-80" target="_blank" rel="noopener noreferrer" {...props} />,
                    }}
                >
                    {msg.text}
                </ReactMarkdown>
            </div>
        );
    };


    // We use a ref to hold the latest handlers to avoid re-binding the event listener on every render
    const handlersRef = useRef({
        handleWhatToSay,
        handleFollowUp,
        handleFollowUpQuestions,
        handleRecap,
        handleAnswerNow,
        handleClarify,
        handleCodeHint,
        handleBrainstorm
    });

    // Update ref on every render so the event listener always access latest state/props
    handlersRef.current = {
        handleWhatToSay,
        handleFollowUp,
        handleFollowUpQuestions,
        handleRecap,
        handleAnswerNow,
        handleClarify,
        handleCodeHint,
        handleBrainstorm
    };

    useEffect(() => {
        // ── Continuous, frame-rate-independent scroll with momentum ──
        // Velocity is integrated against real elapsed time so 60Hz, 120Hz, and
        // dropped-frame paths all produce the same physical speed. While a key
        // is held we ease velocity up to TERMINAL; on release we decay it
        // exponentially, which is what makes the stop feel weighted instead of
        // snapped. Sub-pixel motion is preserved via a fractional accumulator,
        // and we write `scrollTop` directly to bypass any browser scroll-behavior
        // smoothing that would fight the loop.
        const TERMINAL_VELOCITY = 1400;   // px/s at full hold
        const ACCEL_SECONDS = 0.18;       // time to reach terminal from rest
        const DECAY_HALF_LIFE = 0.09;     // seconds for velocity to halve after release
        const DECAY_K = Math.LN2 / DECAY_HALF_LIFE;
        const MIN_VELOCITY = 6;           // px/s — snap to 0 below this
        const MAX_FRAME_DT = 0.05;        // clamp to absorb tab-throttle hiccups

        let direction: -1 | 0 | 1 = 0;    // -1 up, 0 idle, 1 down (or both up+down → 0)
        let upHeld = false;
        let downHeld = false;
        let velocity = 0;                 // signed px/s
        let positionFraction = 0;         // sub-pixel accumulator
        let lastTs = 0;
        let rafId: number | null = null;

        const recomputeDirection = () => {
            direction = upHeld === downHeld ? 0 : upHeld ? -1 : 1;
        };

        const tick = (ts: number) => {
            const container = scrollContainerRef.current;
            if (!container) {
                rafId = null;
                lastTs = 0;
                return;
            }
            if (lastTs === 0) lastTs = ts;
            const dt = Math.min((ts - lastTs) / 1000, MAX_FRAME_DT);
            lastTs = ts;

            if (direction !== 0) {
                const target = direction * TERMINAL_VELOCITY;
                const step = (TERMINAL_VELOCITY / ACCEL_SECONDS) * dt;
                if (Math.abs(target - velocity) <= step) velocity = target;
                else velocity += Math.sign(target - velocity) * step;
            } else {
                velocity *= Math.exp(-DECAY_K * dt);
                if (Math.abs(velocity) < MIN_VELOCITY) velocity = 0;
            }

            // Cache layout reads once per frame, then a single scrollTop write.
            const maxScroll = container.scrollHeight - container.clientHeight;
            const current = container.scrollTop;
            const move = velocity * dt + positionFraction;
            const intMove = Math.trunc(move);
            positionFraction = move - intMove;

            if (intMove !== 0) {
                let next = current + intMove;
                if (next <= 0) {
                    next = 0;
                    if (velocity < 0) { velocity = 0; positionFraction = 0; }
                } else if (next >= maxScroll) {
                    next = maxScroll;
                    if (velocity > 0) { velocity = 0; positionFraction = 0; }
                }
                if (next !== current) container.scrollTop = next;
            }

            if (direction !== 0 || velocity !== 0) {
                rafId = requestAnimationFrame(tick);
            } else {
                rafId = null;
                lastTs = 0;
                positionFraction = 0;
            }
        };

        const startScrollLoop = () => {
            if (rafId === null) rafId = requestAnimationFrame(tick);
        };
        const releaseScroll = () => {
            upHeld = false;
            downHeld = false;
            recomputeDirection();
        };

        const handleKeyDown = (e: KeyboardEvent) => {
            const { handleWhatToSay, handleFollowUp, handleFollowUpQuestions, handleRecap, handleAnswerNow, handleClarify, handleCodeHint, handleBrainstorm } = handlersRef.current;

            // Chat Shortcuts (Scope: Local to Chat/Overlay usually, but we allow them here if focused)
            if (isShortcutPressed(e, 'whatToAnswer')) {
                e.preventDefault();
                handleWhatToSay();
            } else if (isShortcutPressed(e, 'clarify')) {
                e.preventDefault();
                handleClarify();
            } else if (isShortcutPressed(e, 'followUp')) {
                e.preventDefault();
                handleFollowUpQuestions();
            } else if (isShortcutPressed(e, 'dynamicAction4')) {
                e.preventDefault();
                if (actionButtonMode === 'brainstorm') {
                    handleBrainstorm();
                } else {
                    handleRecap();
                }
            } else if (isShortcutPressed(e, 'answer')) {
                e.preventDefault();
                handleAnswerNow();
            } else if (isShortcutPressed(e, 'clarify')) {
                e.preventDefault();
                handleClarify();
            } else if (isShortcutPressed(e, 'codeHint')) {
                e.preventDefault();
                handleCodeHint();
            } else if (isShortcutPressed(e, 'brainstorm')) {
                e.preventDefault();
                handleBrainstorm();
            } else if (isShortcutPressed(e, 'scrollUp')) {
                e.preventDefault();
                upHeld = true;
                recomputeDirection();
                startScrollLoop();
            } else if (isShortcutPressed(e, 'scrollDown')) {
                e.preventDefault();
                downHeld = true;
                recomputeDirection();
                startScrollLoop();
            } else if (isShortcutPressed(e, 'moveWindowUp') || isShortcutPressed(e, 'moveWindowDown')) {
                // Prevent default scrolling when moving window
                e.preventDefault();
            }
        };

        const handleKeyUp = (e: KeyboardEvent) => {
            // Users typically lift the modifier (Cmd/Ctrl) first, so releasing
            // either it or the arrow ends the hold and lets momentum decay.
            if (e.key === 'ArrowUp') {
                upHeld = false;
                recomputeDirection();
            } else if (e.key === 'ArrowDown') {
                downHeld = false;
                recomputeDirection();
            } else if (e.key === 'Meta' || e.key === 'Control') {
                releaseScroll();
            }
        };

        // Window blur swallows keyup; reset to avoid stuck scrolling.
        const handleBlur = () => releaseScroll();

        window.addEventListener('keydown', handleKeyDown);
        window.addEventListener('keyup', handleKeyUp);
        window.addEventListener('blur', handleBlur);
        return () => {
            window.removeEventListener('keydown', handleKeyDown);
            window.removeEventListener('keyup', handleKeyUp);
            window.removeEventListener('blur', handleBlur);
            if (rafId !== null) cancelAnimationFrame(rafId);
        };
    }, [isShortcutPressed]);

    // General Global Shortcuts (Rebindable)
    // We listen here to handle them when the window is focused (renderer side)
    // Global shortcuts (when window blurred) are handled by Main process -> GlobalShortcuts
    // But Main process events might not reach here if we don't listen, or we want unified handling.
    // Actually, KeybindManager registers global shortcuts. If they are registered as global, 
    // Electron might consume them before they reach here?
    // 'toggle-app' is Global.
    // 'toggle-visibility' is NOT Global in default config (isGlobal: false), so it depends on focus.
    // So we MUST listen for them here.

    const generalHandlersRef = useRef({
        toggleVisibility: () => window.electronAPI.toggleWindow(),
        processScreenshots: handleWhatToSay,
        resetCancel: async () => {
            if (isProcessing) {
                setIsProcessing(false);
            } else {
                await window.electronAPI.resetIntelligence();
                setMessages([]);
                setAttachedContext([]);
                setInputValue('');
            }
        },
        toggleMousePassthrough: () => {
            const newState = !isMousePassthrough;
            setIsMousePassthrough(newState);
            window.electronAPI?.setOverlayMousePassthrough?.(newState);
        },
        takeScreenshot: async () => {
            try {
                const data = await window.electronAPI.takeScreenshot();
                if (data && data.path) {
                    handleScreenshotAttach(data as { path: string; preview: string });
                }
            } catch (err) {
                console.error("Error triggering screenshot:", err);
            }
        },
        selectiveScreenshot: async () => {
            try {
                const data = await window.electronAPI.takeSelectiveScreenshot();
                if (data && !data.cancelled && data.path) {
                    handleScreenshotAttach(data as { path: string; preview: string });
                }
            } catch (err) {
                console.error("Error triggering selective screenshot:", err);
            }
        }
    });

    // Update ref
    generalHandlersRef.current = {
        toggleVisibility: () => window.electronAPI.toggleWindow(),
        processScreenshots: handleWhatToSay,
        resetCancel: async () => {
            if (isProcessing) {
                setIsProcessing(false);
            } else {
                await window.electronAPI.resetIntelligence();
                setMessages([]);
                setAttachedContext([]);
                setInputValue('');
            }
        },
        toggleMousePassthrough: () => {
            const newState = !isMousePassthrough;
            setIsMousePassthrough(newState);
            window.electronAPI?.setOverlayMousePassthrough?.(newState);
        },
        takeScreenshot: async () => {
            try {
                const data = await window.electronAPI.takeScreenshot();
                if (data && data.path) {
                    handleScreenshotAttach(data as { path: string; preview: string });
                }
            } catch (err) {
                console.error("Error triggering screenshot:", err);
            }
        },
        selectiveScreenshot: async () => {
            try {
                const data = await window.electronAPI.takeSelectiveScreenshot();
                if (data && !data.cancelled && data.path) {
                    handleScreenshotAttach(data as { path: string; preview: string });
                }
            } catch (err) {
                console.error("Error triggering selective screenshot:", err);
            }
        }
    };

    useEffect(() => {
        const handleGeneralKeyDown = (e: KeyboardEvent) => {
            const handlers = generalHandlersRef.current;
            const target = e.target as HTMLElement;
            const isInput = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable;

            if (isShortcutPressed(e, 'toggleVisibility')) {
                // Always allow toggling visibility
                e.preventDefault();
                handlers.toggleVisibility();
            } else if (isShortcutPressed(e, 'processScreenshots')) {
                if (!isInput) {
                    e.preventDefault();
                    handlers.processScreenshots();
                }
                // If input focused, let default behavior (Enter) happen or handle it via onKeyDown in Input
            } else if (isShortcutPressed(e, 'resetCancel')) {
                e.preventDefault();
                handlers.resetCancel();
            } else if (isShortcutPressed(e, 'takeScreenshot')) {
                e.preventDefault();
                handlers.takeScreenshot();
            } else if (isShortcutPressed(e, 'selectiveScreenshot')) {
                e.preventDefault();
                handlers.selectiveScreenshot();
            } else if (isShortcutPressed(e, 'toggleMousePassthrough')) {
                e.preventDefault();
                handlers.toggleMousePassthrough();
            }
        };

        window.addEventListener('keydown', handleGeneralKeyDown);
        return () => window.removeEventListener('keydown', handleGeneralKeyDown);
    }, [isShortcutPressed]);

    // Global "Capture & Process" shortcut handler (issue #90)
    // Registered separately so it always has the latest handlersRef via stable ref access.
    // Main process takes the screenshot and sends "capture-and-process" with path+preview;
    // we attach the screenshot to context and immediately trigger AI analysis.
    useEffect(() => {
        if (!window.electronAPI.onCaptureAndProcess) return;
        const unsubscribe = window.electronAPI.onCaptureAndProcess((data) => {
            setIsExpanded(true);

            // Store screenshot in a stable ref BEFORE updating React state.
            // This fixes the React 18 concurrent mode timing race where setTimeout(0)
            // could fire before setAttachedContext had flushed, leaving handleWhatToSay
            // with an empty attachedContext and causing silent failures.
            pendingCaptureRef.current = data;

            setAttachedContext(prev => {
                if (prev.some(s => s.path === data.path)) return prev;
                return [...prev, data].slice(-10);
            });

            // Use requestAnimationFrame so we wait for at least one paint cycle —
            // more reliable than setTimeout(0) under React 18 concurrent scheduling.
            // The ref guarantees handleWhatToSay has the screenshot regardless of
            // whether the state update has flushed yet.
            requestAnimationFrame(() => {
                try {
                    handlersRef.current.handleWhatToSay();
                } finally {
                    pendingCaptureRef.current = null;
                }
            });
        });
        return unsubscribe;
    }, []);

    // Stealth Global Shortcuts Handler
    // Listens for shortcuts triggered when the app is in the background
    useEffect(() => {
        if (!window.electronAPI.onGlobalShortcut) return;
        const unsubscribe = window.electronAPI.onGlobalShortcut(({ action }) => {
            const handlers = handlersRef.current;
            const generalHandlers = generalHandlersRef.current;

            isStealthRef.current = true;

            if (action === 'whatToAnswer') handlers.handleWhatToSay();
            else if (action === 'shorten') handlers.handleFollowUp('shorten');
            else if (action === 'followUp') handlers.handleFollowUpQuestions();
            else if (action === 'recap') handlers.handleRecap();
            else if (action === 'dynamicAction4') {
                if (actionButtonMode === 'brainstorm') handlers.handleBrainstorm();
                else handlers.handleRecap();
            }
            else if (action === 'answer') handlers.handleAnswerNow();
            else if (action === 'clarify') handlers.handleClarify();
            else if (action === 'codeHint') handlers.handleCodeHint();
            else if (action === 'brainstorm') handlers.handleBrainstorm();
            else if (action === 'scrollUp') scrollContainerRef.current?.scrollBy({ top: -100, behavior: 'smooth' });
            else if (action === 'scrollDown') scrollContainerRef.current?.scrollBy({ top: 100, behavior: 'smooth' });
            else if (action === 'processScreenshots') generalHandlers.processScreenshots();
            else if (action === 'resetCancel') generalHandlers.resetCancel();
            else if (action === 'takeScreenshot') generalHandlers.takeScreenshot();
            else if (action === 'selectiveScreenshot') generalHandlers.selectiveScreenshot();

            // Safety reset if it didn't trigger an expansion
            setTimeout(() => { isStealthRef.current = false; }, 500);
        });
        return unsubscribe;
    }, []);

    // ── Derived STT status for the rolling transcript indicator (interviewer channel) ──
    const interviewerSttIndicatorStatus = sttInterviewerStatus;
    // Strip consecutive error count from display — show only in expanded diagnostics
    const interviewerSttIndicatorError = sttInterviewerError?.replace(/\s*\(\d+ consecutive errors\):?/gi, '');

    const copyDiagnostics = async () => {
        const version = import.meta.env.VITE_APP_VERSION || 'unknown';
        const [arch, osVersion] = await Promise.all([
            window.electronAPI?.getArch?.().catch(() => 'unknown'),
            window.electronAPI?.getOsVersion?.().catch(() => 'unknown'),
        ]);
        const { categorizeSttError } = await import('../lib/sttErrorMapper');
        const userCat = sttUserError ? categorizeSttError(sttUserError) : null;
        const interviewerCat = sttInterviewerError ? categorizeSttError(sttInterviewerError) : null;
        const report = [
            '## STT Diagnostic Report',
            `App Version: ${version}`,
            `Platform: ${osVersion} (${arch})`,
            `---`,
            `Microphone Provider: ${sttUserProvider}`,
            `Microphone Status: ${sttUserStatus}`,
            userCat ? `Microphone Category: ${userCat.title} [${userCat.category}]` : '',
            `Microphone Error: ${sttUserError || 'N/A'}`,
            `---`,
            `System Audio Provider: ${sttInterviewerProvider}`,
            `System Audio Status: ${sttInterviewerStatus}`,
            interviewerCat ? `System Audio Category: ${interviewerCat.title} [${interviewerCat.category}]` : '',
            `System Audio Error: ${sttInterviewerError || 'N/A'}`,
            `Timestamp: ${new Date().toISOString()}`,
        ].filter(Boolean).join('\n');
        try {
            await navigator.clipboard.writeText(report);
        } catch {
            const ta = document.createElement('textarea');
            ta.value = report;
            document.body.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            document.body.removeChild(ta);
        }
    };

    return (
        <div ref={contentRef} className="flex flex-col items-center w-fit mx-auto h-fit min-h-0 bg-transparent p-0 rounded-[24px] font-sans gap-2 overlay-text-primary">

            <BackgroundModeNotice />
            <AnimatePresence>
                {isExpanded && (
                    <motion.div
                        initial={{ opacity: 0, y: 20, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 20, scale: 0.95 }}
                        transition={{ duration: 0.3, ease: "easeInOut" }}
                        className="flex flex-col items-center gap-2 w-full"
                    >
                        <TopPill
                            expanded={isExpanded}
                            onToggle={() => setIsExpanded(!isExpanded)}
                            onQuit={() => onEndMeeting ? onEndMeeting() : window.electronAPI.quitApp()}
                            appearance={appearance}
                            onLogoClick={() => window.electronAPI?.setWindowMode?.('launcher')}
                        />
                        <motion.div
                            className={`relative max-w-full backdrop-blur-2xl border rounded-[24px] overflow-hidden flex flex-col draggable-area overlay-shell-surface ${overlayPanelClass}`}
                            style={{ ...appearance.shellStyle, width: shellWidth, willChange: 'width', maxHeight: '90vh' }}
                        >



                            {/* System Audio Permission Warning Banner */}
                            {systemAudioWarning && (
                                <div className="flex items-center justify-between mx-4 mt-3 mb-1 px-3.5 py-2.5 bg-yellow-500/10 border border-yellow-500/20 rounded-[12px] shadow-sm relative no-drag group/warning">
                                    <div className="flex flex-col gap-1 pr-3">
                                        <div className="flex items-center gap-2 text-[12.5px] text-yellow-600 dark:text-yellow-400/90 font-medium leading-tight">
                                            <div className="shrink-0 p-1 bg-yellow-500/20 rounded-full">
                                                <svg className="w-3.5 h-3.5 text-yellow-600 dark:text-yellow-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                                                </svg>
                                            </div>
                                            <span>Screen Recording Permission Denied</span>
                                        </div>
                                        <p className="text-[11px] text-yellow-600/70 dark:text-yellow-400/60 leading-snug pl-[26px]">
                                            {systemAudioWarning}
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                        <button
                                            onClick={() => { window.electronAPI.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture'); }}
                                            className="px-3 py-1.5 rounded-lg bg-yellow-500/15 hover:bg-yellow-500/25 text-yellow-700 dark:text-yellow-500 text-[11px] font-semibold transition-all active:scale-95 border border-yellow-500/20 shadow-sm"
                                        >
                                            Open Settings
                                        </button>
                                        <button
                                            onClick={() => setSystemAudioWarning(null)}
                                            className="p-1.5 rounded-full hover:bg-black/5 dark:hover:bg-white/10 text-yellow-600/50 hover:text-yellow-700 dark:text-yellow-500/50 dark:hover:text-yellow-400 transition-colors absolute top-1 right-1 opacity-0 group-hover/warning:opacity-100"
                                            title="Dismiss"
                                        >
                                            <X className="w-3 h-3" />
                                        </button>
                                    </div>
                                </div>
                            )}

                            {/* PR #173: STT Not Configured Warning Banner */}
                            {sttNotConfigured && (
                                <div className="flex items-center justify-between mx-4 mt-3 mb-1 px-3.5 py-2.5 bg-orange-500/10 border border-orange-500/20 rounded-[12px] shadow-sm relative no-drag group/stt-warning">
                                    <div className="flex flex-col gap-1 pr-3">
                                        <div className="flex items-center gap-2 text-[12.5px] text-orange-600 dark:text-orange-400/90 font-medium leading-tight">
                                            <div className="shrink-0 p-1 bg-orange-500/20 rounded-full">
                                                <svg className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
                                                </svg>
                                            </div>
                                            <span>Transcription Not Configured</span>
                                        </div>
                                        <p className="text-[11px] text-orange-600/70 dark:text-orange-400/60 leading-snug pl-[26px]">
                                            No STT provider selected. Open Settings → Audio to pick one.
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                        <button
                                            onClick={() => { window.electronAPI?.toggleSettingsWindow?.(); }}
                                            className="px-3 py-1.5 rounded-lg bg-orange-500/15 hover:bg-orange-500/25 text-orange-700 dark:text-orange-500 text-[11px] font-semibold transition-all active:scale-95 border border-orange-500/20 shadow-sm"
                                        >
                                            Open Settings
                                        </button>
                                        <button
                                            onClick={() => setSttNotConfigured(false)}
                                            className="p-1.5 rounded-full hover:bg-black/5 dark:hover:bg-white/10 text-orange-600/50 hover:text-orange-700 dark:text-orange-500/50 dark:hover:text-orange-400 transition-colors absolute top-1 right-1 opacity-0 group-hover/stt-warning:opacity-100"
                                            title="Dismiss"
                                        >
                                            <X className="w-3 h-3" />
                                        </button>
                                    </div>
                                </div>
                            )}

                            {/* Rolling Transcript Bar — includes STT status indicator inline */}
                            {(showTranscript && rollingTranscript) || interviewerSttIndicatorStatus !== 'connected' || sttUserStatus !== 'connected' ? (
                                <RollingTranscript
                                    text={showTranscript ? rollingTranscript : ''}
                                    isActive={isInterviewerSpeaking}
                                    surfaceStyle={showTranscript ? appearance.transcriptStyle : undefined}
                                    interviewerChannel={{
                                        status: interviewerSttIndicatorStatus,
                                        error: interviewerSttIndicatorError,
                                        provider: sttInterviewerProvider,
                                        note: sttInterviewerNote,
                                        standIn: sttInterviewerStandIn,
                                    }}
                                    microphoneChannel={{
                                        status: sttUserStatus,
                                        error: sttUserError,
                                        provider: sttUserProvider,
                                    }}
                                    onCopyDiagnostics={copyDiagnostics}
                                />
                            ) : null}

                            {/* Detected Questions chips — mounted unconditionally so chips can appear
                                even when chat is empty. Panel returns null when no chips exist.
                                onChipClickStart kicks off stream metrics so the answer bubble gets a
                                TTFT/model attribution line (same as the manual "What to answer?" flow). */}
                            <DetectedQuestionsPanel
                                onChipClickStart={(intent, question, contextSnapshot) => {
                                    sm.start();
                                    // Model attribution arrives with the stream's __model_source sentinel (suggested_answer_source); no guessing.
                                    sm.setSource('…');
                                    setIsProcessing(true);
                                    if (question) setInFlightQuestion({ question, intent, contextSnapshot });
                                }}
                            />

                            {/* Chat History - Only show if there are messages OR active states */}
                            {(messages.length > 0 || isManualRecording || isProcessing) && (
                                <motion.div ref={scrollContainerRef} onScroll={handleChatScroll} className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3 no-drag" style={{ scrollbarWidth: 'none', minHeight: '60px' }}>
                                    {messages.map((msg) => {
                                        // A question joined to the answer above it: a thin divider, not a bubble. The text wraps, never cut.
                                        if (msg.role === 'user' && msg.joined) {
                                            const line = `h-px flex-1 min-w-[16px] ${isLightTheme ? 'bg-black/10' : 'bg-white/10'}`;
                                            return (
                                                <div key={msg.id} data-joined="true" className="w-full flex items-center gap-2 animate-fade-in-up">
                                                    <div className={line} />
                                                    <div className="max-w-[80%] text-center text-[12px] leading-snug overlay-text-muted whitespace-pre-wrap break-words">
                                                        {msg.text.replace(/^🎙 /, '')}
                                                    </div>
                                                    <div className={line} />
                                                </div>
                                            );
                                        }
                                        // Every row spans the full inner width of the scroll
                                        // container, which itself rides the shell's animated
                                        // width. Bubble max-widths are percentages so the text
                                        // and code grow with the canvas — same as iMessage /
                                        // Mail when their windows resize. Reflow during the
                                        // 700 ms tween is gentle (≈0.3 px / frame width delta)
                                        // and reads as the canvas "breathing", not jitter.
                                        // The other polish (sticky bottom, stable code line
                                        // layout via wrapLongLines:false, stability gate that
                                        // suppresses transitions during scroll) keeps the
                                        // motion calm.
                                        const isCodeMsg = msg.role === 'system' && (msg.isCode || msg.text.includes('```'));
                                        const bubbleMaxClass = msg.role === 'user'
                                            ? 'max-w-[72%] px-[13.6px] py-[10.2px]'
                                            : isCodeMsg
                                                ? 'max-w-[85%] px-4 py-3'
                                                : 'max-w-[85%] px-4 py-3';
                                        // A Live answer with a "(full answer)" append for its turn was cut: keep its text, dim it, mark it.
                                        const isCutLive = msg.origin === 'live' && msg.turnId != null
                                            && messages.some((m) => m.append === true && m.turnId === msg.turnId);
                                        return (
                                        <div
                                            key={msg.id}
                                            className="w-full"
                                            {...(isCodeMsg ? { 'data-code-msg': 'true' } : {})}
                                        >
                                        <div className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'} animate-fade-in-up`}>
                                            <div className={`
                      ${bubbleMaxClass} text-[14px] leading-relaxed relative group whitespace-pre-wrap
                      ${msg.role === 'user'
                                                    ? (isLightTheme
                                                        ? 'bg-blue-500/10 backdrop-blur-md border border-blue-500/20 text-blue-900 rounded-[20px] rounded-tr-[4px] shadow-sm font-medium'
                                                        : 'bg-blue-600/20 backdrop-blur-md border border-blue-500/30 text-blue-100 rounded-[20px] rounded-tr-[4px] shadow-sm font-medium')
                                                    : ''
                                                }
                      ${msg.role === 'system'
                                                    ? 'overlay-text-primary font-normal'
                                                    : ''
                                                }
                      ${msg.role === 'interviewer'
                                                    ? 'overlay-text-muted italic pl-0 text-[13px]'
                                                    : ''
                                                }                    `}>
                                                {msg.role === 'interviewer' && (
                                                    <div className="flex items-center gap-1.5 mb-1 text-[10px] font-medium uppercase tracking-wider overlay-text-muted">
                                                        Interviewer
                                                        {msg.isStreaming && <span className="w-1 h-1 bg-green-500 rounded-full animate-pulse" />}
                                                    </div>
                                                )}
                                                {msg.role === 'user' && msg.hasScreenshot && (
                                                    <div className={`flex items-center gap-1 text-[10px] opacity-70 mb-1 border-b pb-1 ${isLightTheme ? 'border-black/10' : 'border-white/10'}`}>
                                                        <Image className="w-2.5 h-2.5" />
                                                        <span>Screenshot attached</span>
                                                    </div>
                                                )}
                                                {msg.role === 'system' && !msg.isStreaming && (
                                                    <button
                                                        onClick={() => handleCopy(msg.text)}
                                                        className="absolute top-2 right-2 p-1.5 rounded-md opacity-0 group-hover:opacity-100 transition-opacity overlay-icon-surface overlay-icon-surface-hover overlay-text-interactive"
                                                        title="Copy to clipboard"
                                                        style={appearance.iconStyle}
                                                    >
                                                        <Copy className="w-3.5 h-3.5" />
                                                    </button>
                                                )}
                                                {msg.role === 'system' && msg.label && (
                                                    <div className="mb-1 pr-7 text-[11px] font-semibold overlay-text-muted">{msg.label}</div>
                                                )}
                                                {/* Only the answer (cues + text + marker) dims; the copy button and metrics bar keep full opacity. `contents` keeps the layout of the un-cut case. */}
                                                <div data-answer-body="true" className={isCutLive ? 'opacity-60' : 'contents'}>
                                                {msg.role === 'system' && msg.cues && msg.cues.length > 0 && (
                                                    <CueBlock cues={msg.cues} className={`mb-2 pb-2 border-b ${isLightTheme ? 'border-black/10' : 'border-white/10'}`} />
                                                )}
                                                {renderMessageText(msg)}
                                                {isCutLive && <div className="mt-1">… (cut off)</div>}
                                                </div>
                                                {msg.role === 'system' && msg.metrics && (
                                                    <MessageMetricsBar metrics={msg.metrics} className="mt-2" />
                                                )}
                                            </div>
                                        </div>
                                        </div>
                                        );
                                    })}

                                    {/* Active Recording State with Live Transcription */}
                                    {isManualRecording && (
                                        <div className="flex flex-col items-end gap-1 animate-in fade-in slide-in-from-bottom-2 duration-300">
                                            {/* Live transcription preview */}
                                            {(manualTranscript || voiceInput) && (
                                                <div className="max-w-[85%] px-3.5 py-2.5 bg-emerald-500/10 border border-emerald-500/20 rounded-[18px] rounded-tr-[4px]">
                                                    <span className="text-[13px] text-emerald-300">
                                                        {voiceInput}{voiceInput && manualTranscript ? ' ' : ''}{manualTranscript}
                                                    </span>
                                                </div>
                                            )}
                                            <div className="px-3 py-2 flex gap-1.5 items-center">
                                                <div className="w-2 h-2 bg-emerald-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                                                <div className="w-2 h-2 bg-emerald-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                                                <div className="w-2 h-2 bg-emerald-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                                                <span className="text-[10px] text-emerald-400/70 ml-1">Listening...</span>
                                            </div>
                                        </div>
                                    )}

                                    {isProcessing && (
                                        <div className="flex justify-start items-center gap-2">
                                            <div className="px-3 py-2 flex gap-1.5">
                                                <div className="w-2 h-2 bg-slate-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                                                <div className="w-2 h-2 bg-slate-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                                                <div className="w-2 h-2 bg-slate-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                                            </div>
                                            {/* Escape hatch for the 30s deep-model budget: re-runs the same
                                                question on Flash Lite immediately. Starting a new generation
                                                aborts the slow one, so this cancels the wait AND answers. */}
                                            {inFlightQuestion && !answeringFast && (
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setAnsweringFast(true);
                                                        sm.start();
                                                        sm.setSource('Gemini Flash 3.1 · fast');
                                                        window.electronAPI.answerNowFast({
                                                            question: inFlightQuestion.question,
                                                            intent: inFlightQuestion.intent,
                                                            contextSnapshot: inFlightQuestion.contextSnapshot,
                                                        }).catch((e: any) => {
                                                            console.error('[NativelyInterface] answerNowFast failed:', e);
                                                            setAnsweringFast(false);
                                                        });
                                                    }}
                                                    title="Skip the deeper model and answer immediately with Flash Lite"
                                                    className="flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-medium border border-white/15 overlay-chip-surface overlay-text-interactive opacity-80 hover:opacity-100 transition-opacity no-drag"
                                                >
                                                    <Zap className="w-3 h-3" /> Answer now
                                                </button>
                                            )}
                                        </div>
                                    )}
                                    <div ref={messagesEndRef} />
                                </motion.div>
                            )}

                            {/* Zero-height anchor: the button floats over the chat's bottom edge without moving the layout. */}
                            {answerBelow && (
                                <div className="relative h-0 shrink-0 z-10">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            followingRef.current = autoScroll;
                                            jumpToNewest();
                                            setAnswerBelow(false);
                                        }}
                                        className={`absolute bottom-1 left-1/2 -translate-x-1/2 flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-medium border whitespace-nowrap interaction-base interaction-press no-drag ${quickActionClass}`}
                                        style={appearance.chipStyle}
                                    >
                                        <ArrowDownToLine className="w-3 h-3" /> New answer below
                                    </button>
                                </div>
                            )}

                            {/* Quick Actions - Minimal & Clean */}
                            <div className={`shrink-0 flex flex-nowrap justify-center items-center gap-1.5 px-4 pb-3 overflow-x-hidden ${rollingTranscript && showTranscript ? 'pt-1' : 'pt-3'}`}>
                                <button onClick={handleWhatToSay} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-medium border transition-all active:scale-95 duration-200 interaction-base interaction-press whitespace-nowrap shrink-0 ${quickActionClass}`} style={appearance.chipStyle}>
                                    <Pencil className="w-3 h-3 opacity-70" /> What to answer?
                                </button>
                                <button onClick={handleClarify} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-medium border transition-all active:scale-95 duration-200 interaction-base interaction-press whitespace-nowrap shrink-0 ${quickActionClass}`} style={appearance.chipStyle}>
                                    <MessageSquare className="w-3 h-3 opacity-70" /> Clarify
                                </button>
                                <button onClick={actionButtonMode === 'brainstorm' ? handleBrainstorm : handleRecap} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-medium border transition-all active:scale-95 duration-200 interaction-base interaction-press whitespace-nowrap shrink-0 ${quickActionClass}`} style={appearance.chipStyle}>
                                    {actionButtonMode === 'brainstorm'
                                        ? <><Lightbulb className="w-3 h-3 opacity-70" /> Brainstorm</>
                                        : <><RefreshCw className="w-3 h-3 opacity-70" /> Recap</>
                                    }
                                </button>
                                <button onClick={handleFollowUpQuestions} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-medium border transition-all active:scale-95 duration-200 interaction-base interaction-press whitespace-nowrap shrink-0 ${quickActionClass}`} style={appearance.chipStyle}>
                                    <HelpCircle className="w-3 h-3 opacity-70" /> Follow Up Question
                                </button>
                                <button
                                    onClick={handleAnswerNow}
                                    className={`flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-medium transition-all active:scale-95 duration-200 interaction-base interaction-press min-w-[74px] whitespace-nowrap shrink-0 ${isManualRecording
                                        ? 'bg-red-500/10 text-red-400 ring-1 ring-red-500/20'
                                        : 'overlay-chip-surface overlay-text-interactive hover:text-emerald-500 hover:bg-emerald-500/10'
                                        }`}
                                    style={isManualRecording ? undefined : appearance.chipStyle}
                                >
                                    {isManualRecording ? (
                                        <>
                                            <div className="w-1.5 h-1.5 rounded-full bg-red-400 animate-pulse" />
                                            Stop
                                        </>
                                    ) : (
                                        <><Zap className="w-3 h-3 opacity-70" /> Answer</>
                                    )}
                                </button>
                            </div>

                            {/* Input Area */}
                            <div className="shrink-0 p-3 pt-0">
                                {/* Latent Context Preview (Attached Screenshot) */}
                                {attachedContext.length > 0 && (
                                    <div className={`mb-2 rounded-lg p-2 transition-all duration-200 border ${subtleSurfaceClass}`} style={appearance.subtleStyle}>
                                        <div className="flex items-center justify-between mb-1.5">
                                            <span className="text-[11px] font-medium overlay-text-primary">
                                                {attachedContext.length} screenshot{attachedContext.length > 1 ? 's' : ''} attached
                                            </span>
                                            <button
                                                onClick={() => setAttachedContext([])}
                                                className="p-1 rounded-full transition-colors overlay-icon-surface overlay-icon-surface-hover overlay-text-interactive"
                                                title="Remove all"
                                                style={appearance.iconStyle}
                                            >
                                                <X className="w-3.5 h-3.5" />
                                            </button>
                                        </div>
                                        <div className="flex gap-1.5 overflow-x-auto max-w-full pb-1">
                                            {attachedContext.map((ctx, idx) => (
                                                <div key={ctx.path} className="relative group/thumb flex-shrink-0">
                                                    <img
                                                        src={ctx.preview}
                                                        alt={`Screenshot ${idx + 1}`}
                                                        className={`h-10 w-auto rounded border ${isLightTheme ? 'border-black/15' : 'border-white/20'}`}
                                                    />
                                                    <button
                                                        onClick={() => setAttachedContext(prev => prev.filter((_, i) => i !== idx))}
                                                        className="absolute -top-1 -right-1 w-4 h-4 bg-red-500/80 hover:bg-red-500 rounded-full flex items-center justify-center opacity-0 group-hover/thumb:opacity-100 transition-opacity"
                                                        title="Remove"
                                                    >
                                                        <X className="w-2.5 h-2.5 text-white" />
                                                    </button>
                                                </div>
                                            ))}
                                        </div>
                                        <span className="text-[10px] overlay-text-muted">Ask a question or click Answer</span>
                                    </div>
                                )}

                                <div className="relative group">
                                    <input
                                        ref={textInputRef}
                                        type="text"
                                        value={inputValue}
                                        onChange={(e) => setInputValue(e.target.value)}
                                        onKeyDown={(e) => e.key === 'Enter' && handleManualSubmit()}

                                        className={`w-full border focus:ring-1 rounded-xl pl-3 pr-10 py-2.5 focus:outline-none transition-all duration-200 ease-sculpted text-[13px] leading-relaxed ${inputClass}`}
                                        style={appearance.inputStyle}
                                    />

                                    {/* Custom Rich Placeholder */}
                                    {!inputValue && (
                                        <div className="absolute left-3 top-1/2 -translate-y-1/2 flex items-center gap-1.5 pointer-events-none text-[13px] overlay-text-muted">
                                            <span>Ask anything on screen or conversation, or</span>
                                            <div className="flex items-center gap-1 opacity-80">
                                                {(shortcuts.selectiveScreenshot || ['⌘', 'Shift', 'H']).map((key, i) => (
                                                    <React.Fragment key={i}>
                                                        {i > 0 && <span className="text-[10px]">+</span>}
                                                        <kbd className="px-1.5 py-0.5 rounded border text-[10px] font-sans min-w-[20px] text-center overlay-control-surface overlay-text-secondary" style={appearance.controlStyle}>{key}</kbd>
                                                    </React.Fragment>
                                                ))}
                                            </div>
                                            <span>for selective screenshot</span>
                                        </div>
                                    )}

                                    {!inputValue && (
                                        <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1 pointer-events-none opacity-20">
                                            <span className="text-[10px]">↵</span>
                                        </div>
                                    )}
                                </div>

                                {/* Bottom Row */}
                                <div className="flex items-center justify-between mt-3 px-0.5">
                                    <div className="flex items-center gap-1.5">
                                        <button
                                            onClick={(e) => {
                                                // Calculate position for detached window
                                                if (!contentRef.current) return;
                                                const contentRect = contentRef.current.getBoundingClientRect();
                                                const buttonRect = e.currentTarget.getBoundingClientRect();
                                                const GAP = 8;

                                                const x = window.screenX + buttonRect.left;
                                                const y = window.screenY + contentRect.bottom + GAP;

                                                window.electronAPI.toggleModelSelector({ x, y });
                                            }}
                                            className={`
                                                flex items-center gap-2 px-3 py-1.5
                                                border rounded-lg transition-colors
                                                text-xs font-medium w-[140px]
                                                interaction-base interaction-press
                                                ${controlSurfaceClass}
                                            `}
                                            style={appearance.controlStyle}
                                        >
                                            <span className="truncate min-w-0 flex-1">
                                                {(() => {
                                                    const m = currentModel;
                                                    if (m.startsWith('ollama-')) return m.replace('ollama-', '');
                                                    // The curated chat-pane models
                                                    if (m === 'gemini-3.1-flash-lite-preview' || CURATED_GEMINI_MODELS.some(c => c.id === m)) return curatedModelLabel(m);
                                                    // Legacy / other providers (still possible via Settings)
                                                    if (m === 'gemini-3.1-pro-preview') return 'Gemini 3.1 Pro';
                                                    if (m === 'llama-3.3-70b-versatile') return 'Groq Llama 3.3';
                                                    if (m === 'gpt-5.4') return 'GPT 5.4';
                                                    if (m === 'claude-sonnet-4-6') return 'Sonnet 4.6';
                                                    return m;
                                                })()}
                                            </span>
                                            {currentModel.startsWith('ollama-') && ollamaWarmUpStatus === 'loading' && (
                                                <span className="w-1.5 h-1.5 shrink-0 rounded-full bg-amber-400 animate-pulse" title="Loading model into GPU..." />
                                            )}
                                            {currentModel.startsWith('ollama-') && ollamaWarmUpStatus === 'ready' && (
                                                <span className="w-1.5 h-1.5 shrink-0 rounded-full bg-emerald-400" title="Model ready" />
                                            )}
                                            {currentModel.startsWith('ollama-') && ollamaWarmUpStatus === 'error' && (
                                                <span className="w-1.5 h-1.5 shrink-0 rounded-full bg-red-400" title="Failed to load model" />
                                            )}
                                            <ChevronDown size={14} className="shrink-0 transition-transform" />
                                        </button>

                                        <div className="w-px h-3 mx-1" style={appearance.dividerStyle} />

                                        <div className="relative">
                                            <button
                                                onClick={(e) => {
                                                    if (isSettingsOpen) {
                                                        // If open, just close it (toggle will handle logic but we can be explicit or just toggle)
                                                        // Actually toggle-settings-window handles hiding if visible, so logic is same.
                                                        window.electronAPI.toggleSettingsWindow();
                                                        return;
                                                    }

                                                    if (!contentRef.current) return;

                                                    const contentRect = contentRef.current.getBoundingClientRect();
                                                    const buttonRect = e.currentTarget.getBoundingClientRect();
                                                    const POPUP_WIDTH = 270; // Matches SettingsWindowHelper actual width
                                                    const GAP = 8; // Same gap as between TopPill and main body (gap-2 = 8px)

                                                    // X: Left-aligned relative to the Settings Button
                                                    const x = window.screenX + buttonRect.left;

                                                    // Y: Below the main content + gap
                                                    const y = window.screenY + contentRect.bottom + GAP;

                                                    window.electronAPI.toggleSettingsWindow({ x, y });
                                                }}
                                                className={`
                                            w-7 h-7 flex items-center justify-center rounded-lg
                                            interaction-base interaction-press
                                            ${isSettingsOpen
                                                        ? 'overlay-icon-surface overlay-icon-surface-hover overlay-text-primary'
                                                        : 'overlay-icon-surface overlay-icon-surface-hover overlay-text-interactive'}
                                        `}

                                                style={appearance.iconStyle}
                                            >
                                                <SlidersHorizontal className="w-3.5 h-3.5" />
                                            </button>
                                        </div>



                                        {/* Mouse Passthrough Toggle */}
                                        <div className="relative">
                                            <button
                                                onClick={() => {
                                                    const newState = !isMousePassthrough;
                                                    setIsMousePassthrough(newState);
                                                    window.electronAPI?.setOverlayMousePassthrough?.(newState);
                                                }}
                                                className={`
                                                    w-7 h-7 flex items-center justify-center rounded-lg
                                                    interaction-base interaction-press
                                                    ${isMousePassthrough
                                                        ? 'overlay-icon-surface overlay-icon-surface-hover text-sky-400 opacity-100'
                                                        : 'overlay-icon-surface overlay-icon-surface-hover overlay-text-interactive'}
                                                `}

                                                style={appearance.iconStyle}
                                            >
                                                <PointerOff className="w-3.5 h-3.5" />
                                            </button>
                                        </div>

                                        {/* Auto-scroll Toggle: same key + 'storage' event as Settings; turning it on jumps to the newest message and follows it */}
                                        <div className="relative">
                                            <button
                                                aria-label="Auto-scroll"
                                                aria-pressed={autoScroll}
                                                title={autoScroll ? 'Auto-scroll on' : 'Auto-scroll off'}
                                                onClick={() => {
                                                    const newState = !autoScroll;
                                                    setAutoScroll(newState);
                                                    localStorage.setItem('natively_auto_scroll', String(newState));
                                                    window.dispatchEvent(new Event('storage'));
                                                }}
                                                className={`
                                                    w-7 h-7 flex items-center justify-center rounded-lg
                                                    interaction-base interaction-press
                                                    ${autoScroll
                                                        ? 'overlay-icon-surface overlay-icon-surface-hover text-sky-400 opacity-100'
                                                        : 'overlay-icon-surface overlay-icon-surface-hover overlay-text-interactive'}
                                                `}

                                                style={appearance.iconStyle}
                                            >
                                                <ArrowDownToLine className="w-3.5 h-3.5" />
                                            </button>
                                        </div>

                                    </div>

                                    <button
                                        onClick={handleManualSubmit}
                                        disabled={!inputValue.trim()}
                                        className={`
                                    w-7 h-7 rounded-full flex items-center justify-center
                                    interaction-base interaction-press
                                    ${inputValue.trim()
                                                ? 'bg-[#007AFF] text-white shadow-lg shadow-blue-500/20 hover:bg-[#0071E3]'
                                                : 'overlay-icon-surface overlay-text-muted cursor-not-allowed'
                                            }
                                `}
                                        style={inputValue.trim() ? undefined : appearance.iconStyle}
                                    >
                                        <ArrowRight className="w-3.5 h-3.5" />
                                    </button>
                                </div>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default NativelyInterface;
