import { describe, it, expect } from 'vitest';
import { ChipDeduper } from './ChipDeduper';
import { createInterviewerTurn, readsFinished, DEFAULT_TURN_CONSTANTS } from './interviewerTurn';

// late-echo-paraphrase (SPEC-live-echo-double rev 1 + recheck + controller amendment A1-A4)
describe('late-echo-paraphrase', () => {
  /** Answer `qs` in order (offsetsMs from a base clock, default 25 s apart = outside windowMs); at() then moves the clock. */
  function build(qs: string[], opts: { paraphraseEcho?: boolean } = {}, offsetsMs?: number[]) {
    let clock = 1_000_000;
    const d = new ChipDeduper({ now: () => clock, ...opts });
    const ids: (number | undefined)[] = [];
    const offs = offsetsMs ?? qs.map((_, i) => i * 25_000);
    qs.forEach((q, i) => {
      clock = 1_000_000 + offs[i];
      const v = d.admit({ question: q, source: 'whisper' });
      d.markAnswered(v.id);
      ids.push(v.id);
    });
    return { d, ids, at: (ms: number) => { clock = 1_000_000 + ms; } };
  }
  const live = (d: ChipDeduper, q: string) => d.answeredDuplicate({ question: q, source: 'live' });
  const T1_RING = ['What is a database index for?', "What's the downside?", 'What is the difference between Git merge and Git rebase?', 'Which one do you use day to day? And why?'];
  const T1_AT = [-30_000, 0, 21_000, 45_000];
  const T1_CLAIM = 'What is the downside (of database indexes)?';

  it('T1 EF06: a Live paraphrase with added bracket context drops, age counted from the answer', () => {
    const { d, at } = build(T1_RING, {}, T1_AT);
    at(46_000);
    expect(live(d, T1_CLAIM)).toEqual({ reason: 'late-echo-paraphrase', ageMs: 46_000 });
  });

  it('T2 h40c: "PR AUC" joins to "PRAUC"; "than" is not a topic word', () => {
    const { d, at } = build(['How does target leakage sneak into a feature pipeline?', "Give me one leak that a time based split wouldn't catch.", 'When is PRAUC better?'], {}, [0, 25_000, 50_000]);
    at(78_000);
    expect(live(d, 'When is PR AUC better than ROC AUC?')).toEqual({ reason: 'late-echo-paraphrase', ageMs: 28_000 });
  });

  it('T3 real Live-only questions after an unrelated ring are kept', () => {
    const ring = ['What is a Python decorator?', 'Tell me about a time you failed.', 'How would you scale Postgres?'];
    for (const q of ['Redis or Memcached? How do you choose?', 'Now, extend the platform design to handle delayed outcomes and experimentation.',
      'Design a feature store end to end, including ingestion, storage, serving and how training and serving stay consistent.',
      'How do you run a small piece of code on AWS without managing a server?', 'Why?']) {
      const { d, at } = build(ring); at(80_000);
      expect(live(d, q)).toBeNull();
    }
  });

  describe('T4 must-answer: a generic follow-up re-used for a NEW parent named in brackets', () => {
    it.each([
      ['N1', 'What is the downside (of a message queue)?', ['What is a database index for?', "What's the downside?", 'When would you use a message queue?']],
      ['N2', 'Have you used it [Kafka] in production?', ['How do you run a small piece of code on AWS without managing a server?', 'Have you used it in production?', 'What is Kafka?']],
      ['N3', 'Can you give me an example (of each, mutable and immutable)?', ['What is a Python decorator?', 'Can you give me an example?', 'What is the difference between mutable and immutable types in Python?']],
      ['N4', 'How would you detect it (data leakage)?', ['What is concept drift?', 'How would you detect it?', 'What is data leakage?']],
      ['N5', 'And how would you monitor it (the feature store)?', ['How would you deploy a model on SageMaker?', 'And how would you monitor it?', 'Design a feature store.']],
      ['N6', 'What are the trade-offs (of sharding)?', ['When would you use a read replica?', 'What are the trade-offs?', 'How does sharding work?']],
      ['N7', 'How would you test it (the retry logic)?', ['Write a function that parses dates.', 'How would you test it?', 'How would you add retry logic to an HTTP client?']],
      // a bracket word the old question owns, but a question answered AFTER it names the same word: the new parent
      ['L1-later', 'Have you used it [Kafka] in production?', ['What is Kafka?', 'Have you used it in production?', 'How does Kafka scale?']],
      // A2 (re-check): one shared GENERIC word (data / model / system / python) must not be enough
      ['A2-data', "What's the downside (of a data lake)?", ['What is a data warehouse?', "What's the downside?"]],
      ['A2-model', 'How would you monitor it (the ranking model)?', ['How would you deploy a fraud model?', 'How would you monitor it?']],
      ['A2-system', 'How would you scale it (the notification system)?', ['Design a URL shortener system.', 'How would you scale it?']],
      ['A2-python', 'How would you test it (the Python service)?', ['Write a Python function that reverses a list.', 'How would you test it?']],
      // kept with or without the guard
      ['K1', 'Why that one (Postgres)?', ['Parquet or CSV?', 'Why that one?', 'Postgres or MySQL?']],
      ['K2', 'Which one do you use day to day (merge or rebase)?', ['Tabs or spaces?', 'Which one do you use day to day?', 'What is the difference between Git merge and Git rebase?']],
      ['K3', 'What is the downside of a message queue?', ['What is a database index for?', "What's the downside?", 'When would you use a message queue?']],
    ])('%s is answered', (_n, claim, qs) => {
      const { d, at } = build(qs); at(80_000);
      expect(live(d, claim)).toBeNull();
    });
  });

  it('T4 two-way: the no-bracket GIL question (A3) is not a paraphrase of "What is a Python decorator?"; nor with brackets', () => {
    const { d, at } = build(['What is a Python decorator?']); at(40_000);
    expect(live(d, 'What is the GIL in Python?')).toBeNull();
    expect(live(d, 'What is the GIL (Global Interpreter Lock) in Python?')).toBeNull();
  });

  it('an exact repeat of an older answered question is a re-ask, not a paraphrase (staleMarkLive pin)', () => {
    const { d, at } = build(['Tell me about yourself.', 'How would you shard the orders table across regions?'], {}, [0, 10_000]); at(20_000);
    expect(live(d, 'Tell me about yourself.')).toBeNull();
  });

  it('T4 "Why?" has no topic words and is never a paraphrase', () => {
    const { d, at } = build(['Why?']); at(90_000);
    expect(live(d, 'Why?')).toBeNull();
  });

  it('T4 only Live claims, and only with the flag on', () => {
    const a = build(T1_RING, {}, T1_AT); a.at(46_000);
    expect(a.d.answeredDuplicate({ question: T1_CLAIM, source: 'whisper' })).toBeNull();
    const b = build(T1_RING, { paraphraseEcho: false }, T1_AT); b.at(46_000);
    expect(live(b.d, T1_CLAIM)).toBeNull();
  });

  it('G2/G2b: a merged (superseded) entry matches only if it adds no topic the claim lacks', () => {
    const g2 = build(['What is a database index for?', "What's the downside?"]);
    g2.d.extend(g2.ids[1], "What's the downside? What is the difference between Git merge and Git rebase?"); g2.at(40_000);
    expect(live(g2.d, T1_CLAIM)).toBeNull();
    const g2b = build(['What is a database index for?', "What's the downside?"]);
    g2b.d.extend(g2b.ids[1], "What's the downside? Which one do you use day to day?"); g2b.at(40_000);
    expect(live(g2b.d, T1_CLAIM)).toMatchObject({ reason: 'late-echo-paraphrase' });
  });

  it('T7 a failed answer leaves the ring: its re-ask is not dropped', () => {
    const { d, ids, at } = build(['What is a database index for?', "What's the downside?"]); at(40_000);
    expect(live(d, T1_CLAIM)).toMatchObject({ reason: 'late-echo-paraphrase' });
    d.unmarkAnswered(ids[1]);
    expect(live(d, T1_CLAIM)).toBeNull();
  });

  it('T9 admit() is unchanged by the rule (Suggest mode never calls it)', () => {
    const run = (paraphraseEcho: boolean) => { const { d, at } = build(['What is a database index for?', "What's the downside?"], { paraphraseEcho }); at(40_000); return d.admit({ question: T1_CLAIM, source: 'live' }); };
    expect(run(true)).toEqual(run(false));
  });

  it('T8 revive: a kept new-topic claim revives a declined turn; a dropped echo never reaches turn.detected', () => {
    const declined = (stmt: string) => {
      const turn = createInterviewerTurn(DEFAULT_TURN_CONSTANTS, readsFinished, { revive: true });
      turn.final(stmt, 0); turn.speech(false, 300);
      const c = turn.tick(1500); expect(c).toMatchObject({ kind: 'classify', finals: 1 });
      turn.detected('whisper', 2000, 'not-a-question', (c as any).turn, 1, 0);
      return turn;
    };
    // main.ts:2266-2278: a dup returns before liveClaim/detected
    const feed = (d: ChipDeduper, turn: ReturnType<typeof declined>, claim: string) => {
      if (d.answeredDuplicate({ question: claim, source: 'live' })) return 'dropped';
      turn.liveClaim(claim, 3000);
      return turn.detected('live', 3000, undefined, undefined, undefined, undefined, claim);
    };
    const n1 = build(['What is a database index for?', "What's the downside?", 'When would you use a message queue?']); n1.at(80_000);
    expect(feed(n1.d, declined('The downside of a message queue is one more hop.'), 'What is the downside (of a message queue)?')).toMatchObject({ outcome: 'revived' });
    const t1 = build(T1_RING, {}, T1_AT); t1.at(46_000);
    expect(feed(t1.d, declined('Database indexes have a downside on writes.'), T1_CLAIM)).toBe('dropped');
    const t1off = build(T1_RING, { paraphraseEcho: false }, T1_AT); t1off.at(46_000);   // calibration: without the rule the same claim revives
    expect(feed(t1off.d, declined('Database indexes have a downside on writes.'), T1_CLAIM)).toMatchObject({ outcome: 'revived' });
  });

  it('a failed answer is not the next entry\'s predecessor (unmark resets prevText)', () => {
    let clock = 1_000_000;
    const d = new ChipDeduper({ now: () => clock });
    const ans = (q: string) => { const v = d.admit({ question: q, source: 'whisper' }); d.markAnswered(v.id); return v.id; };
    ans('What is a database index for?'); clock += 25_000;
    const failed = ans('What is a message queue?'); d.unmarkAnswered(failed); clock += 25_000;
    ans("What's the downside?"); clock += 80_000;
    expect(live(d, 'What is the downside (of a message queue)?')).toBeNull();
  });
});
