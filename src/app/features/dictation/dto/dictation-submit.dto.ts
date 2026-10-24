export interface DictationSubmitRequest {
  userAnswer: string;
  /**
   * Người học đã dùng gợi ý (chữ cái đầu / lộ từ / hiện cả câu) hay chưa.
   * Backend chỉ mở khoá transcript khi điểm tuyệt đối VÀ assisted = false.
   * Gửi `false` (hoặc bỏ trống) khi không dùng gợi ý.
   */
  assisted?: boolean;
}

export type WordDifferenceType = 'CORRECT' | 'MISSING' | 'EXTRA' | 'SUBSTITUTED';

export interface WordDifference {
  type: WordDifferenceType;
  word: string;
  position: number;
}

/** Tổng hợp số lượng từ theo từng loại lỗi do backend trả về. */
export interface ScoreBreakdown {
  correct: number;
  missing: number;
  extra: number;
  substituted: number;
}

/** Mốc thời gian của MỘT TỪ trong câu, đã căn chỉnh theo chỉ số từ. */
export interface WordTiming {
  /** Vị trí của từ trong danh sách từ đã chuẩn hoá của câu (0-based). */
  index: number;
  word: string;
  /** Thời điểm bắt đầu (giây). */
  start: number;
  /** Thời điểm kết thúc (giây). */
  end: number;
}

export interface DictationSubmitResponse {
  accuracy: number; // 0-100, 1 decimal (word-level F1)
  correctTranscript: string;
  differences: WordDifference[];
  /** Có thể thiếu nếu backend chưa được nâng cấp. */
  breakdown?: ScoreBreakdown;
  /**
   * Mốc thời gian từng từ để bấm vào từ gõ sai sẽ nghe đúng từ đó.
   * Có thể thiếu/rỗng nếu bài không có dữ liệu mốc thời gian theo từ.
   */
  wordTimings?: WordTiming[];
}
