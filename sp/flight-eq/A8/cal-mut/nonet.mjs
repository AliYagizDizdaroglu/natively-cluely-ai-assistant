// No-network preload for every calibration process (fix round 2, N1). Imported first by a8-cal-util.mjs (so a cal run directly is protected) and
// preloaded by cal-mut/run-cals.mjs, fail-before.mjs and a8-mutate.mjs through NODE_OPTIONS (so the processes they spawn are protected too).
//   - globalThis.fetch is replaced by a function that THROWS "NETWORK BLOCKED IN CAL" and counts the attempt. The stubs the cals inject
//     (fetchImpl) never touch globalThis.fetch, so any count here is a real attempt to leave the machine.
//   - A8_CAL=1 (a8-run refuses its real key read) and A8_ENV_FILE=<a path that does not exist> (the .env fallback can only fail).
//   - At exit, if A8_NONET_LOG is set, one line `pid <n> fetch-attempts <k>` is appended, so a harness can total them.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const KEY = Symbol.for('a8.nonet');
if (!globalThis[KEY]) {
    const state = { attempts: 0 };
    globalThis[KEY] = state;
    process.env.A8_CAL = '1';
    process.env.A8_ENV_FILE = path.join(os.tmpdir(), 'a8-cal-no-such-dir', 'no-such.env');
    globalThis.fetch = async () => { state.attempts++; throw new Error('NETWORK BLOCKED IN CAL'); };
    process.on('exit', () => {
        if (process.env.A8_NONET_LOG) { try { fs.appendFileSync(process.env.A8_NONET_LOG, `pid ${process.pid} fetch-attempts ${state.attempts}\n`); } catch { /* best effort */ } }
    });
}
export const nonetAttempts = () => globalThis[KEY].attempts;
/** A deliberate probe (a cal proving the block works): the blocked fetch is called and its attempt is NOT counted. Returns the error message. */
export async function probeBlocked() {
    const before = globalThis[KEY].attempts;
    let msg = '';
    try { await fetch('http://127.0.0.1:9/'); msg = 'FETCH WENT OUT'; } catch (e) { msg = e.message; }
    globalThis[KEY].attempts = before;
    return msg;
}
