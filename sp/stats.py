import json, io, sys, re
sys.stdout.reconfigure(encoding='utf-8')
p = r"C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant\electron\test\golden\interview60.runs\2026-09-20T11-22-43-s50k\interview60.judge.pairs.openai_gpt-oss-120b.json"
d = json.load(io.open(p, encoding='utf-8'))
for it in d['items']:
    a = it['answer']
    w = len(a.split())
    md = bool(re.search(r'^\s*[-*\u2022]\s', a, re.M)) or '```' in a or bool(re.search(r'^#{1,6} ', a, re.M))
    mism = it['question'].strip() != it['heard'].strip()
    print('%-6s w=%3d newlines=%d bullets=%s heard_mismatch=%s' % (it['key'], w, a.count('\n'), md, mism))
print('TOTAL ITEMS', len(d['items']))
print('KEYS', [i['key'] for i in d['items']])
