import { describe, it, expect, vi, beforeEach, afterEach, afterAll } from 'vitest';

// Deepgram repairs (design 2026-12-26, step 1). Same fake-SDK technique as
// DeepgramStreamingSTT.staleSocket.test.ts (vi.mock does not reach require()).
type Handler = (...a: any[]) => void;
interface FakeLive {
    handlers: Record<string, Handler[]>;
    sent: any[];
    finalizes: number;
    disconnects: number;
    on: (ev: string, cb: Handler) => void;
    send: (d: any) => void;
    keepAlive: () => void;
    finalize: () => void;
    requestClose: () => void;
    disconnect: () => void;
    getReadyState: () => number;
    fire: (ev: string, ...args: any[]) => void;
}
const lives: FakeLive[] = [];
function makeLive(): FakeLive {
    const live: FakeLive = {
        handlers: {}, sent: [], finalizes: 0, disconnects: 0,
        on(ev, cb) { (this.handlers[ev] ??= []).push(cb); },
        send(d) { this.sent.push(d); },
        keepAlive() { },
        finalize() { this.finalizes++; },
        requestClose() { },
        disconnect() { this.disconnects++; },
        getReadyState: () => 1,
        fire(ev, ...args) { (this.handlers[ev] ?? []).forEach((h: Handler) => h(...args)); },
    };
    lives.push(live);
    return live;
}
const deepgramPath = require.resolve('@deepgram/sdk');
const priorDeepgramCacheEntry = require.cache[deepgramPath];
require.cache[deepgramPath] = {
    id: deepgramPath,
    filename: deepgramPath,
    loaded: true,
    exports: {
        createClient: () => ({ listen: { live: () => makeLive() } }),
        LiveTranscriptionEvents: { Open: 'open', Close: 'close', Error: 'error', Transcript: 'Results', SpeechStarted: 'SpeechStarted', UtteranceEnd: 'UtteranceEnd' },
    },
    children: [],
    paths: [],
} as any;

import { DeepgramStreamingSTT } from './DeepgramStreamingSTT';

const CHUNK = Buffer.alloc(640);
const last = () => lives[lives.length - 1];
const result = (text: string, isFinal = true) => ({ is_final: isFinal, channel: { alternatives: [{ transcript: text, confidence: 0.9 }] } });
// What the SDK really hands the Error handler under Electron's Node (probed 2026-12-26): a plain object, not an Error.
const errorEvent = (message: string) => ({ type: 'error', message, error: new Error(message) });

let log: string[];
beforeEach(() => {
    lives.length = 0;
    log = [];
    vi.spyOn(console, 'log').mockImplementation((...a: any[]) => { log.push(a.join(' ')); });
    vi.spyOn(console, 'error').mockImplementation((...a: any[]) => { log.push(a.join(' ')); });
    vi.useFakeTimers();
});
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });
afterAll(() => {
    if (priorDeepgramCacheEntry) require.cache[deepgramPath] = priorDeepgramCacheEntry;
    else delete require.cache[deepgramPath];
});

function make() {
    const stt = new DeepgramStreamingSTT('key');
    const seen = { errors: [] as any[], reconnecting: 0, silent: 0, socket: [] as boolean[], alive: 0, transcripts: [] as any[] };
    stt.on('error', (e: any) => seen.errors.push(e));
    stt.on('reconnecting', () => seen.reconnecting++);
    stt.on('silent', () => seen.silent++);
    stt.on('alive', () => seen.alive++);
    stt.on('socket', (s: any) => seen.socket.push(s.open));
    stt.on('transcript', (t: any) => seen.transcripts.push(t));
    stt.start();
    return { stt, seen };
}
function open() {
    const m = make();
    lives[0].fire('open');
    return m;
}
/** Feeds one 20 ms chunk every 20 ms for `ms`. */
function feed(stt: DeepgramStreamingSTT, ms: number) {
    for (let t = 0; t < ms; t += 20) { stt.write(CHUNK); vi.advanceTimersByTime(20); }
}
function refuse(live: FakeLive, code = 401) {
    live.fire('error', errorEvent(`Unexpected server response: ${code}`));
    live.fire('close', { code: 1006, reason: '' });
}

describe('1. the real error is passed on; a refusal is marked and retried every 60 s', () => {
    it('a plain-object error keeps its message', () => {
        const { seen } = make();
        lives[0].fire('error', errorEvent('Unexpected server response: 503'));
        expect(seen.errors).toHaveLength(1);
        expect(seen.errors[0]).toBeInstanceOf(Error);
        expect(seen.errors[0].message).toBe('Unexpected server response: 503');
        expect(seen.errors[0].refused).toBeUndefined();
    });

    it.each([401, 402, 403])('%i is a refusal: status first in the message, retry at 60 s and not before', (code) => {
        const { stt, seen } = make();
        refuse(lives[0], code);
        expect(seen.errors[0].refused).toBe(true);
        expect(seen.errors[0].message.startsWith(`${code} `)).toBe(true);
        expect(seen.errors[0].message).toContain(`Unexpected server response: ${code}`);
        feed(stt, 59_000);
        expect(lives).toHaveLength(1);
        vi.advanceTimersByTime(1100);
        expect(lives).toHaveLength(2);
    });

    it('many refusals never reach "giving up" and never come faster than 60 s', () => {
        const { stt } = make();
        for (let i = 0; i < 14; i++) {
            refuse(last());
            feed(stt, 60_000);
            expect(lives).toHaveLength(i + 2);
        }
        expect(log.some((l) => l.includes('giving up'))).toBe(false);
    });

    it('after a refusal a normal drop is back on the short backoff', () => {
        const { stt } = make();
        refuse(lives[0]);
        feed(stt, 60_100);
        lives[1].fire('open');
        lives[1].fire('close', { code: 1011, reason: '' });
        vi.advanceTimersByTime(1100);
        expect(lives).toHaveLength(3);
    });
});

describe('2. a handshake with no answer fails after 10 s', () => {
    it('counts as failed: error, the socket is dropped, a retry follows', () => {
        const { stt, seen } = make();
        feed(stt, 9900);
        expect(seen.errors).toHaveLength(0);
        vi.advanceTimersByTime(200);
        expect(seen.errors).toHaveLength(1);
        expect(seen.errors[0].message).toContain('timed out');
        expect(seen.reconnecting).toBe(1);
        expect(lives[0].disconnects).toBe(1);
        vi.advanceTimersByTime(1100);
        expect(lives).toHaveLength(2);
    });

    it('the abandoned socket opening or closing later touches nothing', () => {
        const { stt, seen } = make();
        vi.advanceTimersByTime(11_100);
        lives[1].fire('open');
        lives[0].fire('open');
        lives[0].fire('close', { code: 1011, reason: '' });
        stt.write(CHUNK);
        expect(lives[1].sent).toHaveLength(1);
        expect(seen.reconnecting).toBe(1);
        vi.advanceTimersByTime(30_000);
        expect(lives).toHaveLength(2);
    });

    it('before the retry exists, the abandoned socket\'s late events are already stale', () => {
        const { seen } = make();
        vi.advanceTimersByTime(10_100);
        lives[0].fire('open');
        lives[0].fire('close', { code: 1011, reason: '' });
        lives[0].fire('error', errorEvent('late'));
        expect(seen.errors).toHaveLength(1);
        expect(seen.socket).toEqual([]);
        expect(seen.reconnecting).toBe(1);
    });

    it('a socket that opens in time, or closes first, is not timed out later', () => {
        const { seen } = make();
        vi.advanceTimersByTime(9000);
        lives[0].fire('open');
        vi.advanceTimersByTime(20_000);
        expect(seen.errors).toHaveLength(0);
        expect(lives).toHaveLength(1);
    });
});

describe('3. giving up means a retry every 30 s', () => {
    function exhaust(stt: DeepgramStreamingSTT) {
        for (let i = 0; i < 10; i++) { last().fire('close', { code: 1011, reason: '' }); vi.advanceTimersByTime(Math.min(2 ** i, 30) * 1000); }
        expect(lives).toHaveLength(11);
    }

    it('chunks never reconnect on their own; one "giving up"; one retry per 30 s', () => {
        const { stt, seen } = make();
        exhaust(stt);
        last().fire('close', { code: 1011, reason: '' });
        feed(stt, 29_000);
        expect(lives).toHaveLength(11);
        vi.advanceTimersByTime(1100);
        expect(lives).toHaveLength(12);
        last().fire('close', { code: 1011, reason: '' });
        feed(stt, 30_100);
        expect(lives).toHaveLength(13);
        expect(log.filter((l) => l.includes('giving up'))).toHaveLength(1);
        expect(seen.errors.filter((e) => e.message.includes('max reconnect attempts exceeded'))).toHaveLength(1);
    });

    it('a stable connection resets the count: the next drop retries after 1 s again', () => {
        const { stt } = make();
        exhaust(stt);
        last().fire('open');
        vi.advanceTimersByTime(5000);
        last().fire('close', { code: 1011, reason: '' });
        vi.advanceTimersByTime(1100);
        expect(lives).toHaveLength(12);
    });

    it('audio held through the wait is not replayed to the retried socket', () => {
        const { stt } = make();
        lives[0].fire('open');
        lives[0].fire('close', { code: 1011, reason: '' });
        feed(stt, 1000);                       // the retry fires at 1 s
        expect(lives).toHaveLength(2);
        stt.write(CHUNK);                      // during the handshake: kept
        lives[1].fire('open');
        expect(lives[1].sent).toHaveLength(1);
    });
});

describe('4. a close reports reconnecting; socket state is announced', () => {
    it('a 1011 close reports it once; a 1000 close does not', () => {
        const { seen } = open();
        lives[0].fire('close', { code: 1011, reason: '' });
        expect(seen.reconnecting).toBe(1);
        expect(seen.socket).toEqual([true, false]);
        vi.advanceTimersByTime(1100);
        lives[1].fire('open');
        lives[1].fire('close', { code: 1000, reason: '' });
        expect(seen.reconnecting).toBe(1);
        expect(seen.socket).toEqual([true, false, true, false]);
    });

    it('stop() announces the socket closed and reports no reconnect', () => {
        const { stt, seen } = open();
        stt.stop();
        expect(seen.socket).toEqual([true, false]);
        expect(seen.reconnecting).toBe(0);
    });
});

describe('audio thrown away is announced; an ordinary wait for a socket is not', () => {
    const lost = (stt: DeepgramStreamingSTT) => { const n = { lost: 0 }; stt.on('lost', () => n.lost++); return n; };
    it('a restart while audio is still buffered', () => {
        const { stt } = make();
        const n = lost(stt);
        stt.write(CHUNK);
        expect(n.lost).toBe(0);
        stt.setSampleRate(48000);
        expect(n.lost).toBe(1);
    });
    it('a restart with nothing buffered says nothing', () => {
        const { stt } = open();
        const n = lost(stt);
        stt.write(CHUNK);
        stt.setSampleRate(48000);
        expect(n.lost).toBe(0);
    });
    it('the buffer overflowing, once', () => {
        const { stt } = make();
        const n = lost(stt);
        for (let i = 0; i < 500; i++) stt.write(CHUNK);
        expect(n.lost).toBe(0);
        for (let i = 0; i < 50; i++) stt.write(CHUNK);
        expect(n.lost).toBe(1);
    });
    it('dropBacklog() keeps taken words from being flushed; on an open socket it does nothing', () => {
        const { stt } = make();
        stt.write(CHUNK); stt.write(CHUNK);
        stt.dropBacklog();
        lives[0].fire('open');
        expect(lives[0].sent).toHaveLength(0);
        stt.write(CHUNK);
        stt.dropBacklog();
        expect(lives[0].sent).toHaveLength(1);
    });
});

describe('5. silence watch', () => {
    /** A voice segment of `ms` with audio; Deepgram answers once a second. */
    function speak(stt: DeepgramStreamingSTT, live: FakeLive, ms: number) {
        stt.notifyVoice(true);
        for (let t = 0; t < ms; t += 1000) { feed(stt, Math.min(1000, ms - t)); live.fire('Results', result('word', false)); }
    }
    /** A voice segment of `ms` nobody answers, and the 3 s after its stop. */
    function unanswered(stt: DeepgramStreamingSTT, ms = 1000) {
        stt.notifyVoice(true); feed(stt, ms); stt.notifyVoice(false); vi.advanceTimersByTime(3100);
    }
    const extra = (stt: DeepgramStreamingSTT) => { const n = { unanswered: 0, lost: 0 }; stt.on('unanswered', () => n.unanswered++); stt.on('lost', () => n.lost++); return n; };

    it('one unanswered stop is reported after 3 s and restarts nothing', () => {
        const { stt, seen } = open();
        const n = extra(stt);
        speak(stt, lives[0], 2000);
        stt.notifyVoice(false);
        vi.advanceTimersByTime(2900);
        expect(n.unanswered).toBe(0);
        vi.advanceTimersByTime(200);
        expect(n.unanswered).toBe(1);
        expect(seen.silent).toBe(0);
        expect(lives).toHaveLength(1);
    });

    it('a second unanswered stop restarts the socket', () => {
        const { stt, seen } = open();
        const n = extra(stt);
        unanswered(stt); unanswered(stt);
        expect(seen.silent).toBe(1);
        expect(lives).toHaveLength(2);
        expect(lives[0].disconnects).toBe(1);
        expect(seen.reconnecting).toBe(1);
        expect(n.lost).toBeGreaterThan(0);
    });

    it('a second stop while the first is still waited on gets its own deadline', () => {
        const { stt, seen } = open();
        stt.notifyVoice(true); feed(stt, 1000); stt.notifyVoice(false);
        vi.advanceTimersByTime(500);
        stt.notifyVoice(true); feed(stt, 1000); stt.notifyVoice(false);
        vi.advanceTimersByTime(3100);
        expect(seen.silent).toBe(1);
    });

    it('one unanswered stop and then 4 s of speech with no message restarts it', () => {
        const { stt, seen } = open();
        unanswered(stt);
        stt.notifyVoice(true);
        feed(stt, 3900);
        expect(seen.silent).toBe(0);
        feed(stt, 200);
        expect(seen.silent).toBe(1);
        expect(lives).toHaveLength(2);
    });

    it('speech alone never restarts it', () => {
        const { stt, seen } = open();
        stt.notifyVoice(true);
        feed(stt, 12_000);
        expect(seen.silent).toBe(0);
        expect(lives).toHaveLength(1);
    });

    it('a segment under 500 ms is never a strike', () => {
        const { stt, seen } = open();
        const n = extra(stt);
        unanswered(stt, 100); unanswered(stt, 300); unanswered(stt, 440);
        expect(n.unanswered).toBe(3);
        expect(seen.silent).toBe(0);
    });

    it('two short utterances of speech are strikes', () => {
        const { stt, seen } = open();
        unanswered(stt, 520); unanswered(stt, 520);
        expect(seen.silent).toBe(1);
    });

    it('any message clears the strike, an empty one and speech-started too', () => {
        const { stt, seen } = open();
        unanswered(stt);
        lives[0].fire('Results', result(''));
        unanswered(stt);
        lives[0].fire('SpeechStarted', {});
        unanswered(stt);
        expect(seen.silent).toBe(0);
    });

    it('at most one restart per 30 s; a later silence is still reported', () => {
        const { stt, seen } = open();
        unanswered(stt); unanswered(stt);
        lives[1].fire('open');
        unanswered(stt); unanswered(stt);
        expect(seen.silent).toBe(2);
        expect(lives).toHaveLength(2);
        vi.advanceTimersByTime(30_000);
        unanswered(stt); unanswered(stt);
        expect(lives).toHaveLength(3);
    });

    it('voice with no audio written to Deepgram (channel switched off) is no evidence', () => {
        const { stt, seen } = open();
        const n = extra(stt);
        for (let i = 0; i < 3; i++) { stt.notifyVoice(true); vi.advanceTimersByTime(10_000); stt.notifyVoice(false); vi.advanceTimersByTime(10_000); }
        expect(seen.silent).toBe(0);
        expect(n.unanswered).toBe(0);
    });

    it('the replaced socket is deaf to the watch and cannot touch the new one', () => {
        const { stt, seen } = open();
        unanswered(stt); unanswered(stt);
        lives[1].fire('open');
        const before = seen.alive;
        stt.notifyVoice(true); feed(stt, 1000); stt.notifyVoice(false);
        lives[0].fire('Results', result('late words'));
        lives[0].fire('close', { code: 1011, reason: '' });
        expect(seen.alive).toBe(before);
        expect(seen.transcripts.at(-1).text).toBe('late words');   // still delivered, as today
        stt.write(CHUNK);
        expect(lives[1].sent.length).toBeGreaterThan(0);
        expect(lives).toHaveLength(2);
    });

    it('a restart for a new rate forgets the old voice segment and its strike', () => {
        const { stt, seen } = open();
        unanswered(stt);
        stt.notifyVoice(true); feed(stt, 500);
        stt.setSampleRate(48000);
        lives[1].fire('open');
        feed(stt, 10_000);
        expect(seen.silent).toBe(0);
    });

    it('stop() disarms it', () => {
        const { stt, seen } = open();
        const n = extra(stt);
        stt.notifyVoice(true); feed(stt, 1000); stt.notifyVoice(false);
        stt.stop();
        vi.advanceTimersByTime(10_000);
        expect(seen.silent + n.unanswered).toBe(0);
        expect(lives).toHaveLength(1);
    });
});

describe('fault drill (harness only): each fault drives the real recovery path', () => {
    it('stt-drop: the socket goes, reconnecting is reported, a new one after 1 s', () => {
        const { stt, seen } = open();
        stt.drill('stt-drop');
        expect(lives[0].disconnects).toBe(1);
        expect(seen.socket).toEqual([true, false]);
        expect(seen.reconnecting).toBe(1);
        vi.advanceTimersByTime(1100);
        lives[1].fire('open');
        expect(seen.socket).toEqual([true, false, true]);
        expect(lives).toHaveLength(2);
    });

    it('stt-mute: nothing of this socket gets through, the silence watch restarts it, the next one is heard', () => {
        const { stt, seen } = open();
        stt.drill('stt-mute');
        stt.notifyVoice(true); feed(stt, 1000); stt.notifyVoice(false);
        lives[0].fire('Results', result('unheard'));
        lives[0].fire('SpeechStarted', {});
        expect(seen.alive).toBe(0);
        expect(seen.transcripts).toEqual([]);
        expect(seen.socket).toEqual([true]);
        vi.advanceTimersByTime(3100);
        stt.notifyVoice(true); feed(stt, 1000); stt.notifyVoice(false);
        vi.advanceTimersByTime(3100);
        expect(seen.silent).toBe(1);
        lives[1].fire('open');
        lives[1].fire('Results', result('heard'));
        expect(seen.transcripts.map((t) => t.text)).toEqual(['heard']);
    });

    it('stt-hang: the next handshake gets no answer and times out; the one after works', () => {
        const { stt, seen } = open();
        stt.drill('stt-hang');
        vi.advanceTimersByTime(1100);
        lives[1].fire('open');                       // swallowed
        expect(seen.socket).toEqual([true, false]);
        vi.advanceTimersByTime(10_000);
        expect(seen.errors.map((e) => e.message)).toEqual(['Deepgram handshake timed out']);
        vi.advanceTimersByTime(2100);
        lives[2].fire('open');
        expect(seen.socket).toEqual([true, false, true]);
    });

    it('stt-refuse: refused at once, retried at 60 s', () => {
        const { stt, seen } = open();
        stt.drill('stt-refuse');
        expect(seen.errors).toHaveLength(1);
        expect(seen.errors[0].refused).toBe(true);
        expect(seen.errors[0].message.startsWith('401 ')).toBe(true);
        feed(stt, 59_000);
        expect(lives).toHaveLength(1);
        vi.advanceTimersByTime(1100);
        expect(lives).toHaveLength(2);
    });

    it('with the socket down the drill is skipped', () => {
        const { stt, seen } = make();
        stt.drill('stt-refuse');
        expect(seen.errors).toEqual([]);
        expect(log.some((l) => l.includes('[Drill] stt-refuse skipped'))).toBe(true);
    });
});
