# Welcome / display-name modal — isolated preview

Open http://127.0.0.1:4219/ (VI by default; ?lang=en for EN).

Uses real shared MascotComponent, BrandLogoComponent, StrokeIcon, Transloco and imported TN English styles. The page behind the dialog is illustrative, not the production home page. No production route, authentication code, account DTO, API, DB, storage or shared asset was changed. Names exist only in the preview component memory and reset on reload.

Try an empty submit, a nickname, Enter to submit, the language button, Maybe later, Escape, and Replay welcome. A successful local submission shows a personalised greeting for two seconds, closes the modal and updates the illustrative home greeting. The two-second delay is a preview choice, not a production save contract. No account-write/loading/failure simulation or first-login persistence is implemented.

## Mascot choreography refinement

The isolated preview now uses local SVG choreography without changing shared mascot code or production styles:

- Open: one 1.6-second wave and slight head tilt, both beginning and ending at the neutral pose.
- Waiting: eyes blink once per 6.4-second cycle (about 0.26 seconds of movement); body, arms and tail remain still. This intentionally does not use the shared idle mood, which also breathes and sways its tail.
- Successful local name submission: one 1-second gentle hop, raised arms and smile; bubble changes to “Cùng học nhé!” / “Let’s learn together!”. Then neutral, with the existing two-second personalised greeting before closing.
- Close/destroy clears motion timers. Opening again restarts the greeting. Live reduced-motion changes cancel choreography and use a static pose; re-enabling motion while open resumes only the quiet blink, not another wave.

Browser refinement review: observed wave -> idle on the existing preview, and inspected rendered animation metadata (wave and celebration iteration count 1; waiting has only two eye animations). Inspected eye transforms at the blink midpoint using browser animation seeking: both scaleY 0.08; resumed playback afterward. Submitted Minh Anh with Enter and observed personalised VI/EN success and changed bubble. Emulated reduced-motion in Orca: opening and success both static, zero running animations; restored no-preference afterward. Escape closed with zero animations and restored replay-button focus. CSS 375×812 had no document/dialog horizontal overflow. Desktop was also viewed; the first success screenshot was from the user's current approximately 1479×931 viewport, not a claimed 1366×900 capture. Final page restored to VI, blank name, 1366×900. Added review/motion-mobile.png and review/motion-success.png (still images, not animation recordings).

Only preview files changed. Browser emulation does not verify OS settings, real mobile input, screen readers or device frame pacing. Bounded console capture contained dev messages only; not an exhaustive error audit. No tests, lint or production build were run.

Start (Windows cmd):

```text
cd /d C:\tnenglish\fe-tnenglish\tools\welcome-preview
node ..\..\node_modules\@angular\cli\bin\ng.js serve --host 127.0.0.1 --port 4219
```

## Browser review — 2026-11-29

Viewed in Orca at CSS 1366×900 and 375×812, plus compact 320×568 geometry. Screenshots: review/desktop.png, review/mobile.png, review/success.png.

Observed: VI welcome with the existing monkey mascot; empty Enter validation; name Minh Anh -> personalised greeting; reload resets the name; EN switch; Tab from input to primary action; Escape closes the dialog and replay reopens it. At 375px the dialog is x16–359, 343px wide, approximately 661px tall, without document horizontal overflow. At 320px it is viewport-bounded with internal vertical scrolling. The EN speech bubble initially overflowed horizontally at 320px; responsive right alignment corrected it, and both document and dialog then reported no horizontal overflow. HMR reset the language to VI; an old EN button reference was stale and was not retried blindly.

Bounded console capture showed Angular/Vite development messages only. No physical mobile keyboard, actual touch, screen reader, OS reduced-motion setting, auth or real account persistence was verified. The preview imports the real reduced-motion rules and adds local dialog coverage. No tests, test files, lint or production build were run. Dev server compilation is solely for displaying this isolated preview. Initial compilation reported unsupported book-open icon; changed to the existing book icon before browser review.
