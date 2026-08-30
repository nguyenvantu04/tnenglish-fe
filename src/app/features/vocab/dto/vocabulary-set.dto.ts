export interface VocabularySetResponse {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  thumbnailUrl: string | null;
  level: 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2' | null;
  plan: 'FREE' | 'PREMIUM';
  categories: { id: number; name: string }[];
  displayOrder: number;
  wordSetCount: number;
  totalWords: number;
}
