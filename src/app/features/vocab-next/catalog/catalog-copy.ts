export function visibleCatalogDescription(
  description: string | null | undefined,
  totalWords: number,
): string | null {
  const text = description?.trim();
  if (!text || descriptionConflicts(text, totalWords)) {
    return null;
  }
  return text;
}

function descriptionConflicts(description: string, totalWords: number): boolean {
  const claimed = description.matchAll(/(\d{1,3}(?:[.\s]\d{3})+|\d+)\s*từ/gi);
  return [...claimed].some((match) => Number(match[1].replace(/[.\s]/g, '')) !== totalWords);
}
