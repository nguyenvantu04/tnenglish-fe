# Admin dashboard — implementation and local verification

## Daily chart refinement — 2026-11-30

- Replaced full-height gray column tracks with a white plot, restrained horizontal grid, a zero-based minute scale with rounded steps, four date labels and narrower brand-colored bars. A pale highlight identifies only the selected day.
- A fixed readout shows the selected date, minutes and recorded learners. Pointer hover, chart selection, previous/next buttons and arrow/Home/End keyboard handling share the same daily data. The numerical disclosure/table remains available. All calendar days, including zero days, remain in the 7/30-day series; no fabricated/interpolated activity.
- Corrected date-only display conversion: append an explicit UTC midnight before DatePipe formatting, preventing labels/readouts shifting to the previous calendar day. No metric, API, backend, provider, runtime configuration or database change in this refinement.
- Browser observed real 7- and 30-day views in English and Vietnamese, restoring Vietnamese. Measured widths 375, 768, 1280 and initial 1395; no page horizontal overflow in the measured 375/768/1280 views. Thirty-day mobile view retained all 30 bars and sparse zero days. ArrowLeft changed the selected day; Home selected 01/11 with 0 minutes/0 learners, End selected 30/11; previous-day button Enter selected 29/11. Desktop hover selected 16/11 and updated the readout. Seven-day labels read 24/11, 26/11, 28/11, 30/11.
- Evidence: `chart-desktop-7days.png`, `chart-mobile-7days.png`, `chart-mobile-30days.png`. Keyboard event behavior was observed, but Orca's document did not establish native `:focus`/`:focus-visible` even after focus commands. The chart has an explicit token-based `:focus-visible` outline/glow; its visual ring is **not verified**. Physical touchscreen and screen-reader interaction were not exercised. No synthetic all-zero/error data injected.
- Translation JSON parsed; targeted whitespace check clean apart from line-ending notices. Final LSP probe reported no errors: two files confirmed clean, one inconclusive. No automated tests, lint, acceptance build, deployment, restart, commit or push.

## Production-hardening follow-up — 2026-11-30 (local deployment reviewed)

Owner selected **full local deployment**: backend packaging with all test compilation/execution skipped; launch missing services; restart only after drain/identity/configuration guards. No live-server deployment authorized.

### New contracts and behavior

- `GET /admin/dashboard/learning?days=7|30`: ADMIN-only, no-store, Vietnam calendar dates. One SQL aggregate statement reads the API-owned credited-activity ledger. Counts distinct learners for the whole period independently from skill/day aggregates; zero-fills six skills and every calendar day only after a successful query. Includes generated timestamp, credited record count and active seconds. These are **not** completed attempts, online users or a complete event history. Delayed/uncredited activity is excluded; the ledger does not distinguish admin practice from learner practice.
- Frontend shows the six-skill overview, a daily-time chart with a keyboard-accessible numerical table, independently retriable errors and cancelled superseded range requests.
- `AuthApiClient.getStats()` now bounds this statistics request to 1-second connect/3-second read, rejects missing/invalid count fields, and returns an unavailable error rather than fabricated zero accounts. Other identity/payment operations keep their existing transport behavior. Dashboard stats responses are no-store.
- Narrow dashboard exception advice preserves invalid/unavailable statuses and never sends SQL details to the browser.
- Existing Writing operations summary adds failed/queued/running assessment counts and a link to the existing Writing management page. These counts are **all stored assessment states**, not the 7/30-day learning window, and failed jobs do not necessarily mean a provider failure. No automatic retry or paid AI call.
- Failed content sources are named and linked. No claim of global system health from successful API calls or zero Speaking failures.

### Deployment / review status

- Both authorized backend packages completed successfully (six services and final API), with test resources, test compilation and execution skipped. Five catalog services started; API restarted with exact original arguments/environment/cwd after idle checks. The shell supervisor subsequently labelled both launcher tasks timed out despite successful readiness receipts; independently confirmed actual listeners and browser data. No additional restart was performed to clear those stale supervisor labels.
- Browser network showed HTTP 200 for account stats, all six catalogs, learning overview, Writing operations and Speaking operations. Catalog counts: Vocabulary 8 collections, Dictation 0, Shadowing 0, Speaking 8, Reading 12, Writing 12. The zero lesson counts are successful catalog responses, not substituted error values; historical credited activity can exist for content no longer in the current catalog.
- Real 7-day window: 3 distinct accounts with credited activity, 149 credited records, 90.8 minutes. Real 30-day window: 4 accounts, 159 records, 94.5 minutes. Writing: 0 failed / 0 pending. Speaking: 35 recorded calls / 0 recorded failures at review time. Values can change with concurrent usage.
- Reviewed success and earlier real outage views; keyboard 7/30 selection; VI/EN switching and VI restoration; daily disclosure Enter open/close with 30 dated rows; Writing link Enter navigated to actual populated management page and Back returned to dashboard. Orca pointer click alone sometimes reported unchanged, so keyboard navigation was used to confirm behavior.
- Actual measured widths: 375, 767, 1280 and 1600, without page horizontal overflow. Desktop viewport commands were scaled by the host, so reported actual `innerWidth`, not requested values. Mobile daily table stayed within 375px. Numerical disclosure operated via keyboard, but Orca did not establish `:focus-visible` modality on SUMMARY; do not claim its visual keyboard ring was verified. The existing global summary focus rule is retained, without redundant component overrides.
- Evidence: `production-local-desktop.png`, `production-local-mobile-learning.png`, `production-local-mobile-table.png`. Console tail contained dev-server messages; historical console/network buffers are truncated, not a whole-session clean assertion. No synthetic empty/timeout/malformed-data, non-admin authorization, load/performance or downstream-failure matrix was run. Downloads were not invoked.
- This is local runtime/browser verification, not a live production rollout, security audit or full release certification. Overview queries have a five-second statement timeout, but larger production history may need a separately reviewed date-leading index; none was added or applied in this work.
- No schema/data migration, test edits, lint, frontend acceptance build, provider/model change, commit or push.
- GitNexus indexes are stale (BE 14 / FE 49 commits); frontend impact LOW, backend controller targets UNKNOWN. Dynamic HTTP/DI entry points and actual frontend callers were manually confirmed. LSP probes inconclusive; no clean-workspace claim.
- A separate concurrent change to Speaking `SessionService.java` appeared during this work. It is unrelated and left untouched; Speaking is excluded from this dashboard packaging/restart.

---

## Earlier dashboard refresh — historical observations

The observations below document the earlier partial-service review, **not** the final follow-up deployment.

Route: `/admin/dashboard`. Implemented in the existing page, not a new preview route.

## Layout and data

- Account activity, total accounts, current-month paid revenue and current Premium at the top. No arbitrary percentages or progress bars.
- Activity count comes from the API daily-activity log; it is not online presence or a verified all-skills learning metric. Active accounts means not deactivated.
- Six content-library links use existing admin catalog GET endpoints, requesting page 0 with size 1 and reading the server total. No client-side page-length totals. Vocabulary counts collections; other skills count lessons across their catalog statuses.
- Speaking learning and AI operations use separate existing summary GET requests with a Vietnam-time 7/30-day session-creation window and learner purpose. Ended is not equivalent to successfully scored; valid objective feedback is shown separately.
- Operations counts describe logged calls, not microphone/playback health. No inferred cost, global health or fabricated all-skills trends.
- Each catalog/summary request has independent loading/error state and a 15-second timeout. Missing counts are not rendered as zero. Reloads have generation guards; component teardown unsubscribes.
- Account/revenue refresh failures preserve the previous snapshot with an explicit warning. Speaking and catalog requests clear old values while loading.
- Existing current-month PDF/Excel report actions retained; only their layout/focus was inspected, downloads were not invoked.

## Browser observations

Viewed using the local authenticated application at `http://localhost:4200`, with existing backend processes. No backend restart, provider call, model/config change or DB mutation.

- Actual viewport widths verified via `innerWidth`: 375, 768, 1280; additional desktop render at 1395 and 1600. No horizontal overflow at 375/768/1280.
- Viewed top KPI/content sections, Speaking/attention sections, and bottom payment section on mobile; desktop top and bottom; tablet top/content section.
- Changed 7 to 30 days; confirmed the new date window. Followed both Speaking detail links: correct learning/operations tab, same dates, learner-purpose operations filter.
- Followed Vocabulary link successfully; existing list also failed its catalog API, independently of dashboard.
- Reloaded catalog through keyboard activation. Tabbed from reload into first catalog card, between range controls, into learning details and between export buttons. Focus was visible and not hidden by the header at observed positions.
- Mobile drawer opened with Enter, closed with Escape and returned focus to its opener.
- Switched Vietnamese/English with keyboard Enter, verified translated dashboard text, restored Vietnamese. Some Orca pointer clicks on the pre-existing language switcher reported acceptance without changing it; keyboard activation was observed working. No shared switcher changes.
- No new browser console exception observed in the inspected console output.

## Local runtime limitation

Five catalog GET endpoints (Vocabulary, Dictation, Shadowing, Reading, Writing) returned HTTP 500. Local port inspection showed listeners on 8080/8081/8083/8086, not the other content-service ports. The exact cause of each 500 was not diagnosed; no service launch configuration was guessed or changed. Speaking catalog and both statistics summaries returned HTTP 200, as did account/revenue stats.

Consequently, all-six successful catalog counts and the no-error catalog layout have not been observed. The real partial-failure layout was inspected instead. Loading/timeout, all-unavailable and empty/error variants were implemented but not artificially injected or exercised as an automated suite.

## Evidence and verification limits

- `desktop-1280.png`: final desktop layout with real partial catalog outage.
- `mobile-375.png`: mobile top section during review (before the final small copy shortening).
- `mobile-payments.png`: mobile bottom section with keyboard focus on Excel.
- JSON files parsed successfully; diff whitespace check found no errors (Git emitted line-ending warnings).
- Final targeted LSP probe: no reported errors, two files confirmed clean and two inconclusive due to silent push-only diagnostics. Translation JSON files exceed the LSP 5000-line limit; parser check used instead.
- No tests created/modified/run; no lint or acceptance build run, per workspace policy. Existing dev-server compilation supplied the page for browser inspection. This is not a production deployment or a test-pass claim.
