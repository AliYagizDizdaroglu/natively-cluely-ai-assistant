// Runs the committed earlierQuestion.test.ts (copied, unchanged) against mutants of earlierQuestion.ts in a mirror
// folder under this scratch dir. WT is only read. Prints per mutant: tests failed / total.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const WT = `${MAIN}/.claude/worktrees/eq-build`;
const MIR = path.join(HERE, 'mirror');
const copy = (rel) => { fs.mkdirSync(path.dirname(path.join(MIR, rel)), { recursive: true }); fs.copyFileSync(path.join(WT, rel), path.join(MIR, rel)); };
for (const rel of ['electron/llm/earlierQuestion.ts', 'electron/llm/earlierQuestion.test.ts', 'electron/llm/earlierQuestionGate.ts', 'electron/services/questionReconcile.ts', 'electron/services/questionShape.ts']) copy(rel);
fs.writeFileSync(path.join(MIR, 'vitest.config.mjs'), `export default { resolve: { alias: { vitest: '${MAIN}/node_modules/vitest/dist/index.js' } }, test: { include: ['electron/**/*.test.ts'] } };\n`);
const ORIG = fs.readFileSync(path.join(WT, 'electron/llm/earlierQuestion.ts'), 'utf8');
const MUTANTS = [
    ['none (control)', null, null],
    ['LABEL same-length wording change', 'answer only the question under INTERVIEWER JUST SAID):', 'answer only the question under INTERVIEWER JUST HEAR):'],
    ['pinned-containment min length 3 -> 0', 'np.length >= 3', 'np.length >= 0'],
    ['norm drops lowercase', "t.toLowerCase().replace(/\\s+/g, ' ').trim()", "t.replace(/\\s+/g, ' ').trim()"],
    ['norm drops whitespace collapse', "t.toLowerCase().replace(/\\s+/g, ' ').trim()", 't.toLowerCase().trim()'],
    ['recordAsked collapses whitespace in stored text', 'return [...rest, { text, turnId, seq }]', "return [...rest, { text: text.replace(/\\s+/g, ' ').trim(), turnId, seq }]"],
    ['parent = oldest entry', 'ledger[ledger.length - 1].text', 'ledger[0].text'],
    ['supersede check removed', "if (supersede) return silent('supersede', cue);", ''],
    ['prompt check via exact equality', 'promptLines.some((l) => sameAnchor(l, parent))', 'promptLines.some((l) => l.trim() === parent.trim())'],
    ['flag: trim removed', 'env[EARLIER_QUESTION_ENV]?.trim()', 'env[EARLIER_QUESTION_ENV]'],
    ['flag: junk = off', 'throw new Error(`${EARLIER_QUESTION_ENV}="${raw}" is not 1, 0 or unset`);', 'return false;'],
    ['recordAsked turnId truthy', 'const rest = turnId != null ?', 'const rest = turnId ?'],
    ['silent cue dropped on no-turn', "if (turnId == null) return silent('no-turn', cue);", "if (turnId == null) return silent('no-turn');"],
    ['clip ellipsis -> ...', '}…${t.slice', '}...${t.slice'],
    ['no-parent check removed', "if (typeof parent !== 'string' || !parent.trim()) return silent('no-parent', cue);", "if (parent == null) return silent('no-parent', cue);"],
];
const MOD = path.join(MIR, 'electron/llm/earlierQuestion.ts');
for (const [name, a, b] of MUTANTS) {
    if (a && !ORIG.includes(a)) { console.log(`${name}: ANCHOR MISSING`); continue; }
    fs.writeFileSync(MOD, a ? ORIG.replace(a, b) : ORIG);
    let out = '';
    try { out = execFileSync(process.execPath, [`${MAIN}/node_modules/vitest/vitest.mjs`, 'run', '--root', MIR, '--config', path.join(MIR, 'vitest.config.mjs')], { cwd: HERE, stdio: ['ignore', 'pipe', 'pipe'] }).toString(); }
    catch (e) { out = `${e.stdout}${e.stderr}`; }
    const line = (out.match(/Tests\s+[^\n]*/) || ['(no Tests line) ' + out.slice(0, 300)])[0];
    const failed = [...out.matchAll(/FAIL\s+electron\/llm\/earlierQuestion\.test\.ts > ([^\n]*)/g)].map((m) => m[1].slice(0, 110));
    console.log(`${name}: ${line.trim()}${failed.length ? `\n    - ${[...new Set(failed)].join('\n    - ')}` : ''}`);
}
fs.writeFileSync(MOD, ORIG);
