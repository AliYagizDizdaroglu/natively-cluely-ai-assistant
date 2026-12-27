# Stall probe run 1+2 (idle machine) - saved by the controller from the agent's reply
STALL NOT REPRODUCED: 25 loads / 96 requests, max first token 5.7 s (q4-1206 had 9.8-20.4 s on 5/5 first requests after load).
b13016 has no --no-mmap/--mlock: V1 = -lm none, V2 = -lm mmap+mlock; V4 added = -lzm off (lazy mode off: tensors > 4 GiB incl. the
10.7 GB per-layer table are otherwise read on demand).

| Variant | first real request first-token per load (ms) | later big p50 | later all p50 | load ms p50 | WS after load MB | page faults 1st req p50 |
|---|---|---|---|---|---|---|
| V0 default + "Say OK" | 3703/3270/2573/2724/2704 | 2488 | 1110 | 11051 (load 1: 34043) | 12223 | 150k |
| V1 -lm none | 2538/2610/2510/2591/2749 | 2470 | 2391 | 7378 | 891 | 147k |
| V2 -lm mmap+mlock | 2628/2541/2759/2613/2707 | 2445 | 1081 | 17908 | 12970 | 149k |
| V3 full-prompt warm-up | 995/1098/896/1118/2512 (4 mostly cached; only 2512 comparable) | 2488 | 1054 | 10812 | 12223 | 57k |
| V4 -lzm off | 5568/5682/5257/5170/5523 | 3068 | 2915 | 39023 | 12223 | 142k |
Gen 67-69 tok/s (V4 53). Free RAM fell to ~0.5-2 GB after the first request in V0/V2/V3/V4; V1 stayed ~13 GB free.
Evidence: first long prompt in a load costs ~0.24 s extra (1.2 s on the cold first load) and ~2.3x the page faults of a warmed one;
a full-prompt warm-up removes that, "Say OK" does not. Forcing the table resident (V4) costs ~5 s on first requests (disk paging).
Not proven: why q4-1206 stalled 10-20 s. Conjecture: RAM pressure (Ollama's Qwen3.8, Broadcast, camera reader in that run) evicted the
table's cached pages -> V4-like paging. 4 run-1 requests died ECONNRESET in 2 ms (retried in run 2). File cache not flushable.
