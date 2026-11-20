# Vocabulary PrimeNG UI — 2026-11-20

## Implemented locally

- Existing PrimeNG 21 / Aura theme is used directly; no new dependency or alternate design system.
- Hub: Card, DataView, Toolbar, InputText, Select, collapsible Panel, Skeleton, Tag, server-backed Paginator.
- Collection: cover Card, grouped Select, desktop Table and mobile Cards, existing browse context/routes.
- Word set: PrimeNG Tabs (URL view retained), Cards with word imagery, Table and pronunciation Buttons.
- Learned words: DataView, SelectButton status and Select sort; existing private API/identity handling retained.
- Setup/review: Card, RadioButton, SelectButton and Buttons; no change to session creation/scheduling logic.
- Game hub/menu: cover Cards, Select controls and Buttons. Actual arcade rendering and guide dialog lifecycle retained.
- Reading: Card intro/passage; existing InputText, actions and word-capture behavior retained.
- Player: remaining page-level custom primary buttons changed to PrimeNG; existing ProgressBar, rating controls, flashcard engine, leave guard and session state machine retained.
- Admin: existing Tables/Dialogs/FileUpload/inputs retained; Toolbar and mobile Cards, Tag publication status, actual Tabs for collection and lesson editors. Collection cover preview added.
- Removed the rejected vocabulary custom component styling/PrimeNG overrides; vocabulary-workspace.css now only provides a scoped page frame.
- Corrected bilingual setup eligibility note: dedicated listening needs recorded audio. Browser speech in word previews is not a promise of backend listening eligibility.
- Collection covers from the user were added in the preceding cover task; current UI reuses those six records.

## Browser-only checks performed

Per owner instruction: no test files created/modified and no test/lint/build command run in this continuation. Existing dev server used.

- 10 routes at 375px and 1440px: hub, collection, word set, setup, review, learned, game hub, lesson games menu, reading intro, admin catalog.
- No document horizontal overflow or Vite compile error overlay in inspected routes.
- Screenshots visually reviewed for desktop hub/word set/collection and mobile hub/collection/learned/setup/game menu/admin lesson editor.
- All six collection covers loaded at natural resolution 1600×900.
- Search Destination returned exactly the B1/B2 cards and updated URL query.
- Additional filters Panel opens; existing topic/category controls appear.
- Word set ArrowRight + Enter changes to table, updates view=table and retains focused tab.
- Learned status control selects Mastered; game guide opens and closes with Escape.
- Admin collection details/create tab and lesson details/add/import tabs work; inactive form is hidden.
- Admin drill-down loaded 9 Oxford lessons and 20 first-lesson words; word editor exposed its 12 existing inputs.
- Fixed Escape bubbling at PrimeNG Tab; verified close from tab and focus return to collection edit button.
- English hub labels rendered without raw translation keys; restored Vietnamese.
- Read-only DB counts remain 6 collections / 60 lessons / 1000 word records.

## Boundaries / not claimed

- Did not save, delete, import, publish or reorder content during browser checks.
- Did not create/grade/complete a learning session or reading exercise; did not verify active player scoring, all arcade gameplay, AI generation, live audio playback or every error/auth state end-to-end.
- LSP probe on 11 TS files reported no findings but all outcomes inconclusive; this is not a clean type-check claim.
- Git diff whitespace check passed. GitNexus aggregate whole mixed working tree: 92 changed symbols / 30 affected / 57 files, CRITICAL; includes substantial earlier unrelated changes. Index was two commits behind. Not a clean or task-isolated regression guarantee.
- Pre-existing modified test files were not changed in this continuation.
- No commit or deployment. External cover availability still depends on source CDN.
