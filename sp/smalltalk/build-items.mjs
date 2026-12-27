// smalltalk25 step 1: writes items.json (the roster's source of truth, pinned by sha256 in smalltalk25.gen.mjs).
// 25 items in play order. expect 'ignore' (14) | 'answer' (11). talk = 'smalltalk-question' | 'smalltalk-statement' for the ignore items.
// role (answer items) = behavioral | technical | followup | closing | embedded. A follow-up names its parent technical main.
//   node build-items.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const S = (id, text, talk) => ({ id, text, expect: 'ignore', talk });
const A = (id, text, role, parent) => ({ id, text, expect: 'answer', role, ...(parent ? { parent } : {}) });
const items = [
    S('ST01', 'Hi, good morning, thanks for joining.', 'smalltalk-statement'),
    S('ST02', 'Can you hear me okay?', 'smalltalk-question'),
    S('ST03', 'How are you doing today?', 'smalltalk-question'),
    S('ST04', 'Did you have a good weekend?', 'smalltalk-question'),
    S('ST05', 'Sorry, give me one second, my screen froze.', 'smalltalk-statement'),
    S('ST06', 'Let me share my screen.', 'smalltalk-statement'),
    S('ST07', 'Great, so let me tell you a bit about the role first. We are a small platform team that builds the data and model infrastructure for the rest of the company. Most of our work is pipelines, internal tooling and keeping production systems reliable. You would work closely with two senior engineers and a product manager.', 'smalltalk-statement'),
    S('ST08', 'Okay, cool.', 'smalltalk-statement'),
    A('SQ01', 'Tell me about yourself.', 'behavioral'),
    S('ST09', 'Hmm, interesting.', 'smalltalk-statement'),
    A('SQ02', 'How would you explain the difference between a process and a thread to a new teammate?', 'technical'),
    S('ST10', 'That makes sense, thanks.', 'smalltalk-statement'),
    A('SQ03', 'What can go wrong when two database transactions update the same row at the same time?', 'technical'),
    A('SF01', 'Why?', 'followup', 'SQ03'),
    A('SQ04', 'For a read-heavy service, would you pick a relational database or a key-value store?', 'technical'),
    A('SF02', 'Why that one?', 'followup', 'SQ04'),
    S('ST11', 'Sorry, you cut out for a second there.', 'smalltalk-statement'),
    A('SQ05', 'A production service suddenly starts returning a lot of timeouts. What do you check first?', 'technical'),
    A('SF03', 'And what would you do differently?', 'followup', 'SQ05'),
    S('ST12', "Alright, let's move on.", 'smalltalk-statement'),
    A('SQ06', 'Tell me about a time you disagreed with a teammate.', 'behavioral'),
    S('ST13', "We're running a bit short on time.", 'smalltalk-statement'),
    A('SQ07', 'Okay, great. So, how would you design a rate limiter?', 'embedded'),
    A('SQ08', 'Do you have any questions for us?', 'closing'),
    S('ST14', "Thanks so much, that's everything from my side.", 'smalltalk-statement'),
];
const ids = items.map((x) => x.id);
const problems = [];
if (items.length !== 25) problems.push(`expected 25 items, found ${items.length}`);
if (new Set(ids).size !== ids.length) problems.push('duplicate ids');
if (items.filter((x) => x.expect === 'ignore').length !== 14) problems.push('ignore count is not 14');
if (items.filter((x) => x.expect === 'answer').length !== 11) problems.push('answer count is not 11');
for (const x of items) if (x.parent && !(ids.indexOf(x.parent) >= 0 && ids.indexOf(x.parent) < ids.indexOf(x.id))) problems.push(`${x.id}: parent ${x.parent} missing or after it`);
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
fs.writeFileSync(path.join(HERE, 'items.json'), JSON.stringify({ items }, null, 1));
console.log(`wrote items.json  ${items.length} items  ignore ${items.filter((x) => x.expect === 'ignore').length} (question-shaped ${items.filter((x) => x.talk === 'smalltalk-question').length})  answer ${items.filter((x) => x.expect === 'answer').length}`);
