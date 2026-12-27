// Stages the turn-based follow-up pass record (folder electron/test/golden/passes/2026-10-04-turn-followup/) in F/record/
// and writes MANIFEST.txt (sha256 + bytes of every staged file, then the never-copied files' sha256 + bytes), in the
// pattern of followup-questions-s50l/assemble-record.mjs. Layout = the path relative to F, so R/..., R/blind/..., work/....
//
// Refusals (exit 2, nothing staged): a missing file; PREREGISTER-turn-followup.md whose sha256 is not the FINAL one; a
// never-copy file in the list; a file that carries a captured-prompt / profile marker. The marker scan is stricter than
// the precedent (which only refused by file name): it reads each candidate's bytes and looks for (a) the profile tags
// <candidate_*> / <user_context>, (b) the bracket headings and the long lines of the CONTEXT block / <user_context> block
// taken in-process from the three gated files (raw and JSON-escaped), (c) the gated files' own block texts. It is
// calibrated first: it must flag the gated file itself and pass a benign string, or the script aborts.
// A source with CR bytes is staged as a CR-normalised copy (CRLF and lone CR -> LF; the original is untouched) and both hashes go in MANIFEST.txt.
// Prints names, counts and marker KINDS only, never prompt/question/answer text. CR files are reported.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const F = path.dirname(fileURLToPath(import.meta.url));
const R = path.join(F, 'R');
const OUT = path.join(F, 'record');
const REL = 'electron/test/golden/passes/2026-10-04-turn-followup';
const PREREG_SHA = 'eac1ad4f414b688ef5f2dd50cdf44734994c1e9a69e13cf0ad464db77a8290f5';
const sha = (p) => createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const ls = (d) => fs.readdirSync(d).filter((f) => fs.statSync(path.join(d, f)).isFile());

// ---- never copied (captured prompts carry the user's profile): hash only -------------------------------------------
const NEVER = ['s50m-gated-turn.json', 's50l-gated-turn.json', 's50k-gated-turn.json',
    'turn-parity-s50m.json', 'turn-parity-s50l.json', 'turn-parity-s50k.json'].map((f) => [`R/${f}`, path.join(R, f)]);
const ALSO_HASHED = [['2026-10-03-turn-based-followup-context-design.md (already in MAIN docs; not copied)', path.join(F, '2026-10-03-turn-based-followup-context-design.md')]];

// ---- the file list: [absolute source, path in the record] ---------------------------------------------------------
const files = [];
const add = (dir, rel, re) => { for (const f of ls(dir).filter((x) => re.test(x)).sort()) files.push([path.join(dir, f), rel ? `${rel}/${f}` : f]); };
add(F, '', /^(PREREGISTER-turn-followup\.md|AMENDMENT-A3\.md|USER-DELEGATION\.txt|PREREG-REVIEW\.md|PREP-REVIEW-[2-5]\.md|SPEC-RE(REVIEW|VIEW)(-\d+)?\.md|FIX-ROUND-A2-REPORT\.md|AMENDMENT-A2\.md|A2-[A-Za-z0-9-]+\.md)$/);
add(F, '', /^(gate-report-turn|stamp-turn|fill-section2|earlierQuestion\.ref\.test)\.out\.txt$/);
add(F, '', /^(earlierQuestion\.ref\.mjs|earlierQuestion\.ref\.test\.mjs|gate-report-turn\.mjs|stamp-turn\.mjs|fill-section2\.mjs)$/);
add(F + '/work', 'work', /^(gate|derive-graders|grade-all|grade-rest)\.mjs$/);
add(R, 'R', /^(run\.log|RESULT-front-back\.txt|MANIFEST\.txt|grader-cwd\.launches\.jsonl)$/);
add(R, 'R', /(\.out\.txt|^(front|back)\.console\.txt|^grader-probe\d*\.out\.json)$/);
add(R, 'R', /\.mjs$/);
add(R, 'R', /^interview60\.answers\..*_fturn-.*\.json$/);
add(R + '/scripts', 'R/scripts', /(\.mjs|\.out\.txt)$/);
add(R + '/blind', 'R/blind', /^(graders\.json|graders\..*\.out\.txt|launches\.jsonl|key\.blind-.*\.json|pairs\.blind-.*\.json|verdicts\.blind-.*\.json)$/);

// expected counts, so a glob that silently matched nothing is loud
const need = [/^PREREGISTER-turn-followup\.md$/, /^AMENDMENT-A3\.md$/, /^USER-DELEGATION\.txt$/, /^PREREG-REVIEW\.md$/, /^FIX-ROUND-A2-REPORT\.md$/, /^R\/run\.log$/, /^R\/RESULT-front-back\.txt$/,
    /^R\/MANIFEST\.txt$/, /^R\/audit-graders\.point15\.out\.txt$/, /^R\/check-grader-memory\.probe2\.out\.txt$/, /^R\/grader-cwd\.probes\.out\.txt$/, /^R\/grader-cwd\.launches\.jsonl$/,
    /^R\/blind\/graders\.json$/, /^R\/blind\/launches\.jsonl$/, /^work\/gate\.mjs$/, /^work\/derive-graders\.mjs$/, /^work\/grade-all\.mjs$/, /^work\/grade-rest\.mjs$/,
    /^earlierQuestion\.ref\.mjs$/, /^earlierQuestion\.ref\.test\.mjs$/, /^gate-report-turn\.mjs$/, /^stamp-turn\.mjs$/, /^fill-section2\.mjs$/];
for (const re of need) if (!files.some(([, d]) => re.test(d))) { console.log(`MISSING expected file /${re.source}/`); process.exit(2); }
const nOf = (re) => files.filter(([, d]) => re.test(d)).length;
console.log(`counts: prereg/docs+reviews ${nOf(/^[^/]+\.(md|txt)$/)}, F scripts ${nOf(/^[^/]+\.mjs$/)}, work ${nOf(/^work\//)}, R answers ${nOf(/^R\/interview60/)}, R blind ${nOf(/^R\/blind\//)}, R scripts ${nOf(/^R\/scripts\//)}, R other ${nOf(/^R\/[^/]+$/) - nOf(/^R\/interview60/)}`);

// ---- refusals ----------------------------------------------------------------------------------------------------
const neverNames = new Set(NEVER.map(([, p]) => path.resolve(p)));
for (const [src, dst] of files) if (neverNames.has(path.resolve(src))) { console.log(`REFUSED never-copy file in the list: ${dst}`); process.exit(2); }
const pre = files.find(([, d]) => d === 'PREREGISTER-turn-followup.md');
if (sha(pre[0]) !== PREREG_SHA) { console.log(`REFUSED PREREGISTER-turn-followup.md: sha256 is ${sha(pre[0])}, not the FINAL ${PREREG_SHA}`); process.exit(2); }

// ---- the marker scan ----------------------------------------------------------------------------------------------
const TAGS = /<(candidate_(experience|profile|projects|skills|certifications|achievements)|user_context)>/;
const lines = new Set(), heads = new Set(), blocks = new Set();
for (const [, p] of NEVER.filter(([r]) => /gated/.test(r))) {
    const g = JSON.parse(fs.readFileSync(p, 'utf8'));
    for (const o of Object.values(g)) {
        if (typeof o.block === 'string' && o.block.length >= 80) blocks.add(o.block);
        const ctx = (o.userA ?? '').split('USER QUESTION:')[0];
        const sys = (o.system ?? '').split('<user_context>')[1]?.split('</user_context>')[0] ?? '';
        for (const l of [...ctx.split('\n'), ...sys.split('\n')].map((x) => x.trim())) {
            if (/^\[[^\]]{3,60}\]$/.test(l)) heads.add(l);
            else if (l.length >= 40) lines.add(l);
        }
    }
}
const esc = (s) => JSON.stringify(s).slice(1, -1);
const needles = [...lines, ...heads, ...blocks].flatMap((s) => (esc(s) === s ? [s] : [s, esc(s)]));
function scan(text) {
    const hit = [];
    if (TAGS.test(text)) hit.push('profile-tag');
    for (const n of needles) if (text.includes(n)) { hit.push(heads.has(n) ? 'bracket-heading' : blocks.has(n) ? 'gated-block' : 'context-line'); break; }
    return hit;
}
// calibration (rule 8): a known-bad file must flag, a known-good string must not
const g0 = fs.readFileSync(NEVER[0][1], 'utf8');
if (!scan(g0).length || !scan('<candidate_profile>').length || scan('A benign sentence about follow-up routing.').length) { console.log('SCAN CALIBRATION FAILED: aborting'); process.exit(3); }
console.log(`scan calibrated: flags the gated file and the profile tag, passes a benign string; ${needles.length} needles from ${lines.size} context lines, ${heads.size} headings, ${blocks.size} blocks`);

const refused = [], crFiles = [];
const norm = (buf) => Buffer.from(buf.toString('latin1').replace(/\r\n?/g, '\n'), 'latin1'); // CRLF and lone CR -> LF, byte-preserving otherwise
for (const [src, dst] of files) {
    const buf = fs.readFileSync(src);
    const hit = scan(buf.toString('utf8'));
    if (hit.length) refused.push(`${dst}  [${[...new Set(hit)].join(', ')}]`);
    if (buf.includes(13)) crFiles.push(dst);
}
if (refused.length) { console.log(`REFUSED ${refused.length} file(s) with captured-prompt / profile markers (nothing staged):`); refused.forEach((r) => console.log('  ' + r)); process.exit(2); }

// ---- stage -------------------------------------------------------------------------------------------------------
fs.rmSync(OUT, { recursive: true, force: true });
let total = 0;
const rows = [], normRows = [];
for (const [src, dst] of files) {
    const out = path.join(OUT, dst);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    const orig = fs.readFileSync(src);
    if (crFiles.includes(dst)) {
        fs.writeFileSync(out, norm(orig));
        normRows.push(`${sha(src)}  ${String(orig.length).padStart(8)} bytes  ${dst}  (original, untouched in the working folder)  ->  staged ${sha(out)}  ${String(fs.statSync(out).size).padStart(8)} bytes`);
    } else fs.copyFileSync(src, out);
    const b = fs.statSync(out).size; total += b;
    rows.push(`${sha(out)}  ${String(b).padStart(8)} bytes  ${dst}`);
}
if (fs.readdirSync(OUT, { recursive: true }).some((f) => { const q = path.join(OUT, f); return fs.statSync(q).isFile() && fs.readFileSync(q).includes(13); })) { console.log('a staged file still has a CR byte'); process.exit(3); }
const never = [...NEVER, ...ALSO_HASHED].map(([label, p]) => `${sha(p)}  ${String(fs.statSync(p).size).padStart(8)} bytes  ${label.startsWith('R/') ? 'followup-turn/' + label : label}`);
const manifest = [
    '# MANIFEST of the turn-based follow-up pass record (registration PREREGISTER-turn-followup.md, FINAL sha256 ' + PREREG_SHA + '), run 2026-10-04',
    '# Paths are relative to this folder and mirror the working folder (R/ = the run folder, work/ = the one-off scripts).',
    '# Files named here that are not in this folder were not copied; see the last section.',
    '',
    '## Files in this folder (sha256, bytes, path)',
    ...rows,
    '',
    '## CR-normalised copies: the staged copy of each file below has CRLF and lone CR turned into LF so the MAIN commit helper (which refuses CR blobs) accepts it; the original stays untouched in the working folder',
    ...(normRows.length ? normRows : ['(none)']),
    '',
    '## Not committed, recorded by hash (the captured prompts and parity files hold the user\'s profile; never committed)',
    ...never,
    '',
];
fs.writeFileSync(path.join(OUT, 'MANIFEST.txt'), manifest.join('\n'));
const rels = [...files.map(([, d]) => d), 'MANIFEST.txt'];
fs.writeFileSync(path.join(F, 'record-paths.txt'), rels.map((r) => `${REL}/${r}`).join('\n') + '\n');
const mbytes = fs.statSync(path.join(OUT, 'MANIFEST.txt')).size;
console.log(`staged ${rels.length} files (${files.length} + MANIFEST.txt) in record/; total ${total + mbytes} bytes (${files.length} sources ${total} + manifest ${mbytes}); paths in record-paths.txt`);
console.log(`CR-bearing sources, staged as CR-normalised copies: ${crFiles.length}`);
normRows.forEach((c) => console.log('  ' + c.replace(/\(original.*?\)\s+/, '')));
console.log('never-copied (sha256, bytes):');
never.forEach((n) => console.log('  ' + n));
