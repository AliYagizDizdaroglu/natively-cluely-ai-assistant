// Throwaway stub (task-7 re-review): stands in for interview60.run.mjs so refuse-probe.mjs's
// app:stop calls touch nothing real. Records each call and exits 0.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const here = path.dirname(fileURLToPath(import.meta.url));
fs.appendFileSync(path.join(here, 'stub-run-calls.txt'), `${new Date().toISOString()} ${process.argv.slice(2).join(' ')}\n`);
