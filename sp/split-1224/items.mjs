// Fresh lines, written for this test only (24 Dec). '|' = where a pause is cut into ONE whole synthesised sentence; two-element arrays = two separately synthesised sentences.
export const K1 = [ // two-part, voice unfinished
 'How would you roll out a change to the billing export so that | customers who are halfway through a download never see a mixed file?',
 'If your nightly import suddenly takes three times longer than usual, what is the first thing you would look at before | you decide to add more machines?',
 'Can you walk me through how you would protect a public search box from a script that | sends thousands of requests every minute?',
 'When two warehouse workers scan the same parcel at almost the same moment, how do you make sure that | the stock count only goes down once?',
 'Suppose the mobile team wants to remove a field from your interface, how would you find out whether | any old app version still depends on it?',
 'What would you change in your alerting if the person on call was woken five times last night by | warnings that fixed themselves within a minute?',
 'How do you decide that a slow report should be precomputed overnight instead of | being calculated at the moment somebody opens it?',
 'Tell me how you would move user avatars to a new storage service while | people keep uploading new pictures the whole time.',
 'If a partner sends us timestamps without a time zone, how would you stop those values from | corrupting the monthly usage totals?',
 'Why might adding an index to a busy orders table make the system slower when | most of the traffic consists of writes?',
 'How would you explain to a product manager that the feature they want by Friday cannot ship safely without | a way to switch it off again?',
 'Imagine a background worker crashes after charging a card but before saving the receipt, what should happen when | the same job is picked up a second time?',
];
export const K2 = [ // two-part, first half already a complete question
 ['How would you store the history of price changes for a product?', 'And how would you show what the price was on any particular day last year?'],
 ['What happens when a certificate expires on one of your internal services?', 'And how would you make sure that never surprises the team again?'],
 ['How would you design a password reset flow?', 'And what would you do if the reset email arrives an hour late?'],
 ['How do you test code that depends on the current time?', 'And how would you reproduce a bug that only appears on the last day of the month?'],
 ['What is a connection pool used for?', 'And how would you choose its size for a service with forty instances?'],
 ['How would you find a memory leak in a long running process?', 'And what would you do to keep the service alive while you search?'],
 ['How do you handle a merge conflict in a database migration?', 'And how would you undo that migration if it fails halfway in production?'],
 ['What makes a good health check endpoint?', 'And when could that endpoint cause an outage by itself?'],
 ['How would you paginate a list that changes while the user scrolls?', 'And how would the client know that an item was deleted in the meantime?'],
 ['Why do teams use feature flags?', 'And how would you clean up the old ones after a year?'],
 ['How would you send a newsletter to two million subscribers?', 'And how would you stop it quickly if the content turned out to be wrong?'],
 ['What is the purpose of a load balancer?', 'And what happens to logged in users when one server behind it disappears?'],
];
export const K3 = [ // two separate questions
 ['How would you compress images before serving them to phones?', 'What does a primary key guarantee in a relational table?'],
 ['Which metrics would you watch on a video call service?', 'How do you usually give feedback on a pull request that is far too large?'],
 ['What is the difference between a process and a thread?', 'How would you plan the launch of our product in a second country?'],
 ['How does a browser decide whether it may reuse a cached stylesheet?', 'Describe a time you disagreed with your manager about a deadline.'],
 ['Why would a team choose a message queue over a direct call?', 'What do you know about keyboard accessibility on web forms?'],
 ['How would you rotate an access token without logging people out?', 'What kind of work do you want to be doing two years from now?'],
 ['What is eventual consistency?', 'How would you debug a layout that breaks only on very narrow screens?'],
 ['How would you keep build times short in a large repository?', 'What is your approach to writing documentation that people actually read?'],
 ['When is a full table scan acceptable?', 'How would you onboard a new engineer during their first week?'],
 ['How do webhooks differ from polling?', 'What would you do if a release broke payments on a Saturday night?'],
 ['What does idempotent mean?', 'How would you estimate the cost of running a recommendation engine?'],
 ['How would you secure files that customers upload to our servers?', 'Which part of your last project are you least proud of?'],
];
export const K4 = [ // two questions in one breath, no pause
 'What is a deadlock and how would you prevent one in a job scheduler?',
 'How do you version a public interface and when do you finally delete the old version?',
 'What does a content delivery network do and what should never be cached there?',
 'How would you measure page speed and which number would you show to your director?',
 'What is a race condition and can you give me an example from your own work?',
 'How do you back up a database and how do you know the backup really works?',
 'What is rate limiting and where in the stack would you put it?',
 'How would you structure logs and how long would you keep them?',
 'What is a flaky test and what do you do when you find one?',
 'How does single sign on work and what breaks if the identity provider is down?',
 'What is technical debt and how do you convince people to pay it off?',
 'How would you shard a user table and which column would you choose as the key?',
];
export const K5 = [ // long single question with thinking pauses
 'So, um, I want to give you a situation we had last spring. We run a booking platform for small dental clinics, and every clinic has its own opening hours, its own holidays and its own rules about how far ahead patients can book. | Um, one morning several clinics called us because patients had booked slots on a public holiday, and the calendar looked completely normal on our side. So what I would like to hear is, um, | how you would investigate that and what you would change so it cannot happen again.',
 'Okay, um, imagine you join a team that owns a reporting service which nobody really understands any more, because the two people who wrote it have left the company. | It produces numbers that the finance department uses every month, and, um, last week one of those numbers was off by a few percent with no obvious reason. | You have, let us say, two weeks and no tests at all. Um, how would you go about it, and | what would you tell finance in the meantime?',
 'Right, um, let me set the scene. Our drivers use a tablet in the van, and the tablet records every delivery with a signature and a photo. The coverage in the mountain region is very poor, so the tablet often has no connection for hours. | Um, sometimes the dispatcher changes the route while a driver is offline, and the driver keeps working from the old plan. I am curious how | you would design the synchronisation so that nothing gets lost and, um, the two sides do not overwrite each other.',
 'Um, so we have a chat feature inside our learning platform, and during exam weeks the traffic is about twenty times higher than on a normal day. | The rest of the year, um, the servers are idle, and our budget owner hates that. | Teachers complain loudly if a single message arrives late. So, um, what | architecture would you propose and what would you give up to get it?',
 'So, um, suppose we acquire a smaller company that sells the same kind of subscription as we do. They have their own customer database, their own invoicing tool and, um, a completely different idea of what counts as an active customer. | Management wants one combined dashboard by the end of the quarter and one combined system within a year. Um, where would you start, which risks would you raise first, and | what would you refuse to promise?',
 'Okay, so, um, think about our ticket shop for concerts. When a popular artist announces a tour, maybe fifty thousand people press the buy button in the same minute, and we only have a few thousand seats. | Last time, um, some buyers paid and then got an email saying their seat was already gone, which was very embarrassing. I would like you to describe how | you would reserve seats, how long you would hold them, and, um, what the buyer sees while they wait.',
 'Um, this is more about how you work. Picture a sprint where the team has committed to a new export feature, and halfway through you discover that the library everybody assumed would handle large files simply cannot. | The product owner has already told an important customer that it arrives next week, and, um, your colleague who chose the library is quite defensive about it. How do you handle the conversation with both of them, and, um, | what options do you put on the table?',
 'Right, so, um, we collect temperature readings from refrigerated containers, one reading every ten seconds from each of several thousand containers, and the regulator says we must keep them for five years. | Most of the time nobody looks at them, but when a shipment of medicine is disputed, um, somebody needs the exact curve for that container within a few minutes. How would you store this, what | would you throw away or aggregate, and, um, how would you prove nothing was altered?',
 'So, um, a little scenario about security. A developer on your team notices late on a Friday that an old test server is still reachable from the internet, and it has a copy of real customer data from two years ago. | Nobody is sure who owns it, and, um, the logs on that machine only go back a week. Walk me through what | you do in the first hour, what you do on Monday, and, um, who needs to hear about it.',
 'Um, let us talk about search. Our online shop has about three hundred thousand products, and customers type things like the colour, a rough size and, um, often a spelling mistake in the brand name. | The current search only matches exact words in the title, so people leave and buy somewhere else. | You are allowed to add one new component but not a whole new team. So, um, what | would you add, how would you keep it up to date, and how would you know it is better?',
 'Okay, um, I will describe a problem with our mobile app. After the last release the battery complaints doubled, but only on some phones, and, um, we cannot reproduce it in the office at all. | The release contained a new map screen, a new analytics library and, um, an upgrade of the networking layer, all at once. How would you narrow it down, what would you ship to users while you are still unsure, and | what would you change about the way we release?',
 'So, um, last one in this block. Imagine that we translate the whole product into eight languages, and the translations are delivered by an outside agency as spreadsheets that arrive at random times. | Today a developer copies the text into the code by hand, and, um, mistakes reach production every other release, sometimes in a language nobody on the team can read. How would you redesign that process, and, um, | what would you automate first?',
];
export const PAUSES = [1200, 1500, 2000, 2500, 3000, 4000, 1200, 1500, 2000, 2500, 3000, 4000];
export const SEP = [1500, 2000, 2500, 3000, 3500, 4000, 1500, 2000, 2500, 3000, 3500, 4000];
export const THINK = [[1500, 2500], [1200, 3000, 2000], [2500, 1500], [2000, 1200, 3000]];
// Tuning only (not scored in the test), one per shape.
export const TUNE = [
 { kind: 1, text: 'How would you check that a new cache is really helping instead of | just hiding a slow query?', ms: [2000] },
 { kind: 2, parts: ['How would you name the environments of a small project?', 'And how would you keep their settings from drifting apart?'], ms: [2000] },
 { kind: 3, parts: ['What is a reverse proxy?', 'How do you prefer to be told that your design has a flaw?'], ms: [2500] },
 { kind: 4, text: 'What is a cron job and how would you notice that one stopped running?' },
 { kind: 5, text: 'So, um, imagine our printing service for wedding invitations, where couples upload their own design and we print a few hundred copies. | Um, a growing number of orders come back because the colours on paper look nothing like the colours on the screen. | How would you find the cause and, um, what would you change for the customer?', ms: [1500, 2500] },
 { kind: 6, parts: ['Right, let us look at a different area now.', 'How would you limit what a support agent can see about a customer?'], ms: [1500] },
];

// D (overturning test, written after the review; prompt B unchanged). K6: two-part, first half complete, second half never starts with "And"; odd ones point back with a pronoun, even ones do not.
export const K6 = [
 ['How would you store session data for a web shop?', 'What about the moment when one of those storage nodes restarts?'],
 ['How would you import a supplier catalogue every night?', 'Suppose half of the rows arrive with missing prices, what do you do?'],
 ['What is your approach to reviewing a risky database change?', 'How would you practise it safely before the real run?'],
 ['How would you generate thumbnails for uploaded videos?', 'Plus, how does the user learn that processing has failed?'],
 ['How do you decide what goes into a unit test?', 'Which of those decisions changes for code that talks to a payment provider?'],
 ['How would you expose order status to our partners?', 'Then there is the question of limiting a partner who polls every second.'],
 ['What would you log for a failed login attempt?', 'How long should they be kept before deletion?'],
 ['How would you schedule reminders for medical appointments?', 'Also, what happens on the night the clocks change?'],
 ['How would you roll back a bad release?', 'What if that rollback itself breaks the database schema?'],
 ['How do you keep secrets out of a repository?', 'Say a key was committed last month, what are your first steps?'],
 ['How would you build an autocomplete box for city names?', 'How would you make it feel fast on a slow mobile connection?'],
 ['How would you archive old invoices?', 'Now, a customer asks for one from seven years ago, how do you get it back?'],
];
// K7: two SEPARATE questions on the same topic; the second of items 1,4,5,8,9,12 starts with "And".
export const K7 = [
 ['What does a database index cost when rows are written?', 'And have you ever had to remove an index from a live system?'],
 ['How does a web cache know that an entry has expired?', 'Which caching tools have you used in your own projects?'],
 ['What is the difference between authentication and authorisation?', 'How would you design roles for a school administration product?'],
 ['What makes a unit test reliable?', 'And what test coverage target would you set for a new team?'],
 ['How does a message queue guarantee delivery?', 'And when would you advise a team against using any queue at all?'],
 ['What is a container image?', 'How do you decide how many containers a service needs?'],
 ['How do you write a useful commit message?', 'What branching strategy would you choose for a team of three?'],
 ['What is an acceptable response time for a checkout page?', 'And which tool would you pick for load testing a checkout page?'],
 ['How does a password hash protect users?', 'And what should a signup form say about password rules?'],
 ['What should an incident report contain?', 'Who should be on call during the first weeks of a new service?'],
 ['What is a REST interface?', 'When have you had to break a public interface, and how did it go?'],
 ['What is a foreign key for?', 'And how would you model a many to many relation between students and courses?'],
];
