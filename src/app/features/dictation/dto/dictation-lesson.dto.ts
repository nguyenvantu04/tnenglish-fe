export type DictationLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2' | null;
export type DictationStatus = 'DRAFT' | 'PUBLISHED' | 'REVOKED';

export interface DictationSentenceResponse {
  id: number;
  orderIndex: number;
  startTime: number;
  endTime: number;
  audioUrl: string | null;
  /** Transcript sẽ bị null nếu user chưa submit câu này */
  transcript: string | null;
  createdAt: string;
}

export interface DictationLessonResponse {
  id: number;
  title: string;
  description: string | null;
  youtubeUrl: string;
  audioUrl: string | null;
  thumbnailUrl: string | null;
  level: DictationLevel;
  status: DictationStatus;
  sentenceCount: number;
  /** Chỉ có khi gọi chi tiết (getById). List sẽ trả null để nhẹ payload. */
  sentences: DictationSentenceResponse[] | null;
  createdAt: string;
  updatedAt: string;
}
