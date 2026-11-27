import * as XLSX from 'xlsx';
import { BatchImportItemDto } from '../api/wordlist.models';
import { cleanSelectedWord } from './wordlist-store';
import { isCapturableWord } from '../capture/word-capture.service';
import { validWordImage } from './word-image-url';
import { WORDLIST_EXAMPLES } from './wordlist-examples';

export interface ParsedWordRow {
  rowNumber: number;
  word: string;
  meaning: string;
  pronunciation: string;
  partOfSpeech: string;
  note: string;
  contextSentence: string;
  imageUrl: string;
  valid: boolean;
  errorReason?: string;
}
export interface ParsedExcelResult {
  fileName: string;
  totalRows: number;
  validRows: BatchImportItemDto[];
  parsedRows: ParsedWordRow[];
  invalidCount: number;
}

/** Stable column names used by both template types; only Word is required by the API. */
export const WORDLIST_COLUMNS = [
  { key: 'word', header: 'Word', limit: 100, required: true },
  { key: 'meaning', header: 'Meaning', limit: 500, required: false },
  { key: 'pronunciation', header: 'Pronunciation', limit: 255, required: false },
  { key: 'partOfSpeech', header: 'Part of speech', limit: 20, required: false },
  { key: 'note', header: 'Note', limit: 1000, required: false },
  { key: 'contextSentence', header: 'Context', limit: 1000, required: false },
  { key: 'imageUrl', header: 'Image URL', limit: 500, required: false },
] as const;
type Column = (typeof WORDLIST_COLUMNS)[number]['key'];

export function downloadWordlistTemplate(type: 'xlsx' | 'csv' = 'xlsx', language = 'vi'): void {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([
    WORDLIST_COLUMNS.map((col) => col.header),
    ...WORDLIST_EXAMPLES.slice(0, 3).map((row) => WORDLIST_COLUMNS.map((col) => row[col.key])),
  ]);
  ws['!cols'] = [22, 36, 26, 22, 30, 65, 60].map((wch) => ({ wch }));
  ws['!autofilter'] = { ref: 'A1:G4' };
  XLSX.utils.book_append_sheet(wb, ws, 'Words');
  if (type === 'xlsx') {
    const vi = language.startsWith('vi');
    const guide = XLSX.utils.aoa_to_sheet([
      [vi ? 'Hướng dẫn nhập từ vựng' : 'Vocabulary import guide'],
      [
        vi
          ? 'Nhập dữ liệu ở sheet Words. Xóa hoặc thay 3 dòng ví dụ trước khi dùng.'
          : 'Enter data on the Words sheet. Delete or replace the three example rows.',
      ],
      [
        vi
          ? 'Giữ tên cột ở hàng 1. Có thể đổi thứ tự hoặc bỏ cột tùy chọn. Tối đa 500 dòng, 5 MB.'
          : 'Keep the header row. Reorder or omit optional columns. Up to 500 rows, 5 MB.',
      ],
      [
        vi
          ? 'Word là cột bắt buộc. Meaning nên có để dùng các chế độ ôn tập.'
          : 'Word is required. Include Meaning to enable meaning-based practice.',
      ],
      [
        vi
          ? 'Image URL nhận link HTTPS công khai hoặc đường dẫn ảnh mẫu đi kèm. Không nhúng ảnh vào ô.'
          : 'Image URL accepts public HTTPS links or the included sample paths. Do not embed images in cells.',
      ],
      [
        vi
          ? 'Ảnh mẫu chỉ hoạt động trên ứng dụng TN English đang phục vụ các tài nguyên này.'
          : 'Sample image paths work on a TN English instance serving these assets.',
      ],
      [
        vi
          ? 'Bộ đích được chọn trên ứng dụng, không thêm cột tên bộ. Từ đã có chỉ được bổ sung phần còn trống; không ghi đè tiến độ.'
          : 'Select the destination set in the app, not a spreadsheet column. Existing words only have empty fields filled; progress is preserved.',
      ],
      [],
      ['Column', vi ? 'Bắt buộc' : 'Required', vi ? 'Tối đa ký tự' : 'Character limit'],
      ...WORDLIST_COLUMNS.map((col) => [
        col.header,
        col.required ? (vi ? 'Có' : 'Yes') : vi ? 'Không' : 'No',
        col.limit,
      ]),
    ]);
    guide['!cols'] = [{ wch: 115 }, { wch: 15 }, { wch: 20 }];
    XLSX.utils.book_append_sheet(wb, guide, 'Guide');
  }
  XLSX.writeFile(wb, `TN_English_Wordlist_Template.${type}`, { bookType: type });
}

function detectColumn(header: string): Column | null {
  const h = header
    .toLowerCase()
    .replace(/[*():\[\]_]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (/^(part of speech|pos|từ loại|loại từ)$/.test(h)) return 'partOfSpeech';
  if (/^(word|từ|từ vựng|tiếng anh|english|vocab)$/.test(h)) return 'word';
  if (/^(meaning|nghĩa|định nghĩa|dịch|tiếng việt|vietnamese)$/.test(h)) return 'meaning';
  if (/^(pronunciation|phiên âm|ipa|phát âm)$/.test(h)) return 'pronunciation';
  if (/^(note|ghi chú|chú thích)$/.test(h)) return 'note';
  if (/^(context|context sentence|ví dụ|câu ví dụ|example|example sentence|ngữ cảnh)$/.test(h))
    return 'contextSentence';
  if (/^(image|image url|ảnh|hình ảnh|link ảnh|đường dẫn ảnh)$/.test(h)) return 'imageUrl';
  return null;
}

export async function parseWordlistFile(file: File): Promise<ParsedExcelResult> {
  const buffer = await file.arrayBuffer();
  // CSV is UTF-8, including Vietnamese and IPA; do not let the reader guess a legacy codepage.
  const workbook = /\.csv$/i.test(file.name)
    ? XLSX.read(new TextDecoder('utf-8').decode(buffer), { type: 'string', raw: true })
    : XLSX.read(buffer, { type: 'array' });
  const sheet =
    workbook.Sheets[workbook.SheetNames.includes('Words') ? 'Words' : workbook.SheetNames[0]];
  if (!sheet) throw new Error('FILE_EMPTY');
  const rawData = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    blankrows: true,
  });
  const firstIndex = rawData.findIndex((row) => row.some((cell) => String(cell ?? '').trim()));
  if (firstIndex < 0) throw new Error('NO_DATA');
  const header = rawData[firstIndex].map((cell) => detectColumn(String(cell ?? '').trim()));
  const columns = new Map<Column, number>();
  const hasHeader = header.some((key) => key !== null);
  if (hasHeader) {
    header.forEach((key, index) => {
      if (!key) return;
      if (columns.has(key)) throw new Error('DUPLICATE_COLUMNS');
      columns.set(key, index);
    });
    if (!columns.has('word')) throw new Error('MISSING_WORD_COLUMN');
  } else {
    // Legacy files without headers retain the original six-column order, with image appended.
    WORDLIST_COLUMNS.forEach((col, index) => columns.set(col.key, index));
  }
  const dataStart = firstIndex + (hasHeader ? 1 : 0);
  const dataRows = rawData
    .slice(dataStart)
    .map((row, index) => ({ row, rowNumber: dataStart + index + 1 }))
    .filter(({ row }) => row.some((cell) => String(cell ?? '').trim()));
  if (!dataRows.length) throw new Error('NO_ROWS');
  if (dataRows.length > 500) throw new Error('EXCEEDS_500_LIMIT');
  const parsedRows: ParsedWordRow[] = [];
  const validRows: BatchImportItemDto[] = [];
  const seen = new Set<string>();
  for (const { row, rowNumber } of dataRows) {
    const values = Object.fromEntries(
      WORDLIST_COLUMNS.map((col) => [
        col.key,
        columns.has(col.key) ? String(row[columns.get(col.key)!] ?? '').trim() : '',
      ]),
    ) as Record<Column, string>;
    const cleaned = cleanSelectedWord(values.word);
    let errorReason: string | undefined;
    if (!cleaned) errorReason = 'wordlist.import.rowErrors.missingWord';
    else if (values.word.length > 100 || !isCapturableWord(cleaned))
      errorReason = 'wordlist.import.rowErrors.invalidWord';
    else if (WORDLIST_COLUMNS.some((col) => values[col.key].length > col.limit))
      errorReason = 'wordlist.import.rowErrors.tooLong';
    else if (!validWordImage(values.imageUrl))
      errorReason = 'wordlist.import.rowErrors.invalidImage';
    else if (seen.has(cleaned.toLowerCase())) errorReason = 'wordlist.import.rowErrors.duplicate';
    const valid = !errorReason;
    if (valid) {
      seen.add(cleaned.toLowerCase());
      validRows.push({ ...values, word: cleaned });
    }
    parsedRows.push({ ...values, word: cleaned || values.word, rowNumber, valid, errorReason });
  }
  return {
    fileName: file.name,
    totalRows: parsedRows.length,
    validRows,
    parsedRows,
    invalidCount: parsedRows.filter((row) => !row.valid).length,
  };
}
