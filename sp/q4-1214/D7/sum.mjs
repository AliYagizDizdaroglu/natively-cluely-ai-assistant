import fs from 'fs';
const [,, label] = process.argv;
const d = JSON.parse(fs.readFileSync(`${label}.vitest.json`, 'utf8'));
const fails = [];
for (const f of d.testResults) for (const t of f.assertionResults) if (t.status === 'failed') fails.push(`${f.name.split(/wt-trial[\\/]/)[1]} :: ${t.fullName}`);
const failedFiles = d.testResults.filter(f => f.status === 'failed' && f.assertionResults.length === 0).map(f => f.name.split(/wt-trial[\\/]/)[1] + ' :: ' + (f.message || '').slice(0, 150));
console.log(label, 'files', d.numTotalTestSuites, 'tests', d.numTotalTests, 'pass', d.numPassedTests, 'fail', d.numFailedTests, 'skip+todo', d.numPendingTests + (d.numTodoTests || 0), 'failedSuites', d.numFailedTestSuites);
fails.forEach(x => console.log('FAIL', x));
failedFiles.forEach(x => console.log('FILEFAIL', x));
