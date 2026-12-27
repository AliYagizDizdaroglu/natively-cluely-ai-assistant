// Apply AMENDMENT-r6-CHECK4.md's own fix texts VERBATIM to the amendment (B1 = full R-T3 replacement, which carries I1-I3;
// I4's two sentence replacements). Refuses unless every anchor matches exactly once. Backup: AMENDMENT-r6-2026-11-03.rev4b.md.
//   node apply-check4.cjs
const fs = require('fs'), path = require('path');
const D = __dirname, A = path.join(D, 'AMENDMENT-r6-2026-11-03.md'), C = path.join(D, 'AMENDMENT-r6-CHECK4.md');
const fail = (m) => { console.log('REFUSED: ' + m); process.exit(1); };
let am = fs.readFileSync(A, 'utf8'); const ck = fs.readFileSync(C, 'utf8');
const nl = am.includes('\r\n') ? '\r\n' : '\n';
const quoteAfter = (start, end) => {          // the "  > " block quote between two markers of the check, prefix removed
    const s = ck.indexOf(start); if (s < 0) fail('check marker not found: ' + start);
    const e = ck.indexOf(end, s + start.length); if (e < 0) fail('check end marker not found: ' + end);
    const q = ck.slice(s, e).split(/\r?\n/).filter((l) => /^\s*> ?/.test(l)).map((l) => l.replace(/^\s*> ?/, ''));
    if (!q.length) fail('no quote after ' + start); return q;
};
const once = (hay, needle, what) => { const n = hay.split(needle).length - 1; if (n !== 1) fail(`${what}: anchor found ${n} times`); };

// B1: replace the whole R-T3 block (from its first line up to the R-T2 line) with the check's replacement.
const b1 = quoteAfter('**Fix text** (replace R-T3', '## Important');
const rt3Start = am.indexOf('  - **Controller ruling R-T3'), rt2Start = am.indexOf('  - **Controller ruling R-T2');
if (rt3Start < 0 || rt2Start < 0 || rt2Start < rt3Start) fail('R-T3/R-T2 anchors');
const newRt3 = b1.map((l) => '  ' + l).join(nl) + nl;
am = am.slice(0, rt3Start) + newRt3 + am.slice(rt2Start);

// I4 (a): §4.4 sentence replacement.
const i4 = ck.slice(ck.indexOf('### I4.'), ck.indexOf('## Minor'));
const grab = (from) => { const s = i4.indexOf(from); if (s < 0) fail('I4 marker ' + from); return i4.slice(s); };
const oldA = 'It may re-arm **once** inside "Today" (for the 2026-11-04 attempt: 2026-11-04, T no later than 22:00 TST) as a controller slip recorded like the 16:00 and 18:00 rulings, **only for a refusal at the 10:24 arming itself** (rev 4, CHECK3 I1 ruling: §9 R-T2). Any further re-arm, or one outside "Today", needs the user\'s yes in chat.';
const newA = grab('§4.4 l.89, replace').split(/\r?\n/).filter((l) => /^\s*> ?/.test(l)).map((l) => l.replace(/^\s*> ?/, ''))[0];
once(am, oldA, 'I4 §4.4 sentence'); am = am.replace(oldA, newA);

// I4 (b): R-T2 last-bullet replacement, from "A guard/tool refusal at arming" to "the 10:24 arming itself**."
const sB = am.indexOf('A guard/tool refusal at arming', am.indexOf('  - **Controller ruling R-T2'));
const endTok = 'the 10:24 arming itself**.'; const eB = am.indexOf(endTok, sB);
if (sB < 0 || eB < 0) fail('I4 R-T2 span');
const newB = grab('R-T2 l.241, replace').split(/\r?\n/).filter((l) => /^\s*> ?/.test(l)).map((l) => l.replace(/^\s*> ?/, ''))[0];
am = am.slice(0, sB) + newB + am.slice(eB + endTok.length);

// I3: §4.4 phrase.
const oldC = 'a guard row other than hs3, a precheck gate,';
const i3 = ck.slice(ck.indexOf('### I3.'), ck.indexOf('### I4.'));
const newC = i3.split(/\r?\n/).filter((l) => /^\s*> ?/.test(l)).map((l) => l.replace(/^\s*> ?/, '')).pop();
once(am, oldC, 'I3 phrase'); am = am.replace(oldC, newC);

fs.copyFileSync(A, path.join(D, 'AMENDMENT-r6-2026-11-03.rev4b.md'));
fs.writeFileSync(A, am);
console.log('APPLIED B1 (R-T3, ' + b1.length + ' lines), I4a, I4b, I3; backup rev4b written');
for (const t of [b1[0], newA, newB, newC]) console.log('  present:', am.includes(t), '|', t.slice(0, 90));
