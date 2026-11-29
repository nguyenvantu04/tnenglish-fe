# Welcome/name setting — application integration

The approved preview is now integrated in the real Angular application (not a new route).

## Implementation

- Root-mounted `src/app/features/user/components/welcome-dialog/` reads the authenticated account and opens on learner routes only when `welcomeRequired === true`.
- Name submission and **Maybe later / Để sau** use the authenticated `PUT /users/me/welcome` endpoint. A successful response updates the shared profile cache and mounted home/sidebar consumers.
- Display name is separate from login email and the existing JWT subject. Names need not be unique. Profile editing updates the display name, not the authentication identity.
- Input is NFC normalized, whitespace collapsed, and validated as 2–30 Unicode code points. Email addresses, angle brackets, controls and format characters are not accepted.
- A failed save leaves the dialog and entered name available for retry. Completion is not inferred from a click, localStorage, or a simulated response.
- **Maybe later** is durable; a later name can be set in Profile. **Escape** dismisses locally without writing completion; the prompt returns on a subsequent page load/login until explicitly completed or deferred.
- Opening: one wave. Waiting: eye-only blink. Successful name save: one short celebration, then close. Live reduced-motion changes stop choreography. Heading-first focus avoids opening the mobile keyboard immediately; a closed auth dialog is not used as the focus return target.
- VI/EN use the existing language switcher and Transloco resources.

## Browser observations on the actual local application

Real backend responses, no mocked welcome API:

1. Newly registered local account A automatically signed in and displayed welcome without another login. Empty submission showed an inline message. Entered `  Minh   Ánh  `; offline submission showed a recoverable error without losing the name. Online retry saved `Minh Ánh`, displayed success, updated the home greeting/sidebar, and did not reopen after reload.
2. Profile editing on A saved the two-character name `An`, updated sidebar immediately, and kept login email unchanged.
3. Newly registered B displayed welcome. Switching to EN updated the dialog. Reduced motion yielded `data-motion=static` and zero running dialog animations. Escape dismissed without completion; reload displayed welcome again. **Maybe later** then persisted: reload showed no welcome, with a neutral account name rather than the email as the display name. Profile subsequently saved `Bình An`, including after reload.
4. Newly registered C saved `An` too, confirming duplicate display names are allowed across accounts. The actual success state exposed `welcomeHappyHop`, `welcomeCheerLeft`, `welcomeCheerRight`, `welcomeHappySmile`; focus was on the success heading. After close, focus returned to the visible account control.
5. C was logged out through the account menu and logged back in through the actual login form using the same email/password. The greeting remained `An`; welcome did not reopen. A read-only profile observation returned HTTP 200, `welcomeRequired=false`, and confirmed JWT subject still matched the unchanged login identity.
6. Existing ADMIN account showed its normal home greeting and no welcome.
7. Actual viewport measurements: 375px document width 375px, dialog client/scroll widths 341/341; 320px EN document width 320px, dialog client/scroll widths 286/286. No horizontal overflow in those observations. Desktop screenshot was taken at 1366×900 with coarse/touch emulation still enabled; do not treat it as a physical desktop input check.

Artifacts:

- `mobile-save-error.png`: 375px, preserved input after offline submission.
- `mobile-en-reduced-motion.png`: 320px EN dialog, reduced motion.
- `desktop-en.png`: 1366px EN layout. Focus/inspection highlighting may be present.

## Verification boundaries

- No test files created/modified/deleted. No automated unit, integration or e2e tests run. No lint or frontend production build run.
- Backend packaging was explicitly authorized with test compilation and execution skipped. The first packaging attempt failed because Windows held the running JAR; a subsequent package succeeded, followed by the final package containing the OAuth identity adjustment and a local auth-service start.
- Local auth-service runs the packaged JAR on 8083 with ORM schema auto-update disabled. Other learning services were not restarted by this task. Frontend uses the existing 4200 dev server.
- Active source changes elsewhere caused HMR/ref invalidation and a transient missing-template overlay for `admin-shared-practice`. That unrelated Admin work was not edited here. Several home learning cards also showed load-recovery messages during later login inspection; this is not a claim that all learning subsystems were verified.
- LSP probe on ten scoped files reported no error diagnostics, but only two clean results were confirmed and eight remained inconclusive. Scoped Git whitespace checks had no whitespace errors (line-ending warnings remain).
- Not verified: Google OAuth through Google's interactive consent, simultaneous multi-device submissions, physical mobile keyboard, screen reader, production deployment, full leaderboard refresh behavior. Internal summary consumers can cache a name for up to 30 seconds.
- Three disposable local review accounts were created with example.com addresses (suffixes a/b/c). They are not production learner data and were not deleted by direct SQL.

This is a bounded local implementation/browser handoff, not a production certification or a claim that tests passed.
