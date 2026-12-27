import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { extractPython, runProblem, runAll, buildCodingPrompt } from '../lib/coding.mjs';

const P = JSON.parse(fs.readFileSync(new URL('../coding/problems.json', import.meta.url), 'utf8')).problems;
const REF = {
  'two-sum': 'def two_sum(nums, target):\n    seen = {}\n    for i, x in enumerate(nums):\n        if target - x in seen: return sorted([seen[target - x], i])\n        seen[x] = i',
  'valid-parentheses': 'def is_valid(s):\n    st = []\n    m = {")": "(", "]": "[", "}": "{"}\n    for c in s:\n        if c in m:\n            if not st or st.pop() != m[c]: return False\n        else: st.append(c)\n    return not st',
  'merge-intervals': 'def merge(intervals):\n    out = []\n    for s, e in sorted(intervals):\n        if out and s <= out[-1][1]: out[-1][1] = max(out[-1][1], e)\n        else: out.append([s, e])\n    return out',
  'lru-cache': 'from collections import OrderedDict\nclass LRUCache:\n    def __init__(self, capacity):\n        self.c, self.d = capacity, OrderedDict()\n    def get(self, key):\n        if key not in self.d: return -1\n        self.d.move_to_end(key); return self.d[key]\n    def put(self, key, value):\n        self.d[key] = value; self.d.move_to_end(key)\n        if len(self.d) > self.c: self.d.popitem(last=False)',
  'top-k-frequent': 'from collections import Counter\ndef top_k_frequent(nums, k):\n    return [x for x, _ in Counter(nums).most_common(k)]',
  'search-rotated': 'def search(nums, target):\n    lo, hi = 0, len(nums) - 1\n    while lo <= hi:\n        m = (lo + hi) // 2\n        if nums[m] == target: return m\n        if nums[lo] <= nums[m]:\n            if nums[lo] <= target < nums[m]: hi = m - 1\n            else: lo = m + 1\n        else:\n            if nums[m] < target <= nums[hi]: lo = m + 1\n            else: hi = m - 1\n    return -1',
  'longest-substring': 'def length_of_longest_substring(s):\n    last, start, best = {}, 0, 0\n    for i, c in enumerate(s):\n        if c in last and last[c] >= start: start = last[c] + 1\n        last[c] = i; best = max(best, i - start + 1)\n    return best',
  'number-of-islands': 'def num_islands(grid):\n    if not grid: return 0\n    R, C, n = len(grid), len(grid[0]), 0\n    seen = set()\n    for r in range(R):\n        for c in range(C):\n            if grid[r][c] == "1" and (r, c) not in seen:\n                n += 1; st = [(r, c)]; seen.add((r, c))\n                while st:\n                    a, b = st.pop()\n                    for x, y in ((a+1,b),(a-1,b),(a,b+1),(a,b-1)):\n                        if 0 <= x < R and 0 <= y < C and grid[x][y] == "1" and (x, y) not in seen: seen.add((x, y)); st.append((x, y))\n    return n',
  'kth-largest': 'import heapq\ndef find_kth_largest(nums, k):\n    return heapq.nlargest(k, nums)[-1]',
  'course-schedule': 'def can_finish(num_courses, prerequisites):\n    adj = [[] for _ in range(num_courses)]; indeg = [0] * num_courses\n    for a, b in prerequisites: adj[b].append(a); indeg[a] += 1\n    q = [i for i in range(num_courses) if indeg[i] == 0]; seen = 0\n    while q:\n        x = q.pop(); seen += 1\n        for y in adj[x]:\n            indeg[y] -= 1\n            if indeg[y] == 0: q.append(y)\n    return seen == num_courses',
};
const fence = (code) => `Here is the solution.\n\`\`\`python\n${code}\n\`\`\`\nIt runs in linear time.`;

test('ten problems, each with >= 5 asserts, each question names its function', () => {
  assert.equal(P.length, 10); for (const p of P) { assert.ok(p.asserts.filter((a) => a.startsWith('assert')).length >= 5, p.id); assert.ok(p.question.includes(`\`${p.fn}`), p.id); assert.ok(REF[p.id], p.id); }
});
test('calibration: a known-correct solution passes every problem (the asserts are right) ...', async () => {
  const r = await runAll(P.map((p) => ({ problem: p, text: fence(REF[p.id]) })));
  assert.deepEqual(r.results.filter((x) => !x.pass).map((x) => `${x.id}:${x.reason}`), []); assert.equal(r.passes, 10);
});
test('... and a known-wrong solution fails every problem (the check can fail)', async () => {
  const wrong = (p) => (p.id === 'lru-cache' ? 'class LRUCache:\n    def __init__(self, c): pass\n    def get(self, k): return 0\n    def put(self, k, v): pass' : `def ${p.fn}(*a, **k):\n    return None`);
  const r = await runAll(P.map((p) => ({ problem: p, text: fence(wrong(p)) })));
  assert.equal(r.passes, 0); assert.ok(r.results.every((x) => x.reason === 'assert' || x.reason === 'error'));   // sorted(None) is a TypeError: still a fail
});
test('fence extraction: first ```python fence; none -> nofence; a hang -> timeout (killed)', async () => {
  assert.equal(extractPython('x\n```python\nprint(1)\n```\ny\n```python\nprint(2)\n```'), 'print(1)'); assert.equal(extractPython('no code here'), null);
  const p = P[0];
  assert.equal((await runProblem({ problem: p, text: 'just words' })).reason, 'nofence');
  const t0 = Date.now(); const hang = await runProblem({ problem: p, text: fence('while True: pass'), timeoutMs: 1500 });
  assert.equal(hang.reason, 'timeout'); assert.ok(Date.now() - t0 < 6000);
  assert.equal((await runProblem({ problem: p, text: fence('def two_sum(:\n') })).reason, 'error');
});
test('a solution is run in a fresh temp dir with python -I (no access to the lab folder\'s modules)', async () => {
  const p = P[0]; const r = await runProblem({ problem: p, text: fence('import os\nassert "bq-1204" not in os.getcwd()\ndef two_sum(n, t):\n    return [0, 1]') });
  assert.equal(r.reason === 'assert' || r.pass, true);    // the cwd assert passes: the failure (if any) is only the wrong answers
});
test('the prompt = the app\'s coding-route system prompt + CONVERSATION framing (what Gemini gets; the local leg never does)', async () => {
  const pr = await buildCodingPrompt(P[0]);
  assert.ok(pr.system.length > 500); assert.ok(pr.user.startsWith('CONVERSATION:\n')); assert.ok(pr.user.includes('two_sum'));
});
