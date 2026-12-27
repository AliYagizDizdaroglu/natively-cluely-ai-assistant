// q4-1210 night: small shared helpers (adapted from q4-1209/night/common.mjs).
import fs from 'node:fs';

export const J = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
export const readJson = (f) => { try { return J(f); } catch { return null; } };
export const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
export const fin = (x) => typeof x === 'number' && Number.isFinite(x);

// First word as every q4-1206/q4-1209 tally: no first word, or a first attempt that was not ok, or an empty-answer guard fire = +Infinity (never dropped).
// r.fw is the ms from the FIRST attempt's start to the first released non-empty spoken character (null = none). JSON cannot hold Infinity, so it is derived here.
export const fwOf = (r) => (r.fw == null || (r.firstAttempt && r.firstAttempt.status !== 'ok') || r.emptyGuard?.fired ? Infinity : r.fw);
export const isHole = (r) => !String(r.spoken ?? '').trim();
export const sleepReal = (ms) => new Promise((r) => setTimeout(r, ms));
