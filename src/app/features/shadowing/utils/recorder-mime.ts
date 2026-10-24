/**
 * Chọn mimeType cho MediaRecorder theo trình duyệt (đã kiểm chứng MDN + WebKit):
 * Chrome/Edge/Firefox → audio/webm;codecs=opus, Safari → audio/mp4 (AAC).
 * Tách hàm thuần để unit test mà không cần MediaRecorder thật.
 */
const MIME_CANDIDATES: readonly string[] = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4;codecs=mp4a.40.2',
  'audio/mp4',
];

export function pickRecorderMime(
  isSupported: (mime: string) => boolean,
): string | null {
  for (const mime of MIME_CANDIDATES) {
    try {
      if (isSupported(mime)) return mime;
    } catch {
      // Trình duyệt cũ không có isTypeSupported → thử ứng viên kế.
    }
  }
  return null;
}

/** Đuôi file chuẩn cho mime đã chọn (gửi kèm FormData để BE lưu đúng phần mở rộng). */
export function extensionForMime(mime: string): string {
  if (mime.startsWith('audio/webm')) return 'webm';
  if (mime.startsWith('audio/mp4')) return 'm4a';
  if (mime.startsWith('audio/ogg')) return 'ogg';
  return 'bin';
}
