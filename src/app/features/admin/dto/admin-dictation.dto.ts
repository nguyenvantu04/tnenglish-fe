export type DictationLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2' | null;
export type DictationStatus = 'PROCESSING' | 'DRAFT' | 'PUBLISHED' | 'REVOKED' | 'FAILED';

export interface DictationSentenceRequest {
  orderIndex: number;
  startTime: number;
  endTime: number;
  transcript: string;
  audioUrl?: string | null;
}

export interface AdminDictationLessonUpdateRequest {
  title?: string;
  description?: string | null;
  youtubeUrl?: string | null;
  level?: DictationLevel;
  /** Chủ đề (bảng categories) — null/undefined = giữ nguyên chủ đề cũ. */
  categoryId?: number | null;
  sentences?: DictationSentenceRequest[];
}

export interface AdminDictationLessonManualCreateRequest {
  title: string;
  description?: string | null;
  youtubeUrl?: string | null;
  level?: DictationLevel;
  categoryId?: number | null;
  sentences?: DictationSentenceRequest[];
}

export interface SentenceAudioUploadResponse {
  audioUrl: string;
  durationSeconds: number;
}

export interface AdminDictationLessonAutoCreateRequest {
  youtubeUrl: string;
  title?: string;
  level?: DictationLevel;
  /** Chủ đề (bảng categories). Có thể null. */
  categoryId?: number | null;
}

// Reuse response shape from user feature for simplicity (admin gets full sentences)
export interface AdminDictationSentenceResponse {
  id: number;
  orderIndex: number;
  startTime: number;
  endTime: number;
  audioUrl: string | null;
  transcript: string | null;
  createdAt: string;
}

export interface AdminDictationLessonResponse {
  id: number;
  title: string;
  description: string | null;
  youtubeUrl: string | null;
  audioUrl: string | null;
  thumbnailUrl: string | null;
  level: DictationLevel;
  status: DictationStatus;
  sentenceCount: number;
  sentences: AdminDictationSentenceResponse[] | null;
  createdAt: string;
  updatedAt: string;
}
