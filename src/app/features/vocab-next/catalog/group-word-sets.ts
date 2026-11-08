import { WordSetDto } from '../api/vocabulary-next.models';

export interface WordSetGroup {
  key: string;
  label: string;
  order: number;
  items: WordSetDto[];
}

const CEFR_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const;

export function groupWordSets(items: WordSetDto[], missingLabel: string): WordSetGroup[] {
  const groups = new Map<string, WordSetGroup>();
  for (const item of items) {
    const resolved = resolveGroup(item, missingLabel);
    const current = groups.get(resolved.key);
    if (current) {
      current.items.push(item);
      continue;
    }
    groups.set(resolved.key, { ...resolved, items: [item] });
  }
  return [...groups.values()]
    .map((group) => ({
      ...group,
      items: [...group.items].sort(byDisplayOrder),
    }))
    .sort((left, right) => left.order - right.order || left.label.localeCompare(right.label));
}

/** Tabs and section bars only help when a group actually contains more than one lesson. */
export function showGroupChrome(groups: WordSetGroup[]): boolean {
  return groups.length > 1 && groups.some((group) => group.items.length > 1);
}

export function unitNumber(set: WordSetDto, index = 0): number {
  return set.displayOrder != null && set.displayOrder > 0 ? set.displayOrder : index + 1;
}

function resolveGroup(item: WordSetDto, missingLabel: string): Omit<WordSetGroup, 'items'> {
  if (item.groupKey) {
    return {
      key: item.groupKey,
      label: item.groupLabel || item.cefrLevel || formatKey(item.groupKey),
      order: item.groupSortOrder ?? Number.MAX_SAFE_INTEGER,
    };
  }
  return (
    inferFromText(item) ?? { key: 'missing', label: missingLabel, order: Number.MAX_SAFE_INTEGER }
  );
}

function inferFromText(item: WordSetDto): Omit<WordSetGroup, 'items'> | null {
  const unitMatch = item.name.match(/^unit\s*\d+\s*[–—-]\s*(.+)$/i);
  if (!unitMatch) {
    const level = normalizeCefr(item.cefrLevel);
    return level ? { key: `cefr:${level}`, label: level, order: CEFR_LEVELS.indexOf(level) } : null;
  }
  const afterUnit = unitMatch[1].trim();
  const topic = afterUnit.replace(/\s*[-–—]\s*part\s+\d+\s*$/i, '').trim();
  const cefr =
    normalizeCefr(item.cefrLevel) ??
    normalizeCefr(topic) ??
    cefrIn(afterUnit) ??
    cefrIn(item.description);

  if (cefr && (!topic || normalizeCefr(topic) === cefr)) {
    return { key: `cefr:${cefr}`, label: cefr, order: CEFR_LEVELS.indexOf(cefr) };
  }

  if (topic && !/^part\s+\d+$/i.test(topic) && !/^n\/a$/i.test(topic)) {
    const label = topic.replace(/^\d+\.\s*/, '').trim();
    const numbered = topic.match(/^(\d+)\./);
    return {
      key: `topic:${label.toLocaleLowerCase()}`,
      label,
      order: numbered ? Number(numbered[1]) : Number.MAX_SAFE_INTEGER - 1,
    };
  }

  if (cefr) {
    return { key: `cefr:${cefr}`, label: cefr, order: CEFR_LEVELS.indexOf(cefr) };
  }
  return null;
}

function normalizeCefr(value: string | null | undefined): (typeof CEFR_LEVELS)[number] | null {
  const match = value?.trim().match(/^(A1|A2|B1|B2|C1|C2)$/i);
  return match ? (match[1].toUpperCase() as (typeof CEFR_LEVELS)[number]) : null;
}

function cefrIn(value: string | null | undefined): (typeof CEFR_LEVELS)[number] | null {
  const match = value?.match(/\b(A1|A2|B1|B2|C1|C2)\b/i);
  return match ? (match[1].toUpperCase() as (typeof CEFR_LEVELS)[number]) : null;
}

function formatKey(key: string): string {
  return key.replace(/^unit[-_ ]?/i, 'Unit ').replace(/^cefr:/, '');
}

function byDisplayOrder(left: WordSetDto, right: WordSetDto): number {
  return (
    (left.displayOrder ?? Number.MAX_SAFE_INTEGER) -
      (right.displayOrder ?? Number.MAX_SAFE_INTEGER) || left.id - right.id
  );
}
