// Screen against log (SPEC S1): every completed answer that was on screen is still there, in order. Input: interview60.screen.json = the [data-answer-body] bodies.
const norm = (s) => String(s ?? '').toLowerCase().replace(/```[a-z]*/g, '').replace(/[^\p{L}\p{N}]+/gu, '');

export function screenBodies(json) {
    const list = Array.isArray(json) ? json : json?.answers ?? json?.bodies;
    if (!Array.isArray(list) || list.some((b) => typeof b?.text !== 'string')) throw new Error('interview60.screen.json: expected a list of {order, text, size}');
    return [...list].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)).map((b) => norm(b.text));
}

/** turns: pairRun's turns. Only turns that belong to an item or the start probe are compared by their final text. Returns { checked, gone: [turn], outOfOrder: [turn] }. */
export function checkScreen(turns, json) {
    const bodies = screenBodies(json), gone = [], outOfOrder = [];
    let checked = 0, last = 0;
    for (const t of turns) {
        if (!t.item || !t.completed || !norm(t.text)) continue;
        checked++;
        const want = norm(t.text);
        const at = bodies.map((b, i) => (b.includes(want) ? i : -1)).filter((i) => i >= 0);
        if (!at.length) { gone.push({ id: t.item, turn: t.turn }); continue; }
        const next = at.find((i) => i >= last);
        if (next === undefined) outOfOrder.push({ id: t.item, turn: t.turn });
        else last = next;
    }
    return { checked, gone, outOfOrder };
}
