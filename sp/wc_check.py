import json, re, os

base = os.path.dirname(os.path.abspath(__file__))
p = os.path.join(base, 'bench', 'pairs.controlr1-vs-controlr2.h2.json')
d = json.load(open(p, encoding='utf-8'))
marks = ['**', '##', '`', '\n- ', '\n* ', 'O(', 'http', '\n1.', '|', '  ']
for i in d['items']:
    a = i['answer']
    plain = len(a.split())
    dash = len([w for w in re.split(r'[\s—–]+', a.strip()) if w])
    md = [repr(m) for m in marks if m in a]
    print("%-12s plain=%3d dash=%3d qmark=%s star=%s para=%d md=%s" % (
        i['key'], plain, dash, '?' in a, '*' in a, a.count('\n\n'), md))
