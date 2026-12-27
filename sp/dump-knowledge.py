"""Throwaway: copy the app's knowledge documents and profile notes into the scratchpad
so an offline arm can rebuild the exact system prompt the app sent. Prints shapes only,
never content."""
import json, os, sqlite3, sys

HERE = os.path.dirname(os.path.abspath(__file__))
# Default: the live %APPDATA% (which, from inside the Claude sandbox, is a stale SHADOW).
# Pass a directory (the scheduled-task copy) to read the real files.
APPDATA = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.environ['APPDATA'], 'natively')
print('reading from', APPDATA)

def cols(con, table):
    return [r[1] for r in con.execute(f'PRAGMA table_info({table})')]

k = sqlite3.connect(os.path.join(APPDATA, 'knowledge.db'))
print('knowledge_documents columns:', cols(k, 'knowledge_documents'))
rows = k.execute('SELECT * FROM knowledge_documents').fetchall()
c = cols(k, 'knowledge_documents')
docs = [dict(zip(c, r)) for r in rows]
for d in docs:
    sd = json.loads(d['structured_data'])
    print(f"doc id={d.get('id')} type={d.get('type')} keys={sorted(sd.keys())[:12]} chars={len(d['structured_data'])} created={d.get('created_at')}")
    with open(os.path.join(HERE, f"kdoc-{d.get('type')}-{d.get('id')}.json"), 'w', encoding='utf-8') as f:
        json.dump(sd, f)
print('knowledge_nodes:', k.execute('SELECT COUNT(*) FROM knowledge_nodes').fetchone()[0])
try:
    print('knowledge_meta:', k.execute('SELECT key FROM knowledge_meta').fetchall())
except Exception as e:
    print('knowledge_meta: n/a', e)

n = sqlite3.connect(os.path.join(APPDATA, 'natively.db'))
row = n.execute('SELECT content, updated_at FROM profile_custom_notes WHERE id = 1').fetchone()
notes = (row[0] if row else '') or ''
lines = notes.splitlines()
numbered = sum(1 for l in lines if l.strip()[:3].rstrip('.').rstrip(')').isdigit())
bullets = sum(1 for l in lines if l.strip().startswith(('-', '*', '•')))
print(f'notes: {len(notes.strip())} chars, {len(notes.split())} words, {len(lines)} lines, numbered={numbered} bullets={bullets} updated={row[1] if row else None}')
with open(os.path.join(HERE, 'notes.txt'), 'w', encoding='utf-8') as f:
    f.write(notes)
try:
    modes = n.execute('SELECT id, name, template_type, is_active, length(custom_context) FROM modes').fetchall()
    print('modes (id, name, template, active, ctx chars):', modes)
except Exception as e:
    print('modes: n/a', e)
