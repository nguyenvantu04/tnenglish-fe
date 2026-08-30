export interface VocabProgressStatsResponse {
  wordsLearned: number;
  dueToday: number;
  mastered: number;
}

export interface WordSetProgressStatsResponse {
  totalWords: number;
  mastered: number;
  learning: number;
  newCount: number;
  dueToday: number;
}
