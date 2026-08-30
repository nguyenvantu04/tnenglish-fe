// Khung CEFR — đồng bộ với enum Level ở backend.
export type Level = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';

export const LEVEL_LABEL: Record<Level, string> = {
  A1: 'Sơ cấp',
  A2: 'Cơ bản',
  B1: 'Trung cấp',
  B2: 'Trung cấp cao',
  C1: 'Nâng cao',
  C2: 'Thành thạo',
};
