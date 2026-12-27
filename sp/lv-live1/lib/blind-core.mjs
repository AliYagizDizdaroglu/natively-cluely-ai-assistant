// lv-1205 blind export (PREREG.frozen.md section 4), pure. One blind batch for all arms:
//  - per item the answers of every arm that has one sit under keys `id#k` in a seeded random order; holes are not sent (listed in the key);
//  - CHAINS are shuffled with the seed and cut into 13 packets by cumulative scored-item count (about 48 answers each), so every answer of a chain (all arms,
//    both reps) is in ONE packet and arm differences are within grader;
//  - one extra packet = a seeded packet duplicated under a fresh tag (a second, independent grader file; agreement is reported only) -> 14 grader files;
//  - arm-revealing fields are not exported (no `heard`, no timings, no model field); the key (key -> arm) goes to a folder no grader path points at.
export const ARM_ORDER = ['LIVE-r1', 'LIVE-r2', 'QWEN-r1', 'QWEN-r3', 'GEM'];
export const N_PACKETS = 13;

export function mulberry32(seed) {
  let s = seed | 0;
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const shuffle = (a, rand) => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };

// items: [{id, roster, chain, scored, noAudio, level, topic, q}]; chains: [{chain, items, scored}]
// answers: {armName: {id: {spoken} | {hole: reason}}}
export function exportBlind({ items, chains, answers, seed, rubric, nPackets = N_PACKETS }) {
  const rand = mulberry32(seed);
  const I = Object.fromEntries(items.map((i) => [i.id, i]));
  const live = chains.map((c) => ({ chain: c.chain, ids: c.scored.filter((id) => !I[id].noAudio) })).filter((c) => c.ids.length);
  const total = live.reduce((t, c) => t + c.ids.length, 0);
  const order = shuffle(live, rand);
  const groups = Array.from({ length: nPackets }, () => []);
  let cum = 0;
  for (const c of order) { groups[Math.min(nPackets - 1, Math.floor(((cum + c.ids.length / 2) * nPackets) / total))].push(c); cum += c.ids.length; }
  if (groups.some((g) => !g.length)) throw new Error('an empty packet: too few chains for the packet count');
  const used = new Set(), newTag = () => { for (;;) { const t = Math.floor(rand() * 0xffffff).toString(16).padStart(6, '0'); if (!used.has(t)) { used.add(t); return t; } } };
  const packets = {}, key = {}, holes = [], packetIds = {}, packetKeys = {};
  for (const g of groups) {
    const tag = newTag(), recs = [];
    packetIds[tag] = g.flatMap((c) => c.ids); packetKeys[tag] = [];
    for (const id of packetIds[tag]) {
      const entries = [];
      for (const arm of ARM_ORDER) {
        const a = answers[arm]?.[id];
        if (!a) throw new Error(`arm ${arm} has no entry for ${id} (neither an answer nor a hole)`);
        if (a.hole) holes.push({ arm, id, reason: a.hole }); else entries.push({ arm, answer: a.spoken });
      }
      shuffle(entries, rand).forEach((e, k) => {
        const kk = `${id}#${k + 1}`;
        key[kk] = e.arm; packetKeys[tag].push(kk);
        recs.push({ key: kk, id, kind: 'spoken', level: I[id].level, topic: I[id].topic, question: I[id].q, answer: e.answer });
      });
    }
    packets[tag] = { model: 'blind', rubric, items: recs };
  }
  const tags = Object.keys(packets);
  const dupOf = tags[Math.floor(rand() * tags.length)], dupTag = newTag();
  packets[dupTag] = JSON.parse(JSON.stringify(packets[dupOf]));
  packetIds[dupTag] = packetIds[dupOf]; packetKeys[dupTag] = packetKeys[dupOf];
  const gradeOrder = shuffle(Object.keys(packets), rand);
  const noAudio = items.filter((i) => i.noAudio && i.scored).map((i) => i.id);
  return { packets, order: gradeOrder, key: { seed, arms: ARM_ORDER, packets: packetIds, packetKeys, duplicateOf: { [dupTag]: dupOf }, noAudio, holes, key } };
}
