# Compact resume card — local UI review

## Change

Only `src/app/features/home/pages/home-page/home-page.html` and `.css` changed in this follow-up. A conditional `home-hero-resume` class disables flex growth and uses 16px vertical padding when dictation/vocabulary resume data is displayed after loading. No fixed height. Titles, images, progress, routes/query parameters and session-selection computation are unchanged. Existing first-lesson invitation and recovery remain separate. No backend, API, DB, translation or TypeScript edits.

## Browser observations

Dev server was initially unavailable (4200 connection refused). Started `npm run start -- --host localhost --port 4200` solely for UI viewing, task `bcb8c937c` (20-minute runtime limit). No separate lint/build/test acceptance command. Dev compiler reported unrelated Admin nullish-coalescing warnings; not modified.

Local page's live API reads returned recovery, including profile information. Therefore resume scenarios below use temporary Angular development signals **in a dedicated inspection tab only**, not successful backend responses. No account/progress saves; tab closed afterward.

- Desktop 1600×1000 CSS viewport, touch emulation: long title occupies two lines; natural hero height 193.5px with 16px vertical padding, thumbnail area remains 208px wide. Missing-image fallback shown because fixture thumbnail is null. Screenshot `desktop-vi.png`.
- Mobile 375×812 VI: card 189px high, client/scroll width 341/341, main scrollWidth 375. Screenshot `mobile-vi.png`.
- Mobile EN: progress text wraps without horizontal overflow; main scrollWidth 375; screenshot `mobile-en.png`. No fixed height; additional text can increase card height.
- Dictation fixture retained progress 5% (1/19) and `/home/dictation/51?sentence=723`.
- Vocabulary fixture retained 40% (4/10) and `/vocab/sessions/review-only`; compact class active. Not followed.
- Empty fixture: first-lesson class true, resume class false, shared mascot present.
- Error fixture: resume class false, recovery alert present.

Limits: no real API resume, image delivery, resume-link navigation, physical keyboard, screen reader or physical mobile verification. No tests/test files/lint/production build, backend restart, deployment or commit. Scoped whitespace check clean apart from CRLF notices. Final LSP probe on both modified files: zero diagnostics, two confirmed clean; not a whole-application verification.
