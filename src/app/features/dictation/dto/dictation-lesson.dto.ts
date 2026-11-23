import { WordTiming } from './dictation-submit.dto';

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
  /**
   * Số từ của câu (backend tính theo đúng quy tắc chấm điểm).
   * Trả về cả khi transcript đang bị ẩn → giao diện hiển thị được "x/N từ"
   * mà không làm lộ nội dung đáp án. Có thể null với backend cũ.
   */
  wordCount: number | null;
  /**
   * Độ dài (số ký tự) của từng từ, backend trả về cả khi transcript đang bị ẩn.
   * Dùng để vẽ hàng chấm tiến độ theo từng từ trước khi mở khoá câu.
   */
  wordLengths?: number[] | null;
  /**
   * Các từ đích đã chuẩn hoá (cùng quy tắc chấm điểm), backend trả về ngay cả
   * khi transcript đang bị ẩn. Dùng để so khớp tức thời khi đang gõ và cho
   * phím tắt gợi ý. Có thể null với backend cũ.
   */
  answerWords?: string[] | null;
  /**
   * Mốc thời gian từng từ, chỉ có cho câu đã mở khoá transcript.
   * Bấm vào từ gõ sai sẽ tua đến đúng từ đó trong audio.
   */
  wordTimings?: WordTiming[];
  createdAt: string;
}

/** Thẻ gợi ý bài học CÙNG CHỦ ĐỀ (tab "Gợi ý bài học"). */
export interface RelatedDictationLesson {
  id: number;
  title: string;
  level: DictationLevel;
  thumbnailUrl: string | null;
}

export interface DictationLessonResponse {
  id: number;
  title: string;
  description: string | null;
  youtubeUrl: string | null;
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
