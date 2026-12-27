/**
 * Version 2 (DESIGN-s2 section A + rulings R1-R10): an interviewer final on a dispatched, unsealed turn opens a FOLLOWER of it. It never
 * replaces an answer. These are the rules for what a follower sends, and main's steps for one. Pure but for the deps passed in.
 */
import { jaccardSimilarity } from './jaccardSimilarity';
import { DEDUP_THRESHOLD } from './ChipDeduper';
import { isSmallTalk } from './smallTalk';
import { looksLikeCodingRequest } from './questionShape';
import { mentionsScreen } from './screenReference';

export type FollowWhy = 'sent' | 'follow-empty' | 'follow-repeat';
/** `turn`: the leader, the last turn of this chain that sent something. `joined`: the text is the leader's sent text plus `own`. */
export interface Follows { turn: number; why: FollowWhy; joined: boolean; leaderJoined: boolean; own: string }

/** R3: whole sentences that only encourage. A fixed list, matched after lower-casing and dropping punctuation: add one when a run shows it. */
const ENCOURAGEMENTS = new Set([
    'take your time', 'take a moment', 'no rush', 'no pressure', 'just think out loud', 'think out loud', 'feel free to think out loud',
    'that makes sense', 'makes sense', 'go ahead', 'go on', 'keep going', 'carry on', 'whenever you are ready', "whenever you're ready", 'sounds good',
]);
/** A sentence of nothing but these says nothing. "No." is not one: it can be a correction. */
const FILLER = /^(?:(?:okay|ok|alright|all right|right|yeah|yes|yep|sure|so|well|now|great|good|cool|nice|perfect|fine|interesting|i see|got it|understood|mm|mhm|mm hmm|hmm|uh|uh huh|um|ah|oh)(?: |$))+$/;

/** True when every sentence of `own` is filler, small talk or an encouragement, or there is none. */
export function followerAsksNothing(own: string): boolean {
    return own.toLowerCase().replace(/[’‘]/g, "'").split(/[.!?？,;]+/)
        .map((s) => s.replace(/[^\p{L}\p{N}']+/gu, ' ').trim())
        .filter(Boolean)
        .every((s) => FILLER.test(s) || ENCOURAGEMENTS.has(s) || isSmallTalk(s));
}

const ENDS_ASKING = /\?["'”’)\]]*$/;

/** Words that change nothing wherever they stand. Every other word counts, "was", "should", "not" and "to" among them. */
const PURE_FILLER = new Set('a an the and so just also please um uh this that these those'.split(' '));
/** Letters and digits of any script; "+" and "#" kept, so "C++" and "C#" differ. */
const wordsOf = (s: string): string[] => s.toLowerCase().replace(/[’‘]/g, "'").split(/[^\p{L}\p{N}'+#]+/u).filter((w) => w && !PURE_FILLER.has(w));

/**
 * R2'': all of these, else it goes out (a second answer costs a line, a lost question the interview): own words of 4+; near-equal to the
 * sent text or, when that is joined, to its last part; and its words, pure filler aside, stand in the sent text in the same order with
 * nothing between them. `heard`: the sent text is the ear's words alone, so a different split of the same letters ("hashmap") counts too.
 * That the answer is on screen is the caller's condition.
 */
function repeats(own: string, sent: string, part: string | undefined, heard: boolean): boolean {
    if (own.split(/\s+/).length < 4) return false;
    if (![sent, part].some((t) => t !== undefined && jaccardSimilarity(own, t) >= DEDUP_THRESHOLD)) return false;
    const said = wordsOf(own);
    if (said.length === 0) return false;
    if (` ${wordsOf(sent).join(' ')} `.includes(` ${said.join(' ')} `)) return true;
    return heard && [sent, part].some((t) => t !== undefined && wordsOf(t).join('') === said.join(''));
}

/**
 * What a follower of `leaderText` sends for its own words. R1: they go alone only if they are a question by themselves; else after the
 * leader's text, and so too when that mentions the screen, so the screenshot is taken again. `leaderShown`: its answer has text on
 * screen and has not failed. `leaderHeard`: the leader went out on the ear's words alone. `lastPart`: see repeats(). `leaderLost`: the
 * leader's answer failed, was cut, or was never started: words that ask nothing then send the leader's text again, as a retry.
 * `continues`: the words are known to finish the leader's question (the Deepgram backup), so they never go alone.
 */
export function followerPlan(own: string, leaderText: string, leaderShown: boolean, leaderHeard: boolean, lastPart?: string, leaderLost = false, continues = false): { text: string; joined: boolean; why: FollowWhy } {
    const t = own.trim();
    const asks = ENDS_ASKING.test(t);
    const nothing = followerAsksNothing(t);
    const alone = !continues && !nothing && ((asks && t.split(/\s+/).length >= 4) || looksLikeCodingRequest(t)) && !mentionsScreen(leaderText);
    const why: FollowWhy = nothing && !leaderLost ? 'follow-empty'
        : leaderShown && repeats(t, leaderText, lastPart, leaderHeard) ? 'follow-repeat'
        : 'sent';
    return { text: alone ? t : `${leaderText} ${t}`, joined: !alone, why };
}

type Intent = 'verbal' | 'coding' | 'behavioral';

/** R6: the leader's type, unless the follower's own words give one (a detection on the follower, or a coding request). */
export function followerIntent(own: string, detected: Intent | undefined, leader: Intent | undefined): Intent {
    if (detected && detected !== 'verbal') return detected;
    if (looksLikeCodingRequest(own)) return 'coding';
    return leader ?? detected ?? 'verbal';
}

export interface FollowerDeps {
    turn: { answerDue(turnId: number, at: number): void };
    /** null: the version was switched back while the follower was open. */
    spotter: { skipped(turnId: number, at: number): void; takesPlace(turnId: number, next: number): void } | null;
    queue: { snapshot(): { queued: number[] } } | null;
    leaderIntent: Intent | undefined;
    detected: Intent | undefined;
    now: number;
    log(line: string): void;
}

/**
 * main's steps for a follower's dispatch, before anything else sees `input`. 'skip': nothing is sent. 'send': the input is marked as a
 * follower, typed, and told which queued turn it takes the place of (R4: both joined, so its text holds the leader's).
 */
export function followerDispatch(
    f: Follows,
    input: { turnId?: number; intent: Intent; follower?: true; replacesTurn?: number },
    deps: FollowerDeps,
): 'skip' | 'send' {
    const id = input.turnId!;
    const merged = f.why === 'sent' && f.joined && f.leaderJoined && deps.queue?.snapshot().queued.includes(f.turn) === true;
    deps.log(`[Spot] follow turn=${id} of=${f.turn} text=${f.joined ? 'joined' : 'own'} why=${merged ? 'merged' : f.why}`);
    if (f.why !== 'sent') {
        // R5: not an unanswered turn: the ear's late report of the leader stays late, and the next turn is not drawn as joined to this one.
        deps.turn.answerDue(id, deps.now);
        deps.spotter?.skipped(id, deps.now);
        return 'skip';
    }
    input.follower = true;
    input.intent = followerIntent(f.own, deps.detected, deps.leaderIntent);
    if (merged) { input.replacesTurn = f.turn; deps.spotter?.takesPlace(f.turn, id); }
    return 'send';
}
