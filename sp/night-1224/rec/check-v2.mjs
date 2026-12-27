// check-v2.mjs <label> [outRoot]: reads <outRoot>/<label>/{facts.json,m1.debug.log}. Prints ids, counts and times only, never question or answer text.
import fs from 'node:fs'; import path from 'node:path';
const [label, root = path.join(import.meta.dirname, 'out')] = process.argv.slice(2), dir = path.join(root, label);
const F = JSON.parse(fs.readFileSync(path.join(dir, 'facts.json'), 'utf8')), V = F.variant;
if (!['plain', 'noise', 'drill', 'switch', 'follow'].includes(V)) throw new Error('facts.json has no variant');
const lines = fs.readFileSync(path.join(dir, 'm1.debug.log'), 'utf8').split(/\r?\n/).map((l) => { const m = /^(\d{4}-\S+Z) \[\w+\] (.*)$/.exec(l); return m ? { at: Date.parse(m[1]), s: m[2] } : { at: 0, s: l }; });
const all = (re) => lines.flatMap((l, n) => { const m = re.exec(l.s); return m ? [{ n, at: l.at, m }] : []; });
const tally = (a) => a.reduce((o, k) => ((o[k] = (o[k] || 0) + 1), o), {});

const versions = all(/^\[Main\] pipeline version: (\d) \((\w+)\)(?: fallback=(\S+))?/).map((x) => ({ v: +x.m[1], src: x.m[2], fallback: x.m[3] ?? null }));
const shas = [...new Set(all(/^\[Router\] session connect .*instruction_sha12=(\w+)/).map((x) => x.m[1]))];
console.log('pipeline lines:', versions.map((v) => `${v.v}(${v.src}${v.fallback ? ' fallback=' + v.fallback : ''})`).join(' ') || 'none');
console.log('instruction sha12:', shas.join(' ') || 'none');

const spot = all(/^\[Spot\] (.*)$/);
const type = (s) => /^(call=\w+|groq asked|report31 \S+|error)/.exec(s)?.[1] ?? (/^turn=\d+ (first|joins)=/.exec(s) ? 'turn ' + /^turn=\d+ (\w+)=/.exec(s)[1] : s.split(' ')[0]);
console.log('[Spot] lines:', JSON.stringify(tally(spot.map((x) => type(x.m[1])))));

const turns = new Map(), T = (id) => { if (!turns.has(id)) turns.set(id, { id, at: null, qAt: null, first: '-', joins: null, groq: 0, ends: [], live: false }); return turns.get(id); };
for (const x of all(/^\[Router\] dispatch turn=(\d+) at=(\d+) q_at=(\d+|\S+)/)) { const t = T(+x.m[1]); if (t.at === null) { t.at = +x.m[2]; t.qAt = /^\d+$/.test(x.m[3]) ? +x.m[3] : null; } }
for (const x of all(/^\[IntelligenceEngine\] answer end turn=(\d+) kind=(\w+)/)) T(+x.m[1]).ends.push(x.m[2]);
for (const x of all(/^\[Router\] turn=(\d+) route=.* shown=live\b/)) T(+x.m[1]).live = true;
for (const x of all(/^\[Spot\] turn=(\d+) first=(\S+)/)) T(+x.m[1]).first = x.m[2];
for (const x of all(/^\[Spot\] turn=(\d+) joins=(\d+)/)) T(+x.m[1]).joins = +x.m[2];
const groq = all(/^\[Spot\] groq asked turn=(\d+) why=(\S+) result=(\w+)/);
for (const x of groq) T(+x.m[1]).groq++;
const answered = (t) => t.live || t.ends.includes('completed');

const items = F.plays.flatMap((p, k) => p.items.map((i) => ({ ...i, part: k + 1, from: p.at + i.start * 1000, speechEnd: p.at + i.end * 1000, turns: [] }))), stray = [];
for (const t of [...turns.values()].filter((t) => t.at !== null).sort((a, b) => a.at - b.at)) { const i = items.filter((x) => x.from <= (t.qAt ?? t.at)).at(-1); (i ? i.turns : stray).push(t); }
console.log('item part expect | turns first msEndToDispatch joins groq ends | answers');
for (const i of items) {
  const own = new Set(i.turns.map((t) => t.id)); i.answers = i.turns.filter((t) => answered(t) && !own.has(t.joins)).length;
  console.log(`${i.id} p${i.part} ${i.expect} | ${i.turns.map((t) => `t${t.id} ${t.first} ${Math.round(t.at - i.speechEnd)} ${t.joins ?? '-'} ${t.groq} ${t.live ? 'live' : t.ends.join(',') || 'none'}`).join(' ; ') || '-'} | ${i.answers}`);
}
const n429 = lines.filter((l) => /HTTP 429|status[=: ]+429|code=429|\b429 |RESOURCE_EXHAUSTED|quota=yes/.test(l.s)).length;
const spoken = all(/^\[Router\] (spot spoken|spoke in tool mode)/), session = all(/^\[Router\] (session up|session close|session reconnect|session refused|rotate(?: failed| skipped)?)(?:.*?reason=([\w-]+))?/);
const errs = { spot: spot.filter((x) => /^error\b/.test(x.m[1])).length, listener: all(/listener failed/).length, uncaught: all(/\[CRITICAL\] (Uncaught Exception|Unhandled Rejection)/).length };
console.log('429 lines:', n429);
console.log('spoken:', JSON.stringify(tally(spoken.map((x) => x.m[1]))));
console.log('session events:', JSON.stringify(tally(session.map((x) => x.m[1] + (x.m[2] ? ' ' + x.m[2] : '')))));
console.log('errors:', JSON.stringify(errs));
console.log('screenshots:', (F.shots ?? []).map((s) => `${s.name}=${s.ok ? 'ok' : 'FAILED'}`).join(' ') || 'none');
if (F.error) console.log('RUN ERROR:', F.error);
if (V === 'switch') console.log(`saved value: start=${F.savedStart} end=${F.savedEnd ?? 'NOT RESTORED'}`);

const R = [], point = (id, ok, text) => R.push(`${ok === null ? 'N/A ' : ok ? 'PASS' : 'FAIL'} ${id} ${text}`);
const v2sha = shas.includes('053cf6a6ba6c'), noFallback = versions.every((v) => !v.fallback);
if (V === 'switch') { const seq = F.switches.map((s) => s.got).join(''); point('1', seq === '121' && versions.some((v) => v.v === 2) && noFallback && v2sha, `switch sequence ${seq || '-'}, v2 sha ${v2sha ? 'seen' : 'missing'}`); }
else point('1', versions.at(-1)?.v === 2 && noFallback && v2sha, 'pipeline 2, no fallback, instruction 053cf6a6ba6c');
const lost = items.filter((i) => i.expect === 1 && i.answers === 0).map((i) => i.id), twice = items.filter((i) => i.answers > 1).map((i) => i.id), small = items.filter((i) => i.expect === 0 && i.answers > 0).map((i) => i.id);
point('2a', items.length > 0 && !lost.length, `lost: ${lost.join(',') || 0}`);
point('2b', !twice.length, `answered twice: ${twice.join(',') || 0}`);
point('2c', !small.length && !stray.length, `small talk answered: ${small.join(',') || 0}; turns outside any item: ${stray.map((t) => t.id).join(',') || 0}`);
const calls = spot.filter((x) => x.m[1].startsWith('call=')), full = calls.every((x) => / used=\w+ why=\S+/.test(x.m[1]));
point('3', full && calls.some((x) => x.m[1].startsWith('call=question')) && calls.some((x) => x.m[1].startsWith('call=no')), `call=question and call=no with used/why (${calls.length} lines)`);
const dbl = [...turns.values()].filter((t) => t.groq > 1).map((t) => t.id);
point('4', !dbl.length && (!groq.length || groq.some((x) => x.m[3] !== 'none')), `Groq asked ${groq.length}; turns asked twice: ${dbl.join(',') || 0}; all none: ${groq.length > 0 && groq.every((x) => x.m[3] === 'none')}`);
const wi = all(/^\[Spot\] report31 would-ignore turn=(\S+)/);
point('5', !all(/^\[Spot\] report31 ignored/).length, `no report31 ignored; would-ignore to read by hand: ${wi.map((x) => x.m[1]).join(',') || 0}`);
if (V === 'plain') {
  const two = items.filter((i) => i.two), split = two.filter((i) => i.turns.length > 1);
  const ok = two.some((i) => i.turns.some((t) => t.joins !== null)) && split.every((i) => i.turns.slice(1).every((t) => t.joins !== null) && i.turns.every(answered));
  point('6', ok, `two-part joins: ${two.map((i) => `${i.id}:turns=${i.turns.length},joins=${i.turns.map((t) => t.joins).filter((j) => j !== null).join('/') || '-'}`).join(' ')} (divider: look at the screenshots)`);
} else point('6', null, 'plain only');
if (V === 'drill') {
  const fault = all(/^\[Drill\] (router-drop|router-mute|gemini-fail)(?! skipped)(?: |$)/).find((x) => !/armed|skipped/.test(x.m.input));
  if (!fault) point('7', false, 'no drill fired');
  else if (fault.m[1] === 'gemini-fail') point('7', true, 'gemini-fail drill fired (answers judged by 2a)');
  else {
    const g = groq.some((x) => x.n > fault.n && /^(not-whole|no-call)$/.test(x.m[2])), back = session.some((x) => x.n > fault.n && /^(session (up|reconnect)|rotate$)/.test(x.m[1]));
    const silent = session.some((x) => x.n > fault.n && x.m[1] === 'rotate' && x.m[2] === 'silent');
    point('7', g && (fault.m[1] === 'router-mute' ? silent : back), `${fault.m[1]}: groq why=not-whole|no-call after it: ${g}; ${fault.m[1] === 'router-mute' ? 'rotate reason=silent: ' + silent : 'session back: ' + back}`);
  }
} else if (V === 'switch') { const c = session.filter((x) => x.m[1] === 'rotate' && x.m[2] === 'version').length; point('7', c >= 2, `rotate reason=version: ${c} (need 2)`); }
else point('7', null, 'drill and switch only');
point('8', !errs.spot && !errs.listener && !errs.uncaught && !F.error, `errors ${errs.spot}/${errs.listener}/${errs.uncaught}, run error ${F.error ? 'yes' : 'no'}; spoken lines to check by hand: ${spoken.length}`);
console.log(R.join('\n'));
if (R.some((r) => r.startsWith('FAIL'))) process.exitCode = 1;

if (V === 'follow') { console.log('replaced answers:', all(/^\[Main\] dispatch: supersede /).length); for (const x of all(/^\[Spot\] (follow turn=.*)$/)) { const i = items.filter((y) => y.from <= x.at).at(-1); console.log(`  after ${i?.id}: ${x.m[1]}`); } }
