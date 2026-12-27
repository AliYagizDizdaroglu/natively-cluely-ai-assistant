// Land the qwen shadow on MAIN's branch: electron/llm/qwenShadow.ts + its test (new files) and a 6-line hook in
// electron/LLMHelper.ts beside the haiku shadow. Red first: the test file alone must FAIL the wiring pin; then the hook.
// Commit via a temp index (our 3 paths only), CAS update-ref. node land-qwen-shadow.cjs [--dry]
const fs = require('fs'), path = require('path'), { execFileSync, spawnSync } = require('child_process');
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const BRANCH = 'fix/coding-style-suffix-all-gemini', OLD = '45df4ec4';
const HERE = __dirname, DRY = process.argv.includes('--dry');
const git = (a, env) => execFileSync('git', ['-C', MAIN, ...a], { encoding: 'utf8', env: { ...process.env, ...env } }).trim();
const die = (m) => { console.error('REFUSED: ' + m); process.exit(1); };
const LLM = path.join(MAIN, 'electron/LLMHelper.ts');
const IMPORT_OLD = 'import { haikuShadowEnabled, runHaikuShadow, noteHaikuShadowSkipped, shadowKey } from "./llm/haikuShadow"';
const IMPORT_NEW = IMPORT_OLD + '\nimport { qwenShadowEnabled, runQwenShadow, noteQwenShadowSkipped } from "./llm/qwenShadow"';
const HOOK_OLD = "      } catch (e) { console.warn(`[LLMHelper] haiku shadow: not started: ${(e as Error)?.message}`); }\n    }\n";
const HOOK_NEW = HOOK_OLD + [
    "    // Measurement only (NATIVELY_QWEN_SHADOW=1): the local Ollama model on the same two strings, detached like the haiku shadow;",
    "    // one call at a time (a busy shadow skips the turn), screenshot turns skipped.",
    "    if (qwenShadowEnabled()) {",
    "      try {",
    "        if (imagePaths?.length) noteQwenShadowSkipped({ systemInstruction, userMessage, t0, hedgeFront: FRONT }, 'images');",
    "        else void runQwenShadow({ systemInstruction, userMessage, t0, hedgeFront: FRONT });",
    "      } catch (e) { console.warn(`[LLMHelper] qwen shadow: not started: ${(e as Error)?.message}`); }",
    "    }",
    ""].join('\n');
const rel = ['electron/llm/qwenShadow.ts', 'electron/llm/qwenShadow.test.ts', 'electron/LLMHelper.ts'];
if (git(['symbolic-ref', '--short', 'HEAD']) !== BRANCH) die('not on ' + BRANCH);
const head = git(['rev-parse', 'HEAD']);
if (!head.startsWith(OLD)) die('HEAD is ' + head.slice(0, 8) + ', not ' + OLD);
if (git(['status', '--porcelain', '--', ...rel])) die('target paths not clean');
const src = fs.readFileSync(LLM, 'utf8');
const eol = src.includes('\r\n') ? '\r\n' : '\n';
const norm = (s) => s.replace(/\n/g, eol);
if (src.split(norm(IMPORT_OLD)).length !== 2) die('import anchor not found exactly once');
if (src.split(norm(HOOK_OLD)).length !== 2) die('hook anchor not found exactly once');
console.log('preconditions OK; eol=' + JSON.stringify(eol));
if (DRY) process.exit(0);
const vit = () => spawnSync('npx vitest run electron/llm/qwenShadow.test.ts', { cwd: MAIN, shell: true, encoding: 'utf8' });
fs.copyFileSync(path.join(HERE, 'qwenShadow.ts'), path.join(MAIN, rel[0]));
fs.copyFileSync(path.join(HERE, 'qwenShadow.test.ts'), path.join(MAIN, rel[1]));
const red = vit();
const redSum = (red.stdout + red.stderr).split('\n').filter((l) => /Tests |FAIL|✗|×/.test(l)).slice(0, 4).join(' | ').replace(/\x1b\[[0-9;]*m/g, '');
console.log(`RED (hook absent): exit ${red.status} | ${redSum}`);
if (red.status === 0) die('the wiring pin did not fail without the hook');
fs.writeFileSync(LLM, src.replace(norm(IMPORT_OLD), norm(IMPORT_NEW)).replace(norm(HOOK_OLD), norm(HOOK_NEW)));
const green = vit();
const greenSum = (green.stdout + green.stderr).split('\n').filter((l) => /Tests /.test(l)).join(' | ').replace(/\x1b\[[0-9;]*m/g, '');
console.log(`GREEN: exit ${green.status} | ${greenSum}`);
if (green.status !== 0) die('tests fail with the hook; files left in place for inspection');
const TMP = path.join(HERE, 'land.index');
try { fs.unlinkSync(TMP); } catch { }
git(['read-tree', head], { GIT_INDEX_FILE: TMP });
git(['update-index', '--add', '--', ...rel], { GIT_INDEX_FILE: TMP });
const tree = git(['write-tree'], { GIT_INDEX_FILE: TMP });
const changed = git(['diff-tree', '--name-only', '-r', head, tree]).split('\n').filter(Boolean).sort();
if (changed.join('|') !== [...rel].sort().join('|')) die('tree touches other paths: ' + changed.join(','));
const msg = 'feat(llm): qwen shadow — the local Ollama model on the hedge\'s prompt, detached, measurement only (NATIVELY_QWEN_SHADOW=1)\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n';
const NEW = execFileSync('git', ['-C', MAIN, 'commit-tree', tree, '-p', head, '-F', '-'], { input: msg, encoding: 'utf8' }).trim();
if (git(['rev-parse', 'HEAD']) !== head) die('HEAD moved');
git(['update-index', '--add', '--', ...rel]);
git(['update-ref', '-m', 'commit: qwen shadow', `refs/heads/${BRANCH}`, NEW, head]);
fs.unlinkSync(TMP);
if (git(['status', '--porcelain', '--', ...rel])) die('paths not clean after commit');
console.log(`LANDED ${NEW.slice(0, 8)} on ${BRANCH} (parent ${head.slice(0, 8)})`);
