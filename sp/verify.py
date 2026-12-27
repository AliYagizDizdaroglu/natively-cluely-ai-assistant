import json, io, sys
sys.stdout.reconfigure(encoding='utf-8')

src = r"C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant\electron\test\golden\interview60.runs\2026-09-20T11-22-43-s50k\interview60.judge.pairs.openai_gpt-oss-120b.json"
out = r"C:\Users\sotka\AppData\Local\Temp\claude\C--Users-sotka-OneDrive-Masa-st--natively-cluely-ai-assistant--claude-worktrees-nifty-lederberg-49681a\9c5886c7-cdbd-48af-b8bc-e9275012ec64\scratchpad\s50k-verdicts-gptoss.json"

items = json.load(io.open(src, encoding='utf-8'))['items']
v = json.load(io.open(out, encoding='utf-8'))   # parses => valid JSON

src_keys = [i['key'] for i in items]
print('items in source :', len(items))
print('keys in verdicts:', len(v))
print('counts equal    :', len(items) == len(v))
print('exact key match :', sorted(src_keys) == sorted(v.keys()))
print('missing         :', [k for k in src_keys if k not in v])
print('extra           :', [k for k in v if k not in src_keys])

bad = [k for k, s in v.items()
       if not all(isinstance(s[f], int) and 0 <= s[f] <= 2 for f in ('correctness', 'on_topic', 'delivery'))
       or not s.get('reason')]
print('malformed       :', bad)

both2 = [k for k, s in v.items() if s['correctness'] == 2 and s['on_topic'] == 2]
anyzero = [k for k, s in v.items() if s['correctness'] == 0 or s['on_topic'] == 0]
print('correctness2+on_topic2 :', len(both2))
print('correctness0 or on_topic0 :', len(anyzero), anyzero)

tot = sorted(((s['correctness'] + s['on_topic'] + s['delivery'], k) for k, s in v.items()))
print('lowest totals   :', tot[:8])
for f in ('correctness', 'on_topic', 'delivery'):
    print(f, {n: sum(1 for s in v.values() if s[f] == n) for n in (0, 1, 2)})
print('reason word max :', max(len(s['reason'].split()) for s in v.values()))
