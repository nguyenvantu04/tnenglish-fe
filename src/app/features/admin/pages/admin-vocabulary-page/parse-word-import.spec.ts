import { describe, expect, it } from 'vitest';
import { parseWordImportCsv } from './parse-word-import';

describe('Core word CSV parser', () => {
  it('accepts BOM, CRLF, escaped quotes, quoted newlines and physically blank lines', () => {
    expect(parseWordImportCsv('\uFEFFword,meaning\r\n \r\n" apple ","fresh, red\r\nfruit"\r\npear,"a ""quoted"" fruit"\r\n'))
      .toEqual([{ word: 'apple', meaning: 'fresh, red\r\nfruit' }, { word: 'pear', meaning: 'a "quoted" fruit' }]);
  });
  it.each([',', ' , ', '"",""', ',,', '" "'])('rejects explicit empty record %j instead of silently dropping it', (record) => {
    expect(() => parseWordImportCsv(`word,meaning\napple,fruit\n${record}\npear,fruit`)).toThrow();
  });
  it('accepts exactly 100 rows and field limits, preserving duplicate entries and literal formula text', () => {
    const csv = 'word,meaning\n' + `${'x'.repeat(100)},${'y'.repeat(255)}\n`.repeat(99) + '=SUM(A1),literal';
    const rows = parseWordImportCsv(csv);
    expect(rows).toHaveLength(100); expect(rows[0]).toEqual(rows[98]);
    expect(rows[99]).toEqual({ word: '=SUM(A1)', meaning: 'literal' });
    expect(() => parseWordImportCsv(csv + '\nextra,fruit')).toThrow();
  });
  it.each(['word,meaning\napple,"fruit"tail', 'word,meaning\nap"ple,fruit', 'word,meaning\napple,"fruit',
    'word;meaning\napple;fruit', 'word,meaning\napple,fruit,extra', 'word,meaning\n',
    `word,meaning\n${'x'.repeat(101)},fruit`, `word,meaning\napple,${'x'.repeat(256)}`, 'x'.repeat(65537)])
  ('rejects malformed or excessive CSV %j', (csv) => { expect(() => parseWordImportCsv(csv)).toThrow(); });
});
