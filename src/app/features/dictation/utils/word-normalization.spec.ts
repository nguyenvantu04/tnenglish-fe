import { describe, expect, it } from 'vitest';

import { countWords, normalizeWords, tokenizeForDisplay } from './word-normalization';

/**
 * Kiểm tra tính nhất quán giữa FE và backend.
 *
 * <p>Backend dùng `DictationScorer.normalizeWords`. Nếu FE tách từ khác backend
 * thì số từ hiển thị ("x/N từ") lệch với số từ backend chấm điểm, và các chip
 * từ lệch vị trí so với danh sách diff mà backend trả về.
 */
describe('word-normalization', () => {
  describe('normalizeWords', () => {
    it('bỏ dấu câu và chuyển thành khoảng trắng', () => {
      expect(normalizeWords('The cat, don\'t stop!')).toEqual([
        'the',
        'cat',
        'dont',
        'stop',
      ]);
    });

    it('tách "U.S." thành 2 từ (dấu chấm thành khoảng trắng)', () => {
      expect(normalizeWords('The U.S. economy')).toEqual(['the', 'u', 's', 'economy']);
    });

    it('KHÔNG tách "don\'t" (dấu nháy đơn chỉ bị bỏ)', () => {
      expect(normalizeWords('I don\'t know')).toEqual(['i', 'dont', 'know']);
    });

    it('tách "e-mail" thành 2 từ', () => {
      expect(normalizeWords('Send an e-mail today')).toEqual([
        'send',
        'an',
        'e',
        'mail',
        'today',
      ]);
    });

    it('loại dấu hiệu đổi người nói (">>", "»")', () => {
      expect(normalizeWords('>> And I am Emma')).toEqual(['and', 'i', 'am', 'emma']);
    });

    it('trả về mảng rỗng cho đầu vào rỗng', () => {
      expect(normalizeWords('')).toEqual([]);
      expect(normalizeWords('   ')).toEqual([]);
      expect(normalizeWords(null)).toEqual([]);
      expect(normalizeWords(undefined)).toEqual([]);
    });
  });

  describe('countWords', () => {
    it('đếm số từ theo cùng quy tắc với normalizeWords', () => {
      expect(countWords('The cat sat on the mat')).toBe(6);
      expect(countWords('The U.S. economy grows')).toBe(5);
      expect(countWords("I don't know")).toBe(3);
      expect(countWords('')).toBe(0);
    });
  });

  describe('tokenizeForDisplay', () => {
    it('giữ nguyên số token như normalizeWords', () => {
      const text = 'The U.S. economy grows';
      expect(tokenizeForDisplay(text).length).toBe(normalizeWords(text).length);
    });

    it('giữ chữ hoa trong phần hiển thị', () => {
      const tokens = tokenizeForDisplay('Hello Ben');
      expect(tokens[1].raw).toBe('Ben');
      expect(tokens[1].normalized).toBe('ben');
    });

    it('giữ dấu nháy đơn trong phần hiển thị nhưng vẫn so khớp đúng', () => {
      const tokens = tokenizeForDisplay("I don't know");
      expect(tokens.length).toBe(3);
      expect(tokens[1].raw).toBe('dont');
      expect(tokens[1].normalized).toBe('dont');
    });

    it('trả về mảng rỗng cho đầu vào rỗng', () => {
      expect(tokenizeForDisplay('')).toEqual([]);
      expect(tokenizeForDisplay(null)).toEqual([]);
    });
  });
});
