// Cue blocks (SPEC S1): a block belongs to its own turn and is graded against what that turn was asked. Only blocks on screen are graded.
export const CUE_MAX_LINES = 3, CUE_MAX_WORDS = 5;
const nWords = (s) => String(s).match(/\S+/g)?.length ?? 0;

/**
 * items: pairRun's items. Returns { blocks (on screen, to grade), hidden, missing, shape, refused }.
 * missing = a completed turn whose answer is on screen, the app's cue rule asked for a block, and none came.
 */
export function cueBlocks(items, turns, unplaced = []) {
    const blocks = [], hidden = [], missing = [], shape = [];
    for (const i of items) {
        const earlier = [];
        for (const t of i.own.filter((x) => x.completed)) {
            const lines = (t.cues ?? []).filter((c) => typeof c === 'string' && c.trim() !== '');
            if (t.hidden) { if (lines.length) hidden.push({ id: i.id, turn: t.turn }); }
            else if (lines.length) {
                if (lines.length > CUE_MAX_LINES || lines.some((c) => nWords(c) > CUE_MAX_WORDS)) shape.push({ id: i.id, turn: t.turn });
                blocks.push({ id: i.id, turn: t.turn, key: `${i.id}#t${t.turn}`, question: t.asked, context: [...earlier], cues: lines, answer: t.text, writer: t.writer, group: i.meta?.group ?? 'core' });
            } else if (t.rule === 'sent') missing.push({ id: i.id, turn: t.turn });
            earlier.push(t.asked);
        }
    }
    // a block whose turn has no item is refused, never guessed
    const lost = new Set(unplaced.map((u) => u.turn));
    const refused = turns.filter((t) => lost.has(t.turn) && t.completed && !t.hidden && t.cues?.length).map((t) => t.turn);
    return { blocks, hidden, missing, shape, refused };
}
