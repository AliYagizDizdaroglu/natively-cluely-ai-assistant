// B6: the cue kit's own scoring (sp/cue-grader/lib.mjs derive / verdictFileProblem), imported not copied. The verdict that counts is derive(v) from the per-line scores; the grader's
// own `label` is recorded only as a check (the rubric says so).
import { pathToFileURL } from 'node:url';
import { SP } from '../config.mjs';

const kit = await import(pathToFileURL(`${SP}/cue-grader/lib.mjs`).href);
export const deriveCue = (v) => kit.derive(v);
export const cueVerdictProblem = (verdicts, lineCounts) => kit.verdictFileProblem(verdicts, lineCounts);
export const CUE_DISPATCH = `${SP}/cue-grader/cue-grader-dispatch.txt`;
// the dispatch text: only what follows the marker line; {{RUBRIC}}, {{PAIRS}}, {{VERDICTS}} are the three substitutions
export function dispatchText(raw, { rubric, pairs, verdicts }) {
  const i = raw.indexOf('----- dispatch text'); if (i < 0) throw new Error('REFUSED: the dispatch file has no marker line');
  const body = raw.slice(raw.indexOf('\n', i) + 1).trim(), out = body.replaceAll('{{RUBRIC}}', rubric).replaceAll('{{PAIRS}}', pairs).replaceAll('{{VERDICTS}}', verdicts);
  if (/\{\{[A-Z]+\}\}/.test(out)) throw new Error('REFUSED: an unsubstituted {{...}} remains in the dispatch text');
  return out;
}
