// land-1122: the peer-edit walk also skips the flight's root-level outputs (interview60.answers.*.json, interview60.timeline.json),
// written by the 10:30 flight harness (10:52-11:03), not by a peer.
const fs = require('fs'), F = __dirname + '/land-1122.cjs';
let s = fs.readFileSync(F, 'utf8');
const a = "!/interview60\\.runs|passes[\\\\/]/.test(p)";
if (s.split(a).length !== 2) { console.log('REFUSED: anchor'); process.exit(2); }
s = s.replace(a, "!/interview60\\.runs|passes[\\\\/]|interview60\\.(answers\\.[^\\\\/]*|timeline)\\.json$/.test(p)");
fs.writeFileSync(F, s); console.log('patched');
