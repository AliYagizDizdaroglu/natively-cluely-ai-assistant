# Calibration (T10): a spotter whose Groq gate is broken: always ask, and take any answer as "question". Writes it to argv[2].
import io, sys
s = io.open(sys.argv[1], encoding='utf-8').read()
def sub(a, b):
    global s
    assert s.count(a) == 1, a
    s = s.replace(a, b)
sub("        if (speaking()) return { t, at: Math.max", "        return { t, at: deps.now(), why: 'no-call' };\n        if (speaking()) return { t, at: Math.max")
sub("const yes = !!r && r.detected && r.confidence >= GROQ_MIN_CONFIDENCE && wordCount(r.question) >= GROQ_MIN_WORDS;", "const yes = true;")
sub("if (yes) mark(t, 'groq', r!.intent);", "if (yes) mark(t, 'groq', r?.intent ?? null);")
io.open(sys.argv[2], 'w', encoding='utf-8').write(s)
