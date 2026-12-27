// q4-1209 night: small shared helpers.
import fs from 'node:fs';

export const J = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
export const readJson = (f) => { try { return J(f); } catch { return null; } };
export const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
export const countOf = (x) => (Array.isArray(x) ? x.length : x ? 1 : 0);   // offers/cues may be an array, an object or null

// As q4-1206 tally-core: no first word, or a first attempt that was not ok, is +Infinity - never dropped.
// q4-1209 (PREREG S3): a guard fire also counts +Infinity (the user saw nothing in time on the first attempt).
export const fwOf = (r) => (r.ttft == null || (r.firstAttempt && r.firstAttempt.status !== 'ok') || r.guard?.fired ? Infinity : r.ttft);
export const isHole = (r) => !String(r.spoken ?? '').trim();
