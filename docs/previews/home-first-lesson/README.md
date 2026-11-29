# Home — compact first-lesson invitation

## Scope

Only the confirmed empty resume state changes: compact non-stretching card, static shared mascot, short VI/EN invitation and CTA beside the copy rather than at the far edge. The CTA route remains `/home/dictation`.

`showFirstLesson` is false during loading, recovery, or any dictation/vocabulary resume. Existing branch markup, session selection, progress computation and API calls remain unchanged. Mobile single-column sizing is conditional on this empty state; it prevents the English invitation's intrinsic width from widening the grid.

Changed production files: `home-page.ts/html/css` and only `learningHome.firstLesson/newStart/noResume` in `public/i18n/{vi,en}.json`. Unrelated concurrent changes in these files have not been reverted. No backend, DB or persistence changes.

## Bounded browser observations

Local application on localhost:4200; dedicated inspection tabs, now closed. Existing account initially showed a genuine dictation resume; after HMR the resume endpoint showed recovery. Empty and resume rendering scenarios were then driven through Angular development signals in the inspection tab only: **not real new-account/backend acceptance**; no progress or account writes.

- Desktop CSS viewport 1366×900 (touch emulation enabled): VI card height 166.75px; screenshot `desktop-vi.png`.
- Mobile CSS viewport 375×812: VI `mobile-vi.png`, EN `mobile-en.png`. Final EN main scrollWidth 375, hero outer width 343 / client and scroll width 341. Earlier EN intrinsic overflow was found and fixed with conditional `grid-cols-1` before final capture.
- Mascot static: zero animations in its subtree.
- Dictation display fixture: compact class absent, progress 5%, link `/home/dictation/51?sentence=723`, no mascot.
- Vocabulary display fixture: compact class absent, progress 40%, link `/vocab/sessions/review-only`, no mascot. No fixture links to sessions were followed.
- Tab reached the invitation CTA from language switcher. Automated browser did not report focus-visible outline styling, so no physical-keyboard focus-appearance claim.
- CTA href verified unchanged. Browser click and programmatic click did not complete a route transition; waiting for `/home/dictation` timed out. **Navigation not verified**; no unrelated routing changes attempted.

No tests/test files, lint or builds run. Scoped Git whitespace check: no errors (CRLF notices). Final LSP probe of five changed files: zero error diagnostics, four confirmed clean and one inconclusive; not a full-build result. Browser images demonstrate layout only, not whole-app or production certification.
