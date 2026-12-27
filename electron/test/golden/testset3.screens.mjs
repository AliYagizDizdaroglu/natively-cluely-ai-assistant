/**
 * Pages of testset3 that are not coding problems (the coding ones, PY2 and PY5, stay in problems.coding.mjs). Same shape as
 * CODING, so interview60.cues.mjs draws both the same way. PG1 is SCR4: mostly prose, 150-250 words, no code. Made up.
 */
export const SCREENS = [
    {
        id: 'PG1', name: 'Incident review',
        shots: [{
            title: 'Incident review: checkout latency on Tuesday evening', mono: false,
            lines: [
                '**What happened**',
                'At 18:40 the slowest one percent of checkout requests rose from 300 milliseconds to almost',
                'nine seconds and stayed there for fifty minutes. No server crashed and the error rate stayed low.',
                'The recommendation service, which checkout calls before it renders the page, had started a new',
                'model version that needed twice as much memory per request.',
                '**Why it spread**',
                'Checkout waited for recommendations with no time limit. Each slow call held a database connection',
                'open, the connection pool ran out, and unrelated requests such as address changes began to queue.',
                'Automatic scaling added more checkout servers, which opened more connections and made the database',
                'slower still. The alert fired on errors only, so nobody was paged for the first thirty minutes.',
                '**What we changed**',
                'We rolled back the model. Recommendations are now optional: checkout gives up after 200 milliseconds',
                'and shows a fixed list instead. The pool has a separate limit for this path.',
                '**What we have not done**',
                'We still have no load test that runs a new model version against real traffic before release,',
                'and the alert on slow requests is written but not yet switched on.',
            ],
        }],
    },
];
