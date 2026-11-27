export type SavedWordSource =
  | 'MANUAL'
  | 'DICTATION'
  | 'SHADOWING'
  | 'READING'
  | 'VOCABULARY'
  | 'SPEAKING'
  | 'OTHER';
export type WordlistStatusFilter = 'ALL' | 'LEARNING' | 'MASTERED';
export type WordlistSort = 'RECENT' | 'ALPHABETICAL';

export interface SavedWordDto {
  id: number;
  word: string;
  meaning: string | null;
  pronunciation: string | null;
  partOfSpeech: string | null;
  audioUrl: string | null;
  imageUrl?: string | null;
  note: string | null;
  contextSentence: string | null;
  source: SavedWordSource;
  sourceRef: string | null;
  vocabularyId: number | null;
  mastered: boolean;
  reviewCount: number;
  correctStreak: number;
  lastReviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SaveWordRequest {
  word: string;
  meaning?: string | null;
  pronunciation?: string | null;
  partOfSpeech?: string | null;
  note?: string | null;
  contextSentence?: string | null;
  source?: SavedWordSource;
  sourceRef?: string | null;
  imageUrl?: string | null;
}

export interface UpdateWordRequest {
  meaning?: string | null;
  pronunciation?: string | null;
  partOfSpeech?: string | null;
  note?: string | null;
  mastered?: boolean;
  contextSentence?: string | null;
  imageUrl?: string | null;
  replaceImage?: boolean;
}

export interface SaveWordResult {
  word: SavedWordDto;
  created: boolean;
}

export interface WordlistCounts {
  total: number;
  learning: number;
  mastered: number;
}

export interface CatalogHintDto {
  vocabularyId: number;
  meaning: string | null;
  pronunciation: string | null;
  partOfSpeech: string | null;
  audioUrl: string | null;
  imageUrl?: string | null;
  contextSentence?: string | null;
}

export interface WordLookupDto {
  word: string;
  saved: boolean;
  savedId: number | null;
  catalog: CatalogHintDto | null;
}

export interface BatchImportItemDto {
  word: string;
  meaning?: string | null;
  pronunciation?: string | null;
  partOfSpeech?: string | null;
  note?: string | null;
  contextSentence?: string | null;
  imageUrl?: string | null;
}

export interface BatchImportBody {
  items: BatchImportItemDto[];
}

export interface BatchImportResponse {
  totalProcessed: number;
  createdCount: number;
  updatedCount: number;
  skippedCount: number;
  savedWords: SavedWordDto[];
}

export interface WordlistQuery {
  keyword?: string;
  status?: WordlistStatusFilter;
  source?: SavedWordSource | 'ALL';
  sort?: WordlistSort;
  page?: number;
  size?: number;
  setId?: number | null;
}

export interface PersonalWordSet {
  id: number;
  name: string;
  description: string | null;
  wordCount: number;
  shareToken: string | null;
}
export interface SharedWord {
  word: string;
  meaning: string | null;
  pronunciation: string | null;
  partOfSpeech: string | null;
  contextSentence: string | null;
  imageUrl: string | null;
}
export interface SharedWordSet {
  name: string;
  description: string | null;
  words: SharedWord[];
}
export interface CopyWordSetResult {
  set: PersonalWordSet;
  createdWords: number;
  existingWords: number;
}
