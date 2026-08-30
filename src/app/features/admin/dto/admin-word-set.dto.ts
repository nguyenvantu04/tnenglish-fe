export interface AdminWordSetResponse {
  id: number;
  name: string;
  description: string | null;
  vocabularySetId: number;
  vocabularySetName: string;
  displayOrder: number;
  wordCount: number;
  createdAt: string;
  updatedAt: string;
  revokedAt: string | null;
}

export interface WordSetCreateRequest {
  name: string;
  description?: string;
  vocabularySetId: number;
  displayOrder?: number;
}

export interface WordSetUpdateRequest {
  name?: string;
  description?: string;
  vocabularySetId?: number;
  displayOrder?: number;
}
