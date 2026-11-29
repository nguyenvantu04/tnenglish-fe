# Personal media library — UI proposal

Preview: http://127.0.0.1:4220/ . Source: `tools/personal-media-preview/`.

Reviewed in Orca: desktop screenshot 1440 × 960; mobile emulation 375 × 812 (document scrollWidth 375), upper/lower layout; Dictation/Shadowing switches; add-content dialog opening and Escape closing; VI/EN switching; one Tab focus check (2px brand outline and shared glow on mode button). Native modal restores focus to its trigger. EN modal reviewed through browser snapshot; full physical keyboard loop and screen reader not reviewed.

`desktop.png`: final desktop in Shadowing mode. `mobile.png`: upper mobile viewport with keyboard focus on Dictation and Shadowing selected. `mobile-lower.png`: steps/usage area.

No production changes or routes, API, upload, recording, playback or AI integrations. Usage values are illustrative. Only dev server was started. No tests, lint or production build executed. LSP probe on two TS files: no primary errors, auxiliary findings one extensionless-import warning and two large-class hints; HTML/CSS diagnostic coverage inconclusive.
