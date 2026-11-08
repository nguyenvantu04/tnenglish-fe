import { StrokeIconName } from '../../../shared/components/stroke-icon/stroke-icon';

export type ActiveGameKind = 'QUIZ' | 'MATCHING' | 'DRAG_DROP' | 'SHOOTER' | 'TYPING';
export type BestScoreKey = 'SHOOTER_MEANING_BLAST' | 'SHOOTER_TYPING_DEFENSE' | ActiveGameKind;

export interface GameCatalogEntry {
  kind: ActiveGameKind;
  icon: StrokeIconName;
  titleKey: string;
  blurbKey: string;
  metaKey: string;
  stepKeys: readonly [string, string, string];
  badge: 'featured' | 'new' | null;
}

/** Public vocabulary games. */
export const GAME_CATALOG: readonly GameCatalogEntry[] = [
  {
    kind: 'SHOOTER',
    icon: 'target',
    titleKey: 'vocabNext.games.shooter.title',
    blurbKey: 'vocabNext.games.shooter.blurb',
    metaKey: 'vocabNext.games.shooter.meta',
    stepKeys: [
      'vocabNext.games.shooter.steps.1',
      'vocabNext.games.shooter.steps.2',
      'vocabNext.games.shooter.steps.3',
    ],
    badge: 'featured',
  },
  {
    kind: 'TYPING',
    icon: 'pen',
    titleKey: 'vocabNext.games.typingDefense.title',
    blurbKey: 'vocabNext.games.typingDefense.blurb',
    metaKey: 'vocabNext.games.typingDefense.meta',
    stepKeys: [
      'vocabNext.games.typingDefense.recallSteps.1',
      'vocabNext.games.typingDefense.recallSteps.2',
      'vocabNext.games.typingDefense.recallSteps.3',
    ],
    badge: 'new',
  },
  {
    kind: 'QUIZ',
    icon: 'pen',
    titleKey: 'vocabNext.games.quiz.title',
    blurbKey: 'vocabNext.games.quiz.blurb',
    metaKey: 'vocabNext.games.quiz.meta',
    stepKeys: [
      'vocabNext.games.quiz.steps.1',
      'vocabNext.games.quiz.steps.2',
      'vocabNext.games.quiz.steps.3',
    ],
    badge: null,
  },
  {
    kind: 'MATCHING',
    icon: 'layers',
    titleKey: 'vocabNext.games.matching.title',
    blurbKey: 'vocabNext.games.matching.blurb',
    metaKey: 'vocabNext.games.matching.meta',
    stepKeys: [
      'vocabNext.games.matching.steps.1',
      'vocabNext.games.matching.steps.2',
      'vocabNext.games.matching.steps.3',
    ],
    badge: null,
  },
  {
    kind: 'DRAG_DROP',
    icon: 'refresh',
    titleKey: 'vocabNext.games.dragDrop.title',
    blurbKey: 'vocabNext.games.dragDrop.blurb',
    metaKey: 'vocabNext.games.dragDrop.meta',
    stepKeys: [
      'vocabNext.games.dragDrop.steps.1',
      'vocabNext.games.dragDrop.steps.2',
      'vocabNext.games.dragDrop.steps.3',
    ],
    badge: 'new',
  },
];
