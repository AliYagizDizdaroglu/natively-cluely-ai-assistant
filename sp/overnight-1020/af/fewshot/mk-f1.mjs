// Throwaway spike (2026-10-21, user-approved): F1 = the S5 Live baseline system file (app-system.B0.txt, sha12 a4fa029cb80e) + 3 worked examples.
// The examples are on topics absent from live40, so copying shows up as a miss. Inserted after the "say nothing" paragraph, before the candidate CONTEXT.
import fs from 'node:fs'; import crypto from 'node:crypto';
const B0 = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/overnight-1020/af/live/app-system.B0.txt';
const src = fs.readFileSync(B0, 'utf8');
const sha12 = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 12);
if (sha12(src) !== 'a4fa029cb80e') { console.error('B0 sha mismatch', sha12(src)); process.exit(2); }
const anchor = 'If what you heard is not a question for the candidate, say nothing.\n';
if (src.split(anchor).length !== 2) { console.error('anchor not found exactly once'); process.exit(2); }
const EX = `
Three examples of the right shape. They are about other questions: never reuse their content, only their shape. The first sentence is the answer itself, every part asked gets its specific point, and nothing else is said.

Interviewer: What is a Python generator?
You: A generator is a function that yields values one at a time instead of building the whole list in memory. Each yield pauses it and keeps its state, so I use generators to stream large files or batches lazily.

Interviewer: What's the difference between TCP and UDP?
You: TCP is connection-based and guarantees ordered, reliable delivery through acknowledgements and retransmission, at the cost of extra latency. UDP just sends datagrams with no delivery guarantee, so it is faster and suits video calls or metrics where a lost packet does not matter.

Interviewer: How would you change a column in a Postgres table that a live service reads, without downtime, and how would you roll back?
You: I would do it as expand and contract: add the new column, backfill it in small batches, and have the service write both columns before switching reads over. Rollback is cheap because the old column stays untouched until the new path has run cleanly for a few days; only then do I drop it.
`;
const out = src.replace(anchor, anchor + EX);
fs.writeFileSync(new URL('./app-system.F1.txt', import.meta.url), out);
console.log('B0 words', src.split(/\s+/).filter(Boolean).length, 'F1 words', out.split(/\s+/).filter(Boolean).length, 'F1 sha12', sha12(out));
