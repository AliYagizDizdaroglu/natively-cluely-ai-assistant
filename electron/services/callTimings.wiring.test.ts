// main.ts, ipcHandlers.ts and preload.ts have no unit harness: the wiring is pinned on the source text (like main.bundle1Wiring.test.ts).
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createInterviewerTurn } from './interviewerTurn';
import { SWITCH_NAMES } from '../archive/setupInfo';

const read = (f: string) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const main = read('main.ts');
const count = (re: RegExp) => (main.match(re) ?? []).length;

describe('the turn machine gives the last final time', () => {
    it('null without a turn or a final; the latest final otherwise', () => {
        const turn = createInterviewerTurn();
        expect(turn.finalAt()).toBeNull();
        turn.speech(true, 10);
        expect(turn.finalAt()).toBeNull();
        turn.final('How would you shard', 20);
        turn.final('this database?', 35);
        expect(turn.finalAt()).toBe(35);
        turn.reset();
        expect(turn.finalAt()).toBeNull();
    });
});

describe('wiring', () => {
    it('the switch is in the archive allow-list', () => expect(SWITCH_NAMES).toContain('NATIVELY_CALL_TIMINGS'));
    it('the recorder exists only with the switch on; off, the lifecycle listener is today\'s', () => {
        expect(main).toContain('if (callTimingsEnabled()) {');
        expect(main).toContain('console.log(describeCallTimingsAtStartup())');
        expect(main).toContain('else if (mode.on) this.intelligenceManager.setMeetingLifecycleListener(this.interviewArchive)');
        expect(main).toContain('fanOut(mode.on ? [this.interviewArchive, this.callTimings] : [this.callTimings])');
    });
    it('both commits (dispatch and supersede) record the decision, beside answerDue', () => {
        // Version 2's spotter line may stand between (pinned there by main.v2Wiring.test.ts)
        expect(count(/this\.turn\.answerDue\([^\n]*\n(\s*if \([^)]*\) this\.spotter\?\.answered\([^\n]*\n)?\s*if \([^)]*\) this\.noteDecided\(/g)).toBe(2);
    });
    it('the times come from the turn machine, with the assumed stop left out (callTimings.v2.test.ts)', () => {
        expect(main).toContain('this.callTimings.decided(turnId, decisionTimes(this.turn, turnId, this.assumedStopAt));');
    });
    it('Version 2: the assumed stop is remembered, and a merged queued follower is attached to its successor', () => {
        const stop = main.slice(main.indexOf('private onAssumedStop('), main.indexOf('private onSpotterResume('));
        expect(stop).toContain('this.assumedStopAt = at;');
        expect(main).toContain('if (d.turnId != null && d.replacesTurn !== undefined) this.callTimings?.mergedInto(d.replacesTurn, d.turnId);');
    });
    it('the queue start and the text on screen are recorded', () => {
        expect(main).toContain('this.callTimings?.answerStarted(');
        expect(main).toContain("this.callTimings?.shown(o.p.turnId, o.p.origin, this.routerModel.model, o.ch === 'final')");
    });
    it('the meeting view can read it, only with the switch on, and deleting a meeting deletes it', () => {
        const ipc = read('ipcHandlers.ts');
        expect(ipc).toContain('safeHandle("get-call-timings"');
        expect(ipc).toContain('appState.getCallTimings(id)');
        expect(ipc).toMatch(/deleteMeeting\(id\);\s*if \(deleted\) appState\.deleteCallTimings\(id\);/);
        expect(ipc).toMatch(/clearAllData\(\);\s*if \(result\) appState\.clearCallTimings\(\);/);
        expect(read('preload.ts')).toContain('getCallTimings: (id: string) => ipcRenderer.invoke("get-call-timings", id)');
        expect(main).toContain('return this.callTimings ? readCallTimings(callTimingsDir(), meetingId) : null');
    });
});
