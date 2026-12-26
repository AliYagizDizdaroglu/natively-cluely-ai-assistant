import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { EventEmitter } from 'events';
import { SttBackup, mergeHeard, type BackupSegment, type Takeover } from './sttBackup';
import { DeepgramStreamingSTT } from './DeepgramStreamingSTT';

/** A fake clock: run(ms) advances it and fires due timers in order. */
function clock() {
    let t = 100_000;
    let timers: { at: number; fn: () => void }[] = [];
    return {
        now: () => t,
        setTimer: (fn: () => void, ms: number) => {
            const timer = { at: t + ms, fn };
            timers.push(timer);
            return () => { timers = timers.filter((x) => x !== timer); };
        },
        run(ms: number) {
            const end = t + ms;
            for (;;) {
                const next = timers.filter((x) => x.at <= end).sort((a, b) => a.at - b.at)[0];
                if (!next) break;
                timers = timers.filter((x) => x !== next);
                t = next.at; next.fn();
            }
            t = end;
        },
        pending: () => timers.length,
    };
}

function make(o: { open?: boolean; up?: boolean } = {}) {
    const c = clock();
    const delivered: BackupSegment[] = [];
    const takeovers: Takeover[] = [];
    const statuses: ({ state: string; note: string } | null)[] = [];
    const b = new SttBackup({
        now: c.now, setTimer: c.setTimer,
        deliver: (s) => delivered.push(s),
        onTakeover: (x) => takeovers.push(x),
        onStatus: (s) => statuses.push(s),
    });
    const dg = new EventEmitter();
    b.attach(dg);
    b.expect(true);
    b.liveUp(o.up ?? true);
    if (o.open ?? true) dg.emit('socket', { open: true });
    else dg.emit('lost');
    /** A socket that failed: closed, and what it had not answered is gone. */
    const drop = () => { dg.emit('socket', { open: false }); dg.emit('lost'); };
    const seen: string[] = [];   // what the app's one transcript handler gets from Deepgram
    const final = (text: string) => {
        dg.emit('alive', { at: c.now(), final: true });
        const s = { text, isFinal: true, confidence: 0.9 };
        if (!b.final(s)) seen.push(text);
        dg.emit('transcript', s);
    };
    const words = () => delivered.map((s) => s.text);
    const speak = (ms: number) => { b.voice(true, c.now()); c.run(ms); };
    const stop = () => b.voice(false, c.now());
    return { c, b, dg, drop, delivered, takeovers, statuses, seen, final, words, speak, stop };
}

describe('mergeHeard: only what follows Deepgram\'s last words', () => {
    it.each([
        ['adds only the tail', 'so how would you design', 'So, how would you design a rate limiter?', 'a rate limiter?'],
        ['matches on the last three words', 'uh how would you design', 'How would you design a cache?', 'a cache?'],
        ['nothing new', 'how would you design a cache', 'How would you design a cache?', ''],
        ['no match keeps all', 'completely different words here', 'How would you design a cache?', 'How would you design a cache?'],
        ['under three words keeps all', 'how would', 'How would you design a cache?', 'How would you design a cache?'],
        ['nothing from Deepgram keeps all', '', 'What is a mutex?', 'What is a mutex?'],
        ['a repeated phrase cuts at the first, so nothing is lost', 'what is the', 'What is the heap and what is the stack?', 'heap and what is the stack?'],
    ])('%s', (_l, dg, live, out) => { expect(mergeHeard(dg, live)).toBe(out); });
});

describe('a healthy call: Deepgram answers, no 4 Live word ever enters', () => {
    it('reply before 4 Live\'s text, after it, or slow (1.84 s); finals pass untouched', () => {
        const m = make();
        for (const replyAfter of [300, 1300, 1840]) {
            m.speak(2000);
            m.dg.emit('alive', { at: m.c.now(), final: false });
            m.stop();
            if (replyAfter < 1100) { m.c.run(replyAfter); m.final('one two three'); m.c.run(1100 - replyAfter); m.b.heard('one two three four'); }
            else { m.c.run(1100); m.b.heard('one two three four'); m.c.run(replyAfter - 1100); m.final('one two three'); }
            m.c.run(10_000);
        }
        expect(m.words()).toEqual([]);
        expect(m.seen).toEqual(['one two three', 'one two three', 'one two three']);
        expect(m.takeovers).toEqual([]);
        expect(m.statuses).toEqual([]);
    });

    it('a reply between the voice stopping and the detector saying so counts', () => {
        const m = make();
        m.speak(2000);
        const stoppedAt = m.c.now();
        m.c.run(100); m.final('one two three'); m.c.run(150);
        m.b.voice(false, stoppedAt);
        m.c.run(850); m.b.heard('one two three');
        expect(m.c.pending()).toBe(0);
        m.dg.emit('silent', { at: m.c.now() });
        expect(m.words()).toEqual([]);
    });

    it('4 Live cutting while the voice is on is dropped once Deepgram answers the stop', () => {
        const m = make();
        m.speak(2000); m.dg.emit('alive', { at: m.c.now() }); m.b.heard('first part');
        m.c.run(1000); m.stop(); m.c.run(300); m.final('first part and more');
        m.c.run(15_000);
        expect(m.words()).toEqual([]);
        expect(m.c.pending()).toBe(0);
    });

    it('without the app detector (suggest mode) a socket that stayed open means 4 Live is dropped', () => {
        const m = make();
        m.c.run(5000); m.final('one two three'); m.c.run(800); m.b.heard('one two three');
        m.c.run(20_000); m.b.heard('a later utterance');
        expect(m.words()).toEqual([]);
    });
});

describe('the socket is not open for the utterance', () => {
    it('4 Live\'s text is sent at once, as an ordinary final', () => {
        const m = make({ open: false });
        m.speak(2000); m.stop(); m.c.run(1100);
        m.b.heard('What is a mutex?');
        expect(m.delivered).toEqual([{ text: 'What is a mutex?', isFinal: true, confidence: 1 }]);
        expect(m.takeovers).toEqual([{ reason: 'socket-down', dgWords: 0, liveWords: 4, addedWords: 4 }]);
    });
    it('also without the app detector', () => {
        const m = make({ open: false });
        m.c.run(3000); m.b.heard('first'); m.c.run(3000); m.b.heard('second');
        expect(m.words()).toEqual(['first', 'second']);
    });
    it('also when 4 Live cuts while the voice is still on, and again for the rest', () => {
        const m = make({ open: false });
        m.speak(5000); m.b.heard('first part'); m.c.run(3000); m.stop(); m.c.run(1100); m.b.heard('second part');
        expect(m.words()).toEqual(['first part', 'second part']);
    });
});

describe('the socket breaks mid-utterance', () => {
    it('adds only what follows Deepgram\'s last words, and later finals of that utterance are dropped', () => {
        const m = make();
        m.speak(2000); m.final('so how would you');
        m.drop();
        m.c.run(1000); m.dg.emit('socket', { open: true }); m.c.run(500);
        m.stop();
        m.final('limiter');                       // the tail, from the new socket, before 4 Live
        m.c.run(1100);
        m.b.heard('So how would you design a limiter?');
        m.c.run(500); m.final('a limiter');       // and after it
        expect(m.words()).toEqual(['design a limiter?']);
        expect(m.seen).toEqual(['so how would you']);
        expect(m.takeovers).toEqual([{ reason: 'socket-broke', dgWords: 4, liveWords: 7, addedWords: 3 }]);
        m.c.run(20_000);
        expect(m.words()).toEqual(['design a limiter?']);
    });

    it('a tail that finishes Deepgram\'s start is marked as a continuation; a whole utterance is not', () => {
        const m = make();
        m.speak(1000); m.final('so how would'); m.drop(); m.stop(); m.c.run(1100); m.b.heard('So how would you do it?');
        m.dg.emit('socket', { open: true }); m.c.run(5000);
        m.speak(1000); m.drop(); m.stop(); m.c.run(1100); m.b.heard('And what is a mutex?');
        expect(m.delivered.map((s) => s.continues)).toEqual([true, undefined]);
    });

    it('after a takeover a one-word final of the next utterance still enters', () => {
        const m = make();
        m.speak(1000); m.drop(); m.stop(); m.c.run(1100); m.b.heard('one two three four');
        m.dg.emit('socket', { open: true }); m.c.run(1000);
        m.speak(1000); m.final('four');
        expect(m.seen).toEqual(['four']);
    });

    it('a taken utterance drops the audio still waiting for a socket, unless a newer one has begun', () => {
        const m = make();
        let dropped = 0;
        const dg = Object.assign(new EventEmitter(), { dropBacklog: () => { dropped++; } });
        m.b.attach(dg);
        m.speak(1000); m.drop(); m.stop(); m.c.run(1100); m.b.heard('one');
        expect(dropped).toBe(1);
        m.c.run(5000);
        m.speak(1000); m.stop(); m.c.run(900); m.speak(100); m.b.heard('two');
        expect(dropped).toBe(1);
    });

    it('held finals are used when 4 Live delivers nothing within 3 s of the voice stop', () => {
        const m = make();
        m.speak(1000);
        m.drop(); m.dg.emit('socket', { open: true });
        m.c.run(1000); m.stop(); m.final('the tail');
        m.c.run(2900);
        expect(m.words()).toEqual([]);
        m.c.run(200);
        expect(m.words()).toEqual(['the tail']);
        expect(m.takeovers).toEqual([]);
    });

    it('a break after Deepgram answered the stop changes nothing', () => {
        const m = make();
        m.speak(2000); m.stop(); m.c.run(300); m.final('one two three');
        m.c.run(300); m.drop();
        m.c.run(500); m.b.heard('one two three four');
        expect(m.words()).toEqual([]);
    });

    it('a break while 4 Live\'s text waits for the reply sends it then', () => {
        const m = make();
        m.speak(2000); m.stop(); m.c.run(1100); m.b.heard('What is a mutex?');
        expect(m.words()).toEqual([]);
        m.c.run(200); m.drop();
        expect(m.words()).toEqual(['What is a mutex?']);
    });

    it('without the app detector, a socket that dropped since the last text also counts', () => {
        const m = make();
        m.c.run(1000); m.b.heard('before');
        m.c.run(1000); m.drop(); m.c.run(1000); m.dg.emit('socket', { open: true });
        m.c.run(1000); m.b.heard('during');
        m.c.run(1000); m.b.heard('after');
        expect(m.words()).toEqual(['during']);
        expect(m.takeovers[0].reason).toBe('socket-broke');
    });

    it('the next utterance is Deepgram\'s again, with no step', () => {
        const m = make();
        m.speak(1000); m.drop(); m.stop(); m.c.run(1100); m.b.heard('lost one');
        m.dg.emit('socket', { open: true }); m.c.run(1000);
        m.speak(2000); m.stop(); m.c.run(300); m.final('the next one'); m.c.run(800); m.b.heard('the next one');
        expect(m.words()).toEqual(['lost one']);
        expect(m.seen).toEqual(['the next one']);
    });

    it('a socket that dropped in the short pause makes the resumed utterance 4 Live\'s', () => {
        const m = make();
        m.speak(1000); m.stop(); m.c.run(100); m.final('one two three');
        m.c.run(100); m.drop();
        m.c.run(300); m.speak(1000); m.stop(); m.c.run(1100);
        m.b.heard('one two three four five');
        expect(m.words()).toEqual(['four five']);
    });

    it('pauses under 800 ms stay one utterance', () => {
        const m = make();
        m.speak(1000); m.final('alpha beta gamma'); m.drop(); m.dg.emit('socket', { open: true });
        m.stop(); m.c.run(500); m.speak(1000); m.stop(); m.c.run(1100);
        m.b.heard('alpha beta gamma delta');
        expect(m.words()).toEqual(['delta']);
    });
});

describe('open but silent', () => {
    const unanswered = (m: ReturnType<typeof make>) => m.dg.emit('unanswered', { at: m.c.now() });
    it('4 Live\'s text waits for the unanswered stop, then is sent', () => {
        const m = make();
        m.speak(2000); m.stop(); m.c.run(1100); m.b.heard('What is a mutex?');
        expect(m.words()).toEqual([]);
        m.c.run(2150); unanswered(m);
        expect(m.words()).toEqual(['What is a mutex?']);
        expect(m.takeovers[0].reason).toBe('silent');
        expect(m.statuses).toEqual([]);   // one unanswered stop restarts nothing and shows nothing
    });
    it('4 Live\'s text arriving after it is sent at once', () => {
        const m = make();
        m.speak(2000); m.stop(); m.c.run(3250); unanswered(m);
        m.c.run(300); m.b.heard('What is a mutex?');
        expect(m.words()).toEqual(['What is a mutex?']);
    });
    it('it never takes an utterance still being spoken, nor one that only just stopped', () => {
        const m = make();
        m.speak(2000); unanswered(m); m.stop(); m.c.run(1000); unanswered(m);
        m.final('still Deepgram');
        expect(m.seen).toEqual(['still Deepgram']);
    });
    it('a restart for silence takes the utterance being spoken too', () => {
        const m = make();
        m.speak(2000); m.dg.emit('silent', { at: m.c.now() }); m.stop(); m.c.run(1100); m.b.heard('What is a mutex?');
        expect(m.words()).toEqual(['What is a mutex?']);
    });
    it('a socket that answered during the speech and then fell silent loses nothing of an early 4 Live cut', () => {
        const m = make();
        m.speak(2000); m.dg.emit('alive', { at: m.c.now() }); m.b.heard('first part');
        m.c.run(4000); m.dg.emit('silent', { at: m.c.now() });
        expect(m.words()).toEqual(['first part']);
    });
    it('a waiting text with neither a final nor silence (STT channel off) is dropped', () => {
        const m = make();
        m.speak(2000); m.stop(); m.c.run(1100); m.b.heard('private');
        m.c.run(20_000); unanswered(m); m.dg.emit('silent', { at: m.c.now() });
        expect(m.words()).toEqual([]);
        expect(m.c.pending()).toBe(0);
    });
});

describe('4 Live down', () => {
    it('nothing is held: Deepgram\'s finals pass as today', () => {
        const m = make({ up: false });
        m.speak(1000); m.drop(); m.dg.emit('socket', { open: true });
        m.final('still mine');
        expect(m.seen).toEqual(['still mine']);
    });
    it('going down releases what was held', () => {
        const m = make({ open: false });
        m.speak(1000); m.dg.emit('socket', { open: true }); m.final('held words');
        expect(m.seen).toEqual([]);
        m.b.liveUp(false);
        expect(m.words()).toEqual(['held words']);
    });
});

describe('flush and reset', () => {
    it('flush (mode change) releases held finals; reset (meeting end) drops all', () => {
        const a = make({ open: false });
        a.speak(1000); a.dg.emit('socket', { open: true }); a.final('held');
        a.b.flush();
        expect(a.words()).toEqual(['held']);
        const z = make({ open: false });
        z.speak(1000); z.dg.emit('socket', { open: true }); z.final('held'); z.stop();
        z.b.reset(); z.c.run(20_000);
        expect(z.words()).toEqual([]);
        expect(z.c.pending()).toBe(0);
    });
});

describe('the real Deepgram class, a healthy call', () => {
    const lives: any[] = [];
    const path = require.resolve('@deepgram/sdk');
    const prior = require.cache[path];
    beforeAll(() => {
        require.cache[path] = {
            id: path, filename: path, loaded: true, children: [], paths: [],
            exports: {
                createClient: () => ({ listen: { live: () => {
                    const h: Record<string, ((a: any) => void)[]> = {};
                    const live = { on: (e: string, cb: (a: any) => void) => { (h[e] ??= []).push(cb); }, send() { }, keepAlive() { }, finalize() { }, requestClose() { }, getReadyState: () => 1, fire: (e: string, a?: any) => (h[e] ?? []).forEach((f) => f(a)) };
                    lives.push(live);
                    return live;
                } } }),
                LiveTranscriptionEvents: { Open: 'open', Close: 'close', Error: 'error', Transcript: 'Results' },
            },
        } as any;
    });
    afterAll(() => { if (prior) require.cache[path] = prior; else delete require.cache[path]; vi.useRealTimers(); vi.restoreAllMocks(); });

    it('twenty utterances: Deepgram answers each stop, 4 Live writes each down, none of its words enters', () => {
        vi.useFakeTimers();
        vi.spyOn(console, 'log').mockImplementation(() => { });
        const delivered: string[] = [];
        const takeovers: unknown[] = [];
        const statuses: unknown[] = [];
        const b = new SttBackup({
            now: () => Date.now(),
            setTimer: (fn, ms) => { const t = setTimeout(fn, ms); return () => clearTimeout(t); },
            deliver: (s) => delivered.push(s.text), onTakeover: (t) => takeovers.push(t), onStatus: (s) => statuses.push(s),
        });
        const stt = new DeepgramStreamingSTT('key');
        const entered: string[] = [];
        b.attach(stt);
        stt.on('transcript', (s: any) => { if (!(s.isFinal && b.final(s))) entered.push(s.text); });
        b.expect(true);
        b.liveUp(true);
        stt.start();
        lives[0].fire('open');
        const chunk = Buffer.alloc(640);
        const say = (ms: number) => { for (let t = 0; t < ms; t += 20) { stt.write(chunk); vi.advanceTimersByTime(20); } };
        const results = (text: string, isFinal: boolean) => lives[0].fire('Results', { is_final: isFinal, channel: { alternatives: [{ transcript: text, confidence: 0.9 }] } });
        for (let i = 0; i < 20; i++) {
            stt.notifyVoice(true); b.voice(true, Date.now());
            say(1000); results('how would you', false); say(1000);
            const stopAt = Date.now();
            say(240);
            stt.notifyVoice(false); b.voice(false, stopAt);
            vi.advanceTimersByTime(i % 2 ? 1300 : 200); results('how would you do it', true);
            vi.advanceTimersByTime(i % 2 ? 0 : 900); b.heard('How would you do it, then?');
            if (i % 2) { vi.advanceTimersByTime(100); }
            vi.advanceTimersByTime(3000);
        }
        expect(entered.filter((t) => t === 'how would you do it')).toHaveLength(20);
        expect(delivered).toEqual([]);
        expect(takeovers).toEqual([]);
        expect(statuses).toEqual([]);
        expect(lives).toHaveLength(1);
        stt.stop();
    });
});

describe('the line on the System Audio card', () => {
    const amber = { state: 'reconnecting', note: 'Deepgram reconnecting, 4 Live is supplying the words' };
    const plain = { state: 'reconnecting', note: 'Deepgram reconnecting' };
    const refused = { state: 'failed', note: 'Deepgram refused: check key or credit. 4 Live is supplying the words', standIn: true };
    const refusedAlone = { state: 'failed', note: 'Deepgram refused: check key or credit' };
    const none = { state: 'failed', note: 'No transcript' };
    const refuse = (m: ReturnType<typeof make>) => m.dg.emit('error', Object.assign(new Error('401'), { refused: true }));

    it('amber while reconnecting, cleared by the reopen', () => {
        const m = make();
        m.drop(); m.dg.emit('reconnecting');
        expect(m.statuses).toEqual([amber]);
        m.dg.emit('socket', { open: true });
        expect(m.statuses).toEqual([amber, null]);
        expect(m.b.status()).toBeNull();
    });
    it('silence without a reopen is cleared by words', () => {
        const m = make();
        m.dg.emit('silent', { at: 1 });
        m.dg.emit('transcript', { text: '', isFinal: true });
        m.dg.emit('transcript', { text: 'hello', isFinal: false });
        expect(m.statuses).toEqual([amber, null]);
    });
    it('words of a replaced socket while the new one is not open do not clear it', () => {
        const m = make();
        m.drop(); m.dg.emit('reconnecting');
        m.dg.emit('transcript', { text: 'late', isFinal: true });
        expect(m.b.status()).toEqual(amber);
    });
    it('red when refused; the retry\'s reconnecting does not turn it amber', () => {
        const m = make();
        refuse(m);
        m.dg.emit('reconnecting');
        expect(m.statuses).toEqual([refused]);
    });
    it('an ordinary error alone says nothing', () => {
        const m = make();
        m.dg.emit('error', new Error('x'));
        expect(m.statuses).toEqual([]);
    });
    it('merely reconnecting is amber with 4 Live down too; given up is then red', () => {
        const m = make();
        m.dg.emit('reconnecting');
        m.b.liveUp(false); m.b.liveUp(true); m.b.liveUp(false);
        expect(m.statuses).toEqual([amber, plain, amber, plain]);
        m.dg.emit('gave-up');
        m.dg.emit('reconnecting');
        expect(m.statuses.at(-1)).toEqual(none);
        m.b.liveUp(true);
        expect(m.statuses.at(-1)).toEqual(amber);
    });
    it('refused with 4 Live down is red "No transcript"', () => {
        const m = make({ up: false });
        refuse(m);
        expect(m.statuses).toEqual([none]);
    });
    it('Live off: amber, red only when refused', () => {
        const m = make({ up: false });
        m.b.expect(false);
        m.dg.emit('reconnecting'); m.dg.emit('gave-up');
        expect(m.statuses).toEqual([plain]);
        refuse(m);
        expect(m.statuses).toEqual([plain, refusedAlone]);
    });
    it('meeting end clears the line and starts the next one clean', () => {
        const m = make();
        refuse(m);
        m.b.reset();
        expect(m.statuses).toEqual([refused, null]);
        expect(m.b.status()).toBeNull();
        m.b.reset();
        expect(m.statuses).toEqual([refused, null]);
    });
    it('flush (mode change) keeps the line', () => {
        const m = make();
        m.dg.emit('reconnecting');
        m.b.flush();
        expect(m.statuses).toEqual([amber]);
    });
    it('4 Live going down on a healthy call says nothing', () => {
        const m = make();
        m.b.liveUp(false);
        expect(m.statuses).toEqual([]);
    });
});
