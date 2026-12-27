// Structural features of stored hit id=200 and its question: booleans and counts only, no text printed. Also writes stored.json (deleted by the caller).
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
const db = new DatabaseSync(process.argv[2], { readOnly: true });
const rows = db.prepare("select id, user_query, ai_response from ai_interactions where type='chat'").all();
fs.writeFileSync(process.argv[3], JSON.stringify(rows.map((r) => ({ id: r.id, text: String(r.ai_response ?? '') }))));
const r = rows.find((x) => x.id === 200);
const a = r.ai_response.replace(/^[\s*#>_`"'-]+/, ''), q = r.user_query || '';
const m = /^(?:the )?(user|interviewer)(?:'s)?(?:\s+[\w,]+){0,3}?\s+(is (?:asking|looking for|requesting|testing|probing|wondering)|asks|asked|wants|wanted|needs|would like)\b/i.exec(a);
const paras = r.ai_response.split(/\r?\n[ \t]*\r?\n/);
console.log(JSON.stringify({
    subject: m[1].toLowerCase(), verb: m[2].toLowerCase(), chars: r.ai_response.length, paragraphs: paras.length, firstParaChars: paras[0].length,
    answerAfterHead: paras.length > 1, queryChars: q.length, queryMentionsInterviewer: /interviewer/i.test(q), queryAsksRecall: /\b(what|did|asked|ask|said)\b.*\b(interviewer|they|he|she)\b|\b(interviewer|they)\b.*\b(ask|said)/i.test(q),
    answerHasFirstPerson: /\b(I|I'd|I'll|my)\b/.test(r.ai_response), answerSecondPerson: /\byou(r)?\b/i.test(r.ai_response),
}));
