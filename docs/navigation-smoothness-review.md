# Navigation smoothness — implementation and browser review

## Scope and safety boundaries

- Persistent learner sidebar is owned by `app.html`; the **same router outlet stays mounted**. Route components remain Router-owned, not cached or kept alive.
- `/home` and `/vocab` opt in through `learnerShell` route data. Dictation/Shadowing practice (including personal mode) and Speaking rooms opt out and retain their feature layouts.
- URLs, route parentage, `canActivate`/`canDeactivate`, session creation, payment handlers, preloading policy and API caching are unchanged. No database changes.
- Root `LearnerNavigation` owns drawer presentation only. Explicit header menu outputs still take precedence for feature-owned drawers.
- Persistent sidebar clears account presentation on auth revision and ignores old profile responses. Existing profile update subscription remains active.

## Scroll and loading

- `PageScrollDirective` opts in the actual library scroll containers, not `window`. Positions are in memory per browser history navigation ID (up to 80 entries), cleared on auth revision.
- Back restores after content is reachable and no descendant reports `aria-busy`; mutation/resize observation retries up to 8 seconds. Wheel, touch, pointer or keyboard input cancels restoration. Ordinary pathname changes reset to top; same-path query changes retain existing feature behavior.
- Practice/session scroll remains feature-owned. No form, answer, recording, transcript, payment or session data is cached by this change.
- Speaking reserves quota space and removes the options-loading line from normal layout flow; initial All tab placeholder cannot be selected before options exist.
- Personal Media has initial card/quota placeholders. Premium reserves plan-summary space. Some layout scrollers reserve a stable scrollbar gutter.
- Slow Router navigation gets a non-blocking status indicator after 180 ms; end/cancel/error/skipped clear it.

## Content entry motion (follow-up)

- Learner browsing navigation now has a single **opacity-only entry**: 180 ms ease-out, or 120 ms on browser history navigation. Sidebar/global overlays stay outside the animated wrapper.
- Starts only after successful `NavigationEnd` with a changed pathname; no initial-load, query-only or hash-only entry. No exit wait, snapshot capture, route retention, forced layout measurement, focus manipulation, transform or animation fill-mode.
- Alternating equivalent CSS animation names restart entry for consecutive navigations without reconstructing the outlet. After finishing, opacity is normal and no animation-induced stacking context is retained.
- `pageMotion: false` excludes Reading attempt/result workspaces, Writing workspaces and Vocabulary sessions/games/context reading. Dictation/Shadowing practice and Speaking rooms remain excluded through their non-shared shell. Admin/landing/auth retain their own existing motion.
- CSS is scoped in `@layer components`, enabled only for `prefers-reduced-motion: no-preference`, with an explicit reduced-motion disable rule.

### Follow-up browser observations

- Local authenticated browser captured `animationstart`: 0.18 s forward and 0.12 s history, `transform: none`, `animation-fill-mode: none`. Sidebar node remained identical during browsing and had no page animation.
- Vocabulary → Learned → browser Back restored scroll **700 → 700** with history fade; content returned to opacity 1.
- Emulated reduced motion on mobile: zero new route animation events, computed animation `none`, opacity 1. Preference restored to no-preference afterward.
- Reading search `q=Anna`: zero new route animation events. Shadowing practice 44: mode `none`, zero new route animation events; Back to library used history entry.
- Rapid Reading/Speaking/Vocabulary navigation ended on Vocabulary with one unchanged sidebar and opacity 1. Hard reload showed mode/animation `none`, opacity 1.
- Mobile 375px drawer open → Escape → Tab returned to the Learned action, background not inert and no document horizontal overflow. Desktop Writing and mobile Learned screenshots reviewed; browser console capture reported no entries.
- Browser snapshots can freeze pending rendering until a screenshot requests a frame; event timing/computed duration above verifies configured behavior, not a lab measurement of real-world frame rate. No cross-browser/device performance claim.
- Active guarded workspaces/player/media/provider flows were not exercised for this follow-up; exclusions and unchanged guards were reviewed in route source. No test/build/lint command or test-file changes. Follow-up six-file LSP error probe returned no diagnostics but all six outcomes were inconclusive (timeouts/silent-on-clean); this is not a clean-code certification.

## Browser observations

Reviewed the modified frontend served at `http://localhost:4200`, using its production configuration and the existing remote API. Logged in through the real form with the existing configured development account; no secret was copied into source or this report. No backend was started, restarted or reconfigured.

- Home → Dictation → Shadowing → Reading → Writing → Speaking → Vocabulary → Games → Wordlist → Personal Media: the same sidebar DOM node survived the library navigations, with one learner sidebar.
- Profile and Premium retained the learner sidebar. Admin dashboard had one Admin sidebar and **zero** learner sidebars; browser Back returned to the learner layout.
- Vocabulary → Learned → Back: observed scroll `800 → 800` CSS px on mobile. Vocabulary → Games → Back: `200 → 200` in an earlier browse check.
- Reading → Writing → Back: observed the layout-owned scroller `640 → 640` CSS px.
- Speaking → scenario setup → Back: observed `240 → 240` CSS px; did not start a speaking session.
- Reading search `q=Anna` → history → Back retained both query and input value.
- Mobile drawer: opened, closed with Escape, keyboard Tab continued to the next header action; navigation to Personal Media closed drawer and removed background inert state. Shadowing practice's separate menu opened/closed and its Back button returned to the list.
- Viewed Shadowing lesson 44 without recording, scoring, changing an answer or starting AI. Its root remained outside the persistent shell and no duplicate sidebar appeared.
- Screenshots reviewed for Vocabulary at 320px, Personal Media at 320px, Speaking at 375px, Premium desktop. Speaking VI/EN switch at 375px retained layout without document horizontal overflow.
- Desktop command viewport and actual CSS viewport differ because of browser zoom (e.g. requested 1024 rendered 1280 CSS px). Mobile evaluations reported the requested 320/375 CSS px. Do not treat these as a full device matrix.
- Browser console inspection showed Vite connection messages, no reported runtime exceptions in that capture.
- Complete network capture for the final inspection contained only login/logout as non-GET requests: login 200, logout **400**, re-login 200. Local logout cleared account UI, but server logout is **not** verified end-to-end. This auth/API issue was not changed here.

## Verification limits

- No test files created/edited/deleted; no test, lint or standalone build command run, per owner policy. Dev server was used for browser viewing.
- Targeted LSP checks found no errors in the final six-file error-focused probe, but two outcomes were unconfirmed; earlier probes also reported generic extensionless-import/style warnings. This is not proof of all templates or all files being clean.
- `git diff --check` with CR-at-EOL handling reported no whitespace errors.
- No recording/scoring, active leave-confirmation dialog, Dictation answer submission, live Speaking room, Vocabulary session completion, Writing submission, payment creation, import/upload, provider call or full role/account-switch matrix was exercised.
- Delayed resume/error banners and content whose final dimensions differ from placeholders can still shift layout. This is a reduction of identified causes, not a measured site-wide CLS/performance certification.
- Scroll history does not survive a hard reload and does not add new filter persistence to modules that previously kept filters only in component memory.
- Existing untracked `vercel.json` was not modified. No commit, push or deployment performed.
