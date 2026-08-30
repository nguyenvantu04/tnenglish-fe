export type PartOfSpeech =
  | 'NOUN' | 'VERB' | 'ADJECTIVE' | 'ADVERB'
  | 'PREPOSITION' | 'CONJUNCTION' | 'PRONOUN'
  | 'DETERMINER' | 'INTERJECTION' | 'PHRASAL_VERB';

export interface AdminVocabularyResponse {
  id: number;
  word: string;
  meaning: string;
  pronunciation: string | null;
  exampleSentence: string | null;
  audioUrl: string | null;
  imageUrl: string | null;
  partOfSpeech: PartOfSpeech | null;
  level: 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2' | null;
  wordSetId: number;
  wordSetName: string;
  vocabularySetId: number;
  vocabularySetName: string;
  createdAt: string;
  updatedAt: string;
  revokedAt: string | null;
}

export interface VocabularyCreateRequest {
  word: string;
  meaning: string;
  pronunciation?: string;
  exampleSentence?: string;
  audioUrl?: string;
  imageUrl?: string;
  partOfSpeech?: PartOfSpeech;
  level?: 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';
  wordSetId: number;
}

export interface VocabularyUpdateRequest {
  word?: string;
  meaning?: string;
  pronunciation?: string;
  exampleSentence?: string;
  audioUrl?: string;
  imageUrl?: string;
  partOfSpeech?: PartOfSpeech;
  level?: 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';
  wordSetId?: number;
}

export interface ExcelImportWord {
  word: string | null;
  meaning: string | null;
  pronunciation: string | null;
  exampleSentence: string | null;
  audioUrl: string | null;
  imageUrl: string | null;
  level: string | null;
  partOfSpeech: string | null;
}

export interface ExcelImportRowError {
  wordError: ExcelImportWord | null;
  message: string;
  rowError: number;
}

export type VocabularyImportError = string | ExcelImportRowError;

export interface VocabularyImportResponse {
  totalRows: number;
  imported: number;
  skipped: number;
  errors: VocabularyImportError[];
  errorDownLoadUrl?: string | null;
}

export interface CsvImportResponse extends VocabularyImportResponse {
  errors: string[];
}

export interface ExcelImportResponse extends VocabularyImportResponse {
  errors: ExcelImportRowError[];
  errorDownLoadUrl: string | null;
}
