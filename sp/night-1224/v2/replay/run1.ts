// Run 1 (T10): the turn machine of 48dc636c against the branch's, same events, every flight. Counts and times only, never text.
import fs from 'node:fs';
import path from 'node:path';
import { parseRunLog, replayLogEvents, type ReplayOptions } from '@wt/services/interviewerTurn.logReplay';
import { DEFAULT_TURN_CONSTANTS } from '@wt/services/interviewerTurn';
import { createInterviewerTurn as oldTurn } from './old/electron/services/interviewerTurn';

const RUNS = process.env.NATIVELY_RUNS_DIR!;
const runs = fs.readdirSync(RUNS).filter((n) => /-(stress-38|stress-4l|n24a-vad|n24b-turn|n24c-all|g1-v1)$/.test(n));
let bad = 0;
for (const run of runs) {
    const ev = parseRunLog(fs.readFileSync(path.join(RUNS, run, 'natively_debug.log'), 'utf8'));
    for (const [label, opts] of [['app', { revive: true, seal: true, rescue: true, textRule: true }], ['reader-default', { revive: true }]] as [string, ReplayOptions][]) {
        const whole = (o: ReplayOptions) => { const r = replayLogEvents(ev, o); return { r, lines: [...r.decisions, ...r.outcomes, ...r.turnIds].map((x) => JSON.stringify(x)) }; };
        const now = whole(opts), old = whole({ ...opts, create: oldTurn }), gate = whole({ ...opts, constants: { ...DEFAULT_TURN_CONSTANTS, gateMs: 1300 } });
        const differs = (a: string[], b: string[]) => a.filter((x) => !b.includes(x)).length + b.filter((x) => !a.includes(x)).length;
        const same = JSON.stringify(old.lines) === JSON.stringify(now.lines);
        const gateDiffers = differs(now.lines, gate.lines);
        if (!same || !gateDiffers) bad++;
        console.log(`run1 ${run} ${label}: decisions=${now.r.decisions.length} dispatched=${now.r.decisions.filter((x) => x.d.kind === 'dispatch' || x.d.kind === 'supersede').length} outcomes=${now.r.outcomes.length} old-vs-new=${same ? 'identical' : `DIFFERS(${differs(old.lines, now.lines)})`} gate1300-differs=${gateDiffers}`);
    }
}
console.log(bad ? `FAIL ${bad}` : 'PASS');
process.exit(bad ? 1 : 0);
