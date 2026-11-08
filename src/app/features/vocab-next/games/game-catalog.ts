import { StrokeIconName } from '../../../shared/components/stroke-icon/stroke-icon';

export type ActiveGameKind = 'QUIZ' | 'MATCHING' | 'DRAG_DROP' | 'SHOOTER' | 'TYPING';
export type BestScoreKey = 'SHOOTER_MEANING_BLAST' | 'SHOOTER_TYPING_DEFENSE' | ActiveGameKind;

export interface GameCatalogEntry {
  kind: ActiveGameKind;
  tier: 'space' | 'drill';
  icon: StrokeIconName;
  titleKey: string;
  blurbKey: string;
  metaKey: string;
  skillKey: string;
  stepKeys: readonly [string, string, string];
  badge: 'featured' | 'new' | null;
}

/** Public vocabulary games. */
export const GAME_CATALOG: readonly GameCatalogEntry[] = [
  {
    kind: 'SHOOTER',
    tier: 'space',
    icon: 'target',
    titleKey: 'vocabNext.games.shooter.title',
    blurbKey: 'vocabNext.games.shooter.blurb',
    metaKey: 'vocabNext.games.shooter.meta',
    skillKey: 'vocabNext.games.skills.recognition',
    stepKeys: [
      'vocabNext.games.shooter.steps.1',
      'vocabNext.games.shooter.steps.2',
      'vocabNext.games.shooter.steps.3',
    ],
    badge: 'featured',
  },
  {
    kind: 'TYPING',
    tier: 'space',
    icon: 'keyboard',
    titleKey: 'vocabNext.games.typingDefense.title',
    blurbKey: 'vocabNext.games.typingDefense.blurb',
    metaKey: 'vocabNext.games.typingDefense.meta',
    skillKey: 'vocabNext.games.skills.recall',
    stepKeys: [
      'vocabNext.games.typingDefense.recallSteps.1',
      'vocabNext.games.typingDefense.recallSteps.2',
      'vocabNext.games.typingDefense.recallSteps.3',
    ],
    badge: 'new',
  },
  {
    kind: 'QUIZ',
    tier: 'drill',
    icon: 'search',
    titleKey: 'vocabNext.games.quiz.title',
    blurbKey: 'vocabNext.games.quiz.blurb',
    metaKey: 'vocabNext.games.quiz.meta',
    skillKey: 'vocabNext.games.skills.context',
    stepKeys: [
      'vocabNext.games.quiz.steps.1',
      'vocabNext.games.quiz.steps.2',
      'vocabNext.games.quiz.steps.3',
    ],
    badge: null,
  },
  {
    kind: 'MATCHING',
    tier: 'drill',
    icon: 'layers',
    titleKey: 'vocabNext.games.matching.title',
    blurbKey: 'vocabNext.games.matching.blurb',
    metaKey: 'vocabNext.games.matching.meta',
    skillKey: 'vocabNext.games.skills.pairing',
    stepKeys: [
      'vocabNext.games.matching.steps.1',
      'vocabNext.games.matching.steps.2',
      'vocabNext.games.matching.steps.3',
    ],
    badge: null,
  },
  {
    kind: 'DRAG_DROP',
    tier: 'drill',
    icon: 'shuffle',
    titleKey: 'vocabNext.games.dragDrop.title',
    blurbKey: 'vocabNext.games.dragDrop.blurb',
    metaKey: 'vocabNext.games.dragDrop.meta',
    skillKey: 'vocabNext.games.skills.spelling',
    stepKeys: [
      'vocabNext.games.dragDrop.steps.1',
      'vocabNext.games.dragDrop.steps.2',
      'vocabNext.games.dragDrop.steps.3',
    ],
    badge: 'new',
  },
];
