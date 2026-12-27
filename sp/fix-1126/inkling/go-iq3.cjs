// fix-1126: the whole UD-IQ3_XXS step in order, logging to go-iq3.log; refuses while Wow.exe runs. node go-iq3.cjs
// 1 fit probe (INK_MODEL=IQ3) -> 2 replay nothink, cap32, cap64, think on the 42 captured prompts -> 3 build+clean each -> 4 grade cap64 + think
// (Opus, one at a time) -> 5 unload Inkling. Each step's tail goes to the log; a failed step stops the chain.
const { spawnSync } = require('child_process'), fs = require('fs'), path = require('path');
const HERE = __dirname, LOG = path.join(HERE, 'go-iq3.log'), MODEL = 'hf.co/unsloth/Inkling-2-Mini-GGUF:UD-IQ3_XXS', TAG = 'ud-iq3_xxs';
const log = (s) => { fs.appendFileSync(LOG, `${new Date().toISOString().slice(11, 19)} ${s}\n`); console.log(s); };
if (/^Wow\.exe/im.test(spawnSync('tasklist', { encoding: 'utf8' }).stdout || '')) { log('REFUSED: Wow.exe is running'); process.exit(3); }
const step = (label, args, env) => {
    log(`START ${label}`);
    const r = spawnSync(process.execPath, args, { cwd: HERE, encoding: 'utf8', env: { ...process.env, ...(env || {}) }, timeout: 3 * 3600_000, maxBuffer: 1 << 26 });
    const out = ((r.stdout || '') + (r.stderr || '')).trim().split(/\r?\n/).filter((l) => !/stripSuggestionBlock/.test(l));
    fs.appendFileSync(LOG, out.slice(-6).map((l) => '    ' + l.slice(0, 260)).join('\n') + '\n');
    log(`END ${label} exit ${r.status}`); if (r.status !== 0) { log('CHAIN STOPPED'); process.exit(1); }
};
step('fit', ['probe.mjs', 'fit'], { INK_MODEL: MODEL });
for (const arm of ['nothink', 'cap32', 'cap64', 'think']) step(`replay ${arm}`, ['replay2.mjs', arm, MODEL]);
for (const arm of ['nothink', 'cap32', 'cap64', 'think']) step(`build ${arm}`, ['build-clean.mjs', arm, TAG]);
step('grade', ['run-graders.cjs', `ink2-cap64-${TAG}-cleaned`, `ink2-think-${TAG}-cleaned`, `ink2-cap32-${TAG}-cleaned`]);
step('tally', ['tally2.mjs']);
fetch('http://127.0.0.1:11434/api/generate', { method: 'POST', body: JSON.stringify({ model: MODEL, keep_alive: 0 }) }).then((r) => r.text()).then(() => log('Inkling unloaded; CHAIN DONE'));
