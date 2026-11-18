import { describe, expect, it } from 'vitest';

import { scoreTone, wordStatusChipClass, wordStatusIcon } from './attempt-status';
import { ShadowingWordStatus } from '../dto/shadowing.dto';

/** Chip màu phải dùng đúng bảng màu dictation (R1 token / bảng màu ngữ nghĩa). */
describe('wordStatusChipClass', () => {
  const cases: Array<[ShadowingWordStatus, string]> = [
    ['correct', 'border-[var(--color-success-200)] bg-[var(--color-success-50)] text-[var(--color-success-700)]'],
    ['partial', 'border-[var(--color-warning-500)] bg-[var(--color-warning-50)] text-[var(--color-warning-700)]'],
    ['substituted', 'border-[var(--color-danger-500)] bg-[var(--color-danger-50)] text-[var(--color-danger-600)]'],
  ];

  it.each(cases)('%s → class màu đúng', (status, expected) => {
    expect(wordStatusChipClass(status)).toBe(expected);
  });

  it('missing dùng warning nét đứt (khác wrong-danger và khác partial không chỉ bằng màu)', () => {
    expect(wordStatusChipClass('missing')).toContain('warning');
    expect(wordStatusChipClass('missing')).toContain('border-dashed');
    expect(wordStatusChipClass('partial')).not.toContain('border-dashed');
  });

  it('không dùng palette Tailwind trần (chỉ token semantic)', () => {
    for (const s of ['correct', 'partial', 'substituted', 'missing', 'extra'] as ShadowingWordStatus[]) {
      expect(wordStatusChipClass(s)).not.toMatch(/\b(green|yellow|red|amber|emerald)-\d/);
    }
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
