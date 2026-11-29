# Word tools — isolated HTML UI preview

Open **http://127.0.0.1:4217/**. The rendered UI template is `preview.html`, backed by an isolated Angular host so it uses the real TN English tokens, Transloco and shared stroke icons. It is not a standalone file:// page.

Windows cmd, if this server is not running:

```text
cd /d C:\tnenglish\fe-tnenglish\tools\word-tools-preview
node ..\..\node_modules\@angular\cli\bin\ng.js serve --host 127.0.0.1 --port 4217
```

## Review

- Click a word in the English passage or use the sample word buttons. Select a phrase with the mouse; on touch/selection mode use the explicit selection action.
- The exact selected occurrence stays highlighted with the CSS Custom Highlight API while the tool has focus; text nodes and line breaks are not modified.
- Quick meaning → Explore word → Dictionary / In context / Related. Arrow keys switch the tabs.
- AI content opens only after the explicit button; it is an 800 ms sample delay, not a provider request.
- Meaning and note are optional, under a disclosure. Save and Update change only an in-memory map; closing the tab/reloading clears it. No localStorage/sessionStorage, account, auth, backend, DB or AI connection.
- Browser speech is optional and may require installed English voices; it is not dictionary audio. Browser/OS speech implementation can use its own network services.
- Existing word forms are stored by lowercase surface form, not a production lemma/sense identity. Samples are not a licensed dictionary; they are editorial mock content. Arbitrary selected words have no invented definition or AI explanation.
- Preview options at the bottom switch click/selection interaction, simulate an AI error, and clear preview saves.
- VI/EN interface. The illustrative English passage and examples remain English.

The native modal dialog is a bounded preview presentation with Escape/focus restoration. It is not a production-ready nonmodal popover: underlying page clicks are blocked while it is open. No new production route, component integration or shared-file changes are authorized by this preview.

## Browser review — 2026-11-29

Reviewed the isolated page in Orca, not production reading or the real word list:

- Desktop CSS 1366×900: quick lookup and expanded dictionary; exact first `park` occurrence highlighted. A real mouse click on the second paragraph's `park` highlighted only that occurrence (offset 2), with its own sentence shown as context.
- Keyboard Enter opened samples; ArrowRight switched tabs; explicit explanation showed loading, sample content, simulated error, then successful Retry. Related tab showed synonyms, antonyms and collocations.
- Edited a note, saved and updated the same word without duplicating it; reopening retained its note. Reload cleared the in-memory list.
- VI/EN switch and the `national park` phrase sample were viewed. An injected native Range plus a synthetic touch pointer-up exercised the explicit selection action for `wildlife`; it displayed the no-data fallback without inventing a definition. This does not verify physical touch selection handles.
- CSS 375×812: contextual explanation; CSS 320×568: quick lookup and expanded dictionary with internal scrolling. The final expanded dialog was x12–308/y12–556; footer y478–555 remained inside it and the document had no horizontal overflow. CSS 812×375 landscape also retained the footer and an internally scrolling body.
- Escape closed the dialog, removed its custom highlight, and restored focus to the sample trigger or passage. The detached selection-action trigger has a passage-focus fallback, but that final fallback change was not independently re-exercised.
- Added local PostCSS configuration after finding the first server did not load Tailwind tokens/fonts. Screenshots below are after that correction. The two-pixel shell/border discrepancy at maximum height was corrected and rechecked at 320×568.

Screenshots in `review/`: `desktop-quick.png`, `desktop-dictionary.png`, `mobile-context.png`, `mobile-small.png`. The first three precede the final shell/border sizing adjustment; the last is from the final rendered template.

Bounded LSP review reported no diagnostics but only 1/4 files confirmed clean; three checks were inconclusive. Recent browser console contained only Angular/Vite development messages (bounded capture, not an exhaustive runtime audit). No tests, lint or production build were run.

## Smoothness refinement after owner feedback

The original auto-height dialog measured itself through ResizeObserver and a capture-phase document scroll listener. Expanding rendered new content at the old width/position before jumping to a right-side placement; on mobile, changing content height also recentered it.

The preview now uses one viewport-bounded 456px width (or available mobile width), a stable anchor computed against the expanded footprint, and explicit 544px quick / 720px expanded heights capped by the viewport. Expansion changes only height over 200ms; tab/content changes do not resize the shell. Removed self-observation and internal-scroll repositioning; viewport events are frame-coalesced and unchanged coordinates are not re-published. Initial geometry is applied before showModal. Tab changes reset only the internal scroll, without focus scrolling. No content fade or width animation/reflow. Reduced-motion disables the height transition locally without changing production styles.

Save feedback floats above the footer and clears after four seconds; it does not change footer geometry. Rechecked desktop: quick and expanded both x335.39/y168/width456, heights544→720. Context idle/loading/ready/save had the same shell and footer geometry. At 320×568, quick and expanded both fit x12–308/y12–556; footer remained y478–555 before/after feedback cleared. The hidden empty-feedback selector wait timed out because it waits for visibility; direct DOM inspection confirmed empty text and display:none afterward. Escape again cleared highlight and restored sample focus.

Orca can capture mid-transition or temporarily retain desktop content width in a resize screenshot; settled DOM measurements and an additional screenshot were used for the 320px check. Native-device frame pacing and reduced-motion OS emulation were not measured; no FPS/60fps claim. Latest LSP sweep had zero reported findings but all four checks were inconclusive; earlier individual TS/HTML/CSS edits reported clean. No tests, lint or build.

## Empty feedback bug and save-contract review

Owner screenshot showed an empty pill above Save. Reproduced DOM text was two spaces, so `:empty` did not match after template formatting. Replaced it with an always-present unstyled live-region container and an `@if (message().trim())` styled feedback child; removed the whitespace-sensitive selector. Browser: zero feedback boxes initially, one nonempty box after Save, zero after expiry; desktop footer y634 unchanged. Save then Update retained one preview entry. At 320×568 after expiry: zero boxes, dialog x12–308/y12–556, footer y478–555. Hidden empty-live-region wait timed out (visibility-based wait); direct DOM confirmed removal. Changed HTML/CSS LSP both confirmed clean. No tests/lint/build or real saves.

Read-only comparison with production: WordlistStore.save → POST wordlist; backend WordlistService.save is user/normalised-word idempotent, fills only missing meaning/note/context, and protects existing learner edits. Actual overwrite is a separate PATCH by saved ID. Preview Update overwrites the in-memory entry and must not be wired to POST as-is. Production lookup returns savedId and catalog hint, not the saved meaning/note. The current capture popup does not preload those learner details. It also lacks a save-response selection fence: if closed/reopened for another word during a write, the previous callback can act on the new capture. These are source-level findings only; production has not been modified or write-tested. Concurrent DB race recovery, persistence and production networking are not certified by this visual review.

## System dictionary & full-save demo update

Updated the isolated preview (`catalog.fixtures.ts`, `main.ts`, `preview.html`, `preview.css`, `preview.i18n.ts`, `styles.css`) to demonstrate:

- Assistant-style bottom-right floating Dictionary launcher (`Từ điển`) plus top-header button and `Ctrl+K` shortcut, with a Preview Options toggle to compare floating vs header-only.
- Right-side Dictionary Drawer searching both personal saved words (pre-seeded with 2 sample records: `resilient`, `fragile`) and a 10-word editorial system catalog (including inflected/base-form matching like `establish` → `established`, plus fallback to add custom words).
- Clean split between compact inline Quick Lookup (passage click) and full Drawer Detail (`Tra cứu` tabs vs dedicated `Thông tin lưu` structured form: meaning, IPA, part of speech, context sentence, note, source) — removing the mixed scrolled layout and keeping zero empty feedback pills.

Browser checks in Orca (desktop 1366×900 and mobile 375×812): verified initial page with FAB, opaque slide-over drawer, search `establish`, full structured save/update on `established` and `national`, live-region deduplication, Escape highlight cleanup, and zero horizontal overflow on mobile. Observed on 375×812 mobile that the bottom-right floating button sits over the lower passage text, illustrating why header-only or auto-hiding in focused study modes should be considered. Individual TS/HTML/CSS edits reported clean; final multi-file LSP sweep was inconclusive (0 findings). No tests, lint, build or production changes.

## Known limits

Only four editorial entries: established, park, national park, conflict. Real dictionary licensing, context-aware sense ranking, provider privacy/quotas/cost, deduplication and async write recovery remain future decisions. Native mobile selection handles/keyboard, screen reader, actual speech quality, browser zoom/pinch and old browsers without CSS Custom Highlight are not guaranteed by this preview. Mouse word lookup uses caret hit-testing and intentionally ignores clicks on whitespace.

No tests, lint or production build are run for this preview. Use the browser for visual review; do not promote these fixture data or this in-memory state directly into production.
