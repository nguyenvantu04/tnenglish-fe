import { ShadowingWordStatus } from '../dto/shadowing.dto';

/**
 * Map trạng thái từ → class màu chip, dùng CHUNG token semantic với dictation (DESIGN.md §2.13):
 * success = đúng, warning = gần đúng (viền liền) / thiếu (viền nét đứt), danger = sai, surface = thừa.
 * Chữ dùng bậc 700/600 để đạt ≥ 4.5:1 trên nền tint 50; icon ✓/⚠/✗ đi kèm nên không chỉ dựa vào màu.
 */
export function wordStatusChipClass(status: ShadowingWordStatus): string {
  switch (status) {
    case 'correct':
      return 'border-[var(--color-success-200)] bg-[var(--color-success-50)] text-[var(--color-success-700)]';
    case 'partial':
      return 'border-[var(--color-warning-500)] bg-[var(--color-warning-50)] text-[var(--color-warning-700)]';
    case 'substituted':
      return 'border-[var(--color-danger-500)] bg-[var(--color-danger-50)] text-[var(--color-danger-600)]';
    case 'missing':
      return 'border-dashed border-[var(--color-warning-500)] bg-[var(--color-warning-50)] text-[var(--color-warning-700)]';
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
