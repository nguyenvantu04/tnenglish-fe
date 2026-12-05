# Learner plan and usage verification

The learner journey uses `/premium/usage` for effective entitlements and `/premium/catalog` for published allowances and prices. Renewing Premium extends its duration; it does not reset recorded daily usage. The UI does not add a top-up purchase or grant endpoint.

## Automated regression

Use Node 24.x and the installed repository dependencies. From the repository root:

```sh
node node_modules/@angular/cli/bin/ng.js test --watch=false --ts-config tools/learner-usage/tsconfig.spec.json --include "src/app/features/premium/**/*.spec.ts" --include "src/app/features/home/components/home-sidebar/home-sidebar.spec.ts" --include "src/app/features/wordlist/dictionary/word-ai-panel.spec.ts" --include "src/app/features/admin/components/admin-user-allowances/admin-user-allowances.spec.ts" --include "src/app/features/user/components/change-password-form/change-password-form.spec.ts"
node node_modules/@angular/cli/bin/ng.js build
npm run lint:design
```

The targeted configuration isolates these regression tests; it is **not** a replacement for the complete test suite. It includes the existing admin allowance and password-dialog regressions. API actions in these tests are mocked; no payment, grant or learner account is modified.

Coverage includes:

- Free, active Premium, expiring Premium and expired Premium; server observation time, expiry/reset boundaries and retained consumption.
- Account replacement/logout, overlapping reads, queued post-action refresh, failed reads, tab-return refresh and cleanup.
- Unknown, exhausted, blocked and granted usage, exact speaking seconds and benefit-aware upgrade suggestions.
- Read-only usage recovery and draft-preserving links; direct refresh at the five consuming API boundaries, including synchronous results and navigation into Speaking/review.
- Catalog conflicts, unavailable or ambiguous prices, exact payment-host validation and duplicate checkout prevention.
- Verified, pending, cancelled, invalid and network-unconfirmed payment return states.

## Browser verification

Use an isolated mock API adapter, never live account mutations. Check VI/EN at 375×812 and 1280×900:

1. Free, active/expiring Premium and expired Premium; no renewal-as-refill wording.
2. Exhausted, blocked, untracked and granted feature rows; server-provided reset times.
3. Usage/catalog failure and recovery, keyboard focus and no horizontal overflow.
4. Checkout loading/conflict and payment verification network recovery; do not submit a real payment.
5. Typed Word AI context and generated result survive a read-only Refresh. Plan links open another tab without clearing the draft.
6. Context Reading native dialog: Tab reaches plan links, opening them preserves the dialog and choices; Escape returns focus to its launcher.
7. Keep the page open across a mocked expiry boundary; effective membership changes to Free without clearing recorded usage.

## Existing repository-wide blockers observed during this change

- Design lint: five existing undefined-token errors in `personal-media-demo.css` and `reading-practice-page.css`; 34 existing warnings, unchanged. The learner change must not increase these findings.
- Complete test suite: compilation stops on 16 existing errors in `admin-mobile-lists.spec.ts`, `admin-vocabulary-page.spec.ts`, `review-page.spec.ts` and `setup-page.spec.ts`.
- Production build warnings: existing optional-chain warnings in the admin dashboard and initial-bundle budget warning.

These are recorded limitations, not successful checks or suppressions. Resolve them separately before claiming a repository-wide clean gate.
