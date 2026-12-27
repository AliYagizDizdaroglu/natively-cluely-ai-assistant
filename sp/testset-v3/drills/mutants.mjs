// Every deciding rule of the checker, broken once: the test file must then fail. node mutants.mjs
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const src = fs.readFileSync(path.join(import.meta.dirname, 'drill-check.mjs'), 'utf8');
const M = [
    ['void is ignored', "const verdict = reasons.length ? 'VOID' :", "const verdict = false ? 'VOID' :"],
    ['void rules of the scorer dropped', 'reasons.push(...(spec.recorded', 'void (...(spec.recorded'],
    ['timed fault needs no line', "if (!l) { void_.push(`fault did not fire: ${f.kind}`); continue; }", 'if (!l) continue;'],
    ['skipped counts as fired', '(?! skipped)(\\\\s|$)', '(\\\\s|$)'],
    ['fired anywhere', 'if (l.at < it.playedAt - SLACK_MS || l.at > it.end + SLACK_MS)', 'if (false)'],
    ['missing items ignored', 'else if (!spec.logOnly && want && ', 'else if (false && want && '],
    ['empty run not void', 'if (!spec.logOnly && !items.length) reasons.push', 'if (false) reasons.push'],
    ['real Groq 429 ignored', 'if (spec.groq && ', 'if (false && '],
    ['run error and suspend not asked', 'if (spec.suspendAfter && !facts.suspend?.ok)', 'if (false)'],
    ['unplaced turns pass', ": notChecked.length ? 'NOT-CHECKED'", ": false ? 'NOT-CHECKED'"],
    ['red checks pass', ": checks.some((c) => !c.ok) ? 'FAIL'", ": false ? 'FAIL'"],
    ['blank allowed', "add('blank', !blanks.length", "add('blank', true"],
    ['a message is an answer', "const unanswered = (l) => l.filter((i) => i.status !== 'answered');", "const unanswered = (l) => l.filter((i) => i.status === 'lost' || i.status === 'blank');"],
    ['lost passes', "add('lost', clear.length > 0 && !bad.length", "add('lost', true"],
    ['words mark gone', 'n / of >= WORDS_MARK', 'n / of >= 0'],
    ['words from what was asked only', 'const got = heard(lines, items);', 'const got = items.map((it) => list.find((i) => i.id === it.id)?.pair.answers.map((a) => a.asked).join(" "));'],
    ['words back mark gone', "add('wordsBack10', !bad.length", "add('wordsBack10', true"],
    ['message not asked for', "add('sttMessage', sent && facts.banner !== false", "add('sttMessage', true"],
    ['socket back not asked', "add('sttBack', !!back && back.at - f.at <= STT_BACK_MS", "add('sttBack', true"],
    ['errors allowed', "add('errors', !Object.values(errors).some(Boolean)", "add('errors', true"],
    ['any writer is Qwen4', "add('qwenAll', list.length > 0 && !un.length && !other.length", "add('qwenAll', true"],
    ['graphics memory not asked', "add('gpu1500', min !== null && min >= mark", "add('gpu1500', true"],
    ['cues not asked', "add('cues9', have.length >= CUE_ITEMS", "add('cues9', true"],
    ["drill 9 passes with lost", "add('lost', clear.length > 0 && !bad.length", "add('lost', true"],
    ['freeze: back at any time', "add('qwenBack40', !!back && back.at - sign.at <= QWEN_BACK_MS", "add('qwenBack40', true"],
    ['freeze never hit passes', "if (!sign) reasons.push(", 'if (false) reasons.push('],
    ['screen not asked', 'shown > 0 && onScreen !== 0', 'shown > 0'],
    ['screen blank allowed', "add('shots', sc.length > 0 && !gone.length && !wrongWriter.length", "add('shots', true"],
    ['screen message allowed', ' && !message.length,', ','],
    ['reader memory mark ignored', '? GPU_MIN_READER_MIB : GPU_MIN_MIB', '? GPU_MIN_MIB : GPU_MIN_MIB'],
    ["leak ignored", "if (leak.length) reasons.push", "if (false) reasons.push"],
    ["4 Live up ignored", "if (out.includes('router') && lines.some", "if (false && lines.some"],
    ["picture during a screen question not asked", "if (!during) reasons.push", "if (false) reasons.push"],
    ["end of run not asked", "facts.stop !== true) reasons.push", "false) reasons.push"],
    ["red line not read passes", "notChecked.push('the red line on screen was not read')", "void 0"],
    ["screen count not read passes", "notChecked.push('the screen count was not read')", "void 0"],
    ["router-mute not noted", "filter((x) => x.kind === 'router-mute')", "filter(() => false)"],
    ['reader not asked for', 'if (spec.needsReader && ', 'if (false && '],
    ['screen: no done line needed', ' && !untold.length', ''],
    ['screen: giving up allowed', ' && !gaveUp.length', ''],
    ['token cap not said', "${m[4] ?? ''}", ''],
    ['commit memory not asked', "add('commit90', !!top && top.usedMB / top.limitMB <= COMMIT_MAX", "add('commit90', true"],
    ['unread commit sample is fine', 'if (read.length < all.length) reasons.push', 'if (false) reasons.push'],
    ['restart note always says yes', '.test(l.s)) ? \'said\' : \'not said\'', ".test(l.s)) || true ? 'said' : 'not said'"],
    ['cut spoken answer allowed', "add('qwenCut', !cut.length", "add('qwenCut', true"],
    ["drill 10 lost allowed", "add('lost', !gone.length", "add('lost', true"],
    ["message at any time", "messages.get(t) >= from && messages.get(t) <= till", "true"],
];
// `node mutants.mjs 1/4` runs one of four parts, so the parts can run side by side
const [part, parts] = (process.argv[2] ?? '1/1').split('/').map(Number), mine = M.filter((_, i) => i % parts === part - 1);
let survived = 0;
const out = path.join(import.meta.dirname, `drill-check.mut${part}.mjs`);
try {
    // the unbroken checker must pass from this part's file, else every break would look caught
    for (const [name, a, b] of [['unbroken', null, null], ...mine]) {
        if (a !== null && src.split(a).length !== 2) { console.log(`BROKEN MUTANT ${name}: its text is not in the checker once`); survived++; continue; }
        fs.writeFileSync(out, a === null ? src : src.split(a).join(b));
        const r = spawnSync(process.execPath, ['--test', '--test-skip-pattern=H2|H3|H4|H5|H6|M4|M5|private|F1:|F2:|F4: a second|N2: the real|every helper file|guard it adds|gen-drill says|a sample is numbers', 'drill-check.test.mjs', 'review.test.mjs'], { cwd: import.meta.dirname, env: { ...process.env, CHECK: `./drill-check.mut${part}.mjs` }, encoding: 'utf8' });
        const failed = Number(/^# fail (\d+)/m.exec(r.stdout)?.[1] ?? 0);
        if (a === null) { if (failed || !/^# pass [1-9]/m.test(r.stdout)) { console.log(`REFUSED: the unbroken checker fails (${failed})`); survived = NaN; break; } continue; }
        console.log(`${failed ? 'caught  ' : 'SURVIVED'} ${name} (${failed} tests fail)`);
        if (!failed) survived++;
    }
} finally { fs.rmSync(out, { force: true }); }
console.log(`${mine.length - survived} of ${mine.length} caught`);
process.exitCode = survived === 0 ? 0 : 1;
