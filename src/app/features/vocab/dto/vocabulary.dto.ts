export interface VocabularyResponse {
  id: number;
  word: string;
  meaning: string;
  pronunciation: string | null;
  exampleSentence: string | null;
  audioUrl: string | null;
  imageUrl: string | null;
  partOfSpeech: string | null;
  level: string | null;
  wordSetId: number;
  wordSetName: string;
  vocabularySetId: number;
  vocabularySetName: string;
  createdAt: string;
  updatedAt: string;
}
