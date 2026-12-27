// Preload: node --import <this> ... Wraps globalThis.fetch with the ledger. Env: LEDGER_FILE, LEDGER_MODEL, LEDGER_CAP.
// On a stop (cap or daily quota) the process exits 87 BEFORE any request is sent (the runner would otherwise sleep and retry a throw).
import { makeLedgerFetch } from './ledger-core.mjs';
const { LEDGER_FILE, LEDGER_MODEL, LEDGER_CAP } = process.env;
if (!LEDGER_FILE || !LEDGER_MODEL || !LEDGER_CAP) { console.error('fetch-ledger: LEDGER_FILE, LEDGER_MODEL and LEDGER_CAP must be set'); process.exit(86); }
globalThis.fetch = makeLedgerFetch({ realFetch: globalThis.fetch, file: LEDGER_FILE, model: LEDGER_MODEL, cap: Number(LEDGER_CAP), onStop: (why) => { console.error(`fetch-ledger: STOP (${why})`); process.exit(87); } });
