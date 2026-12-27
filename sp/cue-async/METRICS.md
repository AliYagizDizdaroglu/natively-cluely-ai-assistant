# Cue-async spike metrics (3.5-lite HIGH, 21 ids x 2 reps per arm; throwaway)

| arm | ttft p50 | ttft p90 | total p50 | total p90 | thoughts p50 | thoughts mean | words p50 | words mean |
|---|---|---|---|---|---|---|---|---|
| C | 3788 | 5174.9 | 4358 | 5877.7 | 882.5 | 893.1 | 58 | 59.9 |
| NC | 3873 | 10921.7 | 4460 | 11041.2 | 712.5 | 710.5 | 63 | 64.8 |

Paired NC - C (ms), n=42: ttft median 141.5 (rep1 88, rep2 195), mean 1651.3; NC faster in 19/42; total median 25.5; thoughts median -166

Cue lines: C in-prompt total 53 over 42 (mean 1.3); labeler (NC answers) total 53 over 20 items (mean 2.7), malformed 0
Labeler latency (n=20, rep1 only; quota 429 stopped the rest): p50 905 ms, p90 3164.3 ms, max 20060 ms

ESTIMATE C time-to-first-SPOKEN-word = ttft + (blockChars/rawLen) x (total - ttft): p50 3807.6 ms, p90 5376.1 ms, mean 4061; block fraction of raw mean 13.9%. Compare NC ttft p50 3873 ms (NC first token is spoken). Linear char-rate assumption; not measured.
Paired NC ttft - C est. first-spoken (ms): median 16.1
