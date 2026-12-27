/**
 * Deepgram backup (design 2026-12-26, "Handover"): when Deepgram misses an utterance, the raw transcript
 * 4 Live already made of it enters in its place. Decided per utterance, never by switching modes. Pure:
 * no Electron, clock injected. It also owns the one status line of the System Audio card.
 */

import type { EventEmitter } from 'events';

/** `continues`: these words finish a question Deepgram had the start of. */
export interface BackupSegment { text: string; isFinal: boolean; confidence: number; continues?: boolean }
export type BackupReason = 'socket-down' | 'socket-broke' | 'silent';
export interface Takeover { reason: BackupReason; dgWords: number; liveWords: number; addedWords: number }
export interface BackupStatus { state: 'reconnecting' | 'failed'; note: string; standIn?: boolean }   // standIn: red, but words still arrive
export interface SttBackupOpts {
    /** Words that enter as an ordinary Deepgram final: 4 Live's, or a held final released. */
    deliver: (segment: BackupSegment) => void;
    onTakeover: (t: Takeover) => void;
    /** The line changed; null = Deepgram is back (or there is nothing to say). */
    onStatus: (s: BackupStatus | null) => void;
    /** No message for 6 s after a voice stop or a socket's opening, or for 12 s after its latest one. */
    onMute?: () => void;
    now: () => number;
    setTimer: (fn: () => void, ms: number) => () => void;
}

const UTTERANCE_GAP_MS = 800;   // 4 Live's own silenceDurationMs: a shorter pause does not end its utterance
const TEXT_MIN_AFTER_STOP_MS = 500;   // its text cannot belong to an utterance that stopped more recently (typical 1.1 s)
const HELD_FOR_MS = 3000;       // held Deepgram finals are used if 4 Live delivers nothing by then
const FORGET_MS = 4000;         // an utterance 4 Live never wrote down (noise, or it missed it)
const WAIT_CAP_MS = 12000;      // a text waiting for a final or a failure that never comes; past the 10 s handshake limit
const UNANSWERED_AGE_MS = 2500; // a stop this old was covered by the unanswered one (3 s after the detector's edge)
const LATE_FLUSH_MS = 10000;    // after a takeover, Deepgram's own late copy of the same words is dropped this long
const AFTER_TAKEOVER_MS = 3000; // Deepgram's late finals of a taken utterance are dropped this long
const MUTE_AFTER_MS = 6000;     // nothing since a stop or an opening: the silence watch's 3 s, then the late finals' 3 s
const QUIET_AFTER_MS = 12000;   // nothing since a message: healthy gaps reach 1.7 s in speech, 9.5 s in quiet (17 flights, 2026-12-27)

const WORD = /[\p{L}\p{N}']+/gu;
const wordsOf = (t: string): string[] => t.toLowerCase().match(WORD) ?? [];

/** What `live` adds after Deepgram's last three or more words; all of it when they are not found (a repeat harms less than a lost half). */
export function mergeHeard(dg: string, live: string): string {
    const d = wordsOf(dg);
    const found = [...live.matchAll(WORD)];
    const l = found.map((m) => m[0].toLowerCase());
    for (let k = d.length; k >= 3; k--) {
        const tail = d.slice(-k);
        for (let i = 0; i + k <= l.length; i++) {
            if (!tail.every((w, j) => w === l[i + j])) continue;
            const last = found[i + k - 1];
            return live.slice(last.index! + last[0].length).replace(/^[^\p{L}\p{N}]+/u, '');
        }
    }
    return live;
}

interface Utterance {
    from: number;
    to: number | null;               // null while the voice is on
    broke: BackupReason | null;      // set: Deepgram did not hear it whole, the utterance is 4 Live's
    replied: boolean;                // a Deepgram final came after the voice stopped
    taken: boolean;                  // 4 Live's words are in; Deepgram's late ones are not wanted
    pending: string | null;          // 4 Live's text, waiting for Deepgram's reply or the silence rule
    finals: string[];                // Deepgram's finals that already entered
    held: BackupSegment[];
    cancel?: () => void;
}

export class SttBackup {
    private open = false;
    private up = false;              // the 4 Live session
    private expected = false;        // 4 Live is part of this meeting (Live mode on)
    private dg: 'ok' | 'reconnecting' | 'gave-up' | 'refused' = 'ok';
    private failed = false;          // the socket failed and none has opened since
    private list: Utterance[] = [];
    private lastFinalAt = -1;
    private downAt = -1;
    private answeredFrom = 0;        // the onset of the last utterance Deepgram answered
    private taken: { words: string[]; at: number }[] = [];
    private dropBacklog: () => void = () => { };
    private lastHeardAt = 0;
    private loose: string[] = [];    // finals outside any utterance (no app detector: suggest mode)
    private shown = '';
    private cancelMute?: () => void;

    constructor(private readonly o: SttBackupOpts) { }

    /** Listens to a DeepgramStreamingSTT's health events. Finals go through final(), from the app's handler. */
    attach(stt: EventEmitter): void {
        this.dropBacklog = () => (stt as { dropBacklog?: () => void }).dropBacklog?.();
        stt.on('socket', (s: { open: boolean }) => this.socket(s.open));
        stt.on('lost', () => { this.failed = true; this.down('socket-broke'); });
        stt.on('alive', (a: { final?: boolean }) => { this.armMute(QUIET_AFTER_MS); if (a.final) this.answered(); });
        stt.on('unanswered', () => this.unanswered());
        stt.on('silent', () => { this.down('silent'); this.health('reconnecting'); });
        stt.on('reconnecting', () => this.health('reconnecting'));
        stt.on('gave-up', () => this.health('gave-up'));
        stt.on('error', (e: Error & { refused?: boolean }) => { if (e?.refused) this.health('refused'); });
        stt.on('transcript', (s: { text: string }) => { if (this.open && s.text.trim()) this.health('ok'); });
    }

    /** Amber while Deepgram is merely away; red when nothing will come back by itself and nothing stands in. */
    status(): BackupStatus | null {
        if (this.dg === 'ok') return null;
        const red = (note: string): BackupStatus => ({ state: 'failed', note });
        const amber = (note: string): BackupStatus => ({ state: 'reconnecting', note });
        if (this.dg === 'refused') {
            if (this.up) return { ...red('Deepgram refused: check key or credit. 4 Live is supplying the words'), standIn: true };
            return red(this.expected ? 'No transcript' : 'Deepgram refused: check key or credit');
        }
        if (this.up) return amber('Deepgram reconnecting, 4 Live is supplying the words');
        return this.dg === 'gave-up' && this.expected ? red('No transcript') : amber('Deepgram reconnecting');
    }

    /** Whether 4 Live is part of this meeting at all. */
    expect(expected: boolean): void {
        this.expected = expected;
        this.announce();
    }

    liveUp(up: boolean): void {
        if (this.up === up) return;
        this.up = up;
        if (!up) for (const u of this.list) { this.release(u); u.pending = null; }
        this.announce();
    }

    /** The app's own detector: the interviewer's voice started or stopped, at `at`. */
    voice(speaking: boolean, at: number): void {
        const u = this.list[this.list.length - 1];
        if (speaking) {
            if (u && !u.taken && (u.to === null || at - u.to < UTTERANCE_GAP_MS)) {
                u.cancel?.(); u.to = null; u.replied = false;
                if (this.failed) u.broke ??= 'socket-down';   // it may have dropped in the pause, after an answered stop
                return;
            }
            this.list.push({ from: at, to: null, broke: this.failed ? 'socket-down' : null, replied: false, taken: false, pending: null, finals: [], held: [] });
            return;
        }
        if (!u || u.to !== null) return;
        u.to = at;
        this.armMute();
        if (!u.broke && this.lastFinalAt > at) { u.replied = true; u.pending = null; this.answeredFrom = u.from; }
        this.expire(u, u.pending !== null ? WAIT_CAP_MS : u.held.length ? HELD_FOR_MS : FORGET_MS);
    }

    /** A Deepgram final about to enter. True: held (or dropped), the caller must not process it now. */
    final(segment: BackupSegment): boolean {
        this.answered();
        if (this.isLateCopy(segment.text)) return true;
        const u = this.list[this.list.length - 1];
        if (!u) { this.loose.push(segment.text); return false; }
        if (u.taken) return true;
        if (u.broke && this.up) {
            u.held.push(segment);
            if (u.to !== null) this.expire(u, u.to + HELD_FOR_MS - this.o.now());
            return true;
        }
        u.finals.push(segment.text);
        return false;
    }

    /** 4 Live's raw transcript of what it just heard. */
    heard(text: string): void {
        if (!text.trim()) return;
        const now = this.o.now();
        const since = this.lastHeardAt;
        const loose = this.loose.splice(0);
        this.lastHeardAt = now;
        if (!this.list.length) {
            // Nothing failed since the last text, or Deepgram answered a whole utterance after it did.
            if (!this.failed && this.downAt < Math.max(since, this.answeredFrom)) return;
            this.send(loose.join(' '), text, this.failed ? 'socket-down' : 'socket-broke');
            return;
        }
        let i = this.list.length - 1;
        while (i >= 0 && !(this.list[i].to !== null && now - this.list[i].to! >= TEXT_MIN_AFTER_STOP_MS)) i--;
        const u = this.list[i < 0 ? this.list.length - 1 : i];
        // Earlier utterances Deepgram lost and nothing wrote down yet: this text is their last chance.
        const older = this.list.splice(0, this.list.indexOf(u));
        for (const o of older) {
            o.cancel?.();
            if (!u.broke || !o.broke) { this.release(o); continue; }
            u.finals.unshift(...o.finals); u.held.unshift(...o.held);
        }
        if (u.broke) { this.take(u, text); return; }
        if (u.replied) { this.forget(u); return; }   // the healthy case
        u.pending = u.pending === null ? text : `${u.pending} ${text}`;
        if (u.to !== null) this.expire(u, WAIT_CAP_MS);
    }

    /** Mode change: nothing held is lost, and the line stays. */
    flush(): void {
        for (const u of this.list) this.release(u);
        this.clear();
    }

    /** Meeting end: all of it goes, the line too. */
    reset(): void {
        this.clear();
        this.failed = false;
        this.dg = 'ok';
        this.announce();
    }

    private clear(): void {
        for (const u of this.list) u.cancel?.();
        this.cancelMute?.();
        this.list = [];
        this.loose = [];
        this.taken = [];
        this.lastHeardAt = this.o.now();
    }

    private socket(open: boolean): void {
        this.open = open;
        if (!open) return;   // closed alone is no failure: 'lost' says so (a config restart loses nothing)
        this.failed = false;
        this.dg = 'ok';
        this.announce();
        this.armMute();
    }

    /** While the socket is failed, 4 Live's words are delivered without it; its successor's opening arms again. */
    private armMute(ms = MUTE_AFTER_MS): void {
        this.cancelMute?.();
        if (this.o.onMute) this.cancelMute = this.o.setTimer(() => { if (!this.failed) this.o.onMute!(); }, ms);
    }

    /** A final of Deepgram: every stopped utterance it still had whole is answered. */
    private answered(): void {
        const now = this.o.now();
        this.lastFinalAt = now;
        for (const u of this.list) {
            if (u.broke || u.to === null || now <= u.to) continue;
            u.replied = true;
            u.pending = null;
            this.answeredFrom = u.from;
        }
    }

    /** One voice stop got no message: 4 Live's text stands in for what had stopped by then. Nothing else changes. */
    private unanswered(): void {
        const now = this.o.now();
        for (const u of [...this.list]) {
            if (u.replied || u.taken || u.to === null || now - u.to < UNANSWERED_AGE_MS) continue;
            u.broke ??= 'silent';
            if (u.pending !== null) this.take(u, u.pending);
        }
    }

    private isLateCopy(text: string): boolean {
        const now = this.o.now();
        this.taken = this.taken.filter((t) => now - t.at < LATE_FLUSH_MS);
        const w = wordsOf(text);
        if (w.length < 2) return false;
        const run = w.join(' ');
        // Flushed audio is the latest part of what was taken, so two words must end it; three may stand anywhere in it.
        return this.taken.some((t) => ` ${t.words.join(' ')} `.endsWith(` ${run} `) || (w.length >= 3 && ` ${t.words.join(' ')} `.includes(` ${run} `)));
    }

    private down(reason: BackupReason): void {
        this.downAt = this.o.now();
        for (const u of [...this.list]) {
            if (u.replied || u.taken) continue;
            u.broke ??= reason;
            if (u.pending !== null) this.take(u, u.pending);
        }
    }

    private health(dg: 'ok' | 'reconnecting' | 'gave-up' | 'refused'): void {
        // Refused and given up stay until a socket opens: their retries do not soften them.
        if ((this.dg === 'refused' || this.dg === 'gave-up') && dg === 'reconnecting') return;
        this.dg = dg;
        this.announce();
    }

    private announce(): void {
        const s = this.status();
        const key = s ? `${s.state} ${s.note}` : '';
        if (key === this.shown) return;
        this.shown = key;
        this.o.onStatus(s);
    }

    private take(u: Utterance, text: string): void {
        this.send(u.finals.join(' '), text, u.broke!);
        if (u.to !== null && u === this.list[this.list.length - 1]) this.dropBacklog();
        u.pending = null;
        u.held = [];
        if (u.to === null) { u.finals = []; return; }   // cut while the voice is on: the rest is still to come
        u.taken = true;
        this.expire(u, AFTER_TAKEOVER_MS);
    }

    private send(dg: string, live: string, reason: BackupReason): void {
        const added = mergeHeard(dg, live);
        if (!added) return;
        this.o.onTakeover({ reason, dgWords: wordsOf(dg).length, liveWords: wordsOf(live).length, addedWords: wordsOf(added).length });
        this.taken.push({ words: wordsOf(live), at: this.o.now() });
        // Deepgram had the start and 4 Live finishes it: one question, even if the start was already answered.
        this.o.deliver({ text: added, isFinal: true, confidence: 1, ...(added !== live ? { continues: true } : {}) });
    }

    private release(u: Utterance): void {
        for (const s of u.held.splice(0)) { u.finals.push(s.text); this.o.deliver(s); }
    }

    private forget(u: Utterance): void {
        u.cancel?.();
        this.list = this.list.filter((x) => x !== u);
    }

    private expire(u: Utterance, ms: number): void {
        u.cancel?.();
        u.cancel = this.o.setTimer(() => { this.release(u); this.forget(u); }, Math.max(0, ms));
    }
}
