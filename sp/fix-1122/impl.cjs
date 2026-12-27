const fs = require('fs');
const T = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/agent-a8567cdd42e245818/electron/llm/verbalStreamFilter.ts';
let s = fs.readFileSync(T, 'utf8');
if (s.includes('\r\n')) throw new Error('CRLF file: adapt');
function rep(a, b) {
    const c = s.split(a).length - 1;
    if (c !== 1) throw new Error('anchor count ' + c + ': ' + a.slice(0, 60));
    s = s.replace(a, () => b);
}

// 1. helpers after offersIn
rep(`    return offers;
};

/**
 * Splits a completed verbal answer`, `    return offers;
};

/**
 * 2026-11-22 flight (b1-final): RH06/RH08/RH09 wrote an invented header line right after the cue block
 * ("__SPOKEN ANSWER__", "__spoken answer__"; bench arms also "__SPOKEN__", "__AS_SPOKEN__"), which reached the
 * screen and the speech (delivery 0). unknownMarkerFilter only strips \`__[A-Z][A-Z0-9_]*__\` (no spaces, no
 * lowercase). Both cue parsers consume ONE such whole line directly after the block. __MORE__ and __CUES__ are
 * real sentinels and are never headers; a line like "__init__ is the constructor" is not a whole-line header.
 */
const CUE_HEADER = /^__\\s*[A-Za-z][A-Za-z0-9_ ]*?\\s*__:?$/;
/** A partial line that can still grow into a CUE_HEADER (the streaming hold): "_", "__", "__SPOKEN AN", "__SPOKEN ANSWER__". */
const CUE_HEADER_PREFIX = /^_{1,2}\\s*([A-Za-z][A-Za-z0-9_ ]*:?)?$/;
const isCueHeader = (t: string): boolean => {
    if (!CUE_HEADER.test(t)) return false;
    const name = t.replace(/[\\s:]/g, '').toUpperCase();
    return name !== '__MORE__' && name !== CUES_SENTINEL;
};

/**
 * Splits a completed verbal answer`);

// 2. extractCues doc
rep(` * after it are prose, untouched. No sentinel at the start`, ` * after it are prose, untouched, except that ONE invented header line directly after the block
 * (isCueHeader, 2026-11-22) is dropped. No sentinel at the start`);

// 3. extractCues body
rep(`        if (phrase) cues.push(phrase);
    }
    return { cues, prose: lines.slice(i).join('\\n') };`, `        if (phrase) cues.push(phrase);
    }
    if (i < lines.length && isCueHeader(lines[i].trim())) i++;   // 2026-11-22 flight: RH06/RH08/RH09 began with "__SPOKEN ANSWER__" after the block (delivery 0)
    return { cues, prose: lines.slice(i).join('\\n') };`);

// 4. stripCueBlock doc
rep(` * string, joined, equals extractCues; the pieces are the source's.
 */`, ` * string, joined, equals extractCues; the pieces are the source's. A partial line that can still become an
 * invented header ("__SPOKEN AN") is held to its newline too; a completed header line is dropped and the
 * rest is prose (2026-11-22).
 */`);

// 5. stripCueBlock loop: complete line
rep(`            phase = 'prose';
            report();
            yield pending;   // this line and everything after it, intact
            pending = '';
            break;`, `            phase = 'prose';
            report();
            // 2026-11-22 flight: a header line right after the block is dropped; the next line is prose
            const rest = isCueHeader(t) ? pending.slice(nl + 1) : pending;   // this line and everything after it, intact
            if (rest) yield rest;
            pending = '';
            break;`);

// 6. early close hold
rep(`            if (head !== '' && !CUE_LINE_PREFIX.test(head) && !CUES_SENTINEL.startsWith(head)) {`,
`            // 2026-11-22: a partial that can still become an invented header line ("__SPOKEN AN") is held too
            if (head !== '' && !CUE_LINE_PREFIX.test(head) && !CUES_SENTINEL.startsWith(head) && !CUE_HEADER_PREFIX.test(head)) {`);

// 7. stream end
rep(`        else if (pending.trim() === CUES_SENTINEL) pending = '';   // a closing sentinel with no newline after it`,
`        else if (pending.trim() === CUES_SENTINEL) pending = '';   // a closing sentinel with no newline after it
        else if (isCueHeader(pending.trim())) pending = '';   // 2026-11-22: the answer was only a header line`);

fs.writeFileSync(T, s);
console.log('ok');
