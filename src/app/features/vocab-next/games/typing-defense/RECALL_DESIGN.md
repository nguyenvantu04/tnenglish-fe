# Vocabulary Frontline — Recall-first design contract

## Learning goal

Vietnamese meaning → retrieve the English word → produce its spelling → hear the answer → review misses.

Typing speed is a secondary diagnostic, never the primary learning outcome.

## Modes

### Practice

- No lives and no failure state.
- One meteor for the tutorial word, then at most two concurrent meteors.
- Impact reveals the answer, marks it for review, pauses the field briefly, then continues.
- Hints are available with a score cost.

### Survival

- Three lives.
- Tutorial word is protected: stationary until the learner locks it; first completion is required before normal pacing.
- Concurrent meteors ramp 1 → 2 → 3 rather than starting at maximum pressure.
- An impact costs one life, reveals the answer, pauses the field briefly, then continues.

## Pacing

Approximate top-to-bottom travel times:

- Slow: 18 seconds.
- Medium: 12 seconds.
- Fast: 8 seconds.

A locked target receives a short focus assist (slower movement for 700 ms).

## Input contract

- A–Z: first letter locks the lowest compatible meteor; later letters advance that word.
- Wrong key: soft miss; lock and progress remain.
- Click: lock only.
- Backspace: remove one accepted character.
- Escape: cancel lock; Escape with no lock pauses.
- Enter: start/replay where applicable.

## Hints

1. Reveal first unrevealed character: −15 potential points.
2. Play pronunciation and reveal another character: −20 potential points.
3. Reveal the complete word: no score, word remains in review.

## Feedback

- Correct character: bolt + progress highlight.
- Wrong character: visible red flash/shake + textual status, no life loss.
- Completed word: pronunciation, points, explosion, short celebration.
- Impact: freeze field, show English + IPA + meaning for ~1.2 s, pronounce, add to review.

## Results

Primary:

- Recall accuracy (completed / attempted words).
- Words recalled independently.
- Words needing review.
- Hint usage.

Secondary:

- Character accuracy only when at least one character was entered; otherwise “Not enough data”.
- WPM only when enough active typing time and characters exist; otherwise hidden/not enough data.
- Perfect words.
