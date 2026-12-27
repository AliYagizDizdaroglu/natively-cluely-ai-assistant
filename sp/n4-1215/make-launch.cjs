// Copies the q4-1210 launch toolkit to n4-1215/launch and re-points it at wt-integrate (integrate/n4-1215).
// Byte-preserving replacements (latin1 round-trip). The q4-1210 originals are not touched.
const fs = require('fs'); const path = require('path');
const SRC = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/q4-1210/launch';
const DST = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/n4-1215/launch';
fs.mkdirSync(DST, { recursive: true });
for (const e of fs.readdirSync(SRC, { withFileTypes: true })) {
  if (!e.isFile() || /\.cmd$/.test(e.name) || /^arm\.out/.test(e.name)) continue;
  fs.copyFileSync(path.join(SRC, e.name), path.join(DST, e.name));
}
const edit = (f, pairs) => {
  const p = path.join(DST, f); let s = fs.readFileSync(p, 'latin1'); const before = s;
  for (const [a, b] of pairs) { if (!s.includes(a)) throw new Error(`${f}: "${a}" not found`); s = s.split(a).join(b); }
  fs.writeFileSync(p, s, 'latin1'); console.log(f, 'edited', before.length, '->', s.length);
};
edit('gen-launchers.mjs', [
  ["default: { wt: 'wt-llama', run: 'q4-1210', launcher: 'launch-flight.cmd' }", "default: { wt: 'wt-integrate', run: 'n4-flight', launcher: 'launch-flight.cmd' }"],
  ["drill: { wt: 'wt-llama', run: 'f3-drill', launcher: 'launch-flight-drill.cmd' }", "drill: { wt: 'wt-integrate', run: 'n4-drill', launcher: 'launch-flight-drill.cmd' }"],
]);
edit('register-task.ps1', [["$name = 'Natively-q4-' + $Kind", "$name = 'Natively-n4-' + $Kind"]]);
edit('copy-assets.mjs', [["/^wt-[a-z]+$/", "/^wt-[a-z-]+$/"]]);
