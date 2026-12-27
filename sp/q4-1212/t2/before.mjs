// BEFORE: classifyHead (copied verbatim from electron/llm/answerGuard.ts) over every stored typed/screenshot answer.
// Prints ids, source and counts only, never answer text. usage: node before.mjs <db copy> [dump.json]
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
const LEAD = /^[\s*#>_`"'-]+/;
const PATTERNS = [
    ['meta_subject', /^(?:the )?(?:user|interviewer)(?:'s)?(?:\s+[\w,]+){0,3}?\s+(?:is (?:asking|looking for|requesting|testing|probing|wondering)|asks|asked|wants|wanted|needs|would like)\b/i],
    ['meta_thinking', /^(?:the current )?thinking\b\s*(?:\.\.\.|â€¦|:|reveals|process)/i],
    ['error_object', /^(?:json\s*)?[{[]\s*"(?:error|code|status)"\s*:/i],
];
const guardHead = (t) => t.replace(LEAD, '').slice(0, 160);
const classifyHead = (t) => { const h = guardHead(t); for (const [k, re] of PATTERNS) if (re.test(h)) return k; return null; };

// Calibration: a known bad head and a clean head must answer differently.
const bad = classifyHead('The user is asking about caching.'), clean = classifyHead('Caching stores results so repeats are fast.');
console.log('calibration: bad ->', bad, '| clean ->', clean);
if (!bad || clean) throw new Error('calibration failed');

const db = new DatabaseSync(process.argv[2], { readOnly: true });
const rows = db.prepare("select id, meeting_id, type, metadata_json, ai_response from ai_interactions where type='chat'").all();
let n = 0, empty = 0; const hits = [], by = {}, dump = [];
const metaKeys = {};
for (const r of rows) {
    const text = String(r.ai_response ?? '');
    if (!text.trim()) { empty++; continue; }
    n++;
    try { for (const k of Object.keys(JSON.parse(r.metadata_json || '{}'))) metaKeys[k] = (metaKeys[k] || 0) + 1; } catch { /* none */ }
    const k = classifyHead(text);
    if (k) { hits.push(`chat id=${r.id}`); by[k] = (by[k] || 0) + 1; }
    dump.push({ id: r.id, text });
}
console.log('source: natively.db copy, ai_interactions type=chat (typed + screenshot via gemini-chat / gemini-chat-stream)');
console.log('rows', rows.length, 'scanned', n, 'empty', empty, 'hits', hits.length, JSON.stringify(by), 'metadata keys', JSON.stringify(metaKeys));
hits.forEach((h) => console.log(' ', h));
if (process.argv[3]) fs.writeFileSync(process.argv[3], JSON.stringify(dump));   // stays in the t2 folder, outside the repo
