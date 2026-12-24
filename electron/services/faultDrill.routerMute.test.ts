import { describe, it, expect } from 'vitest';
import { parseDrill } from './faultDrill';

// Version 2 T6: `router-mute@<sec>` gives the 4 Live session zeros until its next session event. Same refusals as the other drills.
const ok = { packaged: false, harness: true, routerOn: true };

describe('parseDrill router-mute', () => {
    it('parses alone and beside the other faults', () => {
        expect(parseDrill('router-mute@60', ok)).toEqual({ ok: true, faults: [{ kind: 'router-mute', atSec: 60 }] });
        expect(parseDrill('router-drop@5,router-mute@60,ear-mute@90', ok).faults?.map((f) => f.kind)).toEqual(['router-drop', 'router-mute', 'ear-mute']);
    });
    it.each([
        ['packaged', { packaged: true, harness: true, routerOn: true }],
        ['not-harness', { packaged: false, harness: false, routerOn: true }],
        ['router-off', { packaged: false, harness: true, routerOn: false }],
    ] as const)('refused: %s', (reason, env) => {
        expect(parseDrill('router-mute@60', env)).toEqual({ ok: false, reason });
    });
    it('a repeat or a missing time is a parse refusal', () => {
        expect(parseDrill('router-mute@5,router-mute@9', ok)).toEqual({ ok: false, reason: 'parse', token: 'router-mute@9' });
        expect(parseDrill('router-mute', ok)).toEqual({ ok: false, reason: 'parse', token: 'router-mute' });
    });
});
