import { describe, expect, it } from 'vitest';
import { safeInternalNext } from './safe-internal-next';

describe('safeInternalNext', () => {
  it('keeps an internal session path and query, and rejects dangerous targets', () => {
    expect(safeInternalNext('/vocab/sessions/11111111-1111-4111-8111-111111111111?page=2')).toBe(
      '/vocab/sessions/11111111-1111-4111-8111-111111111111?page=2',
    );
    expect(safeInternalNext('https://evil.example/vocab')).toBeNull();
    expect(safeInternalNext('//evil.example')).toBeNull();
    expect(safeInternalNext('/\\evil')).toBeNull();
    expect(safeInternalNext('/%2F%2Fevil.example')).toBeNull();
    expect(safeInternalNext('/vocab/%00')).toBeNull();
    expect(safeInternalNext('/auth?next=/vocab')).toBeNull();
  });
});
