// 2026-11-10 user rule: no Haiku on the API. Turns the shadow off in the four live b1 launchers (CRLF, latin1, as the generator writes them).
const fs = require('fs');
const B = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/bundle-1';
const OLD = 'set NATIVELY_HAIKU_SHADOW=1\r\n';
const NEW = 'rem User rule 2026-11-10: no Haiku on the API until the user says so. Empty = unset = shadow off; the guard then skips hs1-hs3.\r\nset NATIVELY_HAIKU_SHADOW=\r\n';
for (const f of ['smoke/launch-b1-smoke.cmd', 'smoke/launch-b1-smoke-dry.cmd', 'flight/launch-b1-flight.cmd', 'flight/launch-b1-flight-dry.cmd']) {
    const p = `${B}/${f}`;
    const t = fs.readFileSync(p, 'latin1');
    const n = t.split(OLD).length - 1;
    if (n !== 1) { console.log(`REFUSED ${f}: ${n} occurrences of the CRLF flag line`); process.exitCode = 1; continue; }
    fs.copyFileSync(p, p + '.pre-haiku-off-1110');
    fs.writeFileSync(p, t.replace(OLD, NEW), 'latin1');
    const after = fs.readFileSync(p, 'latin1');
    console.log(`${f}: on-lines ${after.split(OLD).length - 1}, off-lines ${after.split('set NATIVELY_HAIKU_SHADOW=\r\n').length - 1}, CRLF-only ${!/[^\r]\n/.test(after)}`);
}
