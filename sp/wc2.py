import json,io,re
p=r"C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant\electron\test\golden\interview60.runs\2026-09-20T11-22-43-s50k\interview60.judge.pairs.json"
d=json.load(io.open(p,encoding='utf-8'))
for x in d['items']:
    a=x.get('answer') or ''
    b=re.sub(r'[\u2014\u2013/]',' ',a)
    w=len([t for t in re.split(r'\s+',b) if re.search(r'[A-Za-z0-9]',t)])
    if 75 <= w <= 100:
        print('%-8s split=%3d emdash=%3d' % (x['key'],len(a.split()),w))
