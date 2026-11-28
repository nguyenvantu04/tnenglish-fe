export const CEFR_CODES = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const;
export const COLLECTION_LEVEL_OPTIONS = [...CEFR_CODES, 'MULTI', 'UNKNOWN', 'NON_CEFR'];
export function isCefrLevel(value: string | null | undefined): boolean {
  return CEFR_CODES.some(code => code === value);
}
export function unitLevelEditable(value: string | null | undefined): boolean {
  return value == null || value === 'MULTI' || value === 'UNKNOWN';
}
export function contentLevelLabelKey(value: string | null | undefined): string {
  if (value === 'MULTI') return 'levelPolicy.multi';
  if (value === 'NON_CEFR') return 'levelPolicy.nonCefr';
  return 'levelPolicy.unknown';
}
