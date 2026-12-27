// Break each deciding check once, on a temporary copy, and see its test fail. Prints names and pass/fail only.
import fs from 'node:fs'; import path from 'node:path'; import { spawnSync } from 'node:child_process';
const spec = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));   // {test, copy:[files], mutants:[[file, find, replace]]}
const here = path.dirname(path.resolve(process.argv[2]));
let survived = 0;
for (const [file, find, rep] of spec.mutants) {
    const d = fs.mkdtempSync(path.join(here, '.mut-'));
    for (const f of spec.copy) fs.copyFileSync(path.join(here, f), path.join(d, path.basename(f)));
    const t = path.join(d, file), s = fs.readFileSync(t, 'utf8');
    if (!s.includes(find)) { console.log('NOT APPLIED', file, find); survived++; }
    else {
        fs.writeFileSync(t, s.replace(find, () => rep));
        const r = spawnSync(process.execPath, ['--test', path.join(d, spec.test)], { encoding: 'utf8' });
        const red = r.status !== 0; if (!red) survived++;
        console.log(red ? 'caught  ' : 'SURVIVED', file, JSON.stringify(find).slice(0, 70));
    }
    fs.rmSync(d, { recursive: true, force: true });
}
console.log(`${spec.mutants.length - survived}/${spec.mutants.length} caught`);
