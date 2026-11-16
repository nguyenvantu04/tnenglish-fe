import { describe, expect, it } from 'vitest';
import { WordDto } from '../api/vocabulary-next.models';
import {
  advanceMeaningClock,
  advancePhysics,
  applyTypingChar,
  beginNextMeaningLevel,
  beginPlaying,
  cancelExit,
  createMeaningBlastRun,
  createShooterRun,
  defaultMeaningBlastConfig,
  defaultShooterConfig,
  levelTargetFor,
  meaningPoolReady,
  pauseRun,
  quickFire,
  requestExit,
  resolveAsteroid,
  resolveImpacts,
  releaseMeaningFeedback,
  resumeRun,
  reviewWords,
  selectMeaningChoice,
  submitTypedWord,
  targetLifetimeMs,
  TypingDefenseRun,
} from './shooter-state';

function word(id: number, text: string, meaning: string): WordDto {
  return {
    id,
    word: text,
    meaning,
    pronunciation: null,
    exampleSentence: null,
    audioUrl: null,
    imageUrl: null,
    partOfSpeech: 'noun',
    level: 'A1',
    wordSetId: 1,
    pronunciationUs: null,
    pronunciationUk: null,
    audioUsUrl: null,
    audioUkUrl: null,
    definitionEn: null,
  };
}

function runWith(words: WordDto[]): TypingDefenseRun {
  const questions = words.map((item) => ({
    prompt: item.meaning,
    correctAnswer: item.meaning,
    choices: [item.meaning, 'other'],
    word: item,
  }));
  const created = createShooterRun(questions, defaultShooterConfig({ wordCount: words.length }), 7);
  return beginPlaying(created) as TypingDefenseRun;
}

describe('shooter state', () => {
  const apple = word(1, 'apple', 'qua tao');
  const banana = word(2, 'banana', 'qua chuoi');
  const cat = word(3, 'cat', 'con meo');

  it('maps each asteroid to its own question and scores only that question', () => {
    const initial = runWith([apple, banana, cat]);
    const run = { ...initial, asteroids: initial.asteroids.map((item) => ({ ...item, y: 32 })) };
    expect(run.asteroids.map((item) => item.wordId)).toEqual([1, 2]);
    const second = run.asteroids[1];
    const hit = resolveAsteroid(run, second.id, 'HIT');
    expect(hit.applied).toBe(true);
    expect(hit.question?.question.word.id).toBe(2);
    // banana: base 20 + six letters * 5 + urgency (82 - 32) * 0.4 + perfect 25.
    expect(hit.points).toBe(95);
    expect(hit.run.score).toBe(95);
    expect(hit.run.asteroids.some((item) => item.id === second.id)).toBe(false);
    expect(hit.run.asteroids.some((item) => item.wordId === 1)).toBe(true);
    const again = resolveAsteroid(hit.run, second.id, 'HIT');
    expect(again.applied).toBe(false);
    expect(again.run.score).toBe(95);
  });

  it('records every impact in one physics step without dropping a life silently', () => {
    let run = runWith([apple, banana]);
    run = {
      ...run,
      asteroids: run.asteroids.map((item) => ({ ...item, y: 81.8, speed: 0.4 })),
    };
    const stepped = advancePhysics(run, 1, { spawnEvery: 999 });
    expect(stepped.impacted).toHaveLength(2);
    expect(stepped.run.lives).toBe(1);
    expect(stepped.run.questions.filter((item) => item.needsReview)).toHaveLength(2);
  });

  it('pauses and resumes without changing lives, and exit cancel returns to the prior phase', () => {
    const run = runWith([apple, banana]);
    const paused = pauseRun(run, 'USER');
    expect(paused.phase).toBe('PAUSED');
    const ignored = resolveAsteroid(paused, paused.asteroids[0].id, 'HIT');
    expect(ignored.applied).toBe(false);
    const resumed = resumeRun(paused);
    expect(resumed.phase).toBe('PLAYING');
    const exiting = requestExit(resumed);
    expect(exiting.phase).toBe('EXIT_CONFIRM');
    expect(cancelExit(exiting).phase).toBe('PLAYING');
  });

  it('completes a typed word once and ignores a second submit of the same asteroid', () => {
    const run = runWith([apple, banana]);
    let active: string | null = null;
    let current: TypingDefenseRun = run;
    for (const char of 'apple') {
      const typed = applyTypingChar(current, char, active);
      if (typed.run.mode !== 'TYPING_DEFENSE') throw new Error('mode');
      current = typed.run;
      active = typed.activeId;
    }
    expect(current.score).toBe(100);
    expect(current.questions.find((item) => item.question.word.id === 1)?.resolved).toBe(true);
    const typedAgain = submitTypedWord(current, 'apple', null);
    expect(typedAgain.result.applied).toBe(false);
    expect(typedAgain.run.score).toBe(100);
  });

  it('records every simultaneous impact even when the first one ends the round', () => {
    let run = runWith([apple, banana]);
    run = {
      ...run,
      lives: 1,
      asteroids: run.asteroids.map((item) => ({ ...item, y: 81.8, speed: 0.4 })),
    };
    const stepped = advancePhysics(run, 1, { spawnEvery: 999 });
    expect(stepped.impacted).toHaveLength(2);
    expect(stepped.run.lives).toBe(0);
    expect(stepped.run.finished).toBe(true);
    expect(
      stepped.run.questions.filter((item) => item.needsReview).map((item) => item.question.word.id),
    ).toEqual([1, 2]);
  });

  it('does not quick-fire an asteroid that was not targeted', () => {
    const run = runWith([apple, banana]);
    const ignored = quickFire(run, null, banana.meaning);
    expect(ignored.result.applied).toBe(false);
    const second = run.asteroids[1];
    const fired = quickFire(run, second.id, banana.meaning);
    expect(fired.result.question?.question.word.id).toBe(2);
    expect(fired.run.questions.find((item) => item.question.word.id === 1)?.resolved).toBe(false);
  });

  it('resumes a paused countdown instead of jumping into play', () => {
    const created = createShooterRun(
      [apple].map((item) => ({
        prompt: item.meaning,
        correctAnswer: item.meaning,
        choices: [item.meaning],
        word: item,
      })),
      defaultShooterConfig(),
      3,
    );
    const paused = pauseRun(created, 'USER');
    expect(resumeRun(paused).phase).toBe('COUNTDOWN');
    expect(resumeRun(paused).asteroids).toHaveLength(0);
  });

  it('quick-fire resolves the locked asteroid rather than the first list entry', () => {
    const run = runWith([apple, banana]);
    const second = run.asteroids[1];
    const fired = quickFire(run, second.id, banana.meaning);
    expect(fired.result.applied).toBe(true);
    expect(fired.result.question?.question.word.id).toBe(2);
    expect(fired.run.asteroids.some((item) => item.wordId === 1)).toBe(true);
  });

  it('records every simultaneous impact and finishes only after the whole transaction', () => {
    let run = runWith([apple, banana]);
    expect(run.asteroids.length).toBeGreaterThanOrEqual(2);
    run = {
      ...run,
      lives: 1,
      score: 40,
      attemptCount: 0,
      resolvedCount: 0,
      asteroids: run.asteroids.map((item) => ({ ...item, y: 90, speed: 0 })),
    };
    const before = run.asteroids.map((item) => item.id);
    const impactedIds = new Set(before);
    const stepped = advancePhysics(run, 1, { spawnEvery: 999 });
    expect(stepped.impacted.map((item) => item.id)).toEqual(before);
    expect(stepped.run.phase).toBe('FINISHED');
    expect(stepped.run.finished).toBe(true);
    expect(stepped.run.lives).toBe(0);
    expect(stepped.run.score).toBe(40);
    expect(stepped.run.attemptCount).toBe(before.length);
    expect(stepped.run.resolvedCount).toBe(before.length);
    expect(stepped.run.correctCount).toBe(0);
    expect(
      stepped.run.questions
        .filter((item) => impactedIds.has(`ast-${run.runId}-${item.index}`))
        .every((item) => item.resolved && item.needsReview),
    ).toBe(true);
    expect(stepped.run.asteroids).toHaveLength(0);

    const direct = resolveImpacts(run, before);
    expect(direct.results).toHaveLength(before.length);
    expect(direct.results.every((item) => item.applied && item.outcome === 'IMPACT')).toBe(true);
    expect(direct.run.finished).toBe(true);
    expect(direct.run.phase).toBe('FINISHED');
  });

  it('does not fall back when a captured asteroid id is already gone', () => {
    const run = runWith([apple, banana]);
    const [first, second] = run.asteroids;
    const removed = resolveAsteroid(run, first.id, 'HIT');
    const stale = quickFire(removed.run, first.id, banana.meaning);
    expect(stale.result.applied).toBe(false);
    expect(stale.run).toBe(removed.run);
    expect(stale.run.asteroids.map((item) => item.id)).toEqual([second.id]);
    expect(stale.run.lives).toBe(removed.run.lives);
    expect(stale.run.score).toBe(removed.run.score);
    expect(stale.run.attemptCount).toBe(removed.run.attemptCount);
    expect(stale.run.questions.find((item) => item.question.word.id === 2)?.resolved).toBe(false);
    expect(stale.run.questions.find((item) => item.question.word.id === 2)?.needsReview).toBe(
      false,
    );
  });
});

function sequenceRng(values: number[]): () => number {
  let index = 0;
  return () => {
    const value = values[index] ?? values[values.length - 1] ?? 0;
    index += 1;
    return value;
  };
}

describe('meaning blast state', () => {
  const apple = word(1, 'apple', 'qua tao');
  const banana = word(2, 'banana', 'qua chuoi');
  const cat = word(3, 'cat', 'con meo');
  const dog = word(4, 'dog', 'con cho');
  const pool = [apple, banana, cat, dog];

  function playing(
    now = 1_000,
    config = defaultMeaningBlastConfig({ answerCount: 3, levelDurationSeconds: 30 }),
  ) {
    const created = createMeaningBlastRun(pool, config, 9, () => 0);
    return beginPlaying(created, now, () => 0) as ReturnType<typeof createMeaningBlastRun>;
  }

  it('uses separate defaults and rejects an undersized distinct pool', () => {
    expect(defaultMeaningBlastConfig()).toMatchObject({
      mode: 'MEANING_BLAST',
      answerCount: 4,
      initialSpeed: 'MEDIUM',
      levelDurationSeconds: 60,
    });
    expect(defaultShooterConfig().mode).toBe('TYPING_DEFENSE');
    expect(meaningPoolReady([apple, { ...banana, meaning: '  Qua Tao ' }], 3)).toBe(false);
    expect(meaningPoolReady(pool, 4)).toBe(true);
  });

  it('builds unique choices with exactly one correct meaning', () => {
    const run = playing();
    const choices = run.target!.choices;
    expect(choices).toHaveLength(3);
    expect(new Set(choices.map((choice) => choice.id)).size).toBe(3);
    expect(choices.filter((choice) => choice.correct)).toHaveLength(1);
    expect(new Set(choices.map((choice) => choice.text.toLocaleLowerCase())).size).toBe(3);
  });

  it('scores the first correct answer as 5 and caps streak bonus at 10', () => {
    let run = playing();
    const deltas: number[] = [];
    for (let i = 0; i < 7; i += 1) {
      const choice = run.target!.choices.find((item) => item.correct)!;
      const result = selectMeaningChoice(run, choice.id, 1_000 + i * 100, () => 0);
      expect(result.applied).toBe(true);
      deltas.push(result.pointsDelta ?? 0);
      run = result.run;
    }
    expect(deltas).toEqual([5, 6, 7, 8, 9, 10, 10]);
    expect(run.streak).toBe(7);
    expect(run.score).toBe(55);
  });

  it('penalizes a wrong choice and a timeout without going below zero', () => {
    let run = playing();
    const correct = run.target!.choices.find((item) => item.correct)!;
    run = selectMeaningChoice(run, correct.id, 1_100, () => 0).run;
    run = selectMeaningChoice(
      run,
      run.target!.choices.find((item) => item.correct)!.id,
      1_200,
      () => 0,
    ).run;
    expect(run.score).toBe(11);
    const wrongTarget = run.target!.prompt;
    const wrong = run.target!.choices.find((item) => !item.correct)!;
    const missed = selectMeaningChoice(run, wrong.id, 1_300, () => 0);
    expect(missed.outcome).toBe('WRONG_CHOICE');
    expect(missed.run.score).toBe(9);
    expect(missed.run.streak).toBe(0);
    expect(reviewWords(missed.run).map((item) => item.word)).toEqual([wrongTarget]);

    const again = selectMeaningChoice(missed.run, wrong.id, 1_400, () => 0);
    expect(again.applied).toBe(false);
    expect(again.run.score).toBe(9);

    let low = {
      ...playing(),
      score: 1,
      levelScore: 1,
    };
    const timed = advanceMeaningClock(low, low.targetEndsAtMs!, () => 0);
    expect(timed.outcome).toBe('TIMEOUT');
    expect(timed.run.score).toBe(0);
    expect(timed.run.levelScore).toBe(0);
    expect(timed.run.streak).toBe(0);
  });

  it('lets the level deadline win over a click and the target deadline win over a late click', () => {
    const run = playing();
    const choice = run.target!.choices.find((item) => item.correct)!;
    const atLevelEnd = selectMeaningChoice(run, choice.id, run.levelEndsAtMs!, () => 0);
    expect(atLevelEnd.levelResult).toBe('FAILED');
    expect(atLevelEnd.run.attemptCount).toBe(0);
    expect(atLevelEnd.run.score).toBe(0);

    const atTargetEnd = selectMeaningChoice(run, choice.id, run.targetEndsAtMs!, () => 0);
    expect(atTargetEnd.outcome).toBe('TIMEOUT');
    expect(atTargetEnd.run.score).toBe(0);
    expect(atTargetEnd.run.correctCount).toBe(0);
  });

  it('passes a level, speeds up the next one, and fails when the target is missed', () => {
    expect(levelTargetFor(30, 1)).toBe(30);
    expect(levelTargetFor(60, 2)).toBe(70);
    expect(levelTargetFor(90, 3)).toBe(120);
    expect(targetLifetimeMs('SLOW', 1)).toBe(7000);
    expect(targetLifetimeMs('MEDIUM', 1)).toBe(5000);
    expect(targetLifetimeMs('FAST', 1)).toBe(3500);
    expect(targetLifetimeMs('FAST', 8)).toBeGreaterThanOrEqual(1800);
    expect(targetLifetimeMs('MEDIUM', 2)).toBe(Math.max(1800, Math.round(5000 / 1.12)));

    let run = playing(0, defaultMeaningBlastConfig({ answerCount: 3, levelDurationSeconds: 30 }));
    run = { ...run, levelScore: 30, score: 30 };
    const passed = advanceMeaningClock(run, run.levelEndsAtMs!, () => 0);
    expect(passed.levelResult).toBe('PASSED');
    expect(passed.run.phase).toBe('LEVEL_TRANSITION');
    expect(passed.run.attemptCount).toBe(0);
    const next = beginNextMeaningLevel(passed.run, 40_000, () => 0);
    expect(next.level).toBe(2);
    expect(next.levelScore).toBe(0);
    expect(next.score).toBe(30);
    expect(next.targetEndsAtMs! - 40_000).toBe(targetLifetimeMs('MEDIUM', 2));
    const duplicate = beginNextMeaningLevel(next, 41_000, () => 0);
    expect(duplicate.level).toBe(2);

    const failed = advanceMeaningClock(playing(), playing().levelEndsAtMs!, () => 0);
    expect(failed.levelResult).toBe('FAILED');
    expect(failed.run.finished).toBe(true);
  });

  it('keeps remaining level and target time across pause', () => {
    const run = playing(10_000);
    const paused = pauseRun(run, 'USER', 12_000);
    expect(paused.phase).toBe('PAUSED');
    if (paused.mode !== 'MEANING_BLAST') throw new Error('mode');
    expect(paused.levelRemainingMs).toBe(28_000);
    expect(paused.targetRemainingMs).toBe(3_000);
    const resumed = resumeRun(paused, 32_000);
    if (resumed.mode !== 'MEANING_BLAST') throw new Error('mode');
    expect(resumed.levelEndsAtMs! - 32_000).toBe(28_000);
    expect(resumed.targetEndsAtMs! - 32_000).toBe(3_000);
    expect(resumed.activeElapsedMs).toBe(2_000);
  });

  it('keeps answer feedback locked across pause until its stored deadline', () => {
    const run = playing(10_000);
    const choice = run.target!.choices.find((item) => item.correct)!;
    const answered = selectMeaningChoice(run, choice.id, 11_000, () => 0);
    expect(answered.run.feedbackUntilMs).toBe(11_700);
    const paused = pauseRun(answered.run, 'USER', 11_200);
    if (paused.mode !== 'MEANING_BLAST') throw new Error('mode');
    expect(paused.feedbackUntilMs).toBe(500);
    const resumed = resumeRun(paused, 20_000);
    if (resumed.mode !== 'MEANING_BLAST') throw new Error('mode');
    expect(resumed.feedbackUntilMs).toBe(20_500);
    expect(releaseMeaningFeedback(resumed, 20_499)).toBe(resumed);
    expect(releaseMeaningFeedback(resumed, 20_500).feedbackUntilMs).toBeNull();
  });

  it('does not collide when the same word appears in another level', () => {
    const created = createMeaningBlastRun(
      [apple, banana, cat],
      defaultMeaningBlastConfig({ answerCount: 3, levelDurationSeconds: 30 }),
      4,
      sequenceRng([0]),
    );
    const first = beginPlaying(created, 0, () => 0) as ReturnType<typeof createMeaningBlastRun>;
    const firstId = first.target!.occurrenceId;
    const correct = first.target!.choices.find((item) => item.correct)!;
    let run = selectMeaningChoice(first, correct.id, 100, () => 0).run;
    run = { ...run, levelScore: 30 };
    const passed = advanceMeaningClock(run, run.levelEndsAtMs!, () => 0).run;
    const second = beginNextMeaningLevel(passed, 30_000, () => 0);
    expect(second.target!.occurrenceId).not.toBe(firstId);
    const stale = selectMeaningChoice(second, correct.id, 30_100, () => 0);
    expect(stale.applied).toBe(false);
    expect(second.questions.find((item) => item.id === firstId)?.resolved).toBe(true);
    expect(second.questions.find((item) => item.id === second.target!.occurrenceId)?.resolved).toBe(
      false,
    );
  });

  it('filters duplicate normalized meanings out of one target', () => {
    const noisy = [
      apple,
      { ...banana, meaning: '  QUA TAO ' },
      cat,
      dog,
      word(5, 'egg', 'qua trung'),
    ];
    const created = createMeaningBlastRun(
      noisy,
      defaultMeaningBlastConfig({ answerCount: 4, levelDurationSeconds: 30 }),
      2,
      () => 0,
    );
    const run = beginPlaying(created, 0, () => 0) as ReturnType<typeof createMeaningBlastRun>;
    const normalized = run.target!.choices.map((choice) =>
      choice.text.trim().toLocaleLowerCase().replace(/\s+/g, ' '),
    );
    expect(new Set(normalized).size).toBe(normalized.length);
    expect(normalized.filter((item) => item === 'qua tao')).toHaveLength(1);
  });
});
