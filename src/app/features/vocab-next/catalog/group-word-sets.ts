import { WordSetDto } from '../api/vocabulary-next.models';

export interface WordSetGroup {
  key: string;
  label: string;
  order: number;
  items: WordSetDto[];
}

export function groupWordSets(items: WordSetDto[], missingLabel: string): WordSetGroup[] {
  const groups = new Map<string, WordSetGroup>();
  for (const item of items) {
    const key = item.groupKey ?? `missing:${item.id}`;
    const current = groups.get(key);
    if (current) {
      current.items.push(item);
      continue;
    }
    groups.set(key, {
      key,
      label: item.groupLabel || item.cefrLevel || missingLabel,
      order: item.groupSortOrder ?? Number.MAX_SAFE_INTEGER,
      items: [item],
    });
  }
  return [...groups.values()].sort(
    (left, right) => left.order - right.order || left.key.localeCompare(right.key),
  );
}
