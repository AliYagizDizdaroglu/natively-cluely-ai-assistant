import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/**
 * bundle-1 SPEC 5.2 and 7: main.ts registers everything against the Electron runtime and has no unit harness, so the
 * wiring of the silent-ear watch and the fault drill is pinned on the source text (like ipcHandlers.typedPrompt.test.ts).
 * The pure parts (earSilence, faultDrill, shouldFailOver, LiveRouterSession.drillDrop) have their own behavioural tests.
 */
const src = fs.readFileSync(path.join(__dirname, 'main.ts'), 'utf8');
const lines = src.split('\n').map((l) => l.trim());
const count = (re: RegExp) => lines.filter((l) => re.test(l)).length;

describe('main.ts wiring: fault drill', () => {
    it('all three ear write sites go through earPcm (the mute substitution), and none writes the raw chunk', () => {
        expect(count(/this\.liveRouter\?\.write\(this\.earPcm\(chunk\),/)).toBe(3);
        expect(count(/this\.liveRouter\?\.write\(chunk,/)).toBe(0);
    });
    it('the drill is armed once per meeting start, right after the router session starts, and cleared at endMeeting', () => {
        const i = lines.findIndex((l) => l === 'this.startRouterSession();');
        expect(lines[i + 1]).toBe('this.armFaultDrill();');
        expect(count(/^this\.armFaultDrill\(\);$/)).toBe(1);
        expect(count(/^this\.clearFaultDrill\(\);$/)).toBeGreaterThanOrEqual(1);
    });
    it('the gate reads packaged, the harness start variable and the router flag', () => {
        expect(src).toMatch(/parseDrill\(spec, \{ packaged: app\.isPackaged, harness: process\.env\.NATIVELY_AUTOSTART_MEETING === '1', routerOn: this\.routerEnabled \}\)/);
        expect(src).toContain('`[Drill] refused reason=');
        expect(src).toContain('`[Drill] armed ${spec}`');
    });
});

describe('main.ts wiring: mic-stall drill', () => {
    it('silences the capture that is current when the timer fires', () => {
        expect(src).toContain('this.microphoneCapture?.drillStall();');
    });
});

describe('main.ts wiring: silent-listener failover', () => {
    it('the watch exists only with the router flag, is armed on the ear\'s first connected status, and is fed captions', () => {
        expect(src).toContain('const silence = this.routerEnabled ? createEarSilenceWatch({ tailMs: earSilenceTailMsFromEnv() }) : null;');
        expect(src).toContain("if (s.state === 'connected') silence?.arm();");
        expect(src).toContain('silence?.caption(Date.now());');
    });
    it('interviewer utterance events feed it, and a tick is scheduled at end + grace', () => {
        expect(src).toContain('this.earSilence?.utteranceStart(Date.now());');
        expect(src).toContain('this.earSilence.utteranceEnd(Date.now());');
        expect(src).toContain('setTimeout(() => this.checkEarSilence(), EAR_SILENCE_GRACE_MS + 250)');
    });
    it('silent goes through shouldFailOver with reason silent-listener, shares failOverEar with the status path, and logs once when there is nowhere left to go', () => {
        expect(src).toContain("state: 'failed', reason: 'silent-listener',");
        expect(src).toContain("this.failOverEar(router, 'silent-listener');");
        expect(src).toContain('this.failOverEar(router, s.reason);');
        expect(src).toContain('[Router] ear silent model=${router.getModel() === EAR_FAILOVER_MODEL ? \'2.5\' : \'3.1\'} no-failover-left');
        // the failover line itself is written in ONE place
        expect(count(/\[Router\] ear failover from=3\.1 to=2\.5 reason=/)).toBe(1);
    });
});

describe('main.ts wiring: the Live router defaults ON (user ruling 2026-10-18)', () => {
    it('the flag is on unless NATIVELY_LIVE_ROUTER is exactly "0"', () => {
        expect(src).toContain("private readonly routerEnabled = process.env.NATIVELY_LIVE_ROUTER !== '0';");
        expect(src).not.toContain("process.env.NATIVELY_LIVE_ROUTER === '1'");
    });
});

describe('main.ts wiring: harness autostart shows the overlay', () => {
    it('setWindowMode(overlay, true) is called once, inside the unpackaged + env gate, after startMeeting resolves', () => {
        const gate = src.indexOf("if (!app.isPackaged && process.env.NATIVELY_AUTOSTART_MEETING === '1') {");
        expect(gate).toBeGreaterThan(-1);
        const end = src.indexOf('\n  }\n', gate);
        const block = src.slice(gate, end);
        const start = block.indexOf('appState.startMeeting(');
        const show = block.indexOf("appState.getWindowHelper().setWindowMode('overlay', true)");
        expect(start).toBeGreaterThan(-1);
        expect(show).toBeGreaterThan(start);
        expect(block.slice(start, show)).toContain('.then(');
        // nowhere else in main.ts
        expect(src.split("getWindowHelper().setWindowMode('overlay', true)").length - 1).toBe(1);
    });
});

describe('main.ts wiring: the live router model switch', () => {
    it('a bad value is refused inside the start-up validation that exits the app', () => {
        const refuse = src.indexOf('— refusing to start`)');
        const block = src.slice(src.lastIndexOf('  try {', refuse), refuse);
        expect(block).toContain('readRouterModel(process.env.NATIVELY_LIVE_ROUTER_MODEL);');
        expect(refuse).toBeLessThan(src.indexOf('const appState = AppState.getInstance()\n'));
    });
    it('the arbiter is told it is tool mode only for gemini-4-live', () => {
        expect(src).toContain('toolMode: this.routerModel.model === ROUTER4_MODEL,');
    });
    it('is read once, goes to the session and the arbiter label, and is always logged with its source (the judge labels Live answers from this line)', () => {
        expect(count(/readRouterModel\(process\.env\.NATIVELY_LIVE_ROUTER_MODEL\)/)).toBe(2);   // the start-up check and the field
        expect(src).toContain('model: this.routerModel.model,');
        expect(src).toContain('liveLabel: this.routerModel.model,');
        expect(src).toMatch(/\n    console\.log\(`\[Main\] live router model: \$\{this\.routerModel\.model\} \(\$\{this\.routerModel\.source\}\)`\)/);
    });
});
