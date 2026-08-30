export interface AdminVocabularySetResponse {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  thumbnailUrl: string | null;
  level: 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2' | null;
  plan: 'FREE' | 'PREMIUM';
  categories: { id: number; name: string }[];
  displayOrder: number;
  isPublished: boolean;
  wordSetCount: number;
  totalWords: number;
  createdAt: string;
  updatedAt: string;
  revokedAt: string | null;
}

export interface VocabularySetCreateRequest {
  name: string;
  slug?: string;
  description?: string;
  thumbnailUrl?: string;
  level?: 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';
  plan?: 'FREE' | 'PREMIUM';
  categoryIds?: number[];
  displayOrder?: number;
  isPublished?: boolean;
}

export interface VocabularySetUpdateRequest {
  name?: string;
  slug?: string;
  description?: string;
  thumbnailUrl?: string;
  level?: 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';
  plan?: 'FREE' | 'PREMIUM';
  categoryIds?: number[];
  displayOrder?: number;
  isPublished?: boolean;
}
