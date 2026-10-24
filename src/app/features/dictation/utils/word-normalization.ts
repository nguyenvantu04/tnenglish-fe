/**
 * Chuẩn hoá văn bản cho bài chép chính tả.
 *
 * <p>QUY TẮC BẮT BUỘC phải khớp 100% với backend
 * (`com.example.tnenglish.service.impl.DictationScorer.normalizeWords`).
 * Nếu hai bên lệch nhau thì:
 * <ul>
 *   <li>số từ giao diện hiển thị ("x/N từ") khác số từ backend chấm điểm;</li>
 *   <li>các chip từ lệch vị trí so với danh sách diff backend trả về.</li>
 * </ul>
 *
 * <p>Thứ tự xử lý: lowercase → dấu câu thành khoảng trắng → bỏ dấu nháy đơn
 * → gộp khoảng trắng → tách theo khoảng trắng.
 *
 * <p>Lưu ý: dấu nháy đơn bị BỎ (không phải tách) — "don't" là 1 từ, không phải 2.
 * Dấu chấm bị tách — "U.S." là 2 từ.
 */

/** Dấu câu bị loại bỏ khi chấm điểm (khớp regex phía backend). */
export const PUNCTUATION_RE = /[,.?!;:"()[\]/\\—–\-]+/g;

/** Dấu hiệu đổi người nói do YouTube caption chèn vào (">>", "»"). */
export const SPEAKER_MARKER_RE = /[»>]+/g;

/** Dấu nháy đơn bị loại bỏ (nối liền từ, không tách từ). */
export const APOSTROPHE_RE = /['’‘]/g;

/**
 * Chuẩn hoá một chuỗi thành danh sách từ đã chuẩn hoá (lowercase, bỏ dấu câu).
 *
 * @returns danh sách từ; rỗng nếu đầu vào rỗng.
 */
export function normalizeWords(text: string | null | undefined): string[] {
  if (!text || !text.trim()) {
    return [];
  }
  const normalized = text
    .toLowerCase()
    .replace(PUNCTUATION_RE, ' ')
    .replace(SPEAKER_MARKER_RE, ' ')
    .replace(APOSTROPHE_RE, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!normalized) {
    return [];
  }
  return normalized.split(' ');
}

/** Số từ của một câu theo đúng quy tắc chấm điểm. */
export function countWords(text: string | null | undefined): number {
  return normalizeWords(text).length;
}

/**
 * Tách câu thành cặp { raw, normalized } giữ nguyên số lượng token của
 * {@link normalizeWords} nhưng vẫn giữ chữ hoa/khoảng trắng gốc để hiển thị.
 *
 * @param text câu gốc.
 * @returns danh sách token; `raw` là bề mặt hiển thị, `normalized` là dạng so khớp.
 */
export function tokenizeForDisplay(
  text: string | null | undefined,
): Array<{ raw: string; normalized: string }> {
  const trimmed = (text ?? '').trim();
  if (!trimmed) {
    return [];
  }

  // Bề mặt hiển thị: bỏ dấu nháy đơn (để "don't" không bị tách), dấu câu → khoảng trắng.
  const rawTokens = trimmed
    .replace(APOSTROPHE_RE, '')
    .replace(PUNCTUATION_RE, ' ')
    .replace(SPEAKER_MARKER_RE, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 0);

  const normalizedTokens = normalizeWords(trimmed);

  // Trường hợp hiếm (dấu nháy đơn đứng riêng) làm số token lệch nhau:
  // dùng luôn dạng đã chuẩn hoá để hai bên luôn khớp.
  const safe = rawTokens.length === normalizedTokens.length;

  return normalizedTokens.map((normalized, index) => ({
    raw: safe ? rawTokens[index] : normalized,
    normalized,
  }));
}
