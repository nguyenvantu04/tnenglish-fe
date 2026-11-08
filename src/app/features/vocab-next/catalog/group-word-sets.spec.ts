import { describe, expect, it } from 'vitest';
import { WordSetDto } from '../api/vocabulary-next.models';
import { groupWordSets, showGroupChrome, unitNumber } from './group-word-sets';

function set(partial: Partial<WordSetDto> & Pick<WordSetDto, 'id' | 'name'>): WordSetDto {
  return {
    description: null,
    vocabularySetId: 2,
    vocabularySetName: 'Oxford 5000',
    displayOrder: partial.id,
    wordCount: 20,
    groupKey: null,
    groupLabel: null,
    groupSortOrder: null,
    cefrLevel: null,
    ...partial,
  };
}

describe('groupWordSets', () => {
  it('collapses ungrouped A1 parts into one level instead of one tab per lesson', () => {
    const groups = groupWordSets(
      [
        set({ id: 9, name: 'Unit 9 – A1 - Part 9', displayOrder: 9 }),
        set({ id: 1, name: 'Unit 1 – A1 - Part 1', displayOrder: 1 }),
      ],
      'Chưa nhóm',
    );

    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ key: 'cefr:A1', label: 'A1' });
    expect(groups[0].items.map((item) => item.displayOrder)).toEqual([1, 9]);
    expect(showGroupChrome(groups)).toBe(false);
  });

  it('keeps an explicit group and does not split other missing lessons by id', () => {
    const groups = groupWordSets(
      [
        set({ id: 1, name: 'Loose 1', groupKey: null }),
        set({ id: 2, name: 'Loose 2', groupKey: null }),
        set({
          id: 3,
          name: 'Travel',
          groupKey: 'topic-travel',
          groupLabel: 'Travel',
          groupSortOrder: 1,
        }),
      ],
      'Chưa nhóm',
    );

    expect(groups.map((group) => group.key)).toEqual(['topic-travel', 'missing']);
    expect(groups[1].items).toHaveLength(2);
  });

  it('groups named topics that span multiple parts and leaves unique topics flat', () => {
    const grouped = groupWordSets(
      [
        set({ id: 2, name: 'Unit 2 – 03. Fun and games - Part 2', displayOrder: 2 }),
        set({ id: 1, name: 'Unit 1 – 03. Fun and games - Part 1', displayOrder: 1 }),
        set({ id: 3, name: 'Unit 3 – 06. Learning and doing - Part 1', displayOrder: 3 }),
      ],
      'Ungrouped',
    );

    expect(grouped.map((group) => group.label)).toEqual(['Fun and games', 'Learning and doing']);
    expect(showGroupChrome(grouped)).toBe(true);

    const singles = groupWordSets(
      [
        set({ id: 1, name: 'Unit 1 – 01. Contract' }),
        set({ id: 2, name: 'Unit 2 – 02. Marketing' }),
      ],
      'Ungrouped',
    );
    expect(showGroupChrome(singles)).toBe(false);
  });

  it('uses the stored lesson order instead of the position inside a group', () => {
    expect(unitNumber(set({ id: 4, name: 'Unit 4', displayOrder: 4 }), 0)).toBe(4);
    expect(unitNumber(set({ id: 4, name: 'Unit 4', displayOrder: null }), 0)).toBe(1);
  });
});
