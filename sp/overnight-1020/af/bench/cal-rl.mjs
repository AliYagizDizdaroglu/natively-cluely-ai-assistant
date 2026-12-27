// cal-rl.mjs: the free calibration of rl.mjs (SPEC rev 2a section 3.1) BEFORE any af data. Corpus = the 126 bundle-1 b1t answers (stored files; no model, no network). Prints ids and counts only.
import fs from 'node:fs';
import { rl, restating, mutantA, mutantB, STOP, firstSentence, tokens } from './rl.mjs';
const SP = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp';
const results = [];
const ck = (n, c, x = '') => { results.push(!!c); console.log(`${c ? 'OK  ' : 'FAIL'} ${n}${x ? `  [${x}]` : ''}`); };

// 1. stopword list pinned: compare against the spec line
const spec = fs.readFileSync(`${SP}/answer-first/SPEC-answer-first.md`, 'utf8');
const line = spec.split('\n').find((l) => l.startsWith('- **Stopwords'));
const specWords = line.slice(line.indexOf(':** ') + 4).trim().split(/\s+/);
ck('stopword list equals the spec line', JSON.stringify(specWords) === JSON.stringify(STOP), `${STOP.length} words`);
// 2. known cases (the user's git-undo pair, text from the spike's own calibration)
const Qg = 'How do I undo my last commit in Git but keep my changes?';
ck('known: restating git opener -> RL', rl(Qg, 'To undo your last commit in Git while keeping your changes, you can use the command git reset --soft HEAD~1.'));
ck('known: direct git opener -> not RL', !rl(Qg, 'Run git reset --soft HEAD~1, which moves the branch back one commit and leaves your changes staged.'));
// 3. boundary cases of the first-sentence rule (each can fail)
ck('first sentence: v1.2 does not split', firstSentence('Use v1.2 of the tool. Next.') === 'Use v1.2 of the tool.');
ck('first sentence: e.g. does not split', firstSentence('Use e.g. a queue. Next.') === 'Use e.g. a queue.');
ck('first sentence: colon + space splits', firstSentence('Short answer: yes it does. More.') === 'Short answer:');
ck('first sentence: spaced em dash splits', firstSentence('Yes \u2014 it does. More.') === 'Yes');
ck('first sentence: HEAD~1. splits', firstSentence('Run HEAD~1. Then more.') === 'Run HEAD~1.');
ck('first sentence: capped at 25 tokens', firstSentence(Array(40).fill('w').join(' ')).split(' ').length === 25);
ck('RL rule (b): "To" + question word', rl('What is a mutex lock', 'To mutex handling is simple'));
ck('RL rule (b) can fail: "To" + stopword second token', !rl('What is a mutex lock', 'To the point, it guards data'));
ck('RL rule (a) needs 2 non-stopwords: run of 4 stopword-heavy tokens is not enough', !rl('is it the case that x', 'Well is it the case that nothing else matters here'));

// 4. mutants and false positives on the 126 b1t answers
const rows = [];
for (const k of [1, 2, 3]) { const r = JSON.parse(fs.readFileSync(`${SP}/bundle-1/bench/runs/b1t${k}.json`, 'utf8')); for (const [id, e] of Object.entries(r)) rows.push({ id, rep: k, q: e.q, a: e.spoken }); }
ck('corpus is 126 answers', rows.length === 126);
const A = rows.map((r) => rl(r.q, mutantA(r.q, r.a))), recA = A.filter(Boolean).length / rows.length;
const Bm = rows.map((r) => { const t = mutantB(r.q, r.a); return t === null ? null : rl(r.q, t); });
const bValid = Bm.filter((x) => x !== null), recB = bValid.filter(Boolean).length / bValid.length;
ck('mutant A recall >= 95%', recA >= 0.95, `${A.filter(Boolean).length}/126 = ${(recA * 100).toFixed(1)}%; missed ids: ${rows.filter((_, i) => !A[i]).map((r) => `${r.id}r${r.rep}`).slice(0, 12).join(',')}`);
ck('mutant B recall >= 95%', recB >= 0.95, `${bValid.filter(Boolean).length}/${bValid.length} (questions with a 4-token run with >=2 non-stopwords) = ${(recB * 100).toFixed(1)}%; no-run questions ${Bm.filter((x) => x === null).length}`);
ck('mutants CAN fail: the unmutated answers are not all flagged (false-positive scan below) and mutants beat them', A.filter(Boolean).length > rows.filter((r) => rl(r.q, r.a)).length);
const flags = rows.filter((r) => rl(r.q, r.a));
console.log(`FALSE-POSITIVE SCAN: ${flags.length} of 126 unmutated answers flagged: ${flags.map((r) => `${r.id}r${r.rep}(${restating(r.q, r.a).a ? 'a' : ''}${restating(r.q, r.a).b ? 'b' : ''})`).join(' ')}`);
console.log(results.every(Boolean) ? 'CAL-RL (instrument checks) PASS; the hand check of the flags above is a separate step' : 'CAL-RL FAIL');
process.exit(results.every(Boolean) ? 0 : 1);
