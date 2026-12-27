const cp = require('child_process'), path = require('path');
const wt = process.argv[2], QD = 'electron/services/QuestionDetector.ts', QS = 'electron/services/questionShape.ts';
const T = ['electron/services/QuestionDetector.test.ts', 'electron/services/questionShape.test.ts'];
const B = [
  ['B1 no tag deny', QD, ' \\|\\| isDegradedTagQuestion\\(text\\)\\) return null;', ') return null;'],
  ['B2 cap ignored', QD, 'sinceChip <= FOLLOWUP_CAP_MS && ', ''],
  ['B3 intent always verbal', QD, "const intent = coding \\? 'coding' : 'verbal';", "const intent = 'verbal';"],
  ['B4 clear keeps lastChipAt', QD, 'this\\.lastChipAt = null;\\r?\\n(\\s+this\\.recentFinals = \\[\\];)', '$1'],
  ['B5 no filler strip', QS, '^const DEGRADED_FILLER = .*$', 'const DEGRADED_FILLER = /^(?!)/;'],
  ['B6 no 2-3 word coding', QD, '>= 2 && coding\\) return', '>= 2 && false) return'],
  ['B7 no content-word test', QD, 'if \\(hasQuestionSubstance\\(text\\)\\) return', 'if (true) return'],
  ['B8 no lastChipAt on new chip', QD, '        this\\.lastChipAt = detectedAt;\\r?\\n        this\\.opts\\.onChip\\(chip\\);\\r?\\n        return true;\\r?\\n    \\}\\r?\\n\\r?\\n    /\\*\\*\\r?\\n     \\* The degraded', '        this.opts.onChip(chip);\n        return true;\n    }\n\n    /**\n     * The degraded'],
];
for (const [l, f, a, b] of B) { const r = cp.spawnSync('node', [path.join(__dirname, 'break.cjs'), wt, l, f, a, b, ...T], { encoding: 'utf8' }); console.log((r.stdout || r.stderr).trim()); }
