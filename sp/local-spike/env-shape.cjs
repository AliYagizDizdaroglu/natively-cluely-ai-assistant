// Shape of an env file as dotenv would see it (never prints a value): BOM, CRLF, and for the named keys whether the line exists,
// has spaces around '=', is quoted, and what dotenv itself parses (length only). node env-shape.cjs <file> <dotenv module dir>
const fs = require('fs');
const [file, dotenvDir] = process.argv.slice(2);
const buf = fs.readFileSync(file);
console.log('BOM', buf[0] === 0xEF && buf[1] === 0xBB, '| CRLF', buf.includes(13));
const lines = buf.toString('utf8').split(/\r?\n/);
const parsed = require(dotenvDir).parse(buf);
for (const k of ['GEMINI_API_KEY', 'CLAUDE_API_KEY', 'GROQ_API_KEY']) {
    const l = lines.find((x) => new RegExp('^\\s*(export\\s+)?' + k + '\\s*=', 'i').test(x));
    console.log(k, '| line', !!l, l ? `| exact-case ${new RegExp('^\\s*' + k + '\\s*=').test(l)} | spaces-around-= ${/\s=|=\s/.test(l)} | quoted ${/=\s*['"]/.test(l)}` : '', '| dotenv parses length', (parsed[k] ?? '').length);
}
console.log('dotenv keys parsed:', Object.keys(parsed).length);
