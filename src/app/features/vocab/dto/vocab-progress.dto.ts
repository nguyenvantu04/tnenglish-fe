export type ReviewQuality = 'AGAIN' | 'HARD' | 'GOOD' | 'EASY';
export type VocabularyStatus = 'NEW' | 'LEARNING' | 'REVIEWING' | 'MASTERED';

export interface DueWordResponse {
  progressId: number;
  status: VocabularyStatus;
  nextReviewAt: string;
  vocabularyId: number;
  word: string;
  meaning: string;
  pronunciation: string | null;
  exampleSentence: string | null;
  audioUrl: string | null;
  imageUrl: string | null;
  partOfSpeech: string | null;
  level: string | null;
}

export interface ReviewRequest {
  quality: ReviewQuality;
}

export interface UserVocabularyProgressResponse {
  id: number;
  vocabularyId: number;
  word: string;
  meaning: string;
  status: VocabularyStatus;
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  lastReviewedAt: string | null;
  nextReviewAt: string;
  totalCorrect: number;
  totalIncorrect: number;
  createdAt: string;
  updatedAt: string;
}
