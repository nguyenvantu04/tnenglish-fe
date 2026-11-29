# Vocabulary context reading — isolated UI preview

This development-only host demonstrates context reading opened from a sample vocabulary set, entirely inside one native modal dialog. It adds no route to the main application and imports no unrelated feature routes. It uses the existing design tokens and Tailwind pipeline; no dependencies need to be installed separately.

From `C:\tnenglish\fe-tnenglish`, in Windows cmd.exe:

```bat
cd tools\vocabulary-reading-preview
node ..\..\node_modules\@angular\cli\bin\ng.js serve
```

Open **http://127.0.0.1:4212/preview/vocabulary-reading**. If port 4212 already serves this preview, reuse it instead of launching a duplicate. The live session may currently use the identical host copied into `.pi/vocabulary-reading-preview-server/`.

## Scope

- UI/UX sandbox only: sample word-set backdrop and fixed, newly authored passages; no live AI generation.
- “Bài đọc ngữ cảnh” opens one dialog for settings, generation, practice, feedback and explanations. No page navigation or nested modal.
- Desktop: compact settings dialog expands for practice. Mobile: fullscreen, one scrollable content area and a persistent close control.
- Native modal focus containment/Escape; focus returns to the opener. Closing preserves the current draft in component memory. Closing during generation cancels the simulated job.
- A2/B1 target settings, 4/6 gaps, VI/EN interface, local draft, word bank and meaning hints.
- Check/revise with an immutable first-check score; separate answer reveal and explanations.
- Loading, cancellation, error/retry and new-passage confirmation.
- “Preview review tools” at the bottom enables a simulated error for the next generation.
- No account API, backend writes, SRS changes or persistent exercise storage. Reload resets the exercise.
- Answer keys intentionally exist in frontend sample data here, never a production architecture pattern.
- The backdrop is a static representation of the existing word-set context, not a replacement page. No account navigation controls are simulated. The production word-set entry now uses the separate `ContextReadingDialog`; the old V1 exercise route/API is retained for compatibility.

## Production-component UI review (offline)

`http://127.0.0.1:4212/preview/vocabulary-reading-integration` renders the **actual production modal** with an explicitly offline API adapter and sample identity. It is registered only in this standalone host, never in `app.routes.ts`. The banner discloses that no AI/backend calls occur; samples/keys remain in preview-only source. This allows manual browser review without writing real account data. It does **not** prove backend generation, persistence, authorization, or production navigation.

Manual fault review (offline adapter only): append `?simulate=draft-once` for one autosave failure or `?simulate=conflict-once` for one revision conflict. These do not exercise HTTP, database locking, or real backend idempotency. VI/EN controls are outside the learner modal on this review host. Screenshots: `C:\tnenglish\docs\previews\vocabulary-context-reading\integration\`.

Production integration is now active on the owner's local application, using the existing server-side model configuration. The real flow was separately reviewed at `http://localhost:4210/vocab/senglish-destination-b1/33` (B1, 194 words, first score 2/4 → corrected 4/4, reveal, page reload). That evidence is in `C:\tnenglish\docs\previews\vocabulary-context-reading\live\`; **this standalone host still uses only the offline adapter**.

Production rollout/configuration, the initial rejected AI output, and verification limits: `C:\tnenglish\docs\plans\vocabulary-context-reading-implementation.md`.
Implementation plan and historical preview evidence: `C:\tnenglish\docs\plans\vocabulary-ai-context-cloze-plan.md`.

Workspace policy: do not create/edit/run tests or run lint/production builds for acceptance unless explicitly requested. This host is a dev server for manual browser review, not a test runner.
