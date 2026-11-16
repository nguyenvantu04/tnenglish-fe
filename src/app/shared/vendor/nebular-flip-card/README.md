# Nebular Flip Card — isolated MIT adaptation

Source pinned to [Nebular v17.0.0](https://github.com/akveo/nebular/tree/v17.0.0/src/framework/theme/components/card/flip-card), copyright Akveo, MIT. See `LICENSE.txt` (also distributed at `/licenses/nebular-flip-card.txt`).

This is an adapted copy, not the installed `@nebular/theme` component. The package was removed because its bundled table imports CDK's removed private `_VIEW_REPEATER_STRATEGY` with CDK 21.2.14. We do not downgrade CDK, patch node_modules or claim upstream support for this fork.

Changes: standalone Angular OnPush wrapper, attribute-based front/back content projection instead of NbCardModule; no default toggle/icon or Nebular services/theme. Original perspective/rotation/backface/opacity timing preserved. Overlapping-face margin and TN English surface/focus/reduced-motion adapter are scoped in `src/styles.css`. The learning component owns server-confirmed reveal, disabled state, hidden-face inert/aria-hidden, and content rendering.

Maintenance: compare the pinned component/template/SCSS before updating. Keep the MIT notice in source and distributed assets. Visual inspiration is Quizlet's public flashcards product page; no Quizlet code, images, logos or branding are included. The wrapper does not implement scheduling, grading or persistence.
