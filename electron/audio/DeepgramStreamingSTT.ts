/**
 * DeepgramStreamingSTT - SDK-based streaming Speech-to-Text using Deepgram Nova-3
 *
 * Uses @deepgram/sdk v3 (listen.live) instead of raw WebSocket.
 * Implements the same EventEmitter interface as GoogleSTT:
 *   Events: 'transcript' ({ text, isFinal, confidence }), 'error' (Error),
 *     'speech-started' ({ at }), 'utterance-end' ({ at })
 *   Health (for the backup and the status line): 'socket' ({ open }); 'alive' ({ at, final }) for any message of
 *     the current socket; 'lost' () when the socket failed or audio was thrown away (not for an ordinary connect);
 *     'unanswered' ({ at }) a voice stop got no message for 3 s; 'silent' ({ at }) the watch gave the socket up;
 *     'reconnecting' () a retry is planned; 'gave-up' () the attempts are used up
 *   Methods: start(), stop(), write(chunk), setSampleRate(), setAudioChannelCount()
 */

import { EventEmitter } from 'events';
import { RECOGNITION_LANGUAGES } from '../config/languages';
import { keytermsFor, isEnglishLanguage } from './deepgramKeyterms';
import { createBoundaryRepair } from './deepgramBoundaryRepair';
import type { SttDrillKind } from '../services/faultDrill';

const RECONNECT_BASE_DELAY_MS = 1000;
const RECONNECT_MAX_DELAY_MS = 30000;
const RECONNECT_MAX_ATTEMPTS = 10;
const KEEPALIVE_INTERVAL_MS = 8000;
const GAVE_UP_RETRY_MS = 30000;      // after RECONNECT_MAX_ATTEMPTS: slow, never never
const REFUSED_RETRY_MS = 60000;      // 401/402/403: only a fixed key or new credit helps
const HANDSHAKE_TIMEOUT_MS = 10000;  // slowest healthy handshake seen: 8.5 s
// Silence watch. Provenance (14 flights, 2026-12-26): all 1,894 voice stops were answered, slowest 1.84 s;
// longest gap to the next message during speech 1.95 s (3,776 gaps). Real Deepgram answered every click and
// cough (lab probe, 26 Dec: 20/20 and 20/20, within 0.31 s); still, one unanswered stop never restarts: it takes a
// second one, or one and then speech with no message.
// NATIVELY_STT_BACKUP=0 switches the watch off.
const SILENT_AFTER_STOP_MS = 3000;
const SILENT_IN_SPEECH_MS = 4000;
const SILENT_RESTART_GAP_MS = 30000;
// A strike needs this long between the detector's two edges (its 250 ms hang included): a click stays under.
const STRIKE_MIN_SEGMENT_MS = 500;

export class DeepgramStreamingSTT extends EventEmitter {
    private apiKey: string;
    private live: any = null;
    private isActive = false;
    private shouldReconnect = false;
    private isOpen = false; // tracks whether SDK connection is in OPEN state

    private sampleRate = 16000;
    private numChannels = 1;
    private languageCode = 'en';

    private reconnectAttempts = 0;
    private reconnectTimer: NodeJS.Timeout | null = null;
    private keepAliveInterval: NodeJS.Timeout | null = null;
    private buffer: Buffer[] = [];
    private isConnecting = false;
    private segmentOpen = false; // a voice start was seen and its Finalize has not been sent (notifyVoice)
    private handshakeTimer: NodeJS.Timeout | null = null;
    private refused = false;     // the current attempt was answered 401/402/403
    private gaveUp = false;      // the attempts are used up; logged and reported once
    private voiceOn = false;
    private segmentChunks = -1;  // sockChunks at the voice onset: nothing sent since = silence proves nothing
    private readonly watchOn = process.env.NATIVELY_STT_BACKUP !== '0';
    private onsetAtMs = 0;
    private strikes = 0;         // unanswered stops of real speech since the last message
    private laterStop: { at: number; long: boolean } | null = null;   // a stop made while an earlier one is waited on
    private overflowed = false;
    private stopWatch: NodeJS.Timeout | null = null;
    private voiceWatch: NodeJS.Timeout | null = null;
    private lastSilentRestartAt = -Infinity;
    private mutedSocket: unknown = null;   // fault drill: every message of this socket is lost
    private hangNext = false;              // fault drill: the next handshake gets no answer

    // Per-socket accounting for the close summary. The 2026-09-02 flight test
    // showed the server closing every socket ~10 s after open as idle even
    // while it was transcribing; this line is what says whether our audio and
    // keepalives actually reached send().
    private sockSeq = 0;
    private sockOpenedAt = 0;
    private sockChunks = 0;
    private sockBytes = 0;
    private sockKeepAlives = 0;
    private sockLastSendAt = 0;
    private sockLastReadyState: number | string = 'n/a';
    private sockNotOpenWrites = 0;

    constructor(apiKey: string) {
        super();
        this.apiKey = apiKey;
    }

    public setSampleRate(rate: number): void {
        if (this.sampleRate === rate) return;
        this.sampleRate = rate;
        console.log(`[DeepgramStreaming] Sample rate set to ${rate}`);
        if (this.isActive) this.restartStream();
    }

    public setAudioChannelCount(count: number): void {
        if (this.numChannels === count) return;
        this.numChannels = count;
        console.log(`[DeepgramStreaming] Channel count set to ${count}`);
        if (this.isActive) this.restartStream();
    }

    public setRecognitionLanguage(key: string): void {
        if (key === 'auto') {
            if (this.languageCode === 'multi') return;
            this.languageCode = 'multi';
            console.log('[DeepgramStreaming] Language set to multilingual (multi)');
            if (this.isActive) this.restartStream();
            return;
        }
        const config = RECOGNITION_LANGUAGES[key];
        if (config && this.languageCode !== config.iso639) {
            this.languageCode = config.iso639;
            console.log(`[DeepgramStreaming] Language set to ${this.languageCode}`);
            if (this.isActive) this.restartStream();
        }
    }

    public setCredentials(_path: string): void { }

    private restartStream(): void {
        console.log('[DeepgramStreaming] Restarting due to config change...');
        this.stop();
        this.start();
    }

    public start(): void {
        if (this.isActive) return;
        this.isActive = true;
        this.shouldReconnect = true;
        this.reconnectAttempts = 0;
        this.gaveUp = false;
        this.connect();
    }

    public stop(): void {
        this.shouldReconnect = false;
        this.clearTimers();

        if (this.live) {
            try {
                this.live.requestClose();
            } catch {
                // ignore errors during shutdown
            }
            this.live = null;
        }

        this.isActive = false;
        this.isConnecting = false;
        this.setOpen(false);
        this.voiceOn = false;
        this.strikes = 0;
        this.mutedSocket = null;
        this.hangNext = false;
        // The replaced socket's Close is ignored (stale), so its accounting must
        // not leak into the next socket's summary line.
        this.sockOpenedAt = 0;
        this.discardBuffered(true);
        console.log('[DeepgramStreaming] Stopped');
    }

    public finalize(): void {
        if (!this.isActive || !this.isOpen || !this.live) return;
        try {
            this.live.finalize();
            console.log('[DeepgramStreaming] Sent Finalize to flush server buffer');
            console.log(`[DeepgramStreaming] finalize sent gen=${this.sockSeq}`);
        } catch (err: any) {
            console.error('[DeepgramStreaming] Finalize failed:', err?.message);
        }
    }

    /**
     * The app's own energy VAD reports the interviewer's voice starting / stopping. A stop flushes
     * Deepgram's buffer with one Finalize, once per speech segment, on the current socket only (this.live
     * is always the current one; a replaced socket is never touched). Why: the system-audio stream is
     * thinned in silence (one 20 ms frame per 100 ms), so Deepgram's audio clock crawls in silence and a
     * short utterance's final waited 17 s for the next speech (st25-smoke SF02, b1-final RH02: 2 of ~110
     * finals; the rest arrive 0.7 s after their last interim). Deepgram answers a Finalize with the
     * pending finals, possibly marked from_finalize; with little audio buffered it may send none.
     */
    public notifyVoice(speaking: boolean): void {
        if (speaking) {
            this.segmentOpen = true;
            if (!this.voiceOn) { this.voiceOn = true; this.onsetAtMs = Date.now(); this.segmentChunks = this.sockChunks; this.armVoiceWatch(); }
            return;
        }
        this.voiceOn = false;
        this.clearVoiceWatch();
        if (!this.segmentOpen) return;
        if (!this.isActive || !this.isOpen || !this.live) return;
        this.segmentOpen = false;
        this.finalize();
        // The Finalize is the heartbeat.
        if (!this.watchOn || this.sockChunks === this.segmentChunks) return;
        const stop = { at: Date.now(), long: Date.now() - this.onsetAtMs >= STRIKE_MIN_SEGMENT_MS };
        if (this.stopWatch) this.laterStop = stop;
        else this.armStopWatch(stop, SILENT_AFTER_STOP_MS);
    }

    private armStopWatch(stop: { at: number; long: boolean }, ms: number): void {
        this.stopWatch = setTimeout(() => {
            this.stopWatch = null;
            if (!this.shouldReconnect || !this.isOpen) return;
            const later = this.laterStop;
            this.laterStop = null;
            if (stop.long) this.strikes++;
            this.emit('unanswered', { at: Date.now() });
            if (this.strikes >= 2) this.onSilent('stop');
            else if (later) this.armStopWatch(later, Math.max(0, later.at + SILENT_AFTER_STOP_MS - Date.now()));
        }, ms);
    }

    /** (Re)starts the in-speech deadline: from the onset, the socket's opening, or its latest message. */
    private armVoiceWatch(): void {
        this.clearVoiceWatch();
        if (!this.watchOn || !this.voiceOn || !this.isOpen) return;
        const mark = this.sockChunks;
        this.voiceWatch = setTimeout(() => {
            this.voiceWatch = null;
            if (this.sockChunks === mark) { this.armVoiceWatch(); return; }   // no audio went out: the channel is off, or capture stopped
            if (this.strikes >= 1) this.onSilent('speech');
        }, SILENT_IN_SPEECH_MS);
    }

    private clearVoiceWatch(): void {
        if (this.voiceWatch) { clearTimeout(this.voiceWatch); this.voiceWatch = null; }
    }

    /** Any message of the current socket, empty ones too. */
    private onAlive(final = false): void {
        if (this.stopWatch) { clearTimeout(this.stopWatch); this.stopWatch = null; }
        this.laterStop = null;
        this.strikes = 0;
        if (this.voiceOn) this.armVoiceWatch();
        this.emit('alive', { at: Date.now(), final });
    }

    private onSilent(phase: 'stop' | 'speech'): void {
        const restart = Date.now() - this.lastSilentRestartAt >= SILENT_RESTART_GAP_MS;
        console.warn(`[DeepgramStreaming] silent socket gen=${this.sockSeq} phase=${phase} restart=${restart ? 'yes' : 'no'}`);
        this.strikes = 0;
        this.emit('silent', { at: Date.now() });
        if (!restart) return;
        this.lastSilentRestartAt = Date.now();
        this.abandonSocket();
        this.emit('reconnecting');
        this.connect();
    }

    /** Audio waiting for a socket is thrown away (`tell`: and Deepgram will never hear it). */
    private discardBuffered(tell: boolean): void {
        const had = this.buffer.length > 0;
        this.buffer = [];
        if (had && tell) this.emit('lost');
    }

    /** The backup already put these words in: flushing them to a new socket would write them twice. */
    public dropBacklog(): void {
        this.discardBuffered(false);   // empty on an open socket
    }

    /** Lets go of the current socket: its later events are stale, so none can touch the next one. */
    private abandonSocket(): void {
        const old = this.live;
        this.live = null;
        this.isConnecting = false;
        this.clearTimers();
        this.sockOpenedAt = 0;
        this.setOpen(false);
        this.emit('lost');
        try { old?.disconnect?.(); } catch { /* already closed */ }
    }

    private setOpen(open: boolean): void {
        if (this.isOpen === open) return;
        this.isOpen = open;
        this.emit('socket', { open });
    }

    public write(chunk: Buffer): void {
        if (!this.isActive) return;

        if (!this.isOpen) {
            this.buffer.push(chunk);
            if (this.buffer.length > 500) {
                this.buffer.shift();
                if (!this.overflowed) { this.overflowed = true; this.emit('lost'); }
            }

            if (!this.isConnecting && this.shouldReconnect && !this.reconnectTimer) {
                this.connect();
            }
            return;
        }

        try {
            const rs = typeof this.live?.getReadyState === 'function' ? this.live.getReadyState() : 'n/a';
            this.sockLastReadyState = rs;
            if (rs !== 'n/a' && rs !== 1) this.sockNotOpenWrites++;
            this.live.send(chunk);
            this.sockChunks++;
            this.sockBytes += chunk.length;
            this.sockLastSendAt = Date.now();
        } catch (err: any) {
            console.error('[DeepgramStreaming] Send error:', err?.message);
        }
    }

    /**
     * Fault drill (harness only; main.ts calls it only past the drill gate). Each fault goes down the path the real
     * one takes: a closed socket, a socket that says nothing, a handshake with no answer, a refusal.
     */
    public drill(kind: SttDrillKind): void {
        if (!this.live || !this.isOpen) { console.log(`[Drill] ${kind} skipped: socket not open`); return; }
        console.log(`[Drill] ${kind}`);
        if (kind === 'stt-mute') { this.mutedSocket = this.live; return; }
        this.hangNext = kind === 'stt-hang';
        this.abandonSocket();
        if (kind === 'stt-refuse') {
            this.refused = true;
            this.emit('error', this.refusal('401', 'drill'));
        }
        this.emit('reconnecting');
        this.scheduleReconnect();
    }

    private refusal(status: string, message: string): Error {
        return Object.assign(new Error(`${status} Deepgram refused: check key or credit (${message})`), { refused: true });
    }

    private connect(): void {
        if (this.isConnecting) return;
        this.isConnecting = true;
        this.refused = false;

        console.log(`[DeepgramStreaming] Connecting (rate=${this.sampleRate}, ch=${this.numChannels}, lang=${this.languageCode})...`);

        try {
            const { createClient, LiveTranscriptionEvents } = require('@deepgram/sdk');

            const deepgram = createClient(this.apiKey);

            // Roster terms Deepgram measurably loses — "the tie rule" became "the Thai rule"
            // and produced the only wrong answer of flight s50j. English-only; see
            // deepgramKeyterms.ts for each term's provenance.
            const keyterm = keytermsFor(this.languageCode);
            const live = deepgram.listen.live({
                model: 'nova-3',
                language: this.languageCode,
                smart_format: true,
                interim_results: true,
                encoding: 'linear16',
                sample_rate: this.sampleRate,
                channels: this.numChannels,
                endpointing: 300,
                utterance_end_ms: 1000,
                vad_events: true,
                ...(keyterm ? { keyterm: [...keyterm] } : {}),
            });
            if (keyterm) console.log(`[DeepgramStreaming] keyterm prompting: ${keyterm.length} terms`);
            this.live = live;
            const hung = this.hangNext;
            this.hangNext = false;
            const deaf = (): boolean => this.mutedSocket === live;
            if (this.handshakeTimer) clearTimeout(this.handshakeTimer);
            this.handshakeTimer = setTimeout(() => {
                this.handshakeTimer = null;
                if (this.live !== live || this.isOpen) return;
                console.error(`[DeepgramStreaming] handshake unanswered after ${HANDSHAKE_TIMEOUT_MS} ms`);
                this.abandonSocket();
                this.emit('error', new Error('Deepgram handshake timed out'));
                if (!this.shouldReconnect) return;
                this.emit('reconnecting');
                this.scheduleReconnect();
            }, HANDSHAKE_TIMEOUT_MS);
            // Every handler below belongs to THIS socket. stop() and restartStream()
            // replace `this.live` but cannot detach handlers already attached, so a
            // replaced socket's Open/Close/Error must not touch the instance. Measured
            // 2026-09-05 (after6): the first sample-rate restart left socket A's
            // handlers live; A's close marked the live socket B closed, cleared B's
            // keepalive and reconnected, orphaning B — which the server closed 12 s
            // later with 1011, and that close orphaned C: one 1011 every 12.1 s for
            // the whole hour (308 closes), each dropping the audio the orphan held.
            const stale = (): boolean => this.live !== live;
            // The boundary repair belongs to THIS socket, like the handlers: a restart's new socket
            // starts with no remembered cut, so nothing is ever repaired across a reconnect. English
            // sockets only (the test keytermsFor uses): the rule compares ASCII tokens, and mangled
            // Spanish and Turkish text in the 2026-09-29 spec review; any other language, and
            // 'multi', passes through untouched.
            const boundaryRepair = isEnglishLanguage(this.languageCode) ? createBoundaryRepair() : null;
            // D2 provenance, per socket like the repair (a restart's socket starts empty; a replaced
            // socket's closure never touches it): when the words of the next final first showed as an
            // interim (onsetAt), and when that interim's text last changed (changedAt). A final carries
            // both so the turn machine can tell a stalled interim's late final from a new utterance.
            // Text is compared raw interim vs raw final (before boundaryRepair rewrites the final), by words.
            let onsetAt: number | null = null;
            let changedAt = 0;
            let lastInterimWords = '';
            const wordsOf = (t: string): string => (t.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? []).join(' ');

            live.on(LiveTranscriptionEvents.Open, () => {
                if (hung) return;
                if (stale()) {
                    console.log('[DeepgramStreaming] Stale socket opened after a restart — closing it');
                    try { live.requestClose(); } catch { }
                    return;
                }
                this.isConnecting = false;
                if (this.handshakeTimer) { clearTimeout(this.handshakeTimer); this.handshakeTimer = null; }
                console.log('[DeepgramStreaming] Connected');
                this.sockSeq++;
                this.sockOpenedAt = Date.now();
                this.sockChunks = 0; this.sockBytes = 0; this.sockKeepAlives = 0;
                this.sockLastSendAt = this.sockOpenedAt; this.sockLastReadyState = 'n/a'; this.sockNotOpenWrites = 0;
                this.segmentChunks = 0;
                this.overflowed = false;
                this.setOpen(true);
                this.armVoiceWatch();

                // Register Transcript inside Open per SDK README pattern
                live.on(LiveTranscriptionEvents.Transcript, (data: any) => {
                    try {
                        if (deaf()) return;
                        if (!stale()) this.onAlive(data?.is_final === true);
                        const alt = data.channel?.alternatives?.[0];
                        const transcript = alt?.transcript;
                        const isFinal = data.is_final ?? false;
                        // Own line, directly above the Transcript event line (whose exact shape offline scanners parse):
                        // from_finalize says whether a prompt final answered our Finalize or came from ordinary endpointing.
                        console.log(`[DeepgramStreaming] transcript flags is_final=${isFinal} speech_final=${data.speech_final === true} from_finalize=${data.from_finalize === true}`);
                        console.log(`[DeepgramStreaming] Transcript event — isFinal=${isFinal}, text="${transcript ?? '(empty)'}"`);
                        if (!transcript) {
                            // An empty FINAL is a pause (median 187 per run log): a cut remembered
                            // before it must not be glued onto the next utterance. Empty interims are
                            // not (they are frequent and can precede a segment's words).
                            if (isFinal) { boundaryRepair?.clear(); onsetAt = null; lastInterimWords = ''; }
                            return;
                        }
                        const now = Date.now();
                        const words = wordsOf(transcript);
                        let provenance: { onsetAt: number; textSinceAt: number } | undefined;
                        if (!isFinal) {
                            if (onsetAt === null) onsetAt = now;
                            if (words !== lastInterimWords) { changedAt = now; lastInterimWords = words; }
                        } else {
                            if (onsetAt !== null) provenance = { onsetAt, textSinceAt: words === lastInterimWords ? changedAt : now };
                            onsetAt = null; lastInterimWords = '';
                        }
                        // Deepgram sometimes finalizes short of its own interim and resumes one word
                        // later; the word is in no final. Measured 2026-09-29: 25 repaired losses in
                        // the non-holdout logs, all 25 true to the script (the measured precision; 25
                        // is a floor on the losses), Deepgram lost a word in 6 of 20 seam1 plays;
                        // the rule lives in deepgramBoundaryRepair. speech_final = Deepgram heard the
                        // utterance end at this final, so it leaves no cut (never logged: its in-app
                        // effect is unmeasured).
                        const repaired = boundaryRepair?.onTranscript(transcript, isFinal, Date.now(), data.speech_final === true);
                        if (repaired?.restored) {
                            // interview60.turns-finals.mjs pairs this line with the final logged just above it: keep the two adjacent
                            console.log(`[DeepgramStreaming] boundary repair: restored "${repaired.restored.join(' ')}" before "${transcript.slice(0, 40)}"`);
                        }
                        this.emit('transcript', {
                            text: repaired?.text ?? transcript,
                            isFinal,
                            confidence: alt?.confidence ?? 1.0,
                            ...provenance,
                        });
                    } catch (err) {
                        console.error('[DeepgramStreaming] Parse error:', err);
                    }
                });

                // vad_events / utterance_end_ms are requested in the connect options
                // above; until 2026-09-09 nobody listened. The interviewer turn logs
                // them beside its own VAD (a calibration signal, not a decision input).
                live.on(LiveTranscriptionEvents.SpeechStarted, () => { if (!stale() && !deaf()) { this.onAlive(); this.emit('speech-started', { at: Date.now() }); } });
                // An UtteranceEnd is a pause for the boundary repair too (its state is this socket's own).
                live.on(LiveTranscriptionEvents.UtteranceEnd, () => { boundaryRepair?.clear(); if (!stale() && !deaf()) { this.onAlive(); this.emit('utterance-end', { at: Date.now() }); } });

                // Flush buffered audio
                const buffered = this.buffer.splice(0);
                for (const chunk of buffered) {
                    try { live.send(chunk); } catch { }
                }
                if (buffered.length > 0) {
                    console.log(`[DeepgramStreaming] Flushed ${buffered.length} buffered chunks`);
                }

                // "Any kind" for the silence watch: the other message types too.
                for (const ev of [LiveTranscriptionEvents.Metadata, LiveTranscriptionEvents.Unhandled]) {
                    if (ev) live.on(ev, () => { if (!stale() && !deaf()) this.onAlive(); });
                }

                // SDK keepAlive() every 8s prevents idle timeout (per Deepgram docs)
                this.keepAliveInterval = setInterval(() => {
                    if (this.isOpen) {
                        try { this.live?.keepAlive(); } catch { }
                        this.sockKeepAlives++;
                    }
                }, KEEPALIVE_INTERVAL_MS);

                // Reset backoff only after 5s of stable connection
                setTimeout(() => {
                    if (this.isOpen) { this.reconnectAttempts = 0; this.gaveUp = false; }
                }, 5000);
            });

            live.on(LiveTranscriptionEvents.Error, (err: any) => {
                if (stale()) return;
                console.error('[DeepgramStreaming] Error:', err);
                // Under Electron's Node the SDK hands over a plain event object; String() of it loses the message.
                const message: string = err?.message || err?.error?.message || String(err);
                const status = /Unexpected server response: (40[123])\b/.exec(message)?.[1];
                if (status) {
                    this.refused = true;
                    this.emit('error', this.refusal(status, message));
                    return;
                }
                this.emit('error', err instanceof Error ? err : new Error(message));
            });

            live.on(LiveTranscriptionEvents.Close, (event: any) => {
                const code = event?.code ?? 'unknown';
                const reason = event?.reason || '(empty)';
                if (stale()) {
                    console.log(`[DeepgramStreaming] Stale socket closed (code=${code}) — ignored`);
                    return;
                }
                console.log(`[DeepgramStreaming] Closed (code=${code}, reason=${reason})`);
                if (this.sockOpenedAt) {
                    const now = Date.now();
                    console.log(`[DeepgramStreaming] socket #${this.sockSeq} lived ${((now - this.sockOpenedAt) / 1000).toFixed(1)}s — ${this.sockChunks} chunks / ${this.sockBytes} bytes to send() after the flush, ${this.sockKeepAlives} keepalive ticks, last send ${((now - this.sockLastSendAt) / 1000).toFixed(1)}s before close, readyState at last write=${this.sockLastReadyState}, writes while not open=${this.sockNotOpenWrites}`);
                    this.sockOpenedAt = 0;
                }

                this.isConnecting = false;
                // A 1000 close in a quiet spell loses nothing: what follows is buffered for the next socket.
                const inFlight = code !== 1000 || this.voiceOn || this.stopWatch !== null;
                this.clearTimers();
                this.setOpen(false);
                if (this.shouldReconnect && inFlight) this.emit('lost');

                if (this.shouldReconnect && code !== 1000) {
                    this.emit('reconnecting');
                    this.scheduleReconnect();
                }
            });

        } catch (err: any) {
            console.error('[DeepgramStreaming] Initialization error:', err?.message);
            this.isConnecting = false;
            if (this.shouldReconnect) this.scheduleReconnect();
        }
    }

    private scheduleReconnect(): void {
        if (!this.shouldReconnect || this.reconnectTimer) return;

        // Discard stale buffered audio — replaying seconds-old audio on reconnect
        // overwhelms Deepgram's real-time endpoint and causes EPIPE storms.
        this.discardBuffered(true);

        let delay: number;
        if (this.refused) {
            delay = REFUSED_RETRY_MS;
            console.log(`[DeepgramStreaming] Refused — retrying in ${delay}ms`);
        } else if (this.reconnectAttempts >= RECONNECT_MAX_ATTEMPTS) {
            delay = GAVE_UP_RETRY_MS;
            if (!this.gaveUp) {
                this.gaveUp = true;
                console.error(`[DeepgramStreaming] Max reconnect attempts reached — giving up, retrying every ${delay}ms`);
                this.emit('gave-up');
                this.emit('error', new Error('DeepgramStreamingSTT: max reconnect attempts exceeded'));
            }
        } else {
            delay = Math.min(
                RECONNECT_BASE_DELAY_MS * Math.pow(2, this.reconnectAttempts),
                RECONNECT_MAX_DELAY_MS
            );
            this.reconnectAttempts++;
            console.log(`[DeepgramStreaming] Reconnecting in ${delay}ms (attempt ${this.reconnectAttempts}/${RECONNECT_MAX_ATTEMPTS})...`);
        }

        this.reconnectTimer = setTimeout(() => {
            this.reconnectTimer = null;
            this.discardBuffered(true);   // what piled up during the wait is as stale as what was dropped above
            if (this.shouldReconnect) this.connect();
        }, delay);
    }

    private clearTimers(): void {
        if (this.reconnectTimer) {
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = null;
        }
        if (this.keepAliveInterval) {
            clearInterval(this.keepAliveInterval);
            this.keepAliveInterval = null;
        }
        if (this.handshakeTimer) { clearTimeout(this.handshakeTimer); this.handshakeTimer = null; }
        if (this.stopWatch) { clearTimeout(this.stopWatch); this.stopWatch = null; }
        this.laterStop = null;
        this.clearVoiceWatch();
    }
}
