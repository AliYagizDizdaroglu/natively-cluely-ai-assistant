import { describe, it, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import { SttBackup } from './sttBackup';
import { DeepgramStreamingSTT } from './DeepgramStreamingSTT';

// Opus review of feat/stt-backup (26 Dec 2026): the real classes together, a fake SDK and fake timers.
// The top rule: a healthy call behaves exactly as it did before the backup.
const lives: any[] = [];
const path = require.resolve('@deepgram/sdk');
const prior = require.cache[path];
beforeAll(() => {
    require.cache[path] = {
        id: path, filename: path, loaded: true, children: [], paths: [],
        exports: {
            createClient: () => ({ listen: { live: () => {
                const h: Record<string, ((a?: any) => void)[]> = {};
                const live = { sent: 0, on: (e: string, cb: any) => { (h[e] ??= []).push(cb); }, send() { live.sent++; }, keepAlive() { }, finalize() { }, requestClose() { }, disconnect() { }, getReadyState: () => 1, fire: (e: string, a?: any) => (h[e] ?? []).forEach((f) => f(a)) };
                lives.push(live);
                return live;
            } } }),
            LiveTranscriptionEvents: { Open: 'open', Close: 'close', Error: 'error', Transcript: 'Results', SpeechStarted: 'SS', UtteranceEnd: 'UE' },
        },
    } as any;
});
afterAll(() => { if (prior) require.cache[path] = prior; else delete require.cache[path]; });
beforeEach(() => { lives.length = 0; vi.useFakeTimers(); for (const k of ['log', 'warn', 'error'] as const) vi.spyOn(console, k).mockImplementation(() => { }); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

function mk(o: { up?: boolean; expected?: boolean } = {}) {
    const ev: string[] = [];
    const cards: string[] = [];
    const b = new SttBackup({
        now: () => Date.now(), setTimer: (f, ms) => { const t = setTimeout(f, ms); return () => clearTimeout(t); },
        deliver: (s) => ev.push(`BACKUP:${s.text}`), onTakeover: () => { },
        onStatus: (s) => cards.push(s ? `${s.state}/${s.note}` : 'ok'),
    });
    const stt = new DeepgramStreamingSTT('k');
    b.attach(stt);
    stt.on('error', () => { });
    stt.on('transcript', (s: any) => { if (!s.isFinal) return; ev.push(b.final(s) ? `(withheld ${s.text})` : `DG:${s.text}`); });
    b.expect(o.expected ?? true);
    b.liveUp(o.up ?? true);
    stt.start();
    const say = (ms: number) => { for (let t = 0; t < ms; t += 20) { stt.write(Buffer.alloc(640)); vi.advanceTimersByTime(20); } };
    const on = () => { stt.notifyVoice(true); b.voice(true, Date.now()); };
    const off = () => { const at = Date.now(); say(260); stt.notifyVoice(false); b.voice(false, at); };
    const res = (text: string, isFinal = true, i = lives.length - 1) => lives[i].fire('Results', { is_final: isFinal, channel: { alternatives: [{ transcript: text, confidence: 0.9 }] } });
    return { b, stt, ev, cards, say, on, off, res };
}
const FULL = 'alpha beta gamma delta';
const HEARD = 'alfa better gamma dealt';

describe('HIGH 1: an ordinary connect is not a broken socket (the buffered audio is flushed)', () => {
    it('start-up: the first utterance stays Deepgram\'s', () => {
        const m = mk();
        m.on(); m.say(600); lives[0].fire('open'); m.say(400); m.res('alpha beta', false); m.say(1000); m.off(); m.say(400); m.res(FULL); m.say(500); m.b.heard(HEARD); m.say(9000);
        expect(m.ev).toEqual([`DG:${FULL}`]);
        expect(m.cards).toEqual([]);
    });
    it('start-up, 4 Live writes nothing: nothing is held', () => {
        const m = mk();
        m.on(); m.say(600); lives[0].fire('open'); m.say(1400); m.off(); m.say(400); m.res(FULL); m.say(6000);
        expect(m.ev).toEqual([`DG:${FULL}`]);
    });
    it('a sample-rate restart mid-call', () => {
        const m = mk();
        lives[0].fire('open'); m.say(500); m.stt.setSampleRate(44100); m.on(); m.say(500); lives[1].fire('open'); m.say(1500); m.off(); m.say(400); m.res(FULL); m.say(500); m.b.heard(HEARD); m.say(9000);
        expect(m.ev).toEqual([`DG:${FULL}`]);
    });
    it('a connect slower than 4 Live\'s text is still not a takeover', () => {
        const m = mk();
        m.on(); m.say(1000); m.off(); m.say(800); m.b.heard(HEARD); m.say(5000); lives[0].fire('open'); m.say(200); m.res(FULL); m.say(9000);
        expect(m.ev).toEqual([`DG:${FULL}`]);
    });
    it('a connect so slow that buffered audio is thrown away does count', () => {
        const m = mk();
        m.on(); m.say(9900);           // under the 10 s handshake limit ...
        for (let i = 0; i < 100; i++) m.stt.write(Buffer.alloc(640));   // ... and past the 500-chunk buffer
        m.off(); m.b.heard(HEARD);
        expect(m.ev).toEqual([`BACKUP:${HEARD}`]);
    });
    it('a handshake that fails does count', () => {
        const m = mk();
        m.on(); m.say(1000); m.off(); m.say(800); m.b.heard(HEARD); m.say(9000);
        expect(m.ev).toEqual([`BACKUP:${HEARD}`]);
    });
});

describe('HIGH 2: a click never restarts a healthy socket', () => {
    it('an unanswered 60 ms click, then a question: one socket, Deepgram\'s words', () => {
        const m = mk();
        lives[0].fire('open');
        m.on(); m.say(60); m.off(); m.say(2700); m.on(); m.say(700); m.res('alpha', false); m.say(1500); m.off(); m.say(400); m.res(FULL); m.say(500); m.b.heard(HEARD); m.say(9000);
        expect(lives).toHaveLength(1);
        expect(m.ev).toEqual([`DG:${FULL}`]);
        expect(m.cards).toEqual([]);
    });
    it('one unanswered noise of any length, then a question that gets messages: no restart', () => {
        const m = mk();
        lives[0].fire('open');
        m.on(); m.say(1500); m.off(); m.say(3500); m.on(); m.say(1500); m.res('alpha', false); m.say(6000 - 1500 - 3000); m.off(); m.say(400); m.res(FULL); m.say(9000);
        expect(lives).toHaveLength(1);
        expect(m.ev).toEqual([`DG:${FULL}`]);
    });
});

describe('MED 3: only a final answers a stop', () => {
    it('interims after the stop, then a drop: the words still come', () => {
        const m = mk();
        lives[0].fire('open'); m.on(); m.say(1000); m.res('alpha beta', false); m.say(1000); m.off(); m.say(60); m.res('alpha beta gamma', false); m.say(200);
        lives[0].fire('close', { code: 1006 }); m.say(600); m.b.heard(FULL); m.say(9000);
        expect(m.ev).toEqual([`BACKUP:${FULL}`]);
    });
});

describe('MED 4: a late flush after a takeover does not enter twice', () => {
    it('the tail of the taken utterance arrives once the next one has started', () => {
        const m = mk();
        lives[0].fire('open'); m.on(); m.say(1000); lives[0].fire('close', { code: 1006 }); m.say(1100); m.say(100); m.off(); m.say(850);
        m.b.heard('one two three four'); m.say(300); lives[1].fire('open'); m.say(60); m.on(); m.say(300); m.res('two three four');
        m.say(1500); m.off(); m.say(400); m.res('second question here'); m.say(500); m.b.heard('second question here'); m.say(9000);
        expect(m.ev).toEqual(['BACKUP:one two three four', '(withheld two three four)', 'DG:second question here']);
    });
});

describe('MED 5: the card', () => {
    it('Live off, a short drop: amber without "4 Live", cleared by the reopen', () => {
        const m = mk({ up: false, expected: false });
        lives[0].fire('open'); m.say(1000); lives[0].fire('close', { code: 1006 }); m.say(1100); lives[1].fire('open');
        expect(m.cards).toEqual(['reconnecting/Deepgram reconnecting', 'ok']);
    });
});

describe('LOW 7: a late 4 Live text after a drop in a quiet spell', () => {
    it('is not added to an utterance Deepgram already answered', () => {
        const m = mk();
        lives[0].fire('open'); m.say(1000); lives[0].fire('close', { code: 1006 }); m.say(1100); lives[1].fire('open'); m.say(1000);
        m.on(); m.say(1500); m.off(); m.say(400); m.res('alpha beta gamma'); m.say(4000); m.b.heard('alpha beta gamma');
        expect(m.ev).toEqual(['DG:alpha beta gamma']);
    });
});

describe('MED 6: NATIVELY_STT_BACKUP=0 also switches the silence watch off', () => {
    afterEach(() => { delete process.env.NATIVELY_STT_BACKUP; });
    it('two unanswered stops restart nothing; a drop is still repaired', () => {
        process.env.NATIVELY_STT_BACKUP = '0';
        const stt = new DeepgramStreamingSTT('k');
        let silent = 0;
        stt.on('silent', () => silent++); stt.on('unanswered', () => silent++);
        stt.start(); lives[0].fire('open');
        const say = (ms: number) => { for (let t = 0; t < ms; t += 20) { stt.write(Buffer.alloc(640)); vi.advanceTimersByTime(20); } };
        for (let i = 0; i < 2; i++) { stt.notifyVoice(true); say(1500); stt.notifyVoice(false); say(3500); }
        expect(silent).toBe(0);
        expect(lives).toHaveLength(1);
        lives[0].fire('close', { code: 1006 }); say(1100);
        expect(lives).toHaveLength(2);
        stt.stop();
    });
});

describe('a 1000 close: a failure only when something was in flight', () => {
    it('in a quiet spell the next utterance, flushed to the new socket, stays Deepgram\'s', () => {
        const m = mk();
        lives[0].fire('open'); m.say(1000); lives[0].fire('close', { code: 1000 });
        m.say(20); m.on(); m.say(400); lives[1].fire('open'); m.say(1000); m.off(); m.say(400); m.res(FULL); m.say(500); m.b.heard(HEARD); m.say(9000);
        expect(m.ev).toEqual([`DG:${FULL}`]);
    });
    it('in mid-speech the utterance is 4 Live\'s', () => {
        const m = mk();
        lives[0].fire('open'); m.on(); m.say(1000); lives[0].fire('close', { code: 1000 }); m.say(500); m.off(); m.say(850); m.b.heard(FULL);
        expect(m.ev).toEqual([`BACKUP:${FULL}`]);
    });
});

describe('meeting end forgets a failed socket', () => {
    it('the next meeting\'s first utterance, before the socket opens, is not a takeover', () => {
        const m = mk();
        lives[0].fire('open'); lives[0].fire('close', { code: 1006 }); m.b.reset(); m.stt.stop(); m.stt.start(); m.b.reset();
        m.on(); m.say(400); m.off(); m.say(850); m.b.heard(HEARD);
        expect(m.ev).toEqual([]);
    });
});

describe('onMute: the socket has gone silent', () => {
    const mute = () => {
        let n = 0;
        const stt = new (require('node:events').EventEmitter)();
        const b = new SttBackup({
            now: () => Date.now(), setTimer: (f, ms) => { const t = setTimeout(f, ms); return () => clearTimeout(t); },
            deliver: () => { }, onTakeover: () => { }, onStatus: () => { }, onMute: () => { n++; },
        });
        b.attach(stt);
        return { b, stt, n: () => n };
    };

    /** One stretch of voice and its stop. */
    const stop = (m: ReturnType<typeof mute>) => { m.b.voice(true, Date.now()); m.b.voice(false, Date.now()); };
    /** Fires `ms` from now: once, and not before. */
    const firesAt = (m: ReturnType<typeof mute>, ms: number) => {
        vi.advanceTimersByTime(ms - 1);
        expect(m.n()).toBe(0);
        vi.advanceTimersByTime(30_000);
        expect(m.n()).toBe(1);
    };

    it('6 s after a voice stop, once, and not before', () => {
        const m = mute();
        stop(m);
        firesAt(m, 6000);
    });

    it('6 s after a socket opens', () => {
        const m = mute();
        m.stt.emit('socket', { open: true });
        firesAt(m, 6000);
    });

    it('12 s after its latest message, an interim too', () => {
        const m = mute();
        stop(m);
        vi.advanceTimersByTime(2000);
        m.stt.emit('alive', { final: false });
        firesAt(m, 12_000);
    });

    it('not while the socket is failed; its successor arms again', () => {
        const m = mute();
        stop(m);
        m.stt.emit('lost');
        vi.advanceTimersByTime(30_000);
        expect(m.n()).toBe(0);
        m.stt.emit('socket', { open: true });
        firesAt(m, 6000);
    });

    it('not after the meeting\'s end', () => {
        const m = mute();
        stop(m);
        vi.advanceTimersByTime(2000);
        m.b.reset();
        vi.advanceTimersByTime(30_000);
        expect(m.n()).toBe(0);
    });
});
