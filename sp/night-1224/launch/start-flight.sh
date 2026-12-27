#!/bin/bash
# start-flight.sh <name> <e4 out to wait for or -> : waits for the lab segment, then call server + sampler + the registered task
cd "$(dirname "$0")"; N=$1; W=$2
if [ "$W" != "-" ]; then for i in $(seq 1 200); do grep -q "^keys\|NO SETUP" ../e4/$W.out && break; sleep 5; done; fi
sleep 60
cd ../../night-1223; (nohup node call/server.mjs > call/server.$N.log 2>&1 &); (nohup powershell -NoProfile -File sampler.ps1 -Out sampler.$N.csv > /dev/null 2>&1 &)
sleep 5; powershell -NoProfile -Command "Start-ScheduledTask -TaskName 'Natively-l4-$N'"; date
