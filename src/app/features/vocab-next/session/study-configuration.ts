import { Observable } from 'rxjs';
import { StrokeIconName } from '../../../shared/components/stroke-icon/stroke-icon';
import { CreateSessionBody, SessionAvailabilityDto } from '../api/vocabulary-next.models';

export type StudyMode = CreateSessionBody['mode'];

/** One catalogue for every vocabulary entry point, including personal saved words. */
export const STUDY_MODES: ReadonlyArray<{ value: StudyMode; icon: StrokeIconName }> = [
  { value: 'FLASHCARD', icon: 'layers' },
  { value: 'TYPING', icon: 'keyboard' },
  { value: 'LISTENING', icon: 'headphones' },
  { value: 'REVERSE', icon: 'refresh' },
  { value: 'CLOZE', icon: 'pen' },
  { value: 'MIXED', icon: 'shuffle' },
];

export interface StudyConfiguration {
  mode: StudyMode;
  count: number;
  learningOnly: boolean;
}

/** Adapts another progress domain without pretending its words are catalogue/SRS records. */
export interface StudySessionAdapter {
  preferenceSource: string;
  titleKey: string;
  subtitleKey: string;
  availability(learningOnly: boolean): Observable<SessionAvailabilityDto>;
  start(configuration: StudyConfiguration): Observable<void>;
}

/** Same NFKC/quotes/dashes/whitespace matching contract as SessionEngine.normalizeAnswer. */
export function normalizeStudyAnswer(value: string): string {
  return value
    .normalize('NFKC')
    .replace(/[’‘`]/g, "'")
    .replace(/[—–]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}
