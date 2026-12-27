// Every part answered (SPEC S1): each askable part of an item must be covered by what some completed turn was asked. Ids and numbers only in every result.
export const COVER = 0.6;
const STOP = new Set(('what how why when where which who would could should does did do that this these those with from your you the and for are was were is be been has have had will can may might ' +
    'a an of to in on at it its we us our i me my or as if so but not no then than them they their there here about into over also just like some any each more most one two ' +
    'tell walk through give explain describe say talk me please').split(' '));
/** Content words of a sentence, plural-insensitive. */
export function words(s) {
    return new Set((String(s ?? '').toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => w.length > 1 && !STOP.has(w)).map((w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w)));
}
export function coverage(part, asked) {
    const p = words(part), t = String(asked ?? '').toLowerCase().match(/[a-z0-9]+/g) ?? [];
    // speech-to-text splits compounds ("auto scaling" for "autoscaling"): adjacent words also count joined
    const a = words([...t, ...t.slice(1).map((w, i) => t[i] + w)].join(' '));
    if (!p.size) return 1;
    let n = 0; for (const w of p) if (a.has(w)) n++;
    return n / p.size;
}

/** The parts of stress60's section B, which its map does not list: a trap is its two halves; a lead-in item has ONE part, the question after the lead-in. */
export function stress60Parts(map, router4) {
    const q = Object.fromEntries(router4.items.map((x) => [x.id, x.text]));
    const out = {};
    for (const i of map.filter((x) => x.section === 'B')) {
        const parts = i.trap ? [q[`${i.src}a`], q[`${i.src}b`]] : [q[i.src]];
        if (parts.some((p) => !p)) throw new Error(`parts: ${i.id} has no source line`);
        out[i.id] = parts;
    }
    return out;
}

/**
 * items: pairRun's items. readCovered: {id: [part numbers, 1-based]} a person has read and found that the answer covers them.
 * Returns the items with a part that no completed turn was asked: red unless read and covered.
 */
export function checkParts(items, readCovered = {}) {
    const listed = [];
    for (const i of items) {
        const parts = i.meta?.parts;
        if (!parts?.length) continue;
        const asked = i.answers.map((a) => a.asked);
        parts.forEach((p, k) => {
            const best = Math.max(0, ...asked.map((a) => coverage(p, a)));
            if (best < COVER) listed.push({ id: i.id, part: k + 1, coverage: Math.round(best * 100) / 100, turns: i.answers.length, red: !(readCovered[i.id] ?? []).includes(k + 1) });
        });
    }
    return listed;
}
