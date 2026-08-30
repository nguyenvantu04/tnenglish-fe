export interface WordSetResponse {
  id: number;
  name: string;
  description: string | null;
  vocabularySetId: number;
  vocabularySetName: string;
  displayOrder: number;
  wordCount: number;
  createdAt: string;
  updatedAt: string;
}
