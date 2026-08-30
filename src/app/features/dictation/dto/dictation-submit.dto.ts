export interface DictationSubmitRequest {
  userAnswer: string;
}

export interface WordDifference {
  type: 'CORRECT' | 'MISSING' | 'EXTRA' | 'SUBSTITUTED';
  word: string;
  position: number;
}

export interface DictationSubmitResponse {
  accuracy: number; // 0-100, 1 decimal
  correctTranscript: string;
  differences: WordDifference[];
}
