import { describe, expect, it } from 'vitest';

import { extensionForMime, pickRecorderMime } from './recorder-mime';

/**
 * Kiểm tra lựa chọn mimeType cho MediaRecorder theo từng trình duyệt
 * (đã kiểm chứng MDN + WebKit blog): Chrome/Edge/Firefox = webm/opus,
 * Safari = mp4/AAC, không hỗ trợ nào = null.
 */
describe('pickRecorderMime', () => {
  it('Chrome: ưu tiên audio/webm;codecs=opus', () => {
    const mime = pickRecorderMime((m) =>
      m === 'audio/webm;codecs=opus' || m === 'audio/webm',
    );
    expect(mime).toBe('audio/webm;codecs=opus');
  });

  it('Safari: chỉ hỗ trợ audio/mp4 → chọn mp4', () => {
    const mime = pickRecorderMime((m) => m.startsWith('audio/mp4'));
    expect(mime).toBe('audio/mp4;codecs=mp4a.40.2');
  });

  it('Trình duyệt lạ không hỗ trợ gì → null (component sẽ báo lỗi)', () => {
    expect(pickRecorderMime(() => false)).toBeNull();
  });

  it('isSupported ném lỗi → vẫn thử ứng viên kế', () => {
    const mime = pickRecorderMime((m) => {
      if (m.startsWith('audio/webm')) throw new Error('not supported');
      return m === 'audio/mp4';
    });
    expect(mime).toBe('audio/mp4');
  });
});

describe('extensionForMime', () => {
  it('map mime sang đuôi file đúng', () => {
    expect(extensionForMime('audio/webm;codecs=opus')).toBe('webm');
    expect(extensionForMime('audio/mp4')).toBe('m4a');
    expect(extensionForMime('audio/ogg')).toBe('ogg');
    expect(extensionForMime('audio/unknown')).toBe('bin');
  });
});
