import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

/**
 * Version 2 T6: main.ts passes events to the spotter and acts on its answer. No unit harness for main.ts, so every hook is pinned
 * on the source text; the behaviour of the chain in main's order is in services/spotter.wiring.test.ts.
 */
const src = fs.readFileSync(path.join(__dirname, 'main.ts'), 'utf8').replace(/\r\n/g, '\n');
const between = (from: string, to: string): string => {
    const a = src.indexOf(from), b = src.indexOf(to, a + 1);
    return a < 0 || b < 0 ? '' : src.slice(a, b);
};
const method = (name: string): string => between(name, '\n  }\n');
const count = (needle: string): number => src.split(needle).length - 1;
/** `needle` is there, and before `next`. */
const before = (body: string, needle: string, next: string): void => {
    const i = body.indexOf(needle);
    expect(i, `missing: ${needle}`).toBeGreaterThan(-1);
    expect(body.indexOf(next, i), `missing after it: ${next}`).toBeGreaterThan(i);
};

describe('main.ts Version 2: the spotter is optional', () => {
    it('exists only with Version 2 and hands-free, and is null otherwise', () => {
        expect(src).toContain('private spotter: Spotter | null = null;');
        expect(method('private applyPipeline(')).toContain("const want = this.pipeline.version === 2 && this.liveMode === 'auto';");
        expect(count('createSpotter(')).toBe(1);
    });
    it('no hook calls it as if it were always there', () => {
        const hooks = /this\.spotter\.(voice|words|final|turnIs|ruleNo|marked|dispatched|answered|answerFailed|session|spot|spotVoid|report31|joinsTurn|reset)\(/g;
        expect(src.match(hooks)).toBeNull();
        expect(src.match(/this\.spotter\?\./g)!.length).toBeGreaterThanOrEqual(15);
    });
});

describe('main.ts Version 2: each hook', () => {
    it('our detector: voice before turn.speech, and only what it was told is taken back', () => {
        before(method('private onInterviewerAudio('), 'if (!this.spotVoice(u.speaking, u.at)) return;', 'this.turn.speech(u.speaking, u.at);');
        expect(method('private spotVoice(')).toContain('return this.spotter?.voice(active, at) ?? true;');
        expect(method('private spotVadDropped(')).toContain('if (this.spotterVoice) this.spotVoice(false, Date.now());');
        // every place that throws the VAD away takes the voice back first (resetTurn resets the spotter instead)
        expect(count('this.spotVadDropped();\n')).toBe(4);
    });
    it('an assumed stop: a voice stop\'s Finalize and a stop for the machine; new words give both back', () => {
        const stop = method('private onAssumedStop(');
        before(stop, 'this.googleSTT?.notifyVoice?.(false);', 'this.turn.speech(false, at);');
        before(stop, 'this.turn.speech(false, at);', 'queueMicrotask(() => this.turnTick());');
        const resume = method('private onSpotterResume(');
        before(resume, 'this.googleSTT?.notifyVoice?.(true);', 'this.turn.speech(true, at);');
        expect(method('private newSpotter(')).toContain('assumeStop: (at) => this.onAssumedStop(at),');
        expect(method('private newSpotter(')).toContain('resume: (at) => this.onSpotterResume(at),');
    });
    it('interim words', () => {
        expect(src).toContain("if (!segment.isFinal && speaker === 'interviewer' && segment.text.trim()) this.spotter?.words(Date.now());");
    });
    it('a joined final: the turn id is synced first, then final, then the tick', () => {
        const at = src.indexOf('this.turn.final(segment.text, at, prov, segment.continues)');
        const block = src.slice(at, src.indexOf("speaker === 'user' && this.liveMode", at));
        before(block, 'if (this.spotter) {', 'this.syncTurnIdentity();');
        before(block, 'this.syncTurnIdentity();', 'this.spotter?.final(id, segment.text, at);');
        before(block, 'this.spotter?.final(id, segment.text, at);', 'this.turnTick();');
    });
    it('the verdict: declined = ruleNo, revived = marked by the rule', () => {
        expect(src).toMatch(/out\.outcome === 'declined'\) \{[^\n]*this\.spotter\?\.ruleNo\(out\.turn, Date\.now\(\)\); \}/);
        expect(src).toMatch(/out\.outcome === 'revived'\) \{[^\n]*this\.spotter\?\.marked\(out\.turn, 'rule', Date\.now\(\)\); \}/);
    });
    it('dispatch and supersede: joinsTurn on the input, then dispatched, before any commit', () => {
        const dispatch = between("case 'dispatch': {", "case 'supersede': {");
        before(dispatch, 'this.spotDispatched(input);', 'this.dispatchDetection(input);');
        const sup = between("case 'supersede': {", "case 'close':");
        before(sup, 'this.spotDispatched(input);', 'if (this.turnDedupId === undefined) {');
        expect(count('turnDispatchInput(base, d, this.turn.snapshot().id)')).toBe(2);
        const fn = method('private spotDispatched(');
        before(fn, 'const joins = this.spotter?.joinsTurn(input.turnId);', 'if (joins !== undefined) input.joinsTurn = joins;');
        before(fn, 'if (joins !== undefined) input.joinsTurn = joins;', 'this.spotter?.dispatched(input.turnId, Date.now());');
        expect(between('interface DetectionInput {', '\n}\n')).toContain('joinsTurn?: number;');
    });
    it('answered beside both answerDue calls', () => {
        expect(src).toContain('this.turn.answerDue(input.turnId, Date.now());\n        if (input.turnId != null) this.spotter?.answered(input.turnId, Date.now());');
        expect(src).toContain('this.turn.answerDue(d.turnId, Date.now());\n    if (d.turnId != null) this.spotter?.answered(d.turnId, Date.now());');
    });
    it('answerFailed beside all three answerFailed calls', () => {
        expect(count('this.spotter?.answerFailed(')).toBe(3);   // the queue's, the queue drop, the end handler
        expect(count('this.turn.answerFailed(')).toBe(3);
    });
    it('turn identity: told at the end of the change (its mark must survive the reset of the per-turn state), and at a close', () => {
        const sync = method('private syncTurnIdentity(');
        before(sync, 'this.turnDedupId = undefined;', 'this.spotTurnIs(prev, id);');
        before(between("case 'close':", '\n  }\n'), 'this.turnSeenId = null;', 'this.spotTurnIs(prev, null);');
        const fn = method('private spotTurnIs(');
        before(fn, 'this.applyPipeline(true);', 'this.spotter?.turnIs(prev, next, Date.now());');
        expect(fn).toContain('this.retryVersionRefresh();');
    });
    it('3.1: report31 after the duplicate and late-report checks, before anything changes the machine; ignore returns', () => {
        const d = method('private dispatchDetection(');
        before(d, 'if (lateReportDrop(this.turn, d, now', "if (d.source === 'live' && this.spotter?.report31(d.verdict, now) === 'ignore') return;");
        before(d, "this.spotter?.report31(d.verdict, now) === 'ignore') return;", 'this.turn.liveClaim(');
    });
    it('the mark: told after the sync; a stand-in gives way to a verified mark', () => {
        const d = method('private dispatchDetection(');
        before(d, 'this.syncTurnIdentity();\n      const verified', "this.spotter?.marked(this.turnSeenId, d.source === 'live' ? '3.1' : 'rule', now);");
        expect(d).toContain('this.turnDetection = this.turnDetection?.standIn && verified ? d : pickTurnDetection(this.turnDetection, d);');
    });
    it('onMarked: sync, a stand-in detection when there is none, then a tick at once (outside the running call)', () => {
        const fn = method('private onSpotterMarked(');
        before(fn, 'this.syncTurnIdentity();', "this.turnDetection ??= { question: '', intent: intent ?? 'verbal', source: 'whisper', verdict: 'match', standIn: true };");
        before(fn, 'this.turnDetection ??=', 'queueMicrotask(() => this.turnTick());');
    });
    it('the router session: spot only on 4 Live, in both versions, enabled by the spotter; three events to the spotter', () => {
        const start = method('private startRouterSession(');
        expect(start).toContain('...(this.routerModel.model === ROUTER4_MODEL ? { spot: {');
        expect(start).toContain('enabled: () => this.spotter !== null,');
        expect(start).toContain('`[Spot] advice id=${a.gen}:${a.id} status=${a.status} relation=${a.relation} at=${a.at}`');
        expect(start).toContain("s.on('spot', (e: SpotEvent) => this.spotter?.spot(e));");
        expect(start).toContain("s.on('spotVoid', (e: SpotVoidEvent) => this.spotter?.spotVoid(e));");
        expect(start).toContain("s.on('session', (e: RouterSessionEvent) => this.onRouterSession(e));");
        expect(method('private onRouterSession(')).toContain('this.spotter?.session(e);');
    });
    it('the deps are pass-throughs', () => {
        const fn = method('private newSpotter(');
        for (const line of [
            'markSpotted: (turnId, at) => this.turn.markSpotted(turnId, at),',
            'onMarked: (_turnId, _by, intent) => this.onSpotterMarked(intent),',
            'askGroq: (text) => this.intelligenceManager.askGroqOnce(text),',
            'noEasyAnswer: (turnId) => this.routerArbiter.noEasyAnswer(turnId),',
            "reopen: () => this.routerSession?.refresh('silent'),",
        ]) expect(fn).toContain(line);
    });
});

describe('main.ts Version 2: switching', () => {
    it('waits for an open, undispatched turn; swaps the detector client and refreshes the session', () => {
        const fn = method('private applyPipeline(');
        expect(fn).toContain('if (!atTurnChange && s.open && !s.dispatched) return;');
        expect(fn).toContain('this.intelligenceManager.setDetectorGroq(false);');
        expect(fn).toContain('this.dropSpotter();');
        expect(fn).toContain('this.askVersionRefresh();');
    });
    it('a refresh not yet answered is asked again at most once a minute', () => {
        expect(method('private askVersionRefresh(')).toContain("this.routerSession.refresh('version');");
        expect(method('private retryVersionRefresh(')).toContain('Date.now() - this.versionRefreshAt >= 60_000');
        expect(method('private onRouterSession(')).toContain("if (e.why !== 'closed') this.versionRefreshAt = null;");
    });
    it('is applied by the setting, the Live mode and the meeting start, the start BEFORE the session', () => {
        before(method('public setPipelineVersion('), 'this.applyPipeline();', "this.broadcast('pipeline-status', this.getPipelineStatus());");
        const mode = method('public setLiveMode(');
        before(mode, 'this.applyPipeline();', 'this.startRouterSession();');
        before(mode, "if (next !== 'auto') this.resetTurn();", 'this.applyPipeline();');
        before(src.slice(src.indexOf('this.setupSystemAudioPipeline();\n\n        // Start System Audio')), 'this.applyPipeline();', 'this.startRouterSession();');
    });
});

/** The real mode-switch methods of main.ts, run on a bare object (main.ts itself cannot be imported). */
function modeSwitch(version: 1 | 2) {
    const names = ['public setLiveMode(', 'private applyPipeline(', 'private dropSpotter(', 'private resetTurn(', 'private askVersionRefresh('];
    const js = ts.transpileModule(`class Bare { ${names.map(n => `${method(n)}\n  }`).join('\n')} }`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
    const Bare = new Function('require', `${js}; return Bare;`)(() => ({ CredentialsManager: { getInstance: () => ({ setLiveMode() {} }) } }));
    const asked: string[] = [];
    const noop = () => {};
    const app = Object.assign(new Bare(), {
        pipeline: { version }, liveMode: 'off', spotter: null, isMeetingActive: false,
        routerSession: { refresh: (reason: string) => { asked.push(reason); } },
        turn: { snapshot: () => ({ open: false }), reset: noop }, routerWiring: { turnIdentity: noop },
        intelligenceManager: { setDetectorGroq: noop }, liveHold: { cancel: noop }, fragmentHold: { cancel: noop },
        newSpotter: () => ({ reset: noop, session: noop }), watchSpotter: noop, clearSpotterWatch: noop,
        stopLiveRouter: noop, stopRouterSession: noop, broadcast: noop,
    });
    return { asked, to: (mode: 'off' | 'suggest' | 'auto') => app.setLiveMode(mode) };
}

describe('main.ts: the Live mode and the version refresh', () => {
    beforeEach(() => { vi.spyOn(console, 'log').mockImplementation(() => {}); });
    afterEach(() => { vi.restoreAllMocks(); });
    it('Version 2 asks when hands-free is left and again on the way back', () => {
        const m = modeSwitch(2);
        m.to('auto');
        expect(m.asked).toEqual(['version']);
        m.to('suggest');
        expect(m.asked).toEqual(['version', 'version']);
        m.to('auto');
        expect(m.asked).toEqual(['version', 'version', 'version']);
    });
    it('Version 2 asks nothing when the Live mode goes off: the session is stopped', () => {
        const m = modeSwitch(2);
        m.to('auto');
        m.to('off');
        expect(m.asked).toEqual(['version']);
    });
    it('Version 1 never asks', () => {
        const m = modeSwitch(1);
        for (const mode of ['auto', 'suggest', 'auto', 'off'] as const) m.to(mode);
        expect(m.asked).toEqual([]);
    });
});

describe('main.ts Version 2: two minutes without 4 Live', () => {
    it('sets spotterDown, logs one line, broadcasts; the next up clears it', () => {
        expect(method('public getPipelineStatus(')).toContain('if (this.spotterDown) return { ...this.pipeline, spotterDown: true };');
        const watch = method('private watchSpotter(');
        expect(watch).toContain('120_000');
        expect(watch).toContain("console.log('[Spot] down reason=no-4-live-for-2min');");
        expect(watch).toContain("this.broadcast('pipeline-status', this.getPipelineStatus());");
        expect(method('private onRouterSession(')).toContain('this.clearSpotterWatch();');
        expect(method('private startRouterSession(')).toContain('this.watchSpotter();');
        expect(method('private dropSpotter(')).toContain('this.clearSpotterWatch();');
    });
});

describe('main.ts Version 2: the router-mute drill', () => {
    it('all three router write sites substitute, and the next session event ends the mute', () => {
        expect(count('this.routerSession?.write(this.routerPcm(chunk),')).toBe(3);
        expect(count('this.routerSession?.write(chunk,')).toBe(0);
        expect(method('private routerPcm(')).toContain('return muteChunk(chunk, this.drillMutedRouter);');
        expect(method('private onRouterSession(')).toContain('this.drillMutedRouter = false;');
        expect(method('private armFaultDrill(')).toContain('this.drillMutedRouter = true;');
        expect(method('private clearFaultDrill(')).toContain('this.drillMutedRouter = false;');
    });
});

describe('main.ts Version 2: the review points on the spotter (review-T47)', () => {
    it('turnIs is the LAST statement of the identity change (a kept call can mark inside it)', () => {
        const sync = method('private syncTurnIdentity(');
        expect(sync.slice(sync.indexOf('this.spotTurnIs(prev, id);')).split('\n').slice(1).join('').trim()).toBe('');
    });
    it('a turnTick inside turnTick leaves one timer: the mark ticks later, and a timer is cleared before one is armed', () => {
        expect(method('private onSpotterMarked(')).toContain('queueMicrotask(() => this.turnTick());');
        before(method('private turnTick('), 'const next = this.turn.nextTimerAt(Date.now());', 'if (this.turnTimer) clearTimeout(this.turnTimer);');
    });
    it('answerFailed reaches the spotter before the queue starts the next turn', () => {
        const end = between("this.intelligenceManager.on('suggested_answer_end'", "this.intelligenceManager.on('refined_answer_token'");
        before(end, 'isAnswerFailure(kind, generationId)', 'this.spotter?.answerFailed(turnId, Date.now());');
        before(end, 'this.spotter?.answerFailed(turnId, Date.now());', 'this.answerQueue?.ended(turnId, kind)');
    });
    it('a reset drops the spotter (nothing feeds the old one), and a new one is given the current Version 2 session', () => {
        expect(method('private resetTurn(')).toContain('this.dropSpotter();');
        const drop = method('private dropSpotter(');
        before(drop, 'if (!this.spotter) return;', 'this.spotter?.reset();');
        before(drop, 'this.spotter?.reset();', 'this.spotter = null;');
        expect(drop).toContain('this.intelligenceManager.setDetectorGroq(true);');
        expect(method('private onRouterSession(')).toContain("this.spotSession = this.spotter !== null && e.why !== 'closed' ? e : null;");
        const apply = method('private applyPipeline(');
        before(apply, 'this.spotter = this.newSpotter();', 'if (this.spotSession) this.spotter?.session(this.spotSession);');
    });
    it('a voice detector dropped while speaking takes the voice back, at every such place', () => {
        for (const block of src.split('this.interviewerVad = null;').slice(0, -1)) {
            const tail = block.slice(-700);
            expect(tail.includes('this.spotVadDropped();') || tail.includes('this.dropSpotter') || tail.includes('this.turn.reset();')).toBe(true);
        }
    });
});

describe('main.ts Version 2 step 2: follower turns', () => {
    it('the machine splits exactly while there is a spotter', () => {
        expect(src).toContain('seal: turnSealEnabled(), rescue: this.turnRescueOn, split: () => this.spotter !== null });');
    });
    it('a follower is prepared before anything commits, keyed on d.follows and never on the spotter', () => {
        const dispatch = between("case 'dispatch': {", "case 'supersede': {");
        before(dispatch, 'if (d.follows && followerDispatch(d.follows, input, {', "}) === 'skip') return;");
        before(dispatch, "}) === 'skip') return;", 'this.liveRouter?.noteInterviewerQuestion();');
        before(dispatch, "}) === 'skip') return;", 'this.spotDispatched(input);');
        before(dispatch, 'this.spotDispatched(input);', 'this.dispatchDetection(input);');
        expect(dispatch).not.toMatch(/if \([^\n]*this\.spotter/);
        expect(dispatch).toContain("leaderIntent: this.sentType?.turn === d.follows.turn ? this.sentType.intent : undefined,");
        expect(dispatch).toContain('detected: this.turnDetection?.intent,');
        expect(dispatch).toContain('this.sentType = { turn: input.turnId, intent: input.intent };');
        expect(dispatch).toContain('if (d.live.length === 0 && !d.follows) this.liveRouter?.noteDetectorOnlyQuestion();');
    });
    it('a retry for a leader that was never answered keeps the duplicate check', () => {
        const dispatch = between("case 'dispatch': {", "case 'supersede': {");
        before(dispatch, "}) === 'skip') return;", 'if (d.follows && followerAsksNothing(d.follows.own) && this.answeredTurn !== d.follows.turn) delete input.follower;');
        before(dispatch, 'delete input.follower;', 'this.dispatchDetection(input);');
        before(method('private dispatchDetection('), '// answer — mark first', 'if (d.turnDispatch && d.turnId != null) this.answeredTurn = d.turnId;');
        expect(method('private resetTurn(')).toContain('this.answeredTurn = null;');
    });
    it('the deduper takes a follower as it is; the queue gets the turn it replaces', () => {
        const d = method('private dispatchDetection(');
        expect(d).toContain('const verdict = d.follower ? this.chipDeduper.admitFollower(candidate) : this.chipDeduper.admit(candidate);');
        expect(d).toContain('}, d.replacesTurn);');
    });
    it('a follower is marked on its final, so Groq is not asked', () => {
        const at = src.indexOf('this.turn.final(segment.text, at, prov, segment.continues)');
        const block = src.slice(at, src.indexOf("speaker === 'user' && this.liveMode", at));
        before(block, 'this.spotter?.final(id, segment.text, at);', "if (this.turn.snapshot().follows) this.spotter?.marked(id!, 'follow', at);");
    });
    it('a supersede while Version 2 runs is logged as an error, then runs', () => {
        const sup = between("case 'supersede': {", "case 'close':");
        before(sup, "if (this.spotter) console.error(`[Spot] error supersede-in-v2 turn=${input.turnId ?? '-'}`);", 'commitSupersede(');
    });
});

describe('main.ts Version 2 step 2: the machine learns when an answer has text on screen', () => {
    it('at the one place every token and final reaches the renderer, the pipeline\'s and 4 Live\'s', () => {
        const fn = between('const send = (o: Outbound) => {', '\n    }\n');
        before(fn, 'if (!win) return', "if (o.ch !== 'source' && o.p.turnId !== undefined) this.turn.answerShown(o.p.turnId)");
    });
});

describe('main.ts Version 2 step 2: what is no longer on screen', () => {
    it('a failed answer is never shown: before the arbiter hears of the end and whether or not it has decided', () => {
        const end = between("this.intelligenceManager.on('suggested_answer_end'", "this.intelligenceManager.on('refined_answer_token'");
        before(end, "if (turnId != null && kind !== 'completed') this.turn.answerNeverShown(turnId)", 'this.routerWiring.onEnd(turnId, kind)');
    });
    it('the screen reset reaches the machine', () => {
        expect(method('public forgetShownAnswers(')).toContain('this.turn.forgetShown()');
    });
});
