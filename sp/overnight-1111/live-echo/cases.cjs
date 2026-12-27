// Throwaway (Revision 1): constructed cases for the paraphrase rule, with and without the bracket guard and the stripping.
const { rule } = require('./replay2.cjs');
const E = (q, prev) => ({ q, prev });
const C = [
  // [name, claim, ring, expect: 'drop'|'keep']
  ['T1 EF06', 'What is the downside (of database indexes)?', [E("What's the downside?", 'What is a database index for?'), E('What is the difference between Git merge and Git rebase?', "What's the downside?"), E('Which one do you use day to day? And why?', 'What is the difference between Git merge and Git rebase?')], 'drop'],
  ['T2 h40c', 'When is PR AUC better than ROC AUC?', [E('How does target leakage sneak into a feature pipeline?'), E("Give me one leak that a time based split wouldn't catch."), E('When is PRAUC better?')], 'drop'],
  ['N1 downside/queue', 'What is the downside (of a message queue)?', [E("What's the downside?", 'What is a database index for?'), E('When would you use a message queue?', "What's the downside?")], 'keep'],
  ['N2 used it/Kafka', 'Have you used it [Kafka] in production?', [E('Have you used it in production?', 'How do you run a small piece of code on AWS without managing a server?'), E('What is Kafka?', 'Have you used it in production?')], 'keep'],
  ['N3 example/mutable', 'Can you give me an example (of each, mutable and immutable)?', [E('Can you give me an example?', 'What is a Python decorator?'), E('What is the difference between mutable and immutable types in Python?', 'Can you give me an example?')], 'keep'],
  ['N4 detect/leakage', 'How would you detect it (data leakage)?', [E('How would you detect it?', 'What is concept drift?'), E('What is data leakage?', 'How would you detect it?')], 'keep'],
  ['N5 monitor/feature store', 'And how would you monitor it (the feature store)?', [E('And how would you monitor it?', 'How would you deploy a model on SageMaker?'), E('Design a feature store.', 'And how would you monitor it?')], 'keep'],
  ['N6 trade-offs/sharding', 'What are the trade-offs (of sharding)?', [E('What are the trade-offs?', 'When would you use a read replica?'), E('How does sharding work?', 'What are the trade-offs?')], 'keep'],
  ['N7 test it/retry', 'How would you test it (the retry logic)?', [E('How would you test it?', 'Write a function that parses dates.'), E('How would you add retry logic to an HTTP client?', 'How would you test it?')], 'keep'],
  ['K1 why that one', 'Why that one (Postgres)?', [E('Why that one?', 'Parquet or CSV?'), E('Postgres or MySQL?', 'Why that one?')], 'keep'],
  ['K2 which one', 'Which one do you use day to day (merge or rebase)?', [E('Which one do you use day to day?', 'Tabs or spaces?'), E('What is the difference between Git merge and Git rebase?', 'Which one do you use day to day?')], 'keep'],
  ['K3 no brackets', 'What is the downside of a message queue?', [E("What's the downside?", 'What is a database index for?'), E('When would you use a message queue?', "What's the downside?")], 'keep'],
  ['G1 GIL vs decorator', 'What is the GIL (Global Interpreter Lock) in Python?', [E('What is a Python decorator?')], 'keep'],
  ['G2 merged entry', 'What is the downside (of database indexes)?', [E("What's the downside? What is the difference between Git merge and Git rebase?", 'What is a database index for?')], 'keep'],
  ['G2b merged, no new topic', 'What is the downside (of database indexes)?', [E("What's the downside? Which one do you use day to day?", 'What is a database index for?')], 'drop'],
  ['G3 Why?', 'Why?', [E('Why?')], 'keep'],
];
let fail = 0;
for (const [name, claim, ring, want] of C) {
  const g = rule(claim, ring, true) ? 'drop' : 'keep';
  const ng = rule(claim, ring, false) ? 'drop' : 'keep';
  const ns = rule(claim, ring, true, false) ? 'drop' : 'keep';
  if (g !== want) fail++;
  console.log(`${g === want ? 'ok  ' : 'FAIL'} ${name.padEnd(24)} guard=${g} noGuard=${ng} noStrip=${ns} want=${want}`);
}
console.log(`failures=${fail}`);
