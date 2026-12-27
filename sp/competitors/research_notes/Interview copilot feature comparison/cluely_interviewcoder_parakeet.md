# Cluely, Interview Coder, Parakeet AI: feature inventory (as of 2026-12-03)

Method: public pages only, fetched 2026-12-03. Nothing was signed up for or installed. Vendor statements are labelled "claim". Third-party comparison blogs (finalroundai, lockedinai, ophyai, interviewcoder.co/blog) are competitors with a stake and disagree with each other on numbers. The fetch tool summarised pages rather than returning raw HTML, so the exact wording of quotes may differ slightly.

## Cluely

### Takeaway
Cluely has moved from an interview-cheating tool to a general "undetectable AI for meetings" plus a notetaker. Help is triggered by a hotkey (Cmd/Ctrl+Enter), not by automatic question detection. Screen-share invisibility is paywalled at $149.99/mo, against $19.99/mo for Pro. It publishes no changelog, no model names and no audio-source details.

### Cited Findings
**Features and trigger**
- Live meeting help described as "Real-time answers". Other features: "Instant meeting notes" (claimed "beautiful, shareable"), "Assist" (suggested replies), and asking about what is on screen or in the conversation. Follow-up questions, Recap and "Smart mode" appear in UI mockups without further explanation — [cluely.com](https://cluely.com)
- Trigger: Cmd/Ctrl+Enter opens Assist. The page shows a constant "Recording" indicator but does not say whether answers ever appear automatically — [cluely.com](https://cluely.com)
- A third-party review (could not be fetched today, HTTP 429; known only from a search snippet) says hide/show is Cmd+\, Cmd+Enter opens an "ask question" box, and shortcuts cannot be changed or disabled — [efficient.app](https://efficient.app/apps/cluely)
- Transcription in "over 12 different languages". Claims of "300ms" response and "95%" accuracy. Audio source not stated — [cluely.com](https://cluely.com)
- Free tier includes "custom instructions", file uploads (3 files) and "Ask AI about past meetings", i.e. a searchable meeting history — [cluely.com/pricing](https://cluely.com/pricing)
- Platforms: desktop app (mockups look like macOS), an iOS App Store app, and a Mobile page marked "New" — [cluely.com](https://cluely.com)
- Integrations: claims it works with Zoom, Slack, Webex, Teams and Meet ("Compatible with every tool"). It does not join meetings: "no bots" — [cluely.com](https://cluely.com)
- Models: not disclosed; the paid tier only promises the "latest AI models" — [cluely.com/pricing](https://cluely.com/pricing)

**Answer format and prompt (older, 2025)**
- A Cluely system prompt, for both the default and the enterprise version, reportedly leaked from the desktop app's source code in June 2025 (credited to Jack Cable). The post's author warns it may not be fully accurate — [aiengineerguide.com (2025-06-23)](https://aiengineerguide.com/til/cluely-system-prompt-leak/); copies at [gist cablej](https://gist.github.com/cablej/ccfe7fe097d8bbb05519bacfeb910038) and [system_prompts_leaks](https://github.com/asgeirtj/system_prompts_leaks). One copy describes the assistant's sole purpose as analysing and solving problems the user asks about or that are on screen. Its format rules were not read in detail (see Gaps).

**Pricing (fetched 2026-12-03)**
- Starter (free): limited AI responses, limited notetaking, custom instructions, 3 files, Ask AI about past meetings — [cluely.com/pricing](https://cluely.com/pricing)
- Pro $19.99/mo; the header says "from $11.99/mo", probably the annual price. Pro adds unlimited responses, notes and files, the latest models and priority support — [cluely.com/pricing](https://cluely.com/pricing)
- Pro + Undetectability $149.99/mo. Screen-share hiding is the only thing this tier adds — [cluely.com/pricing](https://cluely.com/pricing)

**Company history and changes**
- Roy Lee's first product, Interview Coder, got him suspended from Columbia. Cluely raised $5.3M in April 2025 with the slogan "cheat on everything" — [TechCrunch 2025-04-21](https://techcrunch.com/2025/04/21/columbia-student-suspended-over-interview-cheating-tool-raises-5-3m-to-cheat-on-everything)
- July 2025: an enterprise product and a claimed $7M ARR. Pickle's free clone "Glass" launched around the same time — [TechCrunch 2025-07-03](https://techcrunch.com/2025/07/03/cluelys-arr-doubled-in-a-week-to-7m-founder-roy-lee-says-but-rivals-are-coming)
- November 2025 pivot: aiming to "become the best AI note taker, starting with the consumer" — [TechCrunch 2025-11-05](https://techcrunch.com/2025/11/05/cluelys-roy-lee-hints-that-viral-hype-is-not-enough)
- March 2026: Lee admitted the $7M ARR figure was false — [TechCrunch 2026-03-05](https://techcrunch.com/2026/03/05/cluely-ceo-roy-lee-admits-to-publicly-lying-about-revenue-numbers-last-year/)
- Natively itself launched on Product Hunt on 2026-02-10 as "Cluely open sourced" — [Product Hunt](https://www.producthunt.com/products/natively-ai/launches)

### Stealth / undetectability (separate)
- Claims: "Invisible to screen share", "never shows up in shared screens, recordings, or external meeting tools", and no bot joins the meeting. A "Follows your eyes" window can be moved to wherever you look. The UI has a Hide control and a "Visible to you / Invisible to others" toggle — [cluely.com](https://cluely.com)
- Undetectability is paywalled at $149.99/mo — [cluely.com/pricing](https://cluely.com/pricing)

### Inferences
- Cluely's selling points are notes, memory across meetings ("Ask AI about past meetings") and a shareable recap, not answer quality. Natively already saves interview records but, as far as we know, offers no searchable Q&A over past sessions and no shareable recap.
- Cluely is hotkey-first; Natively answers automatically. That is a real difference worth keeping.

### Gaps
- No official changelog, help centre or model disclosure found. The efficient.app review could not be fetched (429).
- The leaked prompt's format rules (headers, length, LaTeX, ambiguity handling) were not checked in detail. Read the gist directly if prompt style matters.
- Not found: whether Cluely uses system audio or the microphone, and whether a Windows desktop build exists today.

## Interview Coder (interviewcoder.co)

### Takeaway
A Windows and macOS desktop app, originally built around a screenshot-to-solution loop for coding interviews and now extended with "NEW" audio support (transcribes the interviewer) and a "Leaked Questions" bank. It is the most expensive of the three ($299/mo or $799 lifetime) and leans hardest on stealth. The original GitHub repo now holds releases only, but AGPL community forks show the core design: hotkeys, a 2-screenshot queue, and an extract → solve → debug pipeline.

### Cited Findings
**Features (site, fetched 2026-12-03)**
- Covers LeetCode, system design, behavioural, full-stack, AI/ML, data analyst, trading and PM interviews. Audio support is marked "NEW" (captures the interviewer's speech so the AI can answer spoken questions). Also offers "Leaked Questions" (NEW) and LeetCode problem pages — [interviewcoder.co](https://www.interviewcoder.co)
- Models: "Most powerful fine tuned AI models" (claim, no names) — [interviewcoder.co](https://www.interviewcoder.co). Its own blog names Claude Sonnet 4.6 and says it gives "full working solutions" rather than sketches — [interviewcoder.co blog 2026-06-09](https://www.interviewcoder.co/blog/parakeet-ai-review)
- Platforms: Windows and macOS. Its FAQ lists known problems: an Intel Mac "network error" and Meet visibility on Windows 10 — [interviewcoder.co](https://www.interviewcoder.co)
- Claimed compatibility: Teams, Zoom, Meet, Chime, Webex, Lark/Feishu, HackerRank, CoderPad, Codility. A "Reliability Standard" dashboard shows per-platform "Undetectable" status and uptime — [interviewcoder.co](https://www.interviewcoder.co)
- The "Interview Coder 2.0" page could not be read (/v2 returned 404) — see Gaps.

**Implementation (from open-source forks; older, 2025)**
- The original repo `ibttf/interview-coder` now has "only releases": 4.4k stars, 698 forks, tagged electron/gpt/openai/typescript — [GitHub](https://github.com/ibttf/interview-coder)
- AGPL-3.0 fork `j4wg/interview-coder-withoupaywall-opensource` hotkeys (Ctrl/Cmd+): B toggle window, arrows move window, H screenshot, L delete last screenshot, Enter process, R new problem, Q quit, [ ] opacity, - 0 = zoom. Queue holds up to 2 screenshots. Pipeline: vision extraction → solution → debug (take more screenshots of errors and get issues, corrections and optimisations). Output includes an explanation, the solution and time/space complexity. Each stage can use a different model (GPT-4o or 4o-mini; Gemini tested). The chosen programming language persists between sessions — [GitHub j4wg](https://github.com/j4wg/interview-coder-withoupaywall-opensource)
- Other forks use different keys (e.g. Cmd/Ctrl+Shift+S screenshot, +Shift+H toggle) and fall back to alternative bindings when a shortcut cannot be registered — [MinhOmega](https://github.com/MinhOmega/interview-coder), [openinterviewcoder](https://github.com/JoshMayerr/openinterviewcoder)

**Pricing (fetched 2026-12-03)**
- Free $0: download, audio, stealth features; AI features need a subscription. Monthly Pro $299/mo (shown as down from $499) with 1,000 usage credits per month. Lifetime Pro $799 one-time. 30% affiliate commission — [interviewcoder.co](https://www.interviewcoder.co)

### Stealth / undetectability (separate)
- Claims: no Dock icon, invisible in Activity Monitor, a disguised process name, "Completely click through", "100% Invisible to Screen-Recording", runs outside the browser so extensions and proctoring scripts cannot see it, "20+" stealth features tested daily, "Zero documented cases" of detection — [interviewcoder.co](https://www.interviewcoder.co)
- The fork admits limits: hidden from Zoom ≤6.1.6, browser recording, Discord and macOS screenshots; NOT hidden from Zoom >6.1.6 or macOS Cmd+Shift+5 recording. Window opacity is adjustable — [GitHub j4wg](https://github.com/j4wg/interview-coder-withoupaywall-opensource)

### Inferences
- Ideas that fit Natively's free-tier design: a multi-screenshot queue (take several, then process once); a debug turn that takes new screenshots of errors and returns corrections against the previous solution; a persistent coding-language choice; opacity and zoom hotkeys. All can run on Gemini vision, which needs no paid model.
- A per-platform "is it working" status page is mostly marketing, but a local self-test of audio capture and overlay before an interview would be a useful feature in its own right.

### Gaps
- 2.0 changelog not found (404). Hotkeys of the current paid app not confirmed; the fork hotkeys may differ. Answer latency not stated. How the audio mode triggers (automatic or hotkey) is not stated.

## Parakeet AI (parakeet-ai.com)

### Takeaway
The most feature-complete answering product of the three. It offers automatic question detection (Auto Answer) plus a manual Answer button, typed chat, resume, job description and document context, controls for answer length, format and tone, a choice of format (bullets, script + bullets, or full script), flowcharts for system-design answers, AI notes after the call, AI mock interviews, and a job-search suite. It runs as a desktop app, in Chrome, and in the mobile browser (phone microphone). Pricing is credit-based (about 1 credit per hour). Users report Auto Answer stopping after the first answer and missed questions.

### Cited Findings
**Answering**
- Auto Answer "Detects questions live and suggests answers". An Answer button generates manually when Auto Answer is off. Questions can also be typed — [parakeet-ai.com](https://www.parakeet-ai.com)
- Answer settings: Length, Format and Tone; custom instructions override them when they conflict. Formats: "Bullet points", "Script + bullets", "Full script". System-design answers end with a flowchart, except in bullet format — [parakeet-ai.com](https://www.parakeet-ai.com)
- Coding: listens for coding questions and "reads code shared on your screen". The FAQ contradicts this, saying the screen is not sent unless the user sends a screenshot. On the phone, an image button sends photos or screenshots — [parakeet-ai.com](https://www.parakeet-ai.com)
- Attachments: images, PDFs (≤20 MB, first 10 pages), text/code files (3 per message, 8,000 characters total) — [parakeet-ai.com](https://www.parakeet-ai.com)

**Context**
- Resume (used in Interview mode only, not in "Regular call" mode), job description entered per session, documents indexed for live reference, instructions up to 20,000 characters — [parakeet-ai.com](https://www.parakeet-ai.com). Pasting a job-posting link fills in the context automatically — [interviewcoder.co blog](https://www.interviewcoder.co/blog/parakeet-ai-review)

**Audio, STT, languages**
- Desktop: system audio. Browser: a shared Chrome tab with "share tab audio" ticked. Phone: microphone. Phone calls through Google Voice. STT provider named in the FAQ: Speechmatics — [parakeet-ai.com](https://www.parakeet-ai.com)
- "50+ languages", but only one listening language at a time, set per session — [parakeet-ai.com](https://www.parakeet-ai.com); 52 languages per [interviewcoder.co blog](https://www.interviewcoder.co/blog/parakeet-ai-review)

**Models**
- User-selectable Gemini, GPT and Claude models with a fast default; Cerebras is listed as a provider; images can go to "Gemini 3.6 Flash". Recent renames: Claude 4.5 Sonnet → Claude Sonnet 5, GPT-5.6 Sol → GPT-5.6 Terra — [parakeet-ai.com](https://www.parakeet-ai.com). A June 2026 competitor blog listed GPT-5, GPT-4.1 and Claude 4.0 Sonnet (older) — [interviewcoder.co blog](https://www.interviewcoder.co/blog/parakeet-ai-review)

**After the call, practice, careers**
- AI Notes: summary, questions and next steps; transcripts can be saved. Mock Interviews: voice practice with an AI interviewer (first one free, plus a free 2-minute taste). Also a Resume Maker, Headshots, a Job Board, Auto-apply (Greenhouse/Lever, ≤10 per 24 h), a kanban Applications board that nudges after 2 weeks, and an email Inbox — [parakeet-ai.com](https://www.parakeet-ai.com). A June 2026 competitor blog said there was "no mock interview mode"; that is now outdated — [interviewcoder.co blog](https://www.interviewcoder.co/blog/parakeet-ai-review)

**Platforms**
- Desktop app for Windows and macOS 13+; web on desktop Chrome only (also the route for Linux); iOS and Android browsers; a native mobile app is "on its way" — [parakeet-ai.com](https://www.parakeet-ai.com)

**Pricing**
- Free: 10 sessions of ≤10 minutes, no card. Credits never expire; a 30-minute session costs 0.5 credits; auto-extend is on by default. Weekly, monthly and yearly subscriptions, plus lifetime and agency packs. Prices are visible only after sign-in — [parakeet-ai.com](https://www.parakeet-ai.com)
- Third-party figures (they conflict): $29.50 for 3 credits, $59, $88.50 — [interviewcoder.co blog](https://www.interviewcoder.co/blog/parakeet-ai-review); unlimited $78/week, $149.90/month, $599.90/year — [ophyai](https://ophyai.com/blog/career-advice/parakeet-ai-pricing); $74.90/month unlimited and a $39.50 entry pack — [finalroundai](https://www.finalroundai.com/blog/parakeet-ai-pricing)

**Recent changes (2026, from the site)**
- Private mode on by default (desktop). Auto Extend switch. Separate Exit and End buttons, with a 5-minute window to resume an ended session. Automatic credit return for sessions ended within 5 minutes of a charge (from 2026-10-26). On macOS 14.2+ the app needs system-audio permission only, and Screen Recording only for screenshots. Job Board, Inbox and Auto-apply added — [parakeet-ai.com](https://www.parakeet-ai.com)

**Reliability complaints (user reports, unverified)**
- Auto-generation produces one answer and then stops; "new updates have stopped supporting auto detect voice"; "not able to catch right questions"; a request for deeper DevOps/architecture answers — [featurebase search results](https://parakeetai.featurebase.app/p/issue-with-audio-detection-and-auto-generation-in-parakeet-ai), [2](https://parakeetai.featurebase.app/p/new-updates-have-stopped-supporting-auto-detect-voice), [3](https://parakeetai.featurebase.app/p/update-llm-models-and-improve-response-depth-for-devopsarchitecture). The board requires sign-in; only titles and snippets were seen.

### Stealth / undetectability (separate)
- Claims: invisible on screen share, Dock, Activity Monitor, tab switching and cursor; a "Private" setting; "Verified" badges for Zoom, Teams, Meet, Webex, Chime and Lark with no stated method — [parakeet-ai.com](https://www.parakeet-ai.com)
- Admitted limits: the browser version "can't hide itself", and Zoom needs manual settings — [parakeet-ai.com](https://www.parakeet-ai.com); the pmodule process shows in Activity Monitor per its FAQ, as cited by [interviewcoder.co blog](https://www.interviewcoder.co/blog/parakeet-ai-review)
- The site says the product is for conversations where AI assistance is permitted and that it honours employer blocklist requests — [parakeet-ai.com](https://www.parakeet-ai.com)

### Inferences
- Parakeet ideas that need no paid model, so they fit Natively: (a) a per-session answer format switch (bullets / script + bullets / full script) and length and tone controls; (b) Mermaid flowcharts after system-design answers; (c) a manual "Answer now" button beside auto mode, which also recovers when detection misses a question (Parakeet's own users complain about exactly that); (d) a summary, question list and next steps after the interview, built from Natively's saved records; (e) an AI voice mock interview (Gemini Live could play the interviewer); (f) a separate "Regular call" mode that does not use the resume; (g) quick context by pasting a job-posting link.
- Parakeet's open complaints about question detection suggest Natively's measured detector and Live-ear pipeline could be a real point of difference.

### Gaps
- Real Parakeet prices are behind sign-in; the third-party figures conflict. No latency claim found. No official changelog page; "recent changes" come from homepage notes. The coding and screen-reading claims contradict each other on the site itself.

## Cross-app summary (for comparison with Natively)

### Takeaway
Of the three, only Parakeet auto-answers by detecting questions, as Natively does; Cluely is hotkey-first, and how Interview Coder's audio mode triggers is unknown. Features Natively lacks that recur across the three: answer format/length/tone controls, a post-interview summary and next steps, searchable past meetings, AI mock interviews, screenshot queue + debug iteration, system-design diagrams, and multiple platforms (Chrome or mobile web).

### Cited Findings
- Automatic question detection: Parakeet only — [parakeet-ai.com](https://www.parakeet-ai.com). Cluely uses a hotkey — [cluely.com](https://cluely.com). Interview Coder's audio trigger is not stated — [interviewcoder.co](https://www.interviewcoder.co)
- Notes or recap after the call: Cluely ([cluely.com](https://cluely.com)) and Parakeet ([parakeet-ai.com](https://www.parakeet-ai.com))
- Mock interviews: Parakeet only — [parakeet-ai.com](https://www.parakeet-ai.com)
- Price range: Cluely $0 / $19.99 / $149.99 per month; Interview Coder $299/mo or $799 lifetime; Parakeet charges per credit (about 1 credit per hour) — sources above

### Inferences
- Natively's free-quota and local-model design is a pricing difference none of the three match: their price ranges from about $6 to $300 a month.

### Gaps
- No independent latency or accuracy benchmarks found for any of the three; all such figures are vendor claims.
