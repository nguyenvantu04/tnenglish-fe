export interface WordImportRow { word: string; meaning: string; }

/** Strict comma-separated core import, not an Excel/TSV parser. All limits apply before network use. */
export function parseWordImportCsv(input: string): WordImportRow[] {
  if (input.length > 65536) throw new Error('CSV_LIMIT');
  const text = input.replace(/^\uFEFF/, '');
  const records: string[][] = [];
  let record: string[] = []; let field = ''; let quoted = false; let closed = false;
  let structuredRecord = false;
  const finishField = () => { record.push(field); field = ''; closed = false; };
  const finishRecord = () => {
    finishField();
    // Only physically blank lines may be ignored; explicit CSV records must be validated.
    if (structuredRecord || record.some((value) => value.trim() !== '')) records.push(record);
    record = []; structuredRecord = false;
    if (records.length > 101) throw new Error('CSV_ROWS');
  };
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') { field += '"'; index++; }
        else { quoted = false; closed = true; }
      } else field += char;
      continue;
    }
    if (char === ',') { structuredRecord = true; finishField(); if (record.length > 2) throw new Error('CSV_COLUMNS'); }
    else if (char === '\r' || char === '\n') {
      if (char === '\r' && text[index + 1] === '\n') index++;
      finishRecord();
    } else if (char === '"' && !field && !closed) { structuredRecord = true; quoted = true; }
    else {
      if (closed || char === '"') throw new Error('CSV_QUOTE');
      field += char;
    }
  }
  if (quoted) throw new Error('CSV_QUOTE');
  finishRecord();
  const header = records.shift();
  if (header?.length !== 2 || header[0].trim() !== 'word' || header[1].trim() !== 'meaning'
    || records.length === 0 || records.length > 100) throw new Error('CSV_HEADER_OR_ROWS');
  return records.map((row) => {
    if (row.length !== 2) throw new Error('CSV_COLUMNS');
    const word = row[0].trim(); const meaning = row[1].trim();
    if (!word || !meaning || word.length > 100 || meaning.length > 255) throw new Error('CSV_VALUE');
    return { word, meaning };
  });
}
