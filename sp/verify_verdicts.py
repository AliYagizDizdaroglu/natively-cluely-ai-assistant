import json, os

base = os.path.dirname(os.path.abspath(__file__))
pairs = json.load(open(os.path.join(base, 'bench', 'pairs.controlr1-vs-controlr2.h2.json'), encoding='utf-8'))
v = json.load(open(os.path.join(base, 'bench', 'verdicts.controlr1-vs-controlr2.h2.json'), encoding='utf-8'))

item_keys = [i['key'] for i in pairs['items']]
print('items in pairs:', len(item_keys))
print('keys in verdicts:', len(v))
print('missing:', [k for k in item_keys if k not in v])
print('extra:', [k for k in v if k not in item_keys])

bad = []
for k, s in v.items():
    if set(s) != {'correctness', 'on_topic', 'delivery', 'reason'}:
        bad.append((k, 'fields', sorted(s)))
    for f in ('correctness', 'on_topic', 'delivery'):
        if not isinstance(s[f], int) or s[f] not in (0, 1, 2):
            bad.append((k, f, s[f]))
    wc = len(s['reason'].split())
    if wc > 25:
        bad.append((k, 'reason_words', wc))
print('schema problems:', bad)

both2 = [k for k, s in v.items() if s['correctness'] == 2 and s['on_topic'] == 2]
anyzero = [k for k, s in v.items() if s['correctness'] == 0 or s['on_topic'] == 0]
print('correctness2+on_topic2:', len(both2))
print('correctness0 or on_topic0:', len(anyzero), anyzero)

tot = sorted(v.items(), key=lambda kv: (kv[1]['correctness'] + kv[1]['on_topic'] + kv[1]['delivery'], kv[0]))
print('lowest total scores:')
for k, s in tot[:7]:
    print('  %-10s total=%d c=%d o=%d d=%d' % (k, s['correctness'] + s['on_topic'] + s['delivery'], s['correctness'], s['on_topic'], s['delivery']))
