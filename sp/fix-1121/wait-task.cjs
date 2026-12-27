// Waits until a scheduled task has run at/after a start time and is no longer Running (or a cap passes). Prints the final state.
//   node wait-task.cjs <TaskName> "yyyy-MM-dd HH:mm" <capMinutes>
const { execFileSync } = require('child_process');
const [name, start, capMin] = process.argv.slice(2);
const startMs = new Date(start.replace(' ', 'T') + ':00+03:00').getTime();
const capMs = Date.now() + Number(capMin) * 60000;
const q = () => execFileSync('powershell.exe', ['-NoProfile', '-Command',
  `$t=Get-ScheduledTask -TaskName '${name}'; $i=$t|Get-ScheduledTaskInfo; '{0}|{1}|{2}' -f $t.State,$i.LastRunTime.ToString('o'),$i.LastTaskResult`], { encoding: 'utf8' }).trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  let last = '';
  for (;;) {
    let s = '';
    try { s = q(); } catch (e) { s = 'ERR|' + e.message.slice(0, 80); }
    const [state, lrt] = s.split('|');
    const ran = Date.parse(lrt) >= startMs - 60000;
    if (s !== last) { console.log(new Date().toISOString(), s); last = s; }
    if (ran && state !== 'Running') { console.log('DONE', s); return; }
    if (Date.now() > capMs) { console.log('CAP', s); return; }
    await sleep(60000);
  }
})();
