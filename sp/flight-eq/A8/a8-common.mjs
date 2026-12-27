// Shared constants for the A8 replay lab tools (flight-eq amendment A8 + rev1 + rev2, A8-REV2-CHECK findings 2 and 3).
// No side effects on import; no model call; no key; no prompt or answer text is ever printed by anything here.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const A8 = HERE;                                            // L/flight-eq/A8
export const E = path.dirname(A8);
export const L = path.dirname(E);
export const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
export const GOLDEN = `${MAIN}/electron/test/golden`;
// I2: the dist files are SNAPSHOTS under A8/dist-snapshot (copied from MAIN's dist, branch head 8e82d225, built 2026-10-28 20:53 by the
// controller), pinned by sha256 here. The runner and the builder refuse on a mismatch; nothing reads MAIN's live dist any more.
export const SNAPSHOT_DIR = path.join(A8, 'dist-snapshot');
export const FILTER_SHA = 'eea487cccef5b64859de388028cd71575162066be303f3bde4b7a6fcf2400d68';      // verbalStreamFilter.js
export const EQ_DIST_SHA = '56bfb8b11c522dd40ea5d99382de140407874b3894f1d6088e36c5a162fb6644';     // earlierQuestion.js (carries LABEL; unframed)
export const FILTER_JS = path.join(SNAPSHOT_DIR, 'verbalStreamFilter.js');
export const EQ_DIST_JS = path.join(SNAPSHOT_DIR, 'earlierQuestion.js');
/** Throws unless both snapshot files in `dir` hash to the pins. Returns { file: { sha, mtime } } for the log. */
export function checkSnapshot(dir = SNAPSHOT_DIR) {
    const out = {};
    for (const [f, pin] of [['verbalStreamFilter.js', FILTER_SHA], ['earlierQuestion.js', EQ_DIST_SHA]]) {
        const p = path.join(dir, f);
        if (!fs.existsSync(p)) throw new Error(`dist snapshot file ${p} is missing`);
        const s = sha(fs.readFileSync(p));
        if (s !== pin) throw new Error(`dist snapshot ${f} sha256 ${s.slice(0, 12)}... is not the pin ${pin.slice(0, 12)}...`);
        out[f] = { sha: s, mtime: fs.statSync(p).mtime.toISOString() };
    }
    return out;
}
// I4: the A8 documents the runner hashes and logs at launch (rev1 F14d, extended to rev2, rev3 and their checks)
export const A8_DOCS = ['AMENDMENT-A8.md', 'A8-RECHECK.md', 'AMENDMENT-A8.rev1.md', 'A8-REV1-RECHECK.md', 'AMENDMENT-A8.rev2.md', 'A8-REV2-CHECK.md', 'AMENDMENT-A8.rev3.md', 'USER-RULING-A8.txt'];
export const REF_JS = `${L}/followup-context/earlierQuestions.ref.mjs`;
export const REF_SHA = '0459f578e47706424df0c41684a46c041fa52109923c1eb25df1c484d0dda256';
export const FT_R = `${L}/followup-turn/R`;
export const QUOTA_LEDGER = `${L}/quota-ledger-today.mjs`;
// FQ_OUT-style override: tests point the run/blind outputs at a scratch folder; the real sitting leaves it unset.
export const OUT_DIR = process.env.A8_OUT_DIR ?? path.join(A8, 'run');
export const sha = (b) => createHash('sha256').update(b).digest('hex');
export const sha12 = (b) => sha(b).slice(0, 12);

// A8.1: the framing line, exact, with its sha pin (three places must agree: A8.md, the builder, the app test).
export const FRAMING = 'Constraints the earlier question set (limits, caps, rules) still hold unless the new question changes them; keep them in your answer.';
export const FRAMING_SHA = '0b54e097cdcc9feb9bbb6cb06769092d4486fcf16595c2225765a892f9b1e1a8';
export const FRAMING_CHARS = 133;

// A8.2 material: three captured-prompt sources (sha256/12 as A8.md read them on 2026-10-26).
export const EQ_RUN = '2026-10-06T01-12-56-eq';
export const SOURCES = {
    eq: { file: `${GOLDEN}/interview60.runs/${EQ_RUN}/interview60.prompts.json`, sha12: '83960e9b76a9', run: EQ_RUN, kind: 'prompts', ids: ['S1Q04F', 'S1Q06F', 'S2Q05F', 'S2Q08F'] },
    s50m: { file: `${FT_R}/s50m-gated-turn.json`, sha12: '897d18cd9943', run: '2026-09-22T08-22-50-s50m', kind: 'gated', ids: ['S1Q04F', 'S1Q06F', 'S2Q05F', 'S2Q08F', 'D1', 'D2', 'D3'] },
    s50l: { file: `${FT_R}/s50l-gated-turn.json`, sha12: 'ea9464fef039', run: '2026-09-21T08-22-34-s50l', kind: 'gated', ids: ['S1Q04F', 'S1Q06F', 'S2Q05F', 'S2Q08F', 'D1', 'D2', 'D3'] },
};
export const SOURCE_ORDER = ['eq', 's50m', 's50l'];
export const timelineFile = (source) => `${GOLDEN}/interview60.runs/${SOURCES[source].run}/interview60.timeline.json`;
export const ROSTER_IDS = ['S1Q04F', 'S1Q06F', 'S2Q05F', 'S2Q08F'];
export const D_IDS = ['D1', 'D2', 'D3'];
export const ARMS = ['N', 'B', 'F'];
// the six permutations, fixed order; the runner picks PERMS[(entryIndex + rep) % 6]
export const PERMS = [['N', 'B', 'F'], ['N', 'F', 'B'], ['B', 'N', 'F'], ['B', 'F', 'N'], ['F', 'N', 'B'], ['F', 'B', 'N']];

// Subsets (A8.2 "Tuning vs scoring"): T = every entry whose follow-up is S2Q05F (eq/s50m/s50l S2Q05F + s50m/s50l D2 = 5);
// S' = the other 13; S = S' without D (9 roster entries).
export const entryName = (source, id) => `${source}:${id}`;
export const isD = (id) => /^D\d$/.test(id);
export const isT = (source, id) => id === 'S2Q05F' || (isD(id) && id === 'D2');
export const inSprime = (source, id) => !isT(source, id);
export const inS = (source, id) => !isT(source, id) && !isD(id);

// Legs (rev1 A8r.2 / rev2 N7 + the controller's decision 2026-10-28 09:30: back leg 3 reps).
export const LEGS = {
    front: { model: 'gemini-3.5-flash-lite', thinking: 'HIGH', reps: 8, cap: 480, ids: 'all' },
    back: { model: 'gemini-3.1-flash-lite', thinking: 'LOW', reps: 3, cap: 130, ids: 'roster' },
};
export const GRADER_MODEL = 'claude-opus-5-5';
export const CALL_TIMEOUT_MS = 120000;
export const QUOTA_CAP = 500;
export const USED31_MAX = 370;           // 500 - 130 (rev2 A8r2.5, finding 3b: the ledger's used31 already includes extra)
export const BACK_NEEDS = 130;
export const STOP_BEFORE_RESET_MS = 120000;   // finding 2a: hard stop = next reset - 120 s = 06:58:00Z

/** The entries of one leg in walk order: eq, s50m, s50l; roster ids then D ids (front only). */
export function entriesFor(leg) {
    const out = [];
    for (const source of SOURCE_ORDER) {
        for (const id of SOURCES[source].ids) {
            if (leg === 'back' && isD(id)) continue;
            out.push({ source, id, entry: entryName(source, id) });
        }
    }
    return out;
}

/** Arm order of one call group: rotation by (entryIndex + rep) mod 6 (rep is 1-based). */
export const permFor = (entryIndex, rep) => PERMS[(entryIndex + rep) % 6];

/** Hard stop (06:58:00Z of the day after the reset the sitting started under). Refuse a call when now + 120 s >= stop. */
export const hardStopMs = (resetMs) => resetMs + 86400000 - STOP_BEFORE_RESET_MS;

export async function importMainArm() {
    return import(pathToFileURL(`${GOLDEN}/earlierQuestionArm.mjs`).href);
}
export async function importRef() {
    if (sha(fs.readFileSync(REF_JS)) !== REF_SHA) throw new Error(`${REF_JS} is not the hashed design-2 reference (${REF_SHA.slice(0, 8)}...)`);
    return import(pathToFileURL(REF_JS).href);
}
