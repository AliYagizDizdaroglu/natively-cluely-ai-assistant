#!/bin/bash
# Wake when the 22:20 smoke task has finished (state back to Ready after 22:20), or at 23:59.
until [ "$(date +%H%M)" -ge 2222 ]; do sleep 30; done
while powershell -NoProfile -Command "(Get-ScheduledTask -TaskName 'Natively-smoke-b1').State" | grep -q Running; do sleep 30; [ "$(date +%H%M)" -ge 2359 ] && break; done
powershell -NoProfile -Command "\$i = Get-ScheduledTaskInfo -TaskName 'Natively-smoke-b1'; 'smoke last=' + \$i.LastRunTime + ' result=' + \$i.LastTaskResult"
