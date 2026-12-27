// lv-1205 grader output validation (PREREG.frozen.md section 4, "Bad grader output"): every packet key must have an entry with integer
// correctness / on_topic / delivery in 0..2. Missing file, unparsable JSON, a missing key or a malformed entry = bad.
import fs from 'node:fs';

export function validateVerdicts(verdicts, expectedKeys) {
  const missing = [], malformed = [];
  const ok = (n) => Number.isInteger(n) && n >= 0 && n <= 2;
  for (const k of expectedKeys) {
    const v = verdicts?.[k];
    if (v === undefined) { missing.push(k); continue; }
    if (!v || typeof v !== 'object' || !ok(v.correctness) || !ok(v.on_topic) || !ok(v.delivery)) malformed.push(k);
  }
  return { valid: !!verdicts && typeof verdicts === 'object' && !missing.length && !malformed.length, missing, malformed };
}
export function readVerdictsFile(file, expectedKeys) {
  if (!fs.existsSync(file)) return { exists: false, valid: false, missing: expectedKeys.slice(), malformed: [], verdicts: null };
  let v = null;
  try { v = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return { exists: true, valid: false, missing: expectedKeys.slice(), malformed: [], verdicts: null, unparsable: true }; }
  return { exists: true, verdicts: v, ...validateVerdicts(v, expectedKeys) };
}
