import fs from 'node:fs';
const a = process.argv.slice(2).join(' ');
fs.appendFileSync(process.env.STUB_TRACE, 'judge ' + a + '\n');
const bad = process.env.STUB_JUDGE_FAIL_ON;
if (bad && a.includes(bad)) process.exit(1);
process.exit(Number(process.env.STUB_JUDGE ?? 0));
