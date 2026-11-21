# TN English — UI craft audit

## Scope and direction

User approval: 2026-11-19, autonomous design decisions and implementation; report after verification. This is visual refinement of existing functionality, not a new product or taxonomy migration.

- **Product:** a practical English study desk: listen, write, speak, recall and manage real lesson content.
- **Character:** clear, warm and composed; encouraging through useful guidance rather than praise without evidence.
- **World:** an open notebook, a listening transcript and an orderly library, using TN English's existing warm surfaces, Inter/Lexend and restrained pink accent.
- **Moments:** the sentence being practised, the word being recalled and the collection being edited receive emphasis; navigation and metadata remain quiet.
- **Signature:** consistent sentence-case labels, readable learning text and precise word-level feedback; no ornamental gradients, glows or fabricated progress.

## Findings before changes

| Area | Severity | Evidence / response |
| --- | --- | --- |
| Landing and current auth page | No significant slop | Existing scene and real product demonstration already belong to English learning. Preserve composition, content and brand; do not replace with another generic landing page. Old unused `auth-shell` is not the rendered `/auth` page. |
| Learner chrome | Light | Animated gradient logo, heavily tracked uppercase group labels and competing pink surfaces. Flatten mark, quiet labels and active surfaces without changing navigation. |
| Home | Moderate | Generic greeting/praise even with zero minutes; static quarter-filled recommendation bars falsely suggest progress; duplicated weekday initials; check-in layout squeezes narrow screens; too much bold type. Use factual heading/helper, remove unbacked bars/status, align statistics and stack narrow content. |
| Vocabulary browse/setup/review/wordlist | Light | Recent collection-first layout is already coherent. Preserve hierarchy and controls; share quieter chrome, restrained type and explicit primary-action feedback. No learning sessions created by this audit. |
| Games | Moderate | Many 800/900-weight labels, excessive uppercase metadata, animated hover lifts and default 'new' decoration. Keep the genuine space-game artwork and all games; reduce lobby chrome, keep real gameplay motion. |
| Dictation / shadowing lists | Light | Gradient placeholders, zoom-on-hover thumbnails and repetitive bold titles. Keep actual thumbnails/content, neutral fallbacks, stable hover and readable headings. |
| Dictation / shadowing practice | Light | Overweight small controls and metadata compete with the transcript. Refine presentation only; preserve scoring, audio, recording, transcripts and saved progress. |
| Profile / premium | Moderate | Gradient avatar, tracked form labels, very heavy prices; premium package selection is mouse-only. Calm type/color, tabular prices, native keyboard-operable package choice with visible single focus. No checkout or account writes during browser audit. |
| Admin dashboard | Moderate | Multiple decorative KPI progress tracks and ratios without nearby comparison context, a chart for one legacy category count, overtracked labels and redundant colored icon tiles. Prefer numbers and their actual descriptions; retain exports, metrics and section order. Correct legacy-group wording rather than relabeling legacy counts as canonical topics. |
| Admin users / legacy groups / dictation | Moderate on mobile | Wide tables hide row actions off-screen. Add compact direct-action mobile cards, preserving existing handlers, disabled guards and desktop tables. Quiet table labels. |
| Admin vocabulary / topics | Light | Recently verified workspace/mobile cards already suitable. Preserve workflow/version safeguards; no broad rebuild. |
| Speaking, videos, AI dictionary, leaderboard, stats | Placeholder | Routes explicitly show 'under development'; do not present as implemented features or invent UI/data. |

## Safety and evidence

- Initial API and gateway ports were not listening. A local API/dictation/gateway launch used the verified vocabulary process environment and `--spring.jpa.hibernate.ddl-auto=validate`; no schema migration or message queue cleanup. The launcher task later reported an API readiness timeout (exit 1), not a successful readiness check. Subsequent browser/API observations did load account, catalog and admin data. That later evidence establishes those requests, not blanket service health; the launcher was not rerun.
- Read-only route inventory includes public, learner and all six admin destinations. Authenticated `/auth` redirects to `/home`. Login/register presentation was inspected through the public landing's `?auth=login` / `?auth=register` dialogs without deleting the existing session. This is not a fresh anonymous-session/OAuth acceptance test.
- Payment return/cancel and OAuth callback can perform mutations/credential exchange; source inspection only unless an inert error state can safely be opened. Existing learning sessions/results are not created or submitted for cosmetics.
- GitNexus impact ran before changes. Most pages LOW; learner sidebar MEDIUM (nine indexed direct consumers, plus current Wordlist consumer confirmed by source). Index is two commits stale. Stylesheet UNKNOWN is supplemented by class-usage inspection, not treated as unused.
- Nine passes: spacing → color → icons → copy → type → layout → details → visuals → motion. No new image, font, dependency or feature required.
- Method reference: *unslop* by Damir Sokolovsky / [@heydamir](https://x.com/heydamir), CC BY 4.0. This document adapts its audit method, not its example UI.

## Verification

- **Responsive route inventory:** 34 destinations at 1440×1000 and 375×812 (68 observations), no document-level horizontal overflow or browser-tool failures. Includes redirects, empty states and five explicitly unfinished routes; 68 observations do not mean 68 implemented screens. The script reapplies viewport after every navigation because Orca resets it. Earlier pre-correction 'mobile' captures are excluded.
- **Practice rendering:** the inventory's ID 1 is not a valid lesson. Separate read-only checks with actual lesson 44 rendered dictation and shadowing at desktop and 375px without overflow. No answers submitted, progress reset, recording, scoring, or new vocabulary study session initiated.
- **Home data:** after local API/gateway restoration, the home page displays real collections, listening lessons and 19 previously learned words. The earlier empty home was not evidence of content loss. No fake recommendation progress/status is rendered.
- **Keyboard:** admin and learner mobile drawers move focus into navigation, close with Escape and return focus to the opening button. Closed admin navigation is visibility-hidden on mobile (not tabbable); learner navigation retains its inert guard. Native premium package selection responds to Enter, updates `aria-pressed`, and does not initiate checkout. Home's language toggle renders the new English heading and section labels without overflow; Vietnamese was restored afterward.
- **Visual checks:** three screenshot inspections total: landing before, mobile admin-user cards after, desktop home after. The final home check caught a crowded weekday/check-in row; it now stacks until 2xl, with no child overflow at 375px or 1440px (DOM-checked after adjustment). No additional screenshot cycle.
- **Focused tests:** final 183/183 passed across 15 files (admin, home, auth, premium and Wordlist), including new mobile action, drawer focus, native package-selection and truthful-data tests. Log: `.pi-ui-acceptance-tests.log`.
- **Full frontend suite:** final `.pi-ui-complete-tests.log`: 470 passed / 16 failed / one unhandled error (63 files). The intermediate run caught the old game-menu test expecting a permanent New badge; that presentation assertion now verifies no New badge while still requiring all five game cards/actions. Compared with `.pi-admin-workspace-full.log`: exactly the same 16 failed identities, no newly failed or removed identity; seven added tests pass. Existing failures remain in session-question, player, player-router-leave, setup and review tests. This is **not** a full green test suite.
- **Strict design lint:** zero errors and zero warnings across all nine design-warning categories. Production build succeeds; final initial bundle 795.33 kB versus 600 kB warning threshold, plus existing STOMP CommonJS warning. Final logs: `.pi-ui-release-design.log`, `.pi-ui-release-build.log`.
- **Graph / diagnostics:** whole uncommitted FE tree: 96 indexed changed symbols, 30 affected processes, 43 files, CRITICAL aggregate risk, including earlier Wordlist/topic/admin work. Index is stale; this is not a safe-to-deploy certificate. The first five-file TypeScript/LSP probe found no compiler errors; a second nine-file probe confirmed two clean and seven inconclusive (silent push-only server), not nine proven clean files. Angular compilation/build supplies the compiler check. Auxiliary rules flag existing extensionless Angular imports/boolean coercion and the existing payment redirect sink. Source confirms payment URLs require HTTPS and an allowlisted hostname; checkout code is unchanged.
- **Whitespace:** final `git diff --check` is clean after removing one trailing blank; existing LF→CRLF notices are not failures.
- **Preservation:** no new dependency, database change, migration, destructive queue operation, commit or deployment in this UI pass. Existing learning/content/security handlers and VI/EN translations retained.

Sanitized per-route inventory: [`ui-route-coverage.json`](ui-route-coverage.json). It intentionally omits account identity, body text and credentials. No new screenshots beyond the three documented checks.

### Explicit limits / unrelated work still open

- Speaking, personal videos, AI dictionary, leaderboard and statistics routes are placeholders, not completed features.
- Dictation lesson browsing works, but the shared-topic filter endpoint currently reports unavailable in this runtime. Admin topic projections report synced; that is not proof the new public dictation endpoint is packaged/live. The fallback remains usable and has neutral content-appropriate wording.
- Shadowing practice renders; Azure Speech reports not configured. No paid scoring/recording/provider acceptance was attempted.
- Payment completion/cancellation, OAuth callback, content mutations, imports and learner-session completion are outside this read-only UI browser acceptance. No claim of end-to-end payment or learning correctness.
- Broad shared-topic lifecycle/concurrency, staging, rollback rehearsal and production gates remain tracked separately in the backend spec. This audit does not close those tasks.
