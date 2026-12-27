// Fetch ledger core (REGISTRATION section 2 fetch-ledger, sections 4 and 5). Pure of the real network: the caller injects realFetch.
// Appends {model, at, status, quotaId} per attempt to the ledger file. Throws LedgerStop BEFORE sending once the model has reached its cap,
// or once ANY model's ledger holds a daily-quota 429 (a 429 whose recorded quotaId contains PerDay). Nothing else of a response body is stored.
import fs from 'node:fs';

export class LedgerStop extends Error { constructor(reason, msg) { super(msg); this.name = 'LedgerStop'; this.reason = reason; } }
/** Parses the ledger. The LAST line may be half-written by the other process: it is skipped if it does not parse (M3); any earlier bad line still throws. */
export function parseLedger(text) {
    const lines = text.split('\n').filter((l) => l.trim());
    return lines.map((l, i) => { try { return JSON.parse(l); } catch (e) { if (i === lines.length - 1) return null; throw e; } }).filter((x) => x !== null);
}
export const readLedger = (file) => (fs.existsSync(file) ? parseLedger(fs.readFileSync(file, 'utf8')) : []);
/** Integrity problems of the ledger for the scorer (M2): a daily-quota 429, an attempt count over a model's cap, or no registration line (with the registered sha) before the first attempt. caps = { model: cap }. */
export function ledgerProblems(recs, caps, regSha12) {
    const out = [];
    const d = dailyHit(recs); if (d) out.push(`a daily-quota 429 is on record (${d.model})`);
    for (const [model, cap] of Object.entries(caps)) { const n = attemptsOf(recs, model); if (n > cap) out.push(`${model}: ${n} attempts over its cap ${cap}`); }
    const firstAttempt = recs.findIndex((r) => r.status !== undefined);
    const reg = recs.findIndex((r) => r.event === 'registration' && r.sha12 === regSha12);
    if (reg < 0) out.push(`no registration line with sha12 ${regSha12} in the ledger`);
    else if (firstAttempt >= 0 && reg > firstAttempt) out.push('the registration line comes after the first call');
    return out;
}
export const attemptsOf = (recs, model) => recs.filter((r) => r.model === model && r.status !== undefined).length;
/** A 429 is daily-quota only if its recorded quotaId contains PerDay; a 429 with no quotaId is transient (Revision 2 change 5). Pure. */
export const isDailyQuota = (rec) => !!rec && rec.status === 429 && typeof rec.quotaId === 'string' && rec.quotaId.includes('PerDay');
export const dailyHit = (recs) => recs.find(isDailyQuota) || null;
/** The quotaId a 429 body names, or null. Only this string leaves the body. */
export function quotaIdOf(text) {
    const m = /"quotaId"\s*:\s*"([^"]{1,200})"/.exec(text || '');
    return m ? m[1] : null;
}
export function makeLedgerFetch({ realFetch, file, model, cap, now = () => new Date().toISOString(), onStop = () => {} }) {
    if (!file || !model || !Number.isFinite(cap)) throw new Error('ledger fetch: file, model and a numeric cap are required');
    const append = (rec) => fs.appendFileSync(file, JSON.stringify(rec) + '\n');
    const wrapped = async (input, init) => {
        const recs = readLedger(file);
        const d = dailyHit(recs);
        if (d) { onStop('daily'); throw new LedgerStop('daily', `ledger: a daily-quota 429 is on record (${d.model}); all calls stop`); }
        const used = attemptsOf(recs, model);
        if (used >= cap) { onStop('cap'); throw new LedgerStop('cap', `ledger: ${model} reached its cap (${used}/${cap}); refusing to send`); }
        let res;
        try { res = await realFetch(input, init); }
        catch (e) { append({ model, at: now(), status: 0, quotaId: null, error: String((e && e.message) || e).slice(0, 80) }); throw e; }
        let quotaId = null;
        if (res.status === 429) { try { quotaId = quotaIdOf(await res.clone().text()); } catch { quotaId = null; } }
        append({ model, at: now(), status: res.status, quotaId });
        return res;
    };
    wrapped.__ledger = true;
    return wrapped;
}
