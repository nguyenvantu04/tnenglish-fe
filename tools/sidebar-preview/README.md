# TN English sidebar proposal — preview only

Interactive preview: **http://127.0.0.1:4214/**

This isolated Angular host is for reviewing a proposed learner sidebar. It does **not** replace `HomeSidebarComponent`, change application routes/translations, or call application APIs. The main area is illustrative context, not a proposed replacement for the real learning dashboard. Account data and account actions are simulated; sign-out does not affect the real session. Role-specific admin links and real word-count badges are not represented by this sample.

## Proposal

- Keep all eight destinations, including **Trò chơi từ vựng / Vocabulary games**.
- Place Home on its own, followed by Practice and My library.
- Clarify Listen and write, AI speaking, Vocabulary, and My wordbook labels.
- Expanded sidebar 256px; compact rail 80px retains the TN mark and exposes labels on hover/keyboard focus.
- Put the collapse/expand control above the account area.
- Account display has separate ready/loading/error states, with neutral copy rather than claiming a free subscription when information is unavailable.
- Account menu: focus on open, Arrow Up/Down, Home/End, Escape; Tab closes and restores the trigger, then ordinary navigation can continue.
- Mobile drawer: full labels, scrim, close action, Escape/opener restoration, CDK focus containment and inert background. Navigation remains internally scrollable in short viewports.
- VI/EN via scoped Transloco strings; shared project tokens, fonts and `StrokeIcon`.
- No new animations/transitions; no extra global stylesheet overrides.

## Try it

- Click sidebar destinations to inspect the selected state and sample heading. These do not navigate to the real application.
- Click **Thu gọn thanh bên** to view the compact rail. Hover or focus an icon to reveal its label.
- Open the account menu with Enter or Arrow Down and use the arrow keys.
- Use **Tùy chọn xem** to switch the sample account between loaded/loading/unavailable. Retry only resets the sample state.
- Resize below 1024px and open navigation with the menu button.
- Use the language control to switch VI/EN without changing the main application's saved preferences.

## Start locally

From this folder:

```bat
node ..\..\node_modules\@angular\cli\bin\ng.js serve
```

Do not run this when port 4214 is already in use. It is a development server for viewing UI, not a production build or deployment.

## Browser observations — 2026-11-28

- Actual CSS 1366×900: expanded 256px and compact 80px; no measured page horizontal overflow. Logo remains visible; Vocabulary games label appears on focus. Selecting games marks only games active and shows the corresponding heading.
- Actual CSS 375×812: 280px drawer; main and review bar inert while open; menu roles exposed, account menu fits; Escape returns to the opener. Selecting games closes the drawer and restores opener focus. Focus stays in the drawer under Tab wrapping.
- Actual CSS 812×375: nav client/scroll height 213/456px; account menu y99–286, within the viewport; no measured horizontal overflow.
- VI/EN labels observed. Loading/error/ready sample states and retry observed. Account menu Enter → first item, Arrow Down → next item, End → sign-out, Escape → trigger observed.
- During inspection, a compact review control's pseudo hit-area overlapped neighboring controls. Fixed locally with a positioned button, then successfully exercised all three account states. Fixed sample-card arrow positioning as well.

Screenshots are in `C:/tnenglish/docs/previews/sidebar-refresh/`:

- `desktop-expanded-vi.png`
- `desktop-compact-tooltip-vi.png`
- `mobile-drawer-vi.png`
- `mobile-account-error-vi.png`
- `landscape-account-menu-vi.png`

No tests created/modified/run, no lint or production build, no backend/DB/account changes, and no production sidebar edits. Dev-server rendering and UI interactions do not establish production readiness. Physical devices, soft keyboard, screen readers, role/permissions, real account loading and router integration are not verified. Scoped LSP checks completed for five source files: no primary type diagnostics, eight auxiliary findings (four advisory AST warnings, three hints and one Vietnamese spelling information). Do not interpret that as a whole-application clean result.
