import { describe, expect, it } from 'vitest';

import { scoreTone, wordStatusChipClass, wordStatusIcon } from './attempt-status';
import { ShadowingWordStatus } from '../dto/shadowing.dto';

/** Chip màu phải dùng đúng bảng màu dictation (R1 token / bảng màu ngữ nghĩa). */
describe('wordStatusChipClass', () => {
  const cases: Array<[ShadowingWordStatus, string]> = [
    ['correct', 'border-green-500/30 bg-green-500/10 text-green-600'],
    ['partial', 'border-yellow-500/50 bg-yellow-500/10 text-yellow-700'],
    ['substituted', 'border-red-500/40 bg-red-500/10 text-red-600'],
  ];

  it.each(cases)('%s → class màu đúng', (status, expected) => {
    expect(wordStatusChipClass(status)).toBe(expected);
  });

  it('missing dùng amber (khác wrong-red)', () => {
    expect(wordStatusChipClass('missing')).toContain('amber');
  });

  it('extra dùng màu trung tính (từ thừa không phải lỗi phát âm)', () => {
    expect(wordStatusChipClass('extra')).toContain('surface-container');
  });
});

describe('wordStatusIcon', () => {
  it('correct = ✓, lỗi = ✗, gần đúng/thiếu = ⚠', () => {
    expect(wordStatusIcon('correct')).toBe('✓');
    expect(wordStatusIcon('partial')).toBe('⚠');
    expect(wordStatusIcon('missing')).toBe('⚠');
    expect(wordStatusIcon('substituted')).toBe('✗');
    expect(wordStatusIcon('extra')).toBe('✗');
  });
});

describe('scoreTone', () => {
  it('≥80 = good, 60-79 = mid, <60 = low', () => {
    expect(scoreTone(80)).toBe('good');
    expect(scoreTone(79.9)).toBe('mid');
    expect(scoreTone(60)).toBe('mid');
    expect(scoreTone(59)).toBe('low');
  });
});
