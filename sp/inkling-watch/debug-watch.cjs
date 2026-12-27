// Debug the watcher's two calibration misses: where "inkling" appears in v0.40.17's notes; what the task query returns.
const https = require('https'), { spawnSync } = require('child_process');
https.get('https://api.github.com/repos/ollama/ollama/releases?per_page=30', { headers: { 'User-Agent': 'local-release-watcher' } }, (r) => {
  const c = []; r.on('data', (d) => c.push(d)); r.on('end', () => {
    const rels = JSON.parse(Buffer.concat(c).toString('utf8'));
    for (const x of rels) { const t = `${x.name}\n${x.body}`; const i = t.search(/inkling/i); if (i >= 0) console.log(x.tag_name, x.published_at, 'prerelease', x.prerelease, '|', JSON.stringify(t.slice(Math.max(0, i - 120), i + 120))); }
    console.log('tags:', rels.slice(0, 8).map((x) => `${x.tag_name}${x.prerelease ? '(pre)' : ''}@${x.published_at.slice(0, 10)}`).join(' '));
  });
});
const out = spawnSync('powershell.exe', ['-NoProfile', '-Command', "Get-ScheduledTask | ? TaskName -like 'Natively-*smoke-b1*' | % { $i = $_ | Get-ScheduledTaskInfo; '{0}|{1}|{2}' -f $_.TaskName,$_.State,$i.NextRunTime.ToString('o') }"], { encoding: 'utf8' });
console.log('STDOUT', JSON.stringify(out.stdout)); console.log('STDERR', (out.stderr || '').slice(0, 300));
