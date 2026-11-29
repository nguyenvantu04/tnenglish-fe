# Personal media library — implemented UI

URL: http://localhost:4200/home/videos . No new production route.

## Flow evidence

- Live import dialog: defaults to YouTube; file tab requires MP4/M4A/MP3/WAV, title and permission checkbox, then Create lesson. Reviewed without submitting.
- `personal-media-library.html/.ts`: processing poll; REVIEW card opens transcript editor; `saveEditor` saves then closes and reloads the library, not automatic practice navigation.
- Backend read-only evidence: PersonalMediaWorker stores REVIEW; PersonalMediaLibrary.edit changes to READY. No backend changes or SQL execution.
- Actual practice routes use shared dictation/shadowing pages, NOT the older personal-media-workspace. Dictation is whole-sentence typing and checking. Shadowing is listen/record/replay; scoring requires explicit submission. Demo does not claim a score or submit automatically.

## Implementation

Compact header action, intro and three-step guide, locale-formatted real usage meters. Sidebar/page title renamed My content. Silent finite 38-second sample-file walkthrough; no audio/microphone/network side effects. File selection → consent → create → processing/transcription → review action → text correction/timings → Save changes → library READY → Dictation whole-sentence typing/check affordance → Shadowing listen/record/replay with optional scoring affordance. No invented scored result. Native input controls are not embedded in the illustration. Manual step/mode navigation, play/pause/replay. requestAnimationFrame progress transform; scene content updates about 15Hz; fixed stage height. Offscreen/document-hidden and focus pause; explicit play/replay resumes. Reduced-motion disables autoplay and transitions, retains manual step/mode navigation.

## Browser review and limits

- Live authenticated empty library, VI and EN; desktop rendered at CSS 1800×1200 / 1707×1125 / 1600×1125 because Orca desktop viewport sizing is scaled; requested values differed. Mobile explicitly confirmed 375×812, document scrollWidth 375.
- Mobile import, review, Dictation and Shadowing scene layout inspected; 398px inner content/scroll height, no vertical clipping after increasing mobile stage to 400px. Desktop stage 352px stable across scenes.
- Actual autoplay observed preparation/transcription, review/library READY, simulated recording around 31s, terminal elapsed=38000/playing=false/ended=true. Replay during playback restarted at ~0.3s instead of resuming old clock. Offscreen final elapsed=0/visible=false remained stable. Focus paused elapsed at 677ms; Tab showed single brand outline and Enter on Replay reset to zero. Browser operations include DOM clicks when Orca ref clicks reported unchanged; not physical touch validation.
- Actual reduced-motion media emulation: matches=true, playing=false, animation=none. Manually selected practice then Shadowing with elapsed=35000. Reverted to no-preference.
- Actual import opened via header; create disabled on empty form. No create/upload/save/score/recording, no backend data changes. No real personal lesson exists in this account, so actual editor/practice integration was source-reviewed only; animation is an illustrative reconstruction, not a recording of an end-to-end import.
- LSP final 11-path error-only probe: 5 confirmed clean, 4 inconclusive, 2 large translation JSON files skipped. No reported errors, not a fully clean workspace. Earlier all-severity findings included existing deprecated returnValue, extensionless Angular imports, large classes and style warnings; new nested ternaries were removed. No tests/test files/lint/production build run. Scoped tracked whitespace check had no findings (CRLF warnings); personal-media directory was already untracked so not covered by git diff.

Screenshots in this directory are review artifacts. Existing preview server on 4220 and production dev server were not replaced/restarted for implementation.
