import { DictationLessonResponse } from '../../dictation/dto/dictation-lesson.dto';

/** Trạng thái một từ trong kết quả chấm — map từ backend word_details. */
export type ShadowingWordStatus = 'correct' | 'partial' | 'substituted' | 'missing' | 'extra';

export interface ShadowingWordPhoneme {
  phoneme: string;
  accuracyScore: number | null;
  heardAs?: string | null;
}

export interface ShadowingWordDetail {
  word: string;
  status: ShadowingWordStatus;
  accuracyScore?: number | null;
  phonemes?: ShadowingWordPhoneme[] | null;
}

export type ShadowingScorer = 'azure' | 'whisper';

export interface ShadowingScoringOptions {
  premium: boolean;
  whisperAvailable: boolean;
  azureAvailable: boolean;
}

export interface ShadowingWordDetails {
  scorer: 'azure' | 'whisper';
  words: ShadowingWordDetail[];
  requestedScorer?: ShadowingScorer | null;
  fallbackReason?: 'ENGINE_ERROR' | 'ENGINE_UNAVAILABLE' | null;
  pronScore?: number | null;
  phonemeAlphabet?: string | null;
}

export interface ShadowingAttempt {
  id: number;
  lessonId: number;
  sentenceId: number;
  audioUrl: string;
  mimeType: string | null;
  durationMs: number | null;
  status: 'PENDING' | 'COMPLETED' | 'FAILED' | string;
  scorer: 'azure' | 'whisper' | null;
  accuracyScore: number | null;
  fluencyScore: number | null;
  completenessScore: number | null;
  prosodyScore: number | null;
  transcribedText: string | null;
  wordDetails: ShadowingWordDetails | null;
  errorMessage: string | null;
  createdAt: string;
  scoredAt: string | null;
}

/** Payload STOMP /user/queue/shadowing. */
export interface ShadowingNotification {
  attemptId: number;
  sentenceId: number;
  status: 'COMPLETED' | 'FAILED' | string;
  message?: string | null;
}

/** Response của GET /dictation-lessons/{id}/shadowing-content (api). */
export type ShadowingLessonContent = DictationLessonResponse;
