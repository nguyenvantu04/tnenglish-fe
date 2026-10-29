import { ShadowingWordStatus } from '../dto/shadowing.dto';

/**
 * Map trạng thái từ → class màu chip, dùng CHUNG bảng màu với dictation
 * (green = đúng, yellow = gần đúng, red = sai, amber = thiếu, xám = thừa).
 */
export function wordStatusChipClass(status: ShadowingWordStatus): string {
  switch (status) {
    case 'correct':
      return 'border-green-500/30 bg-green-500/10 text-green-600';
    case 'partial':
      return 'border-yellow-500/50 bg-yellow-500/10 text-yellow-700';
    case 'substituted':
      return 'border-red-500/40 bg-red-500/10 text-red-600';
    case 'missing':
      return 'border-amber-500/40 bg-amber-500/10 text-amber-700';
    case 'extra':
      return 'border-[var(--hairline)] bg-[var(--color-surface-container)] text-[var(--color-on-surface-muted)]';
    default:
      return 'border-[var(--hairline)] bg-[var(--color-surface-container)] text-[var(--color-on-surface-muted)]';
  }
}

/** Icon trạng thái từ hiển thị cạnh mỗi chip kết quả. */
export function wordStatusIcon(status: ShadowingWordStatus): string {
  switch (status) {
    case 'correct':
      return '✓';
    case 'partial':
    case 'missing':
      return '⚠';
    case 'substituted':
    case 'extra':
      return '✗';
    default:
      return '';
  }
}

/** Màu vòng điểm accuracy theo ngưỡng. */
export function scoreTone(score: number): 'good' | 'mid' | 'low' {
  if (score >= 80) return 'good';
  if (score >= 60) return 'mid';
  return 'low';
}
