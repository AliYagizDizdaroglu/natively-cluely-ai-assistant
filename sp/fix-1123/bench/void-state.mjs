// Per-model VOID and resume state (review I3, M1). Pure decisions + thin file helpers. The two run-bench processes run in parallel, so the state is per model:
//   VOID.<mk>.json  = this model's stop; resume.json = { at, models: { <mk>: cap } } = which models used their one resume.
// A legacy single VOID.json (written by the first run-bench build) is read as belonging to the model it names. `*.prev.json` archives are ignored.
import fs from 'node:fs';
import path from 'node:path';
import { D, MODELS, MKS, DEFAULT_CAP, RESUME_CAP_AFTER_CAP_VOID, RESUME_DEADLINE_ISO } from './common.mjs';

export const voidFile = (mk) => path.join(path.dirname(D.void), `VOID.${mk}.json`);
export const resumeFile = D.resume;
const rj = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
/** Every active VOID record: [{ mk, file, ...info }]. */
export function activeVoids(dir = path.dirname(D.void)) {
    const out = [];
    for (const f of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
        const m = /^VOID(?:\.(m35|m31))?\.json$/.exec(f);
        if (!m) continue;
        const info = rj(path.join(dir, f));
        const mk = m[1] ?? MKS.find((k) => MODELS[k].id === info.model) ?? 'unknown';
        out.push({ mk, file: f, ...info });
    }
    return out;
}
export const voidOf = (voids, mk) => voids.find((v) => v.mk === mk) ?? null;
/** null when this model may resume; else the reason. voidInfo = this model's active VOID; resumeRec = parsed resume.json or null. */
export function resumeProblem({ voidInfo, resumeRec, mk, nowMs }) {
    if (!voidInfo) return `--resume given but ${mk} has no VOID file`;
    if (!voidInfo.resumable) return `VOID reason ${voidInfo.reason} is not resumable`;
    if (resumeRec?.models?.[mk] !== undefined) return `${mk} already used its one resume`;
    if (nowMs >= Date.parse(RESUME_DEADLINE_ISO)) return 'a resume must start before 14:00 TST';
    return null;
}
/** The cap of one model: 330 only for the model whose OWN VOID is a cap VOID and which is resuming; --cap above 260 is refused otherwise (M1). Returns { cap } or { problem }. */
export function capFor({ argCap, resumed, voidReason }) {
    const allowHigh = !!resumed && voidReason === 'cap';
    if (argCap !== null && argCap !== undefined) {
        if (!(argCap > 0)) return { problem: '--cap must be positive' };
        if (argCap > DEFAULT_CAP && !allowHigh) return { problem: `--cap ${argCap} is above ${DEFAULT_CAP}: only a resume after THIS model's cap VOID may go above (to ${RESUME_CAP_AFTER_CAP_VOID})` };
        if (argCap > RESUME_CAP_AFTER_CAP_VOID) return { problem: `--cap above ${RESUME_CAP_AFTER_CAP_VOID}` };
        return { cap: argCap };
    }
    return { cap: allowHigh ? RESUME_CAP_AFTER_CAP_VOID : DEFAULT_CAP };
}
/** "All calls stop at once": another model's daily or cap VOID stops this one before it spawns. Returns the reason or null. */
export const otherStops = (voids, mk) => { const v = voids.find((x) => x.mk !== mk && (x.reason === 'daily' || x.reason === 'cap')); return v ? `${v.mk} is VOID (${v.reason}): all calls stop` : null; };
