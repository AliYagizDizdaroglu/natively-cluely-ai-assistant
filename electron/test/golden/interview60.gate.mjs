// The model gate of the interview60 flight harness: gemini-3.5-flash-lite must answer before an hour
// starts; gemini-3.1-flash-lite only warns (user rule: "start when 3.5-lite is fine; 3.1 only warns").
// Pure (network and sleep injected) so the gate is testable without a key.

const REQUIRED = 'gemini-3.5-flash-lite';
const OPTIONAL = 'gemini-3.1-flash-lite';

/** Five consecutive 200s on 3.5-lite, `gapMs` apart, then one 3.1-lite call that can only warn. Returns { ready: true } or { ready: false, reason }. */
export async function probeModels({ alive, sleep, log = console.log, gapMs = 15000 }) {
    for (let k = 1; k <= 5; k++) {
        const s = await alive(REQUIRED);
        log(`PROBE  ${REQUIRED} HTTP ${s} (${k}/5)`);
        if (s === 429) return { ready: false, reason: `${REQUIRED} quota (429)` };
        if (s !== 200) return { ready: false, reason: `${REQUIRED} HTTP ${s}` };
        if (k < 5) await sleep(gapMs);
    }
    const s31 = await alive(OPTIONAL);
    if (s31 !== 200) log(`WARN  ${OPTIONAL} HTTP ${s31} (not required)`);
    return { ready: true };
}

/** Preflight model rows: `required` is the PASS/FAIL row (3.5-lite); `warn` is a line for 3.1-lite, or null when it answers. */
export function modelRows(s31, s35) {
    return {
        required: { label: `${REQUIRED} answering`, good: s35 === 200, detail: `HTTP ${s35}` },
        warn: s31 === 200 ? null : `${OPTIONAL} HTTP ${s31} (not required)`,
    };
}
