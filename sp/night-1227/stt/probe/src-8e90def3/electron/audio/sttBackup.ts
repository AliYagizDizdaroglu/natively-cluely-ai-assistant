/**
 * Deepgram backup (design 2026-12-26, "Handover"): when Deepgram misses an utterance, the raw transcript
 * 4 Live already made of it enters in its place. Decided per utterance, never by switching modes. Pure:
 * no Electron, clock injected. It also owns the one status line of the System Audio card.
 */

import type { EventEmitter } from 'events';

export interface BackupSegment { text: string; isFinal: boolean; confidence: number }
export type BackupReason = 'socket-down' | 'socket-broke' | 'silent';
export interface Takeover { reason: BackupReason; dgWords: number; liveWords: number; addedWords: number }
export interface BackupStatus { state: 'reconnecting' | 'failed'; note: string }
export interface SttBackupOpts {
    /** Words that enter as an ordinary Deepgram final: 4 Live's, or a held final released. */
    deliver: (segment: BackupSegment) => void;
    onTakeover: (t: Takeover) => void;
    /** The line changed; null = Deepgram is back (or there is nothing to say). */
    onStatus: (s: BackupStatus | null) => void;
    now: () => number;
    setTimer: (fn: () => void, ms: number) => () => void;
}

const UTTERANCE_GAP_MS = 800;   // 4 Live's own silenceDurationMs: a shorter pause does not end its utterance
const TEXT_MIN_AFTER_STOP_MS = 500;   // its text cannot belong to an utterance that stopped more recently (typical 1.1 s)
const HELD_FOR_MS = 3000;       // held Deepgram finals are used if 4 Live delivers nothing by then
const FORGET_MS = 4000;         // an utterance 4 Live never wrote down (noise, or it missed it)
const WAIT_CAP_MS = 8000;       // a text waiting for a reply or the silence rule that never come
const AFTER_TAKEOVER_MS = 3000; // Deepgram's late finals of a taken utterance are dropped this long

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
    replied: boolean;                // Deepgram answered after the voice stopped
    taken: boolean;                  // 4 Live's words are in; Deepgram's late ones are not wanted
    pending: string | null;          // 4 Live's text, waiting for Deepgram's reply or the silence rule
    finals: string[];                // Deepgram's finals that already entered
    held: BackupSegment[];
    cancel?: () => void;
}

export class SttBackup {
    private open = false;
    private up = false;              // the 4 Live session
    private dg: 'ok' | 'reconnecting' | 'refused' = 'ok';
    private list: Utterance[] = [];
    private lastAliveAt = -1;
    private downAt = -1;
    private lastHeardAt = 0;
    private loose: string[] = [];    // finals outside any utterance (no app detector: suggest mode)
    private shown = '';

    constructor(private readonly o: SttBackupOpts) { }

    /** Listens to a DeepgramStreamingSTT's health events. Finals go through final(), from the app's handler. */
    attach(stt: EventEmitter): void {
        stt.on('socket', (s: { open: boolean }) => this.socket(s.open));
        stt.on('alive', () => this.alive());
        stt.on('silent', () => { this.down('silent'); this.health('reconnecting'); });
        stt.on('reconnecting', () => this.health('reconnecting'));
        stt.on('error', (e: Error & { refused?: boolean }) => { if (e?.refused) this.health('refused'); });
        stt.on('transcript', (s: { text: string }) => { if (this.open && s.text.trim()) this.health('ok'); });
    }

    status(): BackupStatus | null {
        if (this.dg === 'ok') return null;
        if (!this.up) return { state: 'failed', note: 'No transcript' };
        return this.dg === 'refused'
            ? { state: 'failed', note: 'Deepgram refused: check key or credit. 4 Live is supplying the words' }
            : { state: 'reconnecting', note: 'Deepgram reconnecting, 4 Live is supplying the words' };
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
                if (!this.open) u.broke ??= 'socket-down';   // it may have dropped in the pause, after an answered stop
                return;
            }
            this.list.push({ from: at, to: null, broke: this.open ? null : 'socket-down', replied: false, taken: false, pending: null, finals: [], held: [] });
            return;
        }
        if (!u || u.to !== null) return;
        u.to = at;
        if (!u.broke && this.lastAliveAt > at) u.replied = true;
        if (u.replied) u.pending = null;
        this.expire(u, u.pending !== null ? WAIT_CAP_MS : u.held.length ? HELD_FOR_MS : FORGET_MS);
    }

    /** A Deepgram final about to enter. True: held (or dropped), the caller must not process it now. */
    final(segment: BackupSegment): boolean {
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
            if (this.open && this.downAt < since) return;
            this.send(loose.join(' '), text, this.open ? 'socket-broke' : 'socket-down');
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
        this.dg = 'ok';
        this.announce();
    }

    private clear(): void {
        for (const u of this.list) u.cancel?.();
        this.list = [];
        this.loose = [];
        this.lastHeardAt = this.o.now();
    }

    private socket(open: boolean): void {
        this.open = open;
        // A refused key that opens again is no longer refused: a later drop is an ordinary one.
        if (open && this.dg === 'refused') this.dg = 'reconnecting';
        if (!open) this.down('socket-broke');
    }

    private alive(): void {
        const now = this.o.now();
        this.lastAliveAt = now;
        for (const u of this.list) {
            if (u.broke || u.to === null || now <= u.to) continue;
            u.replied = true;
            u.pending = null;
        }
    }

    private down(reason: BackupReason): void {
        this.downAt = this.o.now();
        for (const u of [...this.list]) {
            if (u.replied || u.taken) continue;
            u.broke ??= reason;
            if (u.pending !== null) this.take(u, u.pending);
        }
    }

    private health(dg: 'ok' | 'reconnecting' | 'refused'): void {
        if (this.dg === 'refused' && dg === 'reconnecting') return;
        this.dg = dg;
        this.announce();
    }

    private announce(): void {
        const s = this.status();
        const key = s ? s.note : '';
        if (key === this.shown) return;
        this.shown = key;
        this.o.onStatus(s);
    }

    private take(u: Utterance, text: string): void {
        this.send(u.finals.join(' '), text, u.broke!);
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
        this.o.deliver({ text: added, isFinal: true, confidence: 1 });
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
