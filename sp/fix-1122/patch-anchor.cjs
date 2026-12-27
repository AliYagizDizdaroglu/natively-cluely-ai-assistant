// usage: node patch-anchor.cjs <target> <oldFile> <newFile>  -- exact anchor, must occur exactly once
const fs = require('fs');
const [target, oldF, newF] = process.argv.slice(2);
const src = fs.readFileSync(target, 'utf8');
const o = fs.readFileSync(oldF, 'utf8').replace(/\r?\n$/, '');
const n = fs.readFileSync(newF, 'utf8').replace(/\r?\n$/, '');
const crlf = src.includes('\r\n');
const fix = (s) => crlf ? s.replace(/\r?\n/g, '\r\n') : s;
const oo = fix(o), nn = fix(n);
const count = src.split(oo).length - 1;
if (count !== 1) { console.error('anchor count', count, 'in', oldF); process.exit(1); }
fs.writeFileSync(target, src.replace(oo, () => nn));
console.log('patched', target, crlf ? '(CRLF)' : '(LF)');
