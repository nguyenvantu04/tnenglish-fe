# Admin pagination implementation report

## Scope

Implemented the owner-approved pagination design directly in `admin-compact-search`, preserving all pre-existing workspace changes and the original zero-based `[currentPage]`, `[totalPages]`, `[totalElements]`, `(pageChange)` contract.

## Files modified by this task

1. `src/app/features/admin/components/admin-pagination/admin-pagination.ts` — added computed `rangeStart`/`rangeEnd`, bounded seven-slot page-number/ellipsis algorithm, `pageSize` (20), configurable `pageSizeOptions` ([10, 20, 50]), explicit `showPageSize` (false), `pageSizeChange`, and busy guards.
2. `src/app/features/admin/components/admin-pagination/admin-pagination.html` — three-area responsive layout, translated range/status, 36px chevron controls and page buttons, selected page tokens/ARIA, hidden decorative ellipses, explicit focus-visible outlines, and a compact ng-select page-size dropdown.
3. `src/app/features/admin/pages/admin-users-page/admin-users-page.ts` — reactive page size; changes reset to page zero and request the selected server-side size.
4. `src/app/features/admin/pages/admin-users-page/admin-users-page.html` — shared pagination page-size and busy bindings.
5. `src/app/features/admin/pages/admin-dictation-page/admin-dictation-page.ts` — configurable server-side page size and reset-on-size-change handler.
6. `src/app/features/admin/pages/admin-dictation-page/admin-dictation-page.html` — shared pagination page-size and busy bindings.
7. `src/app/features/admin/pages/admin-categories-page/admin-categories-page.ts` — configurable server-side page size, preserving session/request guards and save/reconciliation restrictions.
8. `src/app/features/admin/pages/admin-categories-page/admin-categories-page.html` — shared pagination page-size and busy bindings.
9. `src/app/features/admin/pages/admin-vocabulary-page/admin-vocabulary-page.ts` — replaced separate pagination in all three tables (catalog, units, words) with AdminPaginationComponent while retaining existing navigation, resize, request and focus-restoration behavior.
10. `src/app/shared/components/stroke-icon/stroke-icon.ts` — added typed chevron-left/right icon names.
11. `src/app/shared/components/stroke-icon/stroke-icon.html` — added matching SVG stroke icons.
12. `public/i18n/vi.json` — added complete `admin.common.pagination` strings.
13. `public/i18n/en.json` — added corresponding English strings.
14. `docs/admin-pagination-implementation-report.md` — this report.

No global CSS, design tokens, tests, package settings, or build budgets were changed by this task. Existing unrelated modifications were already present before execution.

## Design details

- All colors use existing TN English tokens; no raw hex or new transition/animation was introduced.
- Page navigation is zero-based externally and one-based visually; repeated/current-page and out-of-range emissions are ignored.
- At most seven numbered/gap slots are generated, with all pages shown for totals up to seven and start/end/both gaps otherwise.
- Empty totals yield a 0–0 range; the last range is capped by totalElements.
- The footer remains visible for a single page so the range and page-size selector are available.
- Used ng-select rather than a native select to comply with DESIGN.md section 2.2.1; scoped Tailwind descendant utilities provide the approved 36px/8px trigger without altering other dropdowns.
- Existing three Admin pages still use their original empty-state branches; the shared component itself supports zero totals.
- Follow-up owner screenshot exposed a clipped size dropdown: ng-select copies host classes onto its appended panel, which inherited `h-9`. Added an explicit `[ngClass]` for the popup with typography only, preventing the trigger's fixed height and descendant utilities from leaking to the options panel.

## Verification evidence

Executed `npm run lint:design -- --strict && npm run build -- --configuration production` successfully (exit code 0).

Strict design lint:

- E1 nonexistent tokens: 0.
- E2 documentation/token drift: 0.
- W1 through W9: all 0.

Production build:

- Angular application bundle generation completed successfully in 18.195 seconds initially and 10.199 seconds after the owner-reported dropdown clipping fix.
- Output: `dist/fe-tnenglish`.
- Initial total: 797.09 kB; estimated transfer after the final fix: 183.06 kB.
- Non-fatal build warnings: initial bundle above the configured 600 kB warning budget (below 1 MB error budget), and `@stomp/stompjs` CommonJS/AMD optimization warning from shadowing notification service.
- Did not suppress warnings or change configuration.

`git diff --check` passed (only Git CRLF conversion notices).
An active LSP probe reported no TypeScript/Angular errors; some push-only checks were inconclusive and auxiliary generic relative-import/style suggestions remain, so the successful production build is the definitive compilation evidence.

Full command output: `.pi/tasks/01a1fa6c-8c10-7300-9f5f-623660610603-31560/b007169aa.output`; final rerun after the dropdown clipping fix: `.pi/tasks/01a1fa6c-8c10-7300-9f5f-623660610603-31560/b8261f9bb.output` (exit 0, E1/E2 and W1–W9 all zero, successful production build).

## Browser verification and limitations

Orca browser inspection confirmed an existing Admin session at `http://localhost:4200/admin/users`, but that pre-existing server served a different/stale workspace version without the new footer. A task-owned dev preview was started on port 4205, but the backend at port 8080 rejects that origin via CORS (`/auth/refresh`), redirecting the preview to authentication. The preview server was stopped after inspection; the pre-existing server was not modified or stopped.

At initial handoff live interactions were not confirmed. During subsequent direct owner requests, the existing port 4200 server began serving the updated workspace (confirmed via dev source URLs and the live component method), allowing authenticated browser checks without stopping/restarting any server. Full 375px/1280px responsive sign-off remains outstanding; Orca's embedded page used its actual 732px-wide viewport despite the viewport command.

### Follow-up owner screenshots: first-open offset and black results outline

- Added a pagination-local open handler that remeasures the popup after Angular finishes rendering and aligns its actual left edge/width with the trigger. ng-select originally sets horizontal position before appending the popup, so subsequent first-open layout changes can leave it stale.
- Changed Vocabulary pagination focus restoration to target the page-size combobox after resizing or current-page button after navigation, rather than focusing the entire `[data-admin-results]` container. The latter caused the browser's black outline shown in the owner's screenshot. The handler also resolves the new results element if loading recreated the view.
- Browser: Users first open and reopening after choosing 10 both showed all three options, trigger/popup widths 80px, popup height 118px, left-edge delta -0.015625px (subpixel rounding).
- Browser: Vocabulary first open showed trigger/popup widths 80px with the same negligible delta; selecting 50 refreshed the catalog and retained `Hiển thị 1–6 trên 6 mục`. The results container was not focused and its computed outline style was `none`, removing the reported black box.
- Screenshot of the aligned Users popup: `C:/Users/vantu/AppData/Local/Temp/orca-browser-screenshots/233c55da-e94d-4cb1-8d42-d5533f1309d2-screenshot.png`.
- Screenshot after Vocabulary resize: `C:/Users/vantu/AppData/Local/Temp/orca-browser-screenshots/d073e5bc-bb3e-455d-8d36-ea5ebef281a4-screenshot.png`.

Final follow-up verification: `npm run lint:design -- --strict && npm run build -- --configuration production` passed again (exit 0): E1/E2 and W1–W9 all zero, production build completed in 8.809 seconds with the same two non-fatal warnings. Full log: `.pi/tasks/01a1fa6c-8c10-7300-9f5f-623660610603-31560/bf880cb0f.output`. `git diff --check` also passed for the changed component and Vocabulary page.

### Final correction after owner clarified the exact interaction

The owner clarified that the black outline also appears after clicking any non-control area of the results wrapper and then pressing any key. Removed `tabindex="-1"` from all three `[data-admin-results]` containers instead of only changing programmatic focus restoration. Real controls retain their keyboard focus indicators.

The post-render popup alignment correction was replaced by ng-select's supported `[popover]="true"` mode and explicit zero horizontal popup margins (`mx-0`), avoiding a visible post-open position adjustment. The popup stays in the browser top layer, escapes clipping, and no longer contributes to body scrollable layout.

Authenticated browser checks on Vocabulary:

- Clicking the Oxford cell, then pressing `a`: results tabindex absent, `:focus-visible` false, outline `none`, active element BODY.
- Popup actual left-edge delta against trigger: 0px; width 80px, height 118px with all three options.
- Recorded 15 animation frames immediately after opening: one identical popup rectangle in every frame (`[349.78125,652,80,118]`) and unchanged trigger position.
- Keyboard focus + Enter opens; Escape closes normally.

Validation after this final correction: strict design lint E1/E2 and W1–W9 all zero; production build successful in 16.628 seconds (exit 0, initial 797.14 kB, same budget/CommonJS warnings). Log: `.pi/tasks/01a1fa6c-8c10-7300-9f5f-623660610603-31560/b51ba2bd5.output`.

### Subsequent desktop screenshot: coordinate-system correction

The owner still observed a first-open jump and ~8px right offset. Reinspection found that the shared directive forces `appendTo="body"` while the previous workaround also enabled popover; ng-select documents popover as an alternative, not an addition, to appendTo. More importantly the documented appendTo prerequisite was missing: the body must have `position: relative` (node_modules/@ng-select/ng-select/README.md API row for appendTo).

Removed `[popover]` and retained only appendTo-body. Added `body { position: relative; }` inside the existing `@layer components` dropdown adapter in `src/styles.css`, aligning ng-select's body-relative measurements with the actual absolute-position containing block. No coordinate correction callback remains and no motion was added.

Live desktop browser at 1479x931:

- Vocabulary first click: trigger and popup left 1300px, width 80px, popup height 118px, delta X 0px; recorded frame positions identical.
- Users first click: trigger and popup left 1367px, popup below at 640px, width 80px/height 118px, delta X 0px; recorded frame positions identical.
- Both above-opening and below-opening behavior now share the documented coordinate system.
- Final strict lint passed with E1/E2 and W1–W9 all zero; production build exit 0 in 16.326 seconds, initial 797.16 kB, same budget/CommonJS warnings. Log: `.pi/tasks/01a1fa6c-8c10-7300-9f5f-623660610603-31560/b48815738.output`.
- Screenshot: `C:/Users/vantu/AppData/Local/Temp/orca-browser-screenshots/a892e6f2-a43f-4950-866c-86ac42c6c2ec-screenshot.png`.
- `git diff --check` passed.

### Maximum bottom-scroll layout shift and dropdownPosition="top"

The owner provided two clarifying screenshots showing that the offset and jump only occurred when the page was scrolled to the bottom (screenshot 1: dropdown opened downwards and shifted ~8px right; screenshot 2: when not scrolled to the bottom, dropdown opened upwards and aligned with 0px offset).

Root cause reproduced in browser:
When `.admin-shell-content` was scrolled to its maximum bottom, `ng-select` evaluated viewport height and falsely concluded there were ~2px remaining below the trigger (`970px <= 972px`), switching its auto direction to `bottom`. Because the popup extends 118px (+ 8px margin), appending it to `body` pushed the page content below the viewport (`978px > 972px`), causing the browser window to suddenly spawn a 15px vertical scrollbar. Since the pagination controls are right-aligned, the appearance of the scrollbar jolted the trigger button 7.5px to the left, while the dropdown panel had already been positioned before the scrollbar appeared. The result was an immediate visual jump and a 7.5px-8px rightward offset.

Solution:
Configured `dropdownPosition="top"` directly on `AdminPaginationComponent`'s page-size `ng-select`. Because pagination lives in the bottom footer of data tables, opening upwards is standard UX. It guarantees the popup never extends past the bottom of the viewport, never triggers a window scrollbar, and avoids any layout shift.

Live browser verification at maximum scroll:

- Scrolled `.admin-shell-content` to maximum (scrollTop = scrollHeight).
- Clicked page size selector: popup opened upwards (`ng-select-top`).
- `windowScrollbar`: false (window inner width = client width = 1479px).
- Trigger left: 1300px, popup left: 1300px, delta X: 0px.
- Verified on both Vocabulary and Users pages.
- Screenshot at maximum bottom scroll: `C:/Users/vantu/AppData/Local/Temp/orca-browser-screenshots/1db6ba2e-d644-4112-9264-8b4abd2d32aa-screenshot.png`.

No additional server was started and the owner server was left running throughout.

No test files were created or modified, and no tests were run, as requested.
