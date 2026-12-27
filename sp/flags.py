import json,io,re
p=r"C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant\electron\test\golden\interview60.runs\2026-09-20T11-22-43-s50k\interview60.judge.pairs.json"
d=json.load(io.open(p,encoding='utf-8'))
for x in d['items']:
    a=x.get('answer') or ''
    w=len(a.split())
    f=[]
    if re.search(r'(^|\n)\s*[-*\u2022]\s',a): f.append('BULLET')
    if '**' in a: f.append('BOLD')
    if re.search(r'(?<![\w*])\*(?!\*)[^*\n]{1,40}\*(?![\w*])',a): f.append('EMPH')
    if '`' in a: f.append('BACKTICK')
    if 'O(' in a: f.append('BIGO')
    if re.search(r'https?://',a): f.append('URL')
    if '?' in a: f.append('QMARK')
    if re.search(r'\n\s*\d+[.)]\s',a): f.append('NUMLIST')
    if '_' in a: f.append('UNDERSCORE')
    print('%-8s %4d  %s' % (x['key'],w,','.join(f)))
