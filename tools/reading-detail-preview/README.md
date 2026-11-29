# Reading detail — isolated UI preview

Standalone Angular development host for the owner-requested detail-page proposal. No import or change to production app routes, Reading pages, accounts or attempts. Uses existing DESIGN.md colors/fonts and shared StrokeIcon.

## Open

http://127.0.0.1:4213/preview/reading-detail

From Windows cmd.exe in the FE repository, if this port is not already serving the preview:

```bat
cd tools\reading-detail-preview
node ..\..\node_modules\@angular\cli\bin\ng.js serve
```

This is a dev server for browser review, not a production build or test command. No packages installed. Do not restart unrelated services.

## Direction

- Product: prepare an English learner to resume a real Reading lesson.
- Character: calm, editorial, encouraging.
- World: a short educational feature, with one verified photograph from its subject.
- Moment: Rocky Mountain National Park landscape next to reading metadata, not behind the title.
- Signature: the saved-answer progress line sits directly above the one primary action.

Existing title, level, word/slot counts, estimate and archive year come from the currently published National Parks lesson. **3/8 is sample progress**, disclosed below the page; no actual attempt is fetched. Continue opens a preview-only notice. Restart confirms and resets only in-memory sample progress. No answer/scoring backend exists on this host. Language and image visibility are local UI state. Reload restores the initial sample.

Use Hide image/Show image in the separate review footer to compare. Mobile places the picture after the primary action; desktop uses two columns. The default learner area has no implementation explanation beyond a single unobtrusive preview disclosure in that review footer. Sidebar/library/current-page links lead to the real local application; using them leaves this isolated host. No credentials are read by the preview.

## Scope and verification

No tests created/edited/run; no lint, frontend production build, DB changes, publication, account writes, commits or deployment. Browser review notes and desktop/mobile screenshots are saved under `C:/tnenglish/docs/previews/reading-detail-redesign/`. Reviewed VI/EN, image toggle, Continue notice, restart confirmation/focus return, mobile menu/keyboard and measured desktop/mobile layouts without horizontal overflow. LSP reported no errors for three files, with only one confirmed clean and two inconclusive. Physical-device/screen-reader review was not performed. This host preserves the original proposal. The owner subsequently approved application to the existing Reading detail route: the live version uses a consistent horizontal4:3 contain frame and real active-attempt progress, not this preview’s sample3/8 or original square desktop frame. Live handoff: `C:/tnenglish/docs/previews/reading-detail-redesign/live/`.

## Design references

Applied the existing project DESIGN.md first. Layout/copy review used ui-ux-pro-max heading-line-balance guidance and the unslop craft checklist by Damir Sokolovsky (@heydamir), CC BY 4.0; no story/video, external component library or new design tokens. Photograph attribution is in `public/previews/reading-detail/image-source.json`.
