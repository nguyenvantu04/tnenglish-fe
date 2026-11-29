# Reading AI explanation — isolated preview

URL: http://127.0.0.1:4215/

Start from this directory: `node ../../node_modules/@angular/cli/bin/ng.js serve --host 127.0.0.1 --port 4215`. This is a development server only, not an acceptance build.

Standalone Angular application using the existing design tokens, stroke icons and brand logo. No production route or component was modified. No HTTP client, AI provider, learner-data persistence or database changes. The original passage and explanations are illustrative fixtures, not lesson content for publication. Feedback and request caching exist only in page memory; reload resets the demonstration.

## Interactions

- Three submitted sample answers: Not Given confusion, multiple-choice distractor, correct paraphrase.
- Expand AI explanation; local one-second loading state; collapse/reopen.
- Compare chosen/correct answers with the unchanged lesson explanation.
- Read reasoning, evidence and a short learning tip.
- Find evidence in the passage, highlight its exact sentence, focus the paragraph, return to the explanation trigger.
- Mobile passage disclosure; VI/EN; local helpful/not-yet feedback.
- Preview options at the bottom: simulated AI error, retry and reset. These controls are hidden in a collapsed disclosure by default.

## Browser inspection on 2026-11-29

Viewed desktop 1366×1000, phone 375×812 and landscape 812×375. Observed no horizontal document overflow at these sizes. Viewed Vietnamese/English, loading→ready, question switching, correct-answer explanation, feedback acknowledgement, evidence jump/return and mobile expansion, simulated error→retry→ready, reset and score remaining 1/3. Tab from evidence paragraph reached return button with a 2px brand outline. No live API fetch/XHR was observed in the inspected preview session.

Not verified: live AI, backend authorization or caching, production integration, screen reader, physical device, exhaustive keyboard flow or reduced-motion emulation. No tests, lint or production build were run; no test files touched. Initial dev-server import/Tailwind configuration issues were fixed in this preview only.

GitNexus feature lookup returned no symbols with stale-index/FTS warnings. Preview symbol impact is UNKNOWN because it is new/unindexed; local references are confined to this standalone bootstrap and template. No production code was edited.

Auxiliary diagnostics report style/import conventions and Vietnamese spelling hints. One active LSP check timed out; no all-clean diagnostic claim.

Screenshots: `C:/tnenglish/docs/previews/reading-ai-explanation/`.
