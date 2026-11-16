import { signal } from '@angular/core';
import { AuthService } from '../../../../core/services/auth.service';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { API_CONFIG } from '../../../../core/config/api.config';
import { AdminVocabularyPage } from './admin-vocabulary-page';

class Loader implements TranslocoLoader {
  getTranslation() { return of({ adminVocab: { conflict: 'Reload latest version', title: 'Vocabulary' } }); }
}
const root = `${API_CONFIG.baseUrl}/vocabulary/admin`;
const draft = { expectedVersion: 3, word: 'apple', meaning: 'fruit', pronunciation: null, exampleSentence: null,
  audioUrl: null, imageUrl: null, partOfSpeech: null, level: null, pronunciationUs: null, pronunciationUk: null,
  audioUsUrl: null, audioUkUrl: null, exampleTranslation: null, exampleAudioUrl: null, definitionEn: null };

describe('Admin vocabulary editor', () => {
  async function fileEditor() {
    const ctx = await setup();
    ctx.page.openWordSet(9);
    ctx.http.expectOne(`${root}/content/word-sets/9/metadata`).flush(envelope(wordSetContent(8)));
    ctx.fixture.detectChanges(); await ctx.fixture.whenStable(); ctx.fixture.detectChanges();
    const input = ctx.fixture.nativeElement.querySelector('[data-admin-import-file] input[type=file]') as HTMLInputElement;
    expect(input).not.toBeNull(); expect(input.accept).toContain('.csv');
    return { ...ctx, input };
  }

  function chooseFile(input: HTMLInputElement, text: () => Promise<string>, size = 32, name = 'words.csv') {
    const file = new File(['word,meaning\napple,fruit'], name, { type: 'text/csv' });
    Object.defineProperties(file, { text: { value: text }, size: { value: size } });
    Object.defineProperty(input, 'files', { configurable: true, value: [file] });
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  it('loads a local CSV file without uploading and reuses strict preview payload', async () => {
    const { fixture, http, input } = await fileEditor();
    chooseFile(input, async () => '\ufeffword,meaning\r\napple,"fresh, fruit"');
    await vi.waitFor(() => expect(fixture.componentInstance.importCsv()).toContain('fresh, fruit'));
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    expect((fixture.nativeElement.querySelector('#admin-import-csv') as HTMLTextAreaElement).value).toContain('fresh, fruit');
    http.expectNone(() => true);
    (fixture.nativeElement.querySelector('[data-admin-preview-import]') as HTMLButtonElement).click();
    const req = http.expectOne(`${root}/content/word-sets/9/import/preview`);
    expect(req.request.body).toEqual({ expectedCollectionVersion: 8, acknowledgeDuplicates: false,
      rows: [{ word: 'apple', meaning: 'fresh, fruit' }] });
    req.flush(envelope({ wordSetId: 9, collectionId: 1, collectionVersion: 8, rows: [] })); http.verify();
  });

  it('ignores late file completion after manual CSV editing and never uploads the file', async () => {
    const { page, http, fixture, input } = await fileEditor();
    let finish!: (csv: string) => void;
    chooseFile(input, () => new Promise<string>((resolve) => { finish = resolve; }));
    page.changeImportCsv('word,meaning\npear,fruit');
    finish('word,meaning\napple,fruit'); await Promise.resolve(); await Promise.resolve();
    fixture.detectChanges(); expect(page.importCsv()).toBe('word,meaning\npear,fruit'); http.expectNone(() => true); http.verify();
  });

  it('ignores local file completion after synchronous identity change before effects', async () => {
    const { page, http, input, authRevision } = await fileEditor();
    let finish!: (csv: string) => void;
    chooseFile(input, () => new Promise<string>((resolve) => { finish = resolve; }));
    authRevision.set(1); finish('word,meaning\napple,fruit'); await Promise.resolve(); await Promise.resolve();
    expect(page.importCsv()).toBe(''); http.expectNone(() => true); http.verify();
  });

  it('rejects oversized or unreadable local files without retaining a commit preview', async () => {
    const { page, http, fixture, input } = await fileEditor();
    const read = vi.fn(async () => 'word,meaning\napple,fruit');
    chooseFile(input, read, 262145); fixture.detectChanges(); expect(read).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('[data-admin-import-error]')).not.toBeNull();
    chooseFile(input, async () => { throw new Error('read failed'); });
    await vi.waitFor(() => expect(page.importError()).not.toBeNull());
    expect(page.importPreview()).toBeNull(); expect(page.importCsv()).toBe(''); http.expectNone(() => true); http.verify();
  });

  async function previewImport() {
    const ctx = await setup(); const { page, http, fixture } = ctx;
    page.openWordSet(9); http.expectOne(`${root}/content/word-sets/9/metadata`).flush(envelope(wordSetContent(8)));
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    const input = fixture.nativeElement.querySelector('#admin-import-csv') as HTMLTextAreaElement;
    expect(input).not.toBeNull(); expect(input.classList.contains('p-textarea')).toBe(true);
    input.value = 'word,meaning\r\n" apple ","fruit, fresh"\r\npear,"A ""quoted"" fruit"';
    input.dispatchEvent(new Event('input')); fixture.detectChanges();
    (fixture.nativeElement.querySelector('[data-admin-preview-import]') as HTMLButtonElement).click();
    const request = http.expectOne(`${root}/content/word-sets/9/import/preview`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ expectedCollectionVersion: 8,
      rows: [{ word: 'apple', meaning: 'fruit, fresh' }, { word: 'pear', meaning: 'A "quoted" fruit' }], acknowledgeDuplicates: false });
    request.flush(envelope({ wordSetId: 9, collectionId: 1, collectionVersion: 8, rows: [
      { row: { word: 'apple', meaning: 'fruit, fresh' }, repeatedSpelling: false, existingSpelling: true },
      { row: { word: 'pear', meaning: 'A "quoted" fruit' }, repeatedSpelling: false, existingSpelling: false },
    ] }));
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    return { ...ctx, input };
  }

  it('previews CSV and requires duplicate acknowledgment before atomic add-only import and server reload', async () => {
    const { page, http, fixture } = await previewImport();
    const save = fixture.nativeElement.querySelector('[data-admin-commit-import]') as HTMLButtonElement;
    expect(save).not.toBeNull(); expect(save.disabled).toBe(true);
    expect(fixture.nativeElement.querySelectorAll('[data-admin-import-row]')).toHaveLength(2);
    expect(fixture.nativeElement.querySelector('[data-admin-import-warning]')).not.toBeNull();
    const ack = fixture.nativeElement.querySelector('#admin-import-ack') as HTMLInputElement;
    ack.click(); fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    expect(ack.checked).toBe(true); expect(save.disabled).toBe(false); save.click(); fixture.detectChanges();
    const pending = http.expectOne(`${root}/content/word-sets/9/import`);
    expect(pending.request.method).toBe('POST');
    expect(pending.request.body).toEqual({ expectedCollectionVersion: 8, rows: [
      { word: 'apple', meaning: 'fruit, fresh' }, { word: 'pear', meaning: 'A "quoted" fruit' }], acknowledgeDuplicates: true });
    save.click(); page.createWord(); page.saveWordSet(); page.moveWordSet('UP'); page.openCollection(1);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    fixture.detectChanges(); expect(page.wordSet()?.id).toBe(9); expect(pending.cancelled).toBe(false); http.expectNone(() => true);
    pending.flush(envelope({ wordSetId: 9, collectionId: 1, collectionVersion: 9, wordIds: [100, 101] }));
    expect(page.wordSet()).toBeNull();
    http.expectOne((r) => r.url === `${root}/collections`).flush(envelope({ items: [], page: 0, size: 20,
      totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false }));
    http.expectOne((r) => r.url === `${root}/content/collections/1/word-sets`).flush(envelope({ items: [], page: 0, size: 20,
      totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false }));
    http.expectOne(`${root}/content/word-sets/9/metadata`).flush(envelope(wordSetContent(9)));
    fixture.detectChanges(); expect(fixture.nativeElement.querySelectorAll('[data-admin-import-row]')).toHaveLength(0); http.verify();
  });

  it('invalidates import preview and acknowledgment when CSV changes and rejects stale preview revisions', async () => {
    const { page, http, fixture, input } = await previewImport();
    (fixture.nativeElement.querySelector('#admin-import-ack') as HTMLInputElement).click(); fixture.detectChanges();
    input.value = 'word,meaning\nbanana,fruit'; input.dispatchEvent(new Event('input')); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-admin-commit-import]')).toBeNull();
    (fixture.nativeElement.querySelector('[data-admin-preview-import]') as HTMLButtonElement).click();
    http.expectOne(`${root}/content/word-sets/9/import/preview`).flush(envelope({ wordSetId: 9, collectionId: 1,
      collectionVersion: 9, rows: [{ row: { word: 'banana', meaning: 'fruit' }, repeatedSpelling: false, existingSpelling: false }] }));
    fixture.detectChanges(); expect(page.conflict()).toBe(true); expect(fixture.nativeElement.querySelector('[data-admin-commit-import]')).toBeNull();
    http.expectNone((r) => r.url.endsWith('/import')); http.verify();
  });

  it.each([422, 0, 408, 409, 503])('guards import outcome %s without automatic replay or catalog-only release', async (status) => {
    const { page, http, fixture } = await previewImport();
    (fixture.nativeElement.querySelector('#admin-import-ack') as HTMLInputElement).click(); fixture.detectChanges();
    (fixture.nativeElement.querySelector('[data-admin-commit-import]') as HTMLButtonElement).click();
    http.expectOne(`${root}/content/word-sets/9/import`).flush({}, { status, statusText: 'Rejected' });
    fixture.detectChanges(); expect(page.conflict()).toBe(status !== 422);
    if (status !== 422) {
      page.load(0); http.expectOne((r) => r.url === `${root}/collections`).flush(envelope({ items: [], page: 0, size: 20,
        totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false })); expect(page.conflict()).toBe(true);
    }
    expect(fixture.nativeElement.querySelector('[data-admin-commit-import]')).toBeNull();
    page.openWordSet(9); http.expectOne(`${root}/content/word-sets/9/metadata`).flush(envelope(wordSetContent(9)));
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    expect((fixture.nativeElement.querySelector('#admin-import-csv') as HTMLTextAreaElement).value).toBe('');
    expect(fixture.nativeElement.querySelector('[data-admin-commit-import]')).toBeNull(); http.expectNone((r) => r.url.endsWith('/import')); http.verify();
  });

  it('guards import before identity effects and cancels pending import on logout without claiming rollback', async () => {
    const { page, http, fixture, authRevision, isAuthenticated } = await previewImport();
    (fixture.nativeElement.querySelector('#admin-import-ack') as HTMLInputElement).click(); fixture.detectChanges();
    const save = fixture.nativeElement.querySelector('[data-admin-commit-import]') as HTMLButtonElement;
    authRevision.set(1); save.click(); http.expectNone((r) => r.url.endsWith('/import'));
    fixture.detectChanges(); http.expectOne((r) => r.url === `${root}/collections`).flush(envelope({ items: [], page: 0, size: 20,
      totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false }));
    page.openWordSet(9); http.expectOne(`${root}/content/word-sets/9/metadata`).flush(envelope(wordSetContent(10)));
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    const input = fixture.nativeElement.querySelector('#admin-import-csv') as HTMLTextAreaElement;
    input.value = 'word,meaning\nbanana,fruit'; input.dispatchEvent(new Event('input')); fixture.detectChanges();
    (fixture.nativeElement.querySelector('[data-admin-preview-import]') as HTMLButtonElement).click();
    http.expectOne(`${root}/content/word-sets/9/import/preview`).flush(envelope({ wordSetId: 9, collectionId: 1, collectionVersion: 10,
      rows: [{ row: { word: 'banana', meaning: 'fruit' }, repeatedSpelling: false, existingSpelling: false }] }));
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    (fixture.nativeElement.querySelector('[data-admin-commit-import]') as HTMLButtonElement).click();
    const pending = http.expectOne(`${root}/content/word-sets/9/import`);
    isAuthenticated.set(false); authRevision.set(2); fixture.detectChanges();
    expect(pending.cancelled).toBe(true); expect(page.wordSet()).toBeNull();
    expect(fixture.nativeElement.querySelector('#admin-import-csv')).toBeNull(); http.verify();
  });

  it('rejects malformed or oversized CSV locally before any preview or commit request', async () => {
    const { page, http, fixture } = await setup();
    page.openWordSet(9); http.expectOne(`${root}/content/word-sets/9/metadata`).flush(envelope(wordSetContent(8)));
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    const input = fixture.nativeElement.querySelector('#admin-import-csv') as HTMLTextAreaElement;
    expect(input).not.toBeNull();
    for (const csv of ['word,meaning\n"unclosed,fruit', 'word,meaning\nword,meaning,extra', 'word,meaning\n,fruit',
      'word,meaning\n' + 'apple,fruit\n'.repeat(101), 'wrong,headers\napple,fruit', 'x'.repeat(65537)]) {
      input.value = csv; input.dispatchEvent(new Event('input')); fixture.detectChanges();
      (fixture.nativeElement.querySelector('[data-admin-preview-import]') as HTMLButtonElement).click();
      fixture.detectChanges(); expect(fixture.nativeElement.querySelector('[data-admin-import-error]')).not.toBeNull();
      http.expectNone((r) => r.url.includes('/import'));
    }
    http.verify();
  });
  it.each(['explicit', 'automatic'])('saves %s grouping using fresh revision and authoritative reload', async (mode) => {
    const { page, http, fixture } = await setup();
    page.openWordSet(9); http.expectOne(`${root}/content/word-sets/9/metadata`).flush(envelope(wordSetContent(8)));
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    const load = fixture.nativeElement.querySelector('[data-admin-load-set-group]') as HTMLButtonElement;
    expect(load).not.toBeNull(); load.click();
    http.expectOne(`${root}/content/word-sets/9/group`).flush(envelope({ id: 9, collectionId: 1,
      draft: { expectedCollectionVersion: 8, groupKey: 'old', groupLabel: 'Old', groupSortOrder: null } }));
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    const key = fixture.nativeElement.querySelector('#admin-set-group-key') as HTMLInputElement;
    const label = fixture.nativeElement.querySelector('#admin-set-group-label') as HTMLInputElement;
    const order = fixture.nativeElement.querySelector('#admin-set-group-order') as HTMLInputElement;
    expect(key.classList.contains('p-inputtext')).toBe(true); expect(key.maxLength).toBe(80); expect(label.maxLength).toBe(120);
    key.value = 'food'; key.dispatchEvent(new Event('input')); label.value = 'Food'; label.dispatchEvent(new Event('input'));
    order.value = '-5'; order.dispatchEvent(new Event('input')); fixture.detectChanges();
    const save = fixture.nativeElement.querySelector(`[data-admin-${mode === 'automatic' ? 'auto' : 'save'}-set-group]`) as HTMLButtonElement;
    expect(save).not.toBeNull(); save.click(); fixture.detectChanges();
    const request = http.expectOne(`${root}/content/word-sets/9/group`);
    const groups = mode === 'automatic' ? { groupKey: null, groupLabel: null, groupSortOrder: null }
      : { groupKey: 'food', groupLabel: 'Food', groupSortOrder: -5 };
    expect(request.request.method).toBe('PUT'); expect(request.request.body).toEqual({ expectedCollectionVersion: 8, ...groups });
    save.click(); page.saveWordSet(); page.moveWordSet('UP'); page.openCollection(1);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    fixture.detectChanges(); expect(page.wordSet()?.id).toBe(9); expect(request.cancelled).toBe(false); http.expectNone(() => true);
    request.flush(envelope({ id: 9, collectionId: 1, draft: { expectedCollectionVersion: 9, ...groups } }));
    expect(page.wordSet()).toBeNull();
    http.expectOne((r) => r.url === `${root}/collections`).flush(envelope({ items: [], page: 0, size: 20,
      totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false }));
    http.expectOne((r) => r.url === `${root}/content/collections/1/word-sets`).flush(envelope({ items: [], page: 0, size: 20,
      totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false }));
    http.expectOne(`${root}/content/word-sets/9/metadata`).flush(envelope(wordSetContent(9)));
    expect(page.wordSet()?.draft.expectedCollectionVersion).toBe(9); http.verify();
  });

  it.each([422, 0, 408, 409, 503])('keeps group status %s guarded until fresh metadata', async (status) => {
    const { page, http, fixture } = await setup();
    page.openWordSet(9); http.expectOne(`${root}/content/word-sets/9/metadata`).flush(envelope(wordSetContent(8)));
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    const load = fixture.nativeElement.querySelector('[data-admin-load-set-group]') as HTMLButtonElement;
    expect(load).not.toBeNull(); load.click();
    http.expectOne(`${root}/content/word-sets/9/group`).flush(envelope({ id: 9, collectionId: 1,
      draft: { expectedCollectionVersion: 8, groupKey: 'food', groupLabel: 'Food', groupSortOrder: 7 } }));
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    (fixture.nativeElement.querySelector('[data-admin-save-set-group]') as HTMLButtonElement).click();
    http.expectOne(`${root}/content/word-sets/9/group`).flush({}, { status, statusText: 'Rejected' });
    fixture.detectChanges(); expect(page.conflict()).toBe(status !== 422);
    expect((fixture.nativeElement.querySelector('[data-admin-auto-set-group]') as HTMLButtonElement).disabled).toBe(status !== 422);
    if (status !== 422) {
      page.load(0); http.expectOne((r) => r.url === `${root}/collections`).flush(envelope({ items: [], page: 0, size: 20,
        totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false })); expect(page.conflict()).toBe(true);
    }
    page.openWordSet(9); http.expectOne(`${root}/content/word-sets/9/metadata`).flush(envelope(wordSetContent(9)));
    fixture.detectChanges(); expect(fixture.nativeElement.querySelector('[data-admin-save-set-group]')).toBeNull();
    http.expectNone((r) => r.method === 'PUT'); http.verify();
  });

  it('rejects stale group reads and guards account changes and pending logout', async () => {
    const { page, http, fixture, authRevision, isAuthenticated } = await setup();
    page.openWordSet(9); http.expectOne(`${root}/content/word-sets/9/metadata`).flush(envelope(wordSetContent(8)));
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    let load = fixture.nativeElement.querySelector('[data-admin-load-set-group]') as HTMLButtonElement;
    expect(load).not.toBeNull(); load.click();
    http.expectOne(`${root}/content/word-sets/9/group`).flush(envelope({ id: 9, collectionId: 1,
      draft: { expectedCollectionVersion: 9, groupKey: null, groupLabel: null, groupSortOrder: null } }));
    fixture.detectChanges(); expect(page.conflict()).toBe(true); http.expectNone((r) => r.method === 'PUT');
    page.openWordSet(9); http.expectOne(`${root}/content/word-sets/9/metadata`).flush(envelope(wordSetContent(9)));
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    load = fixture.nativeElement.querySelector('[data-admin-load-set-group]') as HTMLButtonElement;
    authRevision.set(1); load.click(); http.expectNone((r) => r.url.endsWith('/group'));
    fixture.detectChanges(); http.expectOne((r) => r.url === `${root}/collections`).flush(envelope({ items: [], page: 0, size: 20,
      totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false }));
    page.openWordSet(9); http.expectOne(`${root}/content/word-sets/9/metadata`).flush(envelope(wordSetContent(10)));
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    (fixture.nativeElement.querySelector('[data-admin-load-set-group]') as HTMLButtonElement).click();
    http.expectOne(`${root}/content/word-sets/9/group`).flush(envelope({ id: 9, collectionId: 1,
      draft: { expectedCollectionVersion: 10, groupKey: null, groupLabel: null, groupSortOrder: null } }));
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    (fixture.nativeElement.querySelector('[data-admin-auto-set-group]') as HTMLButtonElement).click();
    const pending = http.expectOne(`${root}/content/word-sets/9/group`);
    isAuthenticated.set(false); authRevision.set(2); fixture.detectChanges();
    expect(pending.cancelled).toBe(true); expect(page.wordSet()).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-admin-auto-set-group]')).toBeNull(); http.verify();
  });
  it('loads CEFR separately and saves or clears it with the loaded revision and authoritative metadata reload', async () => {
    const { page, http, fixture } = await setup();
    for (const [index, level] of ['B2', null].entries()) {
      page.openWordSet(9); http.expectOne(`${root}/content/word-sets/9/metadata`).flush(envelope(wordSetContent(8 + index)));
      fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
      const load = fixture.nativeElement.querySelector('[data-admin-load-set-level]') as HTMLButtonElement;
      expect(load).not.toBeNull(); load.click();
      http.expectOne(`${root}/content/word-sets/9/level`).flush(envelope({ id: 9, collectionId: 1,
        draft: { expectedCollectionVersion: 8 + index, cefrLevel: 'A1' } }));
      fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
      const choice = fixture.nativeElement.querySelector(`#admin-set-level-${level ?? 'none'}`) as HTMLInputElement;
      expect(choice).not.toBeNull(); choice.click(); fixture.detectChanges(); await fixture.whenStable();
      expect(choice.checked).toBe(true);
      const save = fixture.nativeElement.querySelector('[data-admin-save-set-level]') as HTMLButtonElement;
      expect(save.classList.contains('p-button')).toBe(true); save.click(); fixture.detectChanges();
      const pending = http.expectOne(`${root}/content/word-sets/9/level`);
      expect(pending.request.method).toBe('PUT');
      expect(pending.request.body).toEqual({ expectedCollectionVersion: 8 + index, cefrLevel: level });
      save.click(); page.saveWordSet(); page.moveWordSet('UP'); page.openCollection(1);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      fixture.detectChanges(); expect(page.wordSet()?.id).toBe(9); expect(pending.cancelled).toBe(false); http.expectNone(() => true);
      pending.flush(envelope({ id: 9, collectionId: 1, draft: { expectedCollectionVersion: 9 + index, cefrLevel: level } }));
      expect(page.wordSet()).toBeNull();
      http.expectOne((r) => r.url === `${root}/collections`).flush(envelope({ items: [], page: 0, size: 20,
        totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false }));
      http.expectOne((r) => r.url === `${root}/content/collections/1/word-sets`).flush(envelope({ items: [], page: 0, size: 20,
        totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false }));
      http.expectOne(`${root}/content/word-sets/9/metadata`).flush(envelope(wordSetContent(9 + index)));
      expect(page.wordSet()?.draft.expectedCollectionVersion).toBe(9 + index);
    }
    http.verify();
  });

  it.each([422, 0, 408, 409, 503])('guards CEFR replay after status %s until fresh metadata', async (status) => {
    const { page, http, fixture } = await setup();
    page.openWordSet(9); http.expectOne(`${root}/content/word-sets/9/metadata`).flush(envelope(wordSetContent(8)));
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    const load = fixture.nativeElement.querySelector('[data-admin-load-set-level]') as HTMLButtonElement;
    expect(load).not.toBeNull(); load.click();
    http.expectOne(`${root}/content/word-sets/9/level`).flush(envelope({ id: 9, collectionId: 1,
      draft: { expectedCollectionVersion: 8, cefrLevel: null } }));
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    (fixture.nativeElement.querySelector('[data-admin-save-set-level]') as HTMLButtonElement).click();
    http.expectOne(`${root}/content/word-sets/9/level`).flush({}, { status, statusText: 'Rejected' });
    fixture.detectChanges(); expect(page.conflict()).toBe(status !== 422);
    expect((fixture.nativeElement.querySelector('[data-admin-save-set-level]') as HTMLButtonElement).disabled).toBe(status !== 422);
    if (status !== 422) {
      page.load(0); http.expectOne((r) => r.url === `${root}/collections`).flush(envelope({ items: [], page: 0, size: 20,
        totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false }));
      expect(page.conflict()).toBe(true);
    }
    page.openWordSet(9); http.expectOne(`${root}/content/word-sets/9/metadata`).flush(envelope(wordSetContent(9)));
    fixture.detectChanges(); expect(fixture.nativeElement.querySelector('[data-admin-save-set-level]')).toBeNull();
    http.expectNone((r) => r.method === 'PUT'); http.verify();
  });

  it('rejects stale CEFR reads and isolates pre-effect account changes and pending logout', async () => {
    const { page, http, fixture, authRevision, isAuthenticated } = await setup();
    page.openWordSet(9); http.expectOne(`${root}/content/word-sets/9/metadata`).flush(envelope(wordSetContent(8)));
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    let load = fixture.nativeElement.querySelector('[data-admin-load-set-level]') as HTMLButtonElement;
    expect(load).not.toBeNull(); load.click();
    http.expectOne(`${root}/content/word-sets/9/level`).flush(envelope({ id: 9, collectionId: 1,
      draft: { expectedCollectionVersion: 9, cefrLevel: 'A1' } }));
    fixture.detectChanges(); expect(page.conflict()).toBe(true); http.expectNone((r) => r.method === 'PUT');
    page.openWordSet(9); http.expectOne(`${root}/content/word-sets/9/metadata`).flush(envelope(wordSetContent(9)));
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    load = fixture.nativeElement.querySelector('[data-admin-load-set-level]') as HTMLButtonElement;
    authRevision.set(1); load.click(); http.expectNone((r) => r.url.endsWith('/level'));
    fixture.detectChanges(); http.expectOne((r) => r.url === `${root}/collections`).flush(envelope({ items: [], page: 0, size: 20,
      totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false }));
    page.openWordSet(9); http.expectOne(`${root}/content/word-sets/9/metadata`).flush(envelope(wordSetContent(10)));
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    (fixture.nativeElement.querySelector('[data-admin-load-set-level]') as HTMLButtonElement).click();
    http.expectOne(`${root}/content/word-sets/9/level`).flush(envelope({ id: 9, collectionId: 1,
      draft: { expectedCollectionVersion: 10, cefrLevel: null } }));
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    (fixture.nativeElement.querySelector('[data-admin-save-set-level]') as HTMLButtonElement).click();
    const pending = http.expectOne(`${root}/content/word-sets/9/level`);
    isAuthenticated.set(false); authRevision.set(2); fixture.detectChanges();
    expect(pending.cancelled).toBe(true); expect(page.wordSet()).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-admin-save-set-level]')).toBeNull(); http.verify();
  });
  it('moves word sets in either direction using loaded version and authoritative reload without optimistic swapping', async () => {
    const { page, http, fixture } = await setup();
    for (const [index, direction] of ['UP', 'DOWN'].entries()) {
      page.openWordSet(9); http.expectOne(`${root}/content/word-sets/9/metadata`).flush(envelope(wordSetContent(8 + index)));
      fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
      const button = fixture.nativeElement.querySelector(`[data-admin-move-set="${direction}"]`) as HTMLButtonElement;
      expect(button).not.toBeNull(); expect(button.classList.contains('p-button')).toBe(true);
      button.click(); fixture.detectChanges();
      const request = http.expectOne(`${root}/content/word-sets/9/order`);
      expect(request.request.method).toBe('PUT');
      expect(request.request.body).toEqual({ expectedCollectionVersion: 8 + index, direction });
      button.click(); page.saveWordSet(); page.createWord(); page.openCollection(1);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      fixture.detectChanges(); expect(page.wordSet()?.id).toBe(9); expect(request.cancelled).toBe(false);
      http.expectNone(() => true);
      request.flush(envelope({ id: 9, collectionId: 1, collectionVersion: 9 + index, displayOrder: -2 }));
      expect(page.wordSet()).toBeNull(); expect(page.setRows()).toBeNull();
      http.expectOne((r) => r.url === `${root}/collections`).flush(envelope({ items: [], page: 0, size: 20,
        totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false }));
      http.expectOne((r) => r.url === `${root}/content/collections/1/word-sets`).flush(envelope({
        items: [{ id: 9, name: 'Server order', description: null, displayOrder: -2 }], page: 0, size: 20,
        totalElements: 1, totalPages: 1, hasNext: false, hasPrevious: false }));
      http.expectOne(`${root}/content/word-sets/9/metadata`).flush(envelope(wordSetContent(9 + index)));
      expect(page.wordSet()?.draft.expectedCollectionVersion).toBe(9 + index);
      expect(page.setRows()?.items[0].displayOrder).toBe(-2);
    }
    http.verify();
  });

  it('retains ordering eligibility errors and blocks uncertain replay until fresh metadata', async () => {
    const { page, http, fixture } = await setup();
    for (const status of [422, 0, 408, 409, 503]) {
      page.openWordSet(9); http.expectOne(`${root}/content/word-sets/9/metadata`).flush(envelope(wordSetContent(8)));
      fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
      const button = fixture.nativeElement.querySelector('[data-admin-move-set="UP"]') as HTMLButtonElement;
      expect(button).not.toBeNull(); button.click();
      http.expectOne(`${root}/content/word-sets/9/order`).flush({}, { status, statusText: 'Rejected' });
      fixture.detectChanges(); expect(page.wordSet()?.id).toBe(9); expect(page.conflict()).toBe(status !== 422);
      expect(page.error()).toBe(status === 422 ? 'adminVocab.moveSetRejected' : status === 409 ? 'adminVocab.conflict' : 'adminVocab.error');
      expect((fixture.nativeElement.querySelector('[data-admin-move-set="DOWN"]') as HTMLButtonElement).disabled).toBe(status !== 422);
      http.expectNone((r) => r.method === 'PUT');
      if (status !== 422) {
        page.load(0); http.expectOne((r) => r.url === `${root}/collections`).flush(envelope({ items: [], page: 0, size: 20,
          totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false }));
        expect(page.conflict()).toBe(true);
      }
    }
    http.verify();
  });

  it('isolates ordering from pre-effect identity changes and cancels a pending reorder on logout', async () => {
    const { page, http, fixture, authRevision, isAuthenticated } = await setup();
    page.openWordSet(9); http.expectOne(`${root}/content/word-sets/9/metadata`).flush(envelope(wordSetContent(8)));
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    const button = fixture.nativeElement.querySelector('[data-admin-move-set="UP"]') as HTMLButtonElement;
    expect(button).not.toBeNull(); authRevision.set(1); button.click(); http.expectNone((r) => r.method === 'PUT');
    fixture.detectChanges(); http.expectOne((r) => r.url === `${root}/collections`).flush(envelope({ items: [], page: 0, size: 20,
      totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false }));
    page.openWordSet(9); http.expectOne(`${root}/content/word-sets/9/metadata`).flush(envelope(wordSetContent(9)));
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    (fixture.nativeElement.querySelector('[data-admin-move-set="DOWN"]') as HTMLButtonElement).click();
    const pending = http.expectOne(`${root}/content/word-sets/9/order`);
    isAuthenticated.set(false); authRevision.set(2); fixture.detectChanges();
    expect(pending.cancelled).toBe(true); expect(page.wordSet()).toBeNull(); expect(page.setRows()).toBeNull(); http.verify();
  });
  it('confirms empty collection deletion using loaded version and refreshes catalog only after acknowledgment', async () => {
    const { page, http, fixture } = await setup();
    page.openCollection(1); http.expectOne(`${root}/content/collections/1/metadata`).flush(envelope(collectionContent(8)));
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    const start = fixture.nativeElement.querySelector('[data-admin-delete-empty-collection]') as HTMLButtonElement;
    expect(start).not.toBeNull(); start.click(); fixture.detectChanges();
    const confirm = fixture.nativeElement.querySelector('app-admin-confirm-dialog') as HTMLElement;
    expect(confirm.textContent).toContain('adminVocab.deleteEmptyCollectionWarning');
    const buttons = confirm.querySelectorAll<HTMLButtonElement>('button');
    buttons[buttons.length - 1].click(); fixture.detectChanges();
    const request = http.expectOne((r) => r.url === `${root}/content/collections/1`);
    expect(request.request.method).toBe('DELETE'); expect(request.request.params.keys()).toEqual(['expectedVersion']);
    expect(request.request.params.get('expectedVersion')).toBe('8'); expect(request.request.body).toBeNull();
    buttons[buttons.length - 1].click(); page.saveCollection(); page.createWordSet(); page.browseWordSets(1); page.openWordSet(9);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    fixture.detectChanges(); expect(fixture.nativeElement.querySelector('app-admin-confirm-dialog')).not.toBeNull();
    expect(request.cancelled).toBe(false); expect(page.collection()?.id).toBe(1);
    http.expectNone(() => true);
    request.flush(envelope({ id: 1, deletedVersion: 8 })); fixture.detectChanges();
    expect(page.collection()).toBeNull(); expect(fixture.nativeElement.querySelector('app-admin-confirm-dialog')).toBeNull();
    http.expectOne((r) => r.url === `${root}/collections`).flush(envelope({ items: [], page: 0, size: 20,
      totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false }));
    expect(page.catalog()?.totalElements).toBe(0); expect(page.setCollectionId()).toBeNull();
    expect(page.selectedCollectionId()).toBeNull(); http.verify();
  });

  it.each([422, 0, 408, 409, 503])(
    'cancels collection deletion and requires fresh metadata after status %s without automatic replay', async (status) => {
      const { page, http, fixture } = await setup();
      page.openCollection(1); http.expectOne(`${root}/content/collections/1/metadata`).flush(envelope(collectionContent(8)));
      fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
      const start = fixture.nativeElement.querySelector('[data-admin-delete-empty-collection]') as HTMLButtonElement;
      expect(start).not.toBeNull(); start.click(); fixture.detectChanges();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      fixture.detectChanges(); expect(fixture.nativeElement.querySelector('app-admin-confirm-dialog')).toBeNull();
      expect(page.collection()?.id).toBe(1); http.expectNone((r) => r.method === 'DELETE');
      (fixture.nativeElement.querySelector('[data-admin-delete-empty-collection]') as HTMLButtonElement).click(); fixture.detectChanges();
      const buttons = fixture.nativeElement.querySelectorAll('app-admin-confirm-dialog button') as NodeListOf<HTMLButtonElement>;
      buttons[buttons.length - 1].click();
      http.expectOne((r) => r.method === 'DELETE').flush({}, { status, statusText: 'Rejected' });
      fixture.detectChanges(); expect(page.collection()?.id).toBe(1); expect(page.conflict()).toBe(status !== 422);
      expect(page.error()).toBe(status === 422 ? 'adminVocab.deleteEmptyCollectionRejected' : status === 409 ? 'adminVocab.conflict' : 'adminVocab.error');
      expect((fixture.nativeElement.querySelector('[data-admin-delete-empty-collection]') as HTMLButtonElement).disabled).toBe(status !== 422);
      expect(fixture.nativeElement.querySelector('app-admin-confirm-dialog')).toBeNull();
      http.expectNone((r) => r.method === 'DELETE');
      if (status !== 422) {
        page.load(0); http.expectOne((r) => r.url === `${root}/collections`).flush(envelope({ items: [], page: 0, size: 20,
          totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false }));
        expect(page.conflict()).toBe(true);
      }
      page.openCollection(1); http.expectOne(`${root}/content/collections/1/metadata`).flush(envelope(collectionContent(9)));
      expect(page.conflict()).toBe(false);
      expect(page.collection()?.draft.expectedVersion).toBe(9);
      http.expectNone((r) => r.method === 'DELETE'); http.verify();
    },
  );

  it('keeps collection deletion editable for known WRITES_DISABLED using fresh metadata version', async () => {
    const { page, http, fixture } = await setup();
    page.openCollection(1); http.expectOne(`${root}/content/collections/1/metadata`).flush(envelope(collectionContent(9)));
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    (fixture.nativeElement.querySelector('[data-admin-delete-empty-collection]') as HTMLButtonElement).click(); fixture.detectChanges();
    const buttons = fixture.nativeElement.querySelectorAll('app-admin-confirm-dialog button') as NodeListOf<HTMLButtonElement>;
    buttons[buttons.length - 1].click(); const request = http.expectOne((r) => r.method === 'DELETE');
    expect(request.request.params.get('expectedVersion')).toBe('9');
    request.flush({}, { status: 503, statusText: 'Disabled', headers: { 'X-Domain-Code': 'WRITES_DISABLED' } });
    fixture.detectChanges(); expect(page.conflict()).toBe(false); expect(page.error()).toBe('adminVocab.disabled');
    expect(page.collection()?.id).toBe(1); http.verify();
  });

  it('guards collection deletion against pre-effect account change and cancels pending deletion on logout', async () => {
    const { page, http, fixture, authRevision, isAuthenticated } = await setup();
    page.openCollection(1); http.expectOne(`${root}/content/collections/1/metadata`).flush(envelope(collectionContent(8)));
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    const start = fixture.nativeElement.querySelector('[data-admin-delete-empty-collection]') as HTMLButtonElement;
    expect(start).not.toBeNull(); start.click(); fixture.detectChanges();
    const buttons = fixture.nativeElement.querySelectorAll('app-admin-confirm-dialog button') as NodeListOf<HTMLButtonElement>;
    authRevision.set(1); buttons[buttons.length - 1].click(); http.expectNone((r) => r.method === 'DELETE');
    fixture.detectChanges(); http.expectOne((r) => r.url === `${root}/collections`).flush(envelope({ items: [], page: 0, size: 20,
      totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false }));
    expect(fixture.nativeElement.querySelector('app-admin-confirm-dialog')).toBeNull(); expect(page.collection()).toBeNull();
    page.openCollection(1); http.expectOne(`${root}/content/collections/1/metadata`).flush(envelope(collectionContent(9)));
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    (fixture.nativeElement.querySelector('[data-admin-delete-empty-collection]') as HTMLButtonElement).click(); fixture.detectChanges();
    const current = fixture.nativeElement.querySelectorAll('app-admin-confirm-dialog button') as NodeListOf<HTMLButtonElement>;
    current[current.length - 1].click(); const pending = http.expectOne((r) => r.method === 'DELETE');
    isAuthenticated.set(false); authRevision.set(2); fixture.detectChanges();
    expect(pending.cancelled).toBe(true); expect(page.collection()).toBeNull();
    expect(fixture.nativeElement.querySelector('app-admin-confirm-dialog')).toBeNull(); http.verify();
  });
  it('confirms empty-set deletion with loaded parent version, blocks pending Escape and reloads authoritative lists', async () => {
    const { page, http, fixture } = await setup();
    page.browseWordSets(1);
    http.expectOne((r) => r.url === `${root}/content/collections/1/word-sets`).flush(envelope({
      items: [{ id: 9, name: 'Unit', description: null, displayOrder: 1 }], page: 0, size: 20,
      totalElements: 1, totalPages: 1, hasNext: false, hasPrevious: false }));
    page.openWordSet(9); http.expectOne(`${root}/content/word-sets/9/metadata`).flush(envelope(wordSetContent(8)));
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    const start = fixture.nativeElement.querySelector('[data-admin-delete-empty-set]') as HTMLButtonElement;
    expect(start).not.toBeNull(); start.click(); fixture.detectChanges();
    const confirm = fixture.nativeElement.querySelector('app-admin-confirm-dialog') as HTMLElement;
    expect(confirm).not.toBeNull(); expect(confirm.textContent).toContain('adminVocab.deleteEmptySetWarning');
    const buttons = confirm.querySelectorAll<HTMLButtonElement>('button');
    buttons[buttons.length - 1].click(); fixture.detectChanges();
    const request = http.expectOne((r) => r.url === `${root}/content/word-sets/9`);
    expect(request.request.method).toBe('DELETE'); expect(request.request.params.keys()).toEqual(['expectedCollectionVersion']);
    expect(request.request.params.get('expectedCollectionVersion')).toBe('8'); expect(request.request.body).toBeNull();
    buttons[buttons.length - 1].click(); page.saveWordSet(); page.openCollection(1); page.createWord();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    fixture.detectChanges(); expect(fixture.nativeElement.querySelector('app-admin-confirm-dialog')).not.toBeNull();
    expect(request.cancelled).toBe(false); expect(page.wordSet()?.id).toBe(9);
    http.expectNone((r) => r.method !== 'GET');
    request.flush(envelope({ id: 9, collectionId: 1, collectionVersion: 9 })); fixture.detectChanges();
    expect(page.wordSet()).toBeNull(); expect(fixture.nativeElement.querySelector('app-admin-confirm-dialog')).toBeNull();
    http.expectOne((r) => r.url === `${root}/collections`).flush(envelope({ items: [], page: 0, size: 20,
      totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false }));
    http.expectOne((r) => r.url === `${root}/content/collections/1/word-sets`).flush(envelope({ items: [], page: 0, size: 20,
      totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false }));
    expect(page.setRows()?.totalElements).toBe(0); http.verify();
  });

  it('cancels deletion without a write and retains uncertain deletion guard until fresh metadata is loaded', async () => {
    const { page, http, fixture } = await setup();
    for (const status of [422, 0, 408, 409, 503]) {
      page.openWordSet(9); http.expectOne(`${root}/content/word-sets/9/metadata`).flush(envelope(wordSetContent(8)));
      fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
      const start = fixture.nativeElement.querySelector('[data-admin-delete-empty-set]') as HTMLButtonElement;
      expect(start).not.toBeNull(); start.click(); fixture.detectChanges();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      fixture.detectChanges(); expect(fixture.nativeElement.querySelector('app-admin-confirm-dialog')).toBeNull();
      expect(page.wordSet()?.id).toBe(9); http.expectNone((r) => r.method === 'DELETE');
      (fixture.nativeElement.querySelector('[data-admin-delete-empty-set]') as HTMLButtonElement).click(); fixture.detectChanges();
      const buttons = fixture.nativeElement.querySelectorAll('app-admin-confirm-dialog button') as NodeListOf<HTMLButtonElement>;
      buttons[buttons.length - 1].click();
      http.expectOne((r) => r.method === 'DELETE').flush({}, { status, statusText: 'Rejected' });
      fixture.detectChanges(); expect(page.wordSet()?.id).toBe(9);
      expect(page.conflict()).toBe(status !== 422);
      expect((fixture.nativeElement.querySelector('[data-admin-delete-empty-set]') as HTMLButtonElement).disabled).toBe(status !== 422);
      expect(fixture.nativeElement.querySelector('app-admin-confirm-dialog')).toBeNull();
      http.expectNone((r) => r.method === 'DELETE');
    }
    http.verify();
  });

  it('isolates deletion confirmation from pre-effect identity changes and cancels a pending delete on logout', async () => {
    const { page, http, fixture, authRevision, isAuthenticated } = await setup();
    page.openWordSet(9); http.expectOne(`${root}/content/word-sets/9/metadata`).flush(envelope(wordSetContent(8)));
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    const start = fixture.nativeElement.querySelector('[data-admin-delete-empty-set]') as HTMLButtonElement;
    expect(start).not.toBeNull(); start.click(); fixture.detectChanges();
    const buttons = fixture.nativeElement.querySelectorAll('app-admin-confirm-dialog button') as NodeListOf<HTMLButtonElement>;
    authRevision.set(1); buttons[buttons.length - 1].click(); http.expectNone((r) => r.method === 'DELETE');
    fixture.detectChanges(); http.expectOne((r) => r.url === `${root}/collections`).flush(envelope({ items: [], page: 0, size: 20,
      totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false }));
    expect(fixture.nativeElement.querySelector('app-admin-confirm-dialog')).toBeNull(); expect(page.wordSet()).toBeNull();
    page.openWordSet(9); http.expectOne(`${root}/content/word-sets/9/metadata`).flush(envelope(wordSetContent(9)));
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    (fixture.nativeElement.querySelector('[data-admin-delete-empty-set]') as HTMLButtonElement).click(); fixture.detectChanges();
    const current = fixture.nativeElement.querySelectorAll('app-admin-confirm-dialog button') as NodeListOf<HTMLButtonElement>;
    current[current.length - 1].click(); const pending = http.expectOne((r) => r.method === 'DELETE');
    isAuthenticated.set(false); authRevision.set(2); fixture.detectChanges();
    expect(pending.cancelled).toBe(true); expect(page.wordSet()).toBeNull();
    expect(fixture.nativeElement.querySelector('app-admin-confirm-dialog')).toBeNull(); http.verify();
  });

  it('retains the uncertain collection barrier across Escape reopen and successful catalog GET for network and conflict outcomes', async () => {
    const { page, http, fixture } = await setup();
    for (const status of [0, 408, 409]) {
      await openCollectionCreation(fixture); await fillCollectionCreation(fixture, 'Uncertain collection');
      (fixture.nativeElement.querySelector('#admin-create-access-free') as HTMLInputElement).click();
      fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
      (fixture.nativeElement.querySelector('[data-admin-create-collection]') as HTMLButtonElement).click();
      http.expectOne(`${root}/content/collections`).flush({}, { status, statusText: 'Uncertain' });
      fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
      expect(page.collectionCreateUncertain()).toBe(true);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      fixture.detectChanges(); expect(fixture.nativeElement.querySelector('#admin-create-collection-name')).toBeNull();
      page.load(0);
      http.expectOne((r) => r.url === `${root}/collections`).flush(envelope({ items: [], page: 0, size: 20,
        totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false }));
      await openCollectionCreation(fixture);
      expect((fixture.nativeElement.querySelector('#admin-create-collection-name') as HTMLInputElement).disabled).toBe(true);
      expect((fixture.nativeElement.querySelector('[data-admin-create-collection]') as HTMLButtonElement).disabled).toBe(true);
      page.createCollection(); http.expectNone(`${root}/content/collections`);
      (fixture.nativeElement.querySelector('[data-admin-reset-create-collection]') as HTMLButtonElement).click();
      fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
      expect(page.collectionCreateUncertain()).toBe(false);
      expect((fixture.nativeElement.querySelector('#admin-create-access-free') as HTMLInputElement).checked).toBe(false);
      expect((fixture.nativeElement.querySelector('#admin-create-access-premium') as HTMLInputElement).checked).toBe(false);
      page.closeCollectionCreation(false);
    }
    http.verify();
  });

  it('keeps explicitly disabled creation editable with labelled library controls and exact optional field payloads', async () => {
    const { page, http, fixture } = await setup();
    await openCollectionCreation(fixture); await fillCollectionCreation(fixture, 'Name');
    const host = fixture.nativeElement as HTMLElement;
    const description = host.querySelector<HTMLTextAreaElement>('#admin-create-collection-description')!;
    const thumbnail = host.querySelector<HTMLInputElement>('#admin-create-collection-thumbnail')!;
    expect(description.classList.contains('p-textarea')).toBe(true); expect(description.maxLength).toBe(1000);
    expect(thumbnail.classList.contains('p-inputtext')).toBe(true); expect(thumbnail.maxLength).toBe(500);
    expect(thumbnail.type).toBe('url'); expect(description.closest('.field')).toBeNull();
    for (const id of ['admin-create-collection-name', 'admin-create-collection-description', 'admin-create-collection-thumbnail',
      'admin-create-access-free', 'admin-create-access-premium']) expect(host.querySelector(`label[for="${id}"]`)).not.toBeNull();
    const free = host.querySelector<HTMLInputElement>('#admin-create-access-free')!;
    expect(free.closest('.p-radiobutton')).not.toBeNull(); expect(free.closest('fieldset')?.querySelector('legend')).not.toBeNull();
    free.click(); description.value = '  Details  '; description.dispatchEvent(new Event('input', { bubbles: true }));
    thumbnail.value = 'https://example.com/image.png'; thumbnail.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    (host.querySelector('[data-admin-create-collection]') as HTMLButtonElement).click();
    const request = http.expectOne(`${root}/content/collections`);
    expect(request.request.body).toEqual({ name: 'Name', description: 'Details', thumbnailUrl: 'https://example.com/image.png', accessLevel: 'FREE' });
    request.flush({}, { status: 503, statusText: 'Disabled', headers: { 'X-Domain-Code': 'WRITES_DISABLED' } });
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    expect(page.collectionCreateUncertain()).toBe(false); expect(page.error()).toBe('adminVocab.disabled');
    expect((host.querySelector('[data-admin-create-collection]') as HTMLButtonElement).disabled).toBe(false);
    expect(description.value).toBe('  Details  '); expect(free.checked).toBe(true);
    http.expectNone(`${root}/content/collections`); fixture.destroy(); http.verify();
  });

  it('requires an explicit collection access choice and opens the authoritative new draft without client slug', async () => {
    const { page, http, fixture } = await setup();
    await openCollectionCreation(fixture);
    await fillCollectionCreation(fixture, '  New collection  ');
    const submit = fixture.nativeElement.querySelector('[data-admin-create-collection]') as HTMLButtonElement;
    expect(submit.classList.contains('p-button')).toBe(true); expect(submit.disabled).toBe(true);
    http.expectNone(`${root}/content/collections`);
    expect(fixture.nativeElement.querySelector('#admin-create-slug')).toBeNull();
    const premium = fixture.nativeElement.querySelector('#admin-create-access-premium') as HTMLInputElement;
    expect(premium.checked).toBe(false); premium.click();
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    expect(submit.disabled).toBe(false); submit.click(); submit.click();
    const request = http.expectOne(`${root}/content/collections`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ name: 'New collection', description: null, thumbnailUrl: null, accessLevel: 'PREMIUM' });
    request.flush(envelope({ id: 88, slug: 'new-collection-server', accessLevel: 'PREMIUM', published: false,
      draft: { expectedVersion: 1, name: 'Server collection', description: null, thumbnailUrl: null } }));
    expect(page.collection()?.id).toBe(88); expect(page.collection()?.draft.name).toBe('Server collection');
    http.expectOne((r) => r.url === `${root}/collections`).flush(envelope({ items: [], page: 0, size: 20,
      totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false }));
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#admin-create-set-name')).not.toBeNull(); http.verify();
  });

  it('keeps collection creation pending through Escape and permits known 422 correction', async () => {
    const { page, http, fixture } = await setup();
    await openCollectionCreation(fixture); await fillCollectionCreation(fixture, 'New collection');
    (fixture.nativeElement.querySelector('#admin-create-access-free') as HTMLInputElement).click();
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    (fixture.nativeElement.querySelector('[data-admin-create-collection]') as HTMLButtonElement).click();
    const request = http.expectOne(`${root}/content/collections`);
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect((fixture.nativeElement.querySelector('#admin-create-collection-name') as HTMLInputElement).disabled).toBe(true);
    expect(fixture.nativeElement.querySelector('[role="dialog"]')).not.toBeNull(); expect(request.cancelled).toBe(false);
    page.openCollection(1); http.expectNone(`${root}/content/collections/1/metadata`);
    request.flush({}, { status: 422, statusText: 'Rejected' });
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    const input = fixture.nativeElement.querySelector('#admin-create-collection-name') as HTMLInputElement;
    expect(input.disabled).toBe(false); expect(input.value).toBe('New collection');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    fixture.detectChanges(); expect(fixture.nativeElement.querySelector('#admin-create-collection-name')).toBeNull(); http.verify();
  });

  it('blocks uncertain collection replay until deliberate discard and clears private creation on logout', async () => {
    const { http, fixture, authRevision, isAuthenticated } = await setup();
    await openCollectionCreation(fixture); await fillCollectionCreation(fixture, 'Private collection');
    (fixture.nativeElement.querySelector('#admin-create-access-free') as HTMLInputElement).click();
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    (fixture.nativeElement.querySelector('[data-admin-create-collection]') as HTMLButtonElement).click();
    http.expectOne(`${root}/content/collections`).flush({}, { status: 503, statusText: 'Unknown' });
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    expect((fixture.nativeElement.querySelector('[data-admin-create-collection]') as HTMLButtonElement).disabled).toBe(true);
    const reset = fixture.nativeElement.querySelector('[data-admin-reset-create-collection]') as HTMLButtonElement;
    expect(reset).not.toBeNull(); reset.click();
    // Deliberate discard is not evidence that the first create stopped. It must not replay it.
    http.expectNone(`${root}/content/collections`);
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    expect((fixture.nativeElement.querySelector('#admin-create-collection-name') as HTMLInputElement).value).toBe('');
    expect((fixture.nativeElement.querySelector('#admin-create-access-free') as HTMLInputElement).checked).toBe(false);
    await fillCollectionCreation(fixture, 'Different collection');
    (fixture.nativeElement.querySelector('#admin-create-access-premium') as HTMLInputElement).click();
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    const submit = fixture.nativeElement.querySelector('[data-admin-create-collection]') as HTMLButtonElement;
    authRevision.update((v) => v + 1); submit.click(); http.expectNone(`${root}/content/collections`);
    fixture.detectChanges();
    http.expectOne((r) => r.url === `${root}/collections`).flush(envelope({ items: [], page: 0, size: 20,
      totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false }));
    await openCollectionCreation(fixture); await fillCollectionCreation(fixture, 'Pending private');
    (fixture.nativeElement.querySelector('#admin-create-access-free') as HTMLInputElement).click();
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    (fixture.nativeElement.querySelector('[data-admin-create-collection]') as HTMLButtonElement).click();
    const pending = http.expectOne(`${root}/content/collections`);
    isAuthenticated.set(false); authRevision.update((v) => v + 1); fixture.detectChanges();
    expect(pending.cancelled).toBe(true); expect(fixture.nativeElement.querySelector('#admin-create-collection-name')).toBeNull();
    http.verify();
  });

  it('searches and pages set discovery with literal query payloads and drops obsolete scope on retry', async () => {
    const { page, http, fixture } = await setup();
    page.browseWordSets(1, Number.NaN);
    const first = http.expectOne((r) => r.url === `${root}/content/collections/1/word-sets`);
    expect(first.request.params.get('page')).toBe('0');
    first.flush(envelope({ items: [], page: 0, size: 20, totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false }));
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    const search = fixture.nativeElement.querySelector('#vocab-admin-set-search') as HTMLInputElement;
    expect(search.classList.contains('p-inputtext')).toBe(true); expect(search.closest('.field')).toBeNull();
    expect(search.maxLength).toBe(255);
    search.value = '  50%  '; search.dispatchEvent(new Event('input')); fixture.detectChanges();
    search.closest('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    const filtered = http.expectOne((r) => r.url === `${root}/content/collections/1/word-sets`);
    expect(filtered.request.params.get('keyword')).toBe('50%'); expect(filtered.request.params.get('page')).toBe('0');
    filtered.flush(envelope({ items: [{ id: 9, name: '50%', description: null, displayOrder: 1 }],
      page: 0, size: 20, totalElements: 21, totalPages: 2, hasNext: true, hasPrevious: false }));
    fixture.detectChanges();
    const buttons = [...fixture.nativeElement.querySelectorAll('[data-admin-set-list] button')] as HTMLButtonElement[];
    buttons.at(-1)!.click();
    const next = http.expectOne((r) => r.url === `${root}/content/collections/1/word-sets`);
    expect(next.request.params.get('page')).toBe('1'); expect(next.request.params.get('keyword')).toBe('50%');
    page.browseWordSets(2); expect(next.cancelled).toBe(true);
    const replacement = http.expectOne((r) => r.url === `${root}/content/collections/2/word-sets`);
    expect(replacement.request.params.get('keyword')).toBe('');
    replacement.flush({}, { status: 503, statusText: 'Unavailable' });
    expect(page.setRows()).toBeNull(); expect(page.setsLoading()).toBe(false);
    page.browseWordSets(2);
    const retry = http.expectOne((r) => r.url === `${root}/content/collections/2/word-sets`);
    fixture.destroy(); expect(retry.cancelled).toBe(true); http.verify();
  });

  it('updates discovered set labels only from the authoritative metadata save response', async () => {
    const { page, http } = await setup();
    page.browseWordSets(1);
    http.expectOne((r) => r.url.endsWith('/collections/1/word-sets')).flush(envelope({
      items: [{ id: 9, name: 'Old', description: null, displayOrder: 1 }], page: 0, size: 20,
      totalElements: 1, totalPages: 1, hasNext: false, hasPrevious: false,
    }));
    page.openWordSet(9); http.expectOne(`${root}/content/word-sets/9/metadata`).flush(envelope(wordSetContent(8)));
    page.wordSet()!.draft.name = 'Client draft'; page.saveWordSet();
    expect(page.setRows()?.items[0].name).toBe('Old');
    http.expectOne(`${root}/content/word-sets/9/metadata`).flush(envelope({
      id: 9, collectionId: 1, draft: { expectedCollectionVersion: 9, name: 'Server name', description: 'Server description' },
    }));
    expect(page.setRows()?.items[0]).toEqual({ id: 9, name: 'Server name', description: 'Server description', displayOrder: 1 });
    http.verify();
  });
  it('browses empty word sets through the admin collection action and opens fresh metadata', async () => {
    const { page, http, fixture } = await setup();
    page.load(0);
    http.expectOne((r) => r.url === `${root}/collections`).flush(envelope({ items: [{ id: 1, name: 'Draft', isPublished: false }],
      page: 0, size: 20, totalElements: 1, totalPages: 1, hasNext: false, hasPrevious: false }));
    fixture.detectChanges();
    const browse = fixture.nativeElement.querySelector('[data-admin-browse-sets="1"]') as HTMLButtonElement;
    expect(browse).not.toBeNull(); expect(browse.classList.contains('p-button')).toBe(true); browse.click();
    const list = http.expectOne((r) => r.url === `${root}/content/collections/1/word-sets`);
    expect(list.request.params.get('page')).toBe('0'); expect(list.request.params.get('size')).toBe('20');
    list.flush(envelope({ items: [{ id: 9, name: 'Empty unit', description: null, displayOrder: 1 }],
      page: 0, size: 20, totalElements: 1, totalPages: 1, hasNext: false, hasPrevious: false }));
    fixture.detectChanges();
    const edit = fixture.nativeElement.querySelector('[data-admin-set-row="9"]') as HTMLButtonElement;
    expect(edit.classList.contains('p-button')).toBe(true); edit.click();
    http.expectOne(`${root}/content/word-sets/9/metadata`).flush(envelope(wordSetContent(8)));
    expect(page.wordSet()?.draft.expectedCollectionVersion).toBe(8);
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#admin-create-word')).not.toBeNull();
    http.verify();
  });

  it('cancels private set discovery on word-list switching and logout including pre-effect clicks', async () => {
    const { page, http, fixture, authRevision, isAuthenticated } = await setup();
    page.load(0);
    http.expectOne((r) => r.url === `${root}/collections`).flush(envelope({ items: [{ id: 1, name: 'Draft', isPublished: false }],
      page: 0, size: 20, totalElements: 1, totalPages: 1, hasNext: false, hasPrevious: false }));
    fixture.detectChanges();
    const browse = fixture.nativeElement.querySelector('[data-admin-browse-sets="1"]') as HTMLButtonElement;
    expect(browse).not.toBeNull(); browse.click();
    const old = http.expectOne((r) => r.url === `${root}/content/collections/1/word-sets`);
    page.browseWords(1); expect(old.cancelled).toBe(true);
    http.expectOne((r) => r.url === `${root}/content/collections/1/words`).flush(envelope({ items: [],
      page: 0, size: 20, totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false }));
    browse.click();
    const pending = http.expectOne((r) => r.url === `${root}/content/collections/1/word-sets`);
    isAuthenticated.set(false); authRevision.update((v) => v + 1); browse.click();
    http.expectNone((r) => r.url.endsWith('/word-sets'));
    fixture.detectChanges(); expect(pending.cancelled).toBe(true);
    expect(fixture.nativeElement.querySelector('[data-admin-set-list]')).toBeNull();
    fixture.destroy(); http.verify();
  });

  it('creates an empty word set with the loaded collection version and opens the authoritative result', async () => {
    const { page, http, fixture } = await setup();
    page.openCollection(1);
    http.expectOne(`${root}/content/collections/1/metadata`).flush(envelope(collectionContent(5)));
    await fillCreateSet(fixture, '  New unit  ', '  detail  ');
    const button = fixture.nativeElement.querySelector('[data-admin-create-set]') as HTMLButtonElement;
    expect(button.classList.contains('p-button')).toBe(true);
    button.click(); button.click();
    const request = http.expectOne(`${root}/content/collections/1/word-sets`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ expectedCollectionVersion: 5, name: 'New unit', description: 'detail' });
    request.flush(envelope({ id: 77, collectionId: 1, draft: { expectedCollectionVersion: 6, name: 'New unit', description: 'detail' } }));
    expect(page.collection()).toBeNull(); expect(page.wordSet()?.id).toBe(77);
    expect(page.wordSet()?.draft.expectedCollectionVersion).toBe(6);
    http.expectOne((r) => r.url === `${root}/collections`).flush(envelope({ items: [], page: 0, size: 20, totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false }));
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#admin-create-word')).not.toBeNull();
    http.verify();
  });

  it('keeps a pending set creation modal through Escape and permits known validation correction', async () => {
    const { page, http, fixture } = await setup();
    page.openCollection(1);
    http.expectOne(`${root}/content/collections/1/metadata`).flush(envelope(collectionContent()));
    await fillCreateSet(fixture, 'New unit', '');
    (fixture.nativeElement.querySelector('[data-admin-create-set]') as HTMLButtonElement).click();
    const request = http.expectOne(`${root}/content/collections/1/word-sets`);
    expect(request.request.body.description).toBeNull();
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(page.collection()).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[role="dialog"]')).not.toBeNull();
    expect((fixture.nativeElement.querySelector('#admin-create-set-name') as HTMLInputElement).disabled).toBe(true);
    expect(request.cancelled).toBe(false);
    page.saveCollection(); http.expectNone((r) => r.method === 'PUT' || r.method === 'POST');
    request.flush({}, { status: 422, statusText: 'Rejected' });
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    expect(page.conflict()).toBe(false);
    expect((fixture.nativeElement.querySelector('#admin-create-set-name') as HTMLInputElement).disabled).toBe(false);
    expect((fixture.nativeElement.querySelector('#admin-create-set-name') as HTMLInputElement).value).toBe('New unit');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    fixture.detectChanges(); expect(page.collection()).toBeNull(); http.verify();
  });

  it('requires collection reload after uncertain set creation and discards the old draft', async () => {
    const { page, http, fixture } = await setup();
    for (const status of [0, 408, 409, 503]) {
      page.openCollection(1);
      http.expectOne(`${root}/content/collections/1/metadata`).flush(envelope(collectionContent(7)));
      await fillCreateSet(fixture, 'New unit', 'detail');
      (fixture.nativeElement.querySelector('[data-admin-create-set]') as HTMLButtonElement).click();
      const request = http.expectOne(`${root}/content/collections/1/word-sets`);
      if (status === 0) request.error(new ProgressEvent('network'));
      else request.flush({}, { status, statusText: 'Uncertain' });
      fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
      expect(page.conflict()).toBe(true);
      const button = fixture.nativeElement.querySelector('[data-admin-create-set]') as HTMLButtonElement;
      expect(button.disabled).toBe(true); button.click(); http.expectNone((r) => r.method === 'POST');
      page.openCollection(1);
      http.expectOne(`${root}/content/collections/1/metadata`).flush(envelope(collectionContent(8)));
      fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
      expect((fixture.nativeElement.querySelector('#admin-create-set-name') as HTMLInputElement).value).toBe('');
      expect((fixture.nativeElement.querySelector('[data-admin-create-set]') as HTMLButtonElement).disabled).toBe(true);
    }
    http.verify();
  });

  it('blocks pre-effect set creation and cancels its local request on logout without retaining private drafts', async () => {
    const { page, http, fixture, authRevision, isAuthenticated } = await setup();
    page.openCollection(1);
    http.expectOne(`${root}/content/collections/1/metadata`).flush(envelope(collectionContent()));
    await fillCreateSet(fixture, 'New unit', 'detail');
    const button = fixture.nativeElement.querySelector('[data-admin-create-set]') as HTMLButtonElement;
    authRevision.update((v) => v + 1); button.click(); http.expectNone((r) => r.method === 'POST');
    fixture.detectChanges();
    http.expectOne((r) => r.url === `${root}/collections`).flush(envelope({ items: [], page: 0, size: 20, totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false }));
    page.openCollection(1);
    http.expectOne(`${root}/content/collections/1/metadata`).flush(envelope(collectionContent()));
    await fillCreateSet(fixture, 'New unit', 'detail');
    (fixture.nativeElement.querySelector('[data-admin-create-set]') as HTMLButtonElement).click();
    const request = http.expectOne(`${root}/content/collections/1/word-sets`);
    isAuthenticated.set(false); authRevision.update((v) => v + 1); fixture.detectChanges();
    expect(request.cancelled).toBe(true); expect(page.collection()).toBeNull(); expect(page.wordSet()).toBeNull();
    fixture.destroy(); http.verify();
  });
  it('creates a core word in an opened set with the server parent version and authoritative result', async () => {
    const { page, http, fixture } = await setup();
    page.openWordSet(9);
    http.expectOne(`${root}/content/word-sets/9/metadata`).flush(envelope(wordSetContent(5)));
    await fillCreateWord(fixture, ' pear ', ' fruit ');
    const button = fixture.nativeElement.querySelector('[data-admin-create-word]') as HTMLButtonElement;
    expect(button.classList.contains('p-button')).toBe(true);
    button.click(); button.click();
    const request = http.expectOne(`${root}/content/word-sets/9/words`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ expectedCollectionVersion: 5, word: 'pear', meaning: 'fruit' });
    request.flush(envelope({ id: 77, collectionId: 1, draft: { ...draft, expectedVersion: 1, word: 'pear' } }));
    expect(page.wordSet()).toBeNull();
    expect(page.word()?.id).toBe(77);
    expect(page.word()?.draft.expectedVersion).toBe(1);
    expect(page.word()?.draft.word).toBe('pear');
    http.expectOne((r) => r.url === `${root}/collections`).flush(envelope({ items: [], page: 0, size: 20, totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false }));
    http.verify();
  });

  it('retains the actual modal and one pending create through Escape, then allows known validation correction', async () => {
    const { page, http, fixture } = await setup();
    page.openWordSet(9);
    http.expectOne(`${root}/content/word-sets/9/metadata`).flush(envelope(wordSetContent()));
    await fillCreateWord(fixture, 'pear', 'fruit');
    (fixture.nativeElement.querySelector('[data-admin-create-word]') as HTMLButtonElement).click();
    const request = http.expectOne(`${root}/content/word-sets/9/words`);
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="dialog"]')).not.toBeNull();
    expect((fixture.nativeElement.querySelector('#admin-create-word') as HTMLInputElement).disabled).toBe(true);
    expect(request.cancelled).toBe(false);
    page.saveWordSet(); http.expectNone((r) => r.method === 'PUT' || r.method === 'POST');
    request.flush({}, { status: 422, statusText: 'Rejected' });
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    expect(page.conflict()).toBe(false);
    expect((fixture.nativeElement.querySelector('#admin-create-word') as HTMLInputElement).disabled).toBe(false);
    expect((fixture.nativeElement.querySelector('#admin-create-word') as HTMLInputElement).value).toBe('pear');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    fixture.detectChanges(); expect(page.wordSet()).toBeNull();
    http.verify();
  });

  it('blocks uncertain creation retries until set metadata is reloaded and discards the uncertain draft', async () => {
    const { page, http, fixture } = await setup();
    for (const status of [0, 408, 409, 503]) {
      page.openWordSet(9);
      http.expectOne(`${root}/content/word-sets/9/metadata`).flush(envelope(wordSetContent(7)));
      await fillCreateWord(fixture, 'pear', 'fruit');
      (fixture.nativeElement.querySelector('[data-admin-create-word]') as HTMLButtonElement).click();
      const request = http.expectOne(`${root}/content/word-sets/9/words`);
      if (status === 0) request.error(new ProgressEvent('network'));
      else request.flush({}, { status, statusText: 'Uncertain' });
      fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
      expect(page.conflict()).toBe(true);
      const button = fixture.nativeElement.querySelector('[data-admin-create-word]') as HTMLButtonElement;
      expect(button.disabled).toBe(true); button.click();
      http.expectNone((r) => r.method === 'POST');
      page.openWordSet(9);
      http.expectOne(`${root}/content/word-sets/9/metadata`).flush(envelope(wordSetContent(8)));
      fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
      expect((fixture.nativeElement.querySelector('#admin-create-word') as HTMLInputElement).value).toBe('');
      expect((fixture.nativeElement.querySelector('[data-admin-create-word]') as HTMLButtonElement).disabled).toBe(true);
    }
    http.verify();
  });

  it('blocks creation before an account effect and cancels a pending create on logout', async () => {
    const { page, http, fixture, authRevision, isAuthenticated } = await setup();
    page.openWordSet(9);
    http.expectOne(`${root}/content/word-sets/9/metadata`).flush(envelope(wordSetContent()));
    await fillCreateWord(fixture, 'pear', 'fruit');
    const button = fixture.nativeElement.querySelector('[data-admin-create-word]') as HTMLButtonElement;
    authRevision.update((v) => v + 1); button.click();
    http.expectNone((r) => r.method === 'POST');
    fixture.detectChanges();
    http.expectOne((r) => r.url === `${root}/collections`).flush(envelope({ items: [], page: 0, size: 20, totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false }));
    page.openWordSet(9);
    http.expectOne(`${root}/content/word-sets/9/metadata`).flush(envelope(wordSetContent()));
    await fillCreateWord(fixture, 'pear', 'fruit');
    (fixture.nativeElement.querySelector('[data-admin-create-word]') as HTMLButtonElement).click();
    const request = http.expectOne(`${root}/content/word-sets/9/words`);
    isAuthenticated.set(false); authRevision.update((v) => v + 1); fixture.detectChanges();
    expect(request.cancelled).toBe(true); expect(page.wordSet()).toBeNull(); expect(page.word()).toBeNull();
    fixture.destroy(); http.verify();
  });

  it.each(['word', 'collection', 'wordSet', 'publication'] as const)(
    'keeps the actual %s dialog visible during a pending write and allows Escape after a known rejection', async (kind) => {
      const { page, http, fixture } = await setup();
      const current = () => kind === 'word' ? page.word() : kind === 'collection' ? page.collection()
        : kind === 'wordSet' ? page.wordSet() : page.publication();
      const endpoint = kind === 'word' ? `${root}/content/words/7`
        : kind === 'collection' ? `${root}/content/collections/1/metadata`
        : kind === 'wordSet' ? `${root}/content/word-sets/9/metadata` : `${root}/content/collections/1`;
      if (kind === 'word') page.openWord(7);
      else if (kind === 'collection') page.openCollection(1);
      else if (kind === 'wordSet') page.openWordSet(9);
      else page.inspectPublication(1);
      http.expectOne(endpoint).flush(envelope(kind === 'word' ? { id: 7, collectionId: 1, draft: { ...draft } }
        : kind === 'collection' ? collectionContent() : kind === 'wordSet' ? wordSetContent()
        : { id: 1, contentVersion: 3, published: false }));
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('[role="dialog"]')).not.toBeNull();
      if (kind === 'word') page.saveWord();
      else if (kind === 'collection') page.saveCollection();
      else if (kind === 'wordSet') page.saveWordSet();
      else page.changePublication();
      const write = http.expectOne(kind === 'publication' ? `${endpoint}/publication` : endpoint);
      expect(write.request.method).toBe('PUT');
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      fixture.detectChanges();
      await fixture.whenStable();
      expect(current()).not.toBeNull();
      expect(fixture.nativeElement.querySelector('[role="dialog"]')).not.toBeNull();
      expect(page.saving()).toBe(true);
      expect(write.cancelled).toBe(false);
      http.expectNone((request) => request.method === 'PUT');
      write.flush({}, { status: 422, statusText: 'Rejected' });
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(page.saving()).toBe(false);
      expect(page.conflict()).toBe(false);
      expect(fixture.nativeElement.querySelector('[role="dialog"]')).not.toBeNull();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      fixture.detectChanges();
      expect(current()).toBeNull();
      http.verify();
    },
  );

  it('uses the loaded version, prevents duplicate saves and requires reload after conflict', async () => {
    const { page, http, fixture } = await setup();
    page.openWord(7);
    http.expectOne(`${root}/content/words/7`).flush(envelope({ id: 7, collectionId: 1, draft }));
    fixture.detectChanges();
    const wordInput = fixture.nativeElement.querySelector('#admin-word-word') as HTMLInputElement;
    expect(wordInput.classList.contains('p-inputtext')).toBe(true);
    page.saveWord(); page.saveWord();
    const save = http.expectOne(`${root}/content/words/7`);
    expect(save.request.method).toBe('PUT');
    expect(save.request.body.expectedVersion).toBe(3);
    save.flush({}, { status: 409, statusText: 'Conflict' });
    expect(page.conflict()).toBe(true);
    page.saveWord();
    http.expectNone(`${root}/content/words/7`);
    page.openWord(7);
    http.expectOne(`${root}/content/words/7`).flush(envelope({ id: 7, collectionId: 1, draft: { ...draft, expectedVersion: 4 } }));
    page.saveWord();
    const replacement = http.expectOne(`${root}/content/words/7`);
    expect(replacement.request.body.expectedVersion).toBe(4);
    replacement.flush(envelope({ id: 7, collectionId: 1, draft: { ...draft, expectedVersion: 5 } }));
    expect(page.word()?.draft.expectedVersion).toBe(5);
    http.verify();
  });

  it('does not optimistically publish and exposes disabled writes without changing catalog', async () => {
    const { page, http } = await setup();
    page.inspectPublication(1);
    http.expectOne(`${root}/content/collections/1`).flush(envelope({ id: 1, contentVersion: 2, published: false }));
    page.changePublication(); page.changePublication();
    expect(page.publication()?.published).toBe(false);
    const save = http.expectOne(`${root}/content/collections/1/publication`);
    expect(save.request.body).toEqual({ expectedVersion: 2, published: true });
    save.flush({}, { status: 503, statusText: 'Disabled', headers: { 'X-Domain-Code': 'WRITES_DISABLED' } });
    expect(page.error()).toBe('adminVocab.disabled');
    expect(page.publication()?.published).toBe(false);
    http.verify();
  });

  it('requires authoritative reload after a lost write response, without retrying blindly', async () => {
    const { page, http } = await setup();
    page.openWord(7);
    http.expectOne(`${root}/content/words/7`).flush(envelope({ id: 7, collectionId: 1, draft }));
    page.saveWord();
    http.expectOne(`${root}/content/words/7`).error(new ProgressEvent('network'));
    page.saveWord();
    http.expectNone(`${root}/content/words/7`);
    page.openWord(7);
    http.expectOne(`${root}/content/words/7`).flush(envelope({ id: 7, collectionId: 1, draft: { ...draft, expectedVersion: 4 } }));
    page.saveWord();
    const save = http.expectOne(`${root}/content/words/7`);
    expect(save.request.body.expectedVersion).toBe(4);
    save.flush(envelope({ id: 7, collectionId: 1, draft: { ...draft, expectedVersion: 5 } }));
    http.verify();
  });

  it('clears editor state and cancels a pending write when the authenticated session changes', async () => {
    const { page, http, fixture, authRevision, isAuthenticated } = await setup();
    page.openWord(7);
    http.expectOne(`${root}/content/words/7`).flush(envelope({ id: 7, collectionId: 1, draft }));
    page.saveWord();
    const write = http.expectOne(`${root}/content/words/7`);
    isAuthenticated.set(false); authRevision.update((value) => value + 1);
    fixture.detectChanges();
    expect(write.cancelled).toBe(true);
    expect(page.word()).toBeNull();
    expect(page.catalog()).toBeNull();
    expect(page.saving()).toBe(false);
    page.saveWord();
    http.expectNone((request) => request.url.startsWith(root));
    http.verify();
  });

  it('blocks publication retry after 503 until reloading the authoritative version', async () => {
    const { page, http } = await setup();
    page.inspectPublication(1);
    http.expectOne(`${root}/content/collections/1`).flush(envelope({ id: 1, contentVersion: 2, published: false }));
    page.changePublication();
    http.expectOne(`${root}/content/collections/1/publication`).flush({}, { status: 503, statusText: 'Unavailable' });
    page.changePublication();
    http.expectNone(`${root}/content/collections/1/publication`);
    expect(page.publication()?.published).toBe(false);
    page.inspectPublication(1);
    http.expectOne(`${root}/content/collections/1`).flush(envelope({ id: 1, contentVersion: 3, published: true }));
    page.changePublication();
    const replacement = http.expectOne(`${root}/content/collections/1/publication`);
    expect(replacement.request.body).toEqual({ expectedVersion: 3, published: false });
    replacement.flush(envelope({ id: 1, contentVersion: 4, published: false }));
    http.verify();
  });

  it('blocks stale commands synchronously before the account-change effect and cancels old private reads', async () => {
    const { page, http, fixture, authRevision } = await setup();
    page.openWord(7);
    http.expectOne(`${root}/content/words/7`).flush(envelope({ id: 7, collectionId: 1, draft }));
    page.browseWords(1);
    const list = http.expectOne((request) => request.url === `${root}/content/collections/1/words`);
    page.openWord(8);
    http.expectOne(`${root}/content/words/8`).flush(envelope({ id: 8, collectionId: 1, draft }));
    page.load(1);
    const oldCatalog = http.expectOne((request) => request.url === `${root}/collections`);
    authRevision.update((value) => value + 1);
    page.saveWord(); page.changePublication(); page.openWord(9); page.browseWords(2);
    http.expectNone((request) => request.method === 'PUT' || request.url.endsWith('/9') || request.url.endsWith('/collections/2/words'));
    fixture.detectChanges();
    expect(oldCatalog.cancelled).toBe(true);
    expect(list.cancelled).toBe(true);
    expect(page.word()).toBeNull();
    expect(page.wordRows()).toBeNull();
    const catalog = http.expectOne((request) => request.url === `${root}/collections`);
    catalog.flush(envelope({ items: [], page: 0, size: 20, totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false }));
    http.verify();
  });

  it('discovers words within the selected collection and cancels obsolete list requests', async () => {
    const { page, http, fixture } = await setup();
    page.browseWords(1);
    const old = http.expectOne((request) => request.url === `${root}/content/collections/1/words`);
    page.browseWords(2);
    expect(old.cancelled).toBe(true);
    const list = http.expectOne((request) => request.url === `${root}/content/collections/2/words`);
    expect(list.request.params.get('page')).toBe('0');
    list.flush(envelope({ items: [{ id: 8, word: 'pear', meaning: 'quả lê', wordSetId: 9, wordSetName: 'Unit 9', contentVersion: 2 }],
      page: 0, size: 20, totalElements: 1, totalPages: 1, hasNext: false, hasPrevious: false }));
    fixture.detectChanges();
    const action = fixture.nativeElement.querySelector('[data-admin-edit-word="8"]') as HTMLButtonElement;
    expect(action.classList.contains('p-button')).toBe(true);
    action.click();
    http.expectOne(`${root}/content/words/8`).flush(envelope({ id: 8, collectionId: 2, draft }));
    expect(page.word()?.id).toBe(8);
    page.browseWords(1);
    expect(page.wordRows()).toBeNull();
    expect(page.word()).toBeNull();
    const pending = http.expectOne((request) => request.url === `${root}/content/collections/1/words`);
    fixture.destroy();
    expect(pending.cancelled).toBe(true);
    http.verify();
  });

  it('edits collection metadata through library controls and uses only the authoritative response', async () => {
    const { page, http, fixture } = await setup();
    page.load(0);
    http.expectOne((request) => request.url === `${root}/collections`).flush(envelope({
      items: [{ id: 1, name: 'Original', description: null, thumbnailUrl: null, isPublished: false, plan: 'FREE' }],
      page: 0, size: 20, totalElements: 1, totalPages: 1, hasNext: false, hasPrevious: false,
    }));
    fixture.detectChanges();
    const action = fixture.nativeElement.querySelector('[data-admin-edit-collection="1"]') as HTMLButtonElement;
    expect(action.classList.contains('p-button')).toBe(true);
    action.click();
    http.expectOne(`${root}/content/collections/1/metadata`).flush(envelope(collectionContent()));
    fixture.detectChanges();
    // NgForm registers its value-accessor pipeline in a microtask; wait before typing.
    await fixture.whenStable();
    fixture.detectChanges();
    const name = document.querySelector('#admin-collection-name') as HTMLInputElement;
    const description = document.querySelector('#admin-collection-description') as HTMLTextAreaElement;
    expect(name.classList.contains('p-inputtext')).toBe(true);
    expect(description.classList.contains('p-textarea')).toBe(true);
    expect(name.maxLength).toBe(200); expect(description.maxLength).toBe(1000);
    name.value = '  Revised  '; name.dispatchEvent(new Event('input', { bubbles: true }));
    expect(page.collection()?.draft.name).toBe('  Revised  ');
    const form = name.closest('form')!;
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    page.saveCollection();
    const save = http.expectOne(`${root}/content/collections/1/metadata`);
    expect(save.request.method).toBe('PUT');
    expect(save.request.body).toEqual({ expectedVersion: 3, name: '  Revised  ', description: null, thumbnailUrl: null });
    expect(page.catalog()?.items[0].name).toBe('Original');
    save.flush(envelope({ id: 1, draft: { expectedVersion: 4, name: 'Revised', description: 'Server normalized', thumbnailUrl: 'https://cdn.example/image.png' } }));
    expect(page.collection()?.draft.expectedVersion).toBe(4);
    expect(page.catalog()?.items[0]).toMatchObject({ name: 'Revised', description: 'Server normalized', thumbnailUrl: 'https://cdn.example/image.png', isPublished: false, plan: 'FREE' });
    http.verify();
  });

  it('requires authoritative collection reload after conflict, network loss or uncertain 503', async () => {
    const { page, http } = await setup();
    for (const status of [409, 0, 503]) {
      page.openCollection(1);
      http.expectOne(`${root}/content/collections/1/metadata`).flush(envelope(collectionContent()));
      page.saveCollection();
      const save = http.expectOne(`${root}/content/collections/1/metadata`);
      if (status === 0) save.error(new ProgressEvent('network'));
      else save.flush({}, { status, statusText: 'Uncertain' });
      expect(page.conflict()).toBe(true);
      page.saveCollection(); http.expectNone(`${root}/content/collections/1/metadata`);
      page.openCollection(1);
      http.expectOne(`${root}/content/collections/1/metadata`).flush(envelope(collectionContent(4)));
      page.saveCollection();
      const retry = http.expectOne(`${root}/content/collections/1/metadata`);
      expect(retry.request.body.expectedVersion).toBe(4);
      retry.flush(envelope(collectionContent(5)));
    }
    http.verify();
  });

  it('keeps rejected collection writes editable and blocks blank names without a request', async () => {
    const { page, http } = await setup();
    page.openCollection(1);
    http.expectOne(`${root}/content/collections/1/metadata`).flush(envelope(collectionContent()));
    page.collection()!.draft.name = '   ';
    page.saveCollection(); http.expectNone(`${root}/content/collections/1/metadata`);
    page.collection()!.draft.name = 'Valid';
    for (const [status, headers] of [[503, { 'X-Domain-Code': 'WRITES_DISABLED' }], [422, {}]] as const) {
      page.saveCollection();
      http.expectOne(`${root}/content/collections/1/metadata`).flush({}, { status, statusText: 'Rejected', headers });
      expect(page.conflict()).toBe(false);
      expect(page.collection()?.draft.expectedVersion).toBe(3);
      expect(page.saving()).toBe(false);
    }
    http.verify();
  });

  it('isolates collection reads and writes across identity changes, including pre-effect commands', async () => {
    const { page, http, fixture, authRevision } = await setup();
    page.openCollection(1);
    http.expectOne(`${root}/content/collections/1/metadata`).flush(envelope(collectionContent()));
    page.saveCollection();
    const write = http.expectOne(`${root}/content/collections/1/metadata`);
    authRevision.update((value) => value + 1);
    page.saveCollection(); page.openCollection(2);
    http.expectNone((request) => request.url.endsWith('/metadata'));
    fixture.detectChanges();
    expect(write.cancelled).toBe(true);
    expect(page.collection()).toBeNull(); expect(page.saving()).toBe(false);
    http.expectOne((request) => request.url === `${root}/collections`).flush(envelope({ items: [], page: 0, size: 20, totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false }));
    page.openCollection(2);
    const read = http.expectOne(`${root}/content/collections/2/metadata`);
    authRevision.update((value) => value + 1); fixture.detectChanges();
    expect(read.cancelled).toBe(true);
    expect(page.collection()).toBeNull();
    http.expectOne((request) => request.url === `${root}/collections`).flush(envelope({ items: [], page: 0, size: 20, totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false }));
    http.verify();
  });

  it('cancels obsolete collection reads on editor switching and destroy', async () => {
    const { page, http, fixture } = await setup();
    page.openCollection(1);
    const old = http.expectOne(`${root}/content/collections/1/metadata`);
    page.openWord(7);
    expect(old.cancelled).toBe(true);
    http.expectOne(`${root}/content/words/7`).flush(envelope({ id: 7, collectionId: 1, draft }));
    page.openCollection(2);
    expect(page.word()).toBeNull();
    const pending = http.expectOne(`${root}/content/collections/2/metadata`);
    fixture.destroy(); expect(pending.cancelled).toBe(true);
    http.verify();
  });

  it('opens the word-set editor from discovery and submits its parent version through library controls', async () => {
    const { page, http, fixture } = await setup();
    page.browseWords(1);
    http.expectOne((request) => request.url === `${root}/content/collections/1/words`).flush(envelope({
      items: [{ id: 8, word: 'pear', meaning: 'fruit', wordSetId: 9, wordSetName: 'Unit', contentVersion: 2 }],
      page: 0, size: 20, totalElements: 1, totalPages: 1, hasNext: false, hasPrevious: false,
    }));
    fixture.detectChanges();
    const action = fixture.nativeElement.querySelector('[data-admin-edit-word-set="9"]') as HTMLButtonElement;
    expect(action.classList.contains('p-button')).toBe(true);
    action.click();
    http.expectOne(`${root}/content/word-sets/9/metadata`).flush(envelope(wordSetContent()));
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    const name = document.querySelector('#admin-word-set-name') as HTMLInputElement;
    const description = document.querySelector('#admin-word-set-description') as HTMLTextAreaElement;
    expect(name.classList.contains('p-inputtext')).toBe(true);
    expect(description.classList.contains('p-textarea')).toBe(true);
    expect(description.maxLength).toBe(500);
    name.value = '  Revised unit  '; name.dispatchEvent(new Event('input', { bubbles: true }));
    name.closest('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    page.saveWordSet();
    const save = http.expectOne(`${root}/content/word-sets/9/metadata`);
    expect(save.request.method).toBe('PUT');
    expect(save.request.body).toEqual({ expectedCollectionVersion: 3, name: '  Revised unit  ', description: null });
    expect(page.wordRows()?.items[0].wordSetName).toBe('Unit');
    save.flush(envelope({ id: 9, collectionId: 1, draft: { expectedCollectionVersion: 4, name: 'Revised unit', description: null } }));
    expect(page.wordSet()?.draft.expectedCollectionVersion).toBe(4);
    expect(page.wordRows()?.items[0]).toMatchObject({ wordSetName: 'Revised unit', word: 'pear', contentVersion: 2 });
    http.verify();
  });

  it('reloads the word-set parent version after conflict or uncertain writes, without blind retries', async () => {
    const { page, http } = await setup();
    for (const status of [409, 0, 503]) {
      page.openWordSet(9);
      http.expectOne(`${root}/content/word-sets/9/metadata`).flush(envelope(wordSetContent()));
      page.saveWordSet();
      const save = http.expectOne(`${root}/content/word-sets/9/metadata`);
      if (status === 0) save.error(new ProgressEvent('network'));
      else save.flush({}, { status, statusText: 'Uncertain' });
      page.saveWordSet(); http.expectNone(`${root}/content/word-sets/9/metadata`);
      expect(page.conflict()).toBe(true);
      page.openWordSet(9);
      http.expectOne(`${root}/content/word-sets/9/metadata`).flush(envelope(wordSetContent(5)));
      page.saveWordSet();
      const retry = http.expectOne(`${root}/content/word-sets/9/metadata`);
      expect(retry.request.body.expectedCollectionVersion).toBe(5);
      retry.flush(envelope(wordSetContent(6)));
    }
    http.verify();
  });

  it('isolates word-set writes and reads on account replacement before and after effects', async () => {
    const { page, http, fixture, authRevision } = await setup();
    page.openWordSet(9);
    http.expectOne(`${root}/content/word-sets/9/metadata`).flush(envelope(wordSetContent()));
    page.saveWordSet();
    const pending = http.expectOne(`${root}/content/word-sets/9/metadata`);
    authRevision.update((value) => value + 1);
    page.saveWordSet(); page.openWordSet(10);
    http.expectNone((request) => request.url.includes('/word-sets/'));
    fixture.detectChanges();
    expect(pending.cancelled).toBe(true); expect(page.wordSet()).toBeNull();
    http.expectOne((request) => request.url === `${root}/collections`).flush(envelope({ items: [], page: 0, size: 20, totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false }));
    page.openWordSet(9);
    const read = http.expectOne(`${root}/content/word-sets/9/metadata`);
    authRevision.update((value) => value + 1); fixture.detectChanges();
    expect(read.cancelled).toBe(true); expect(page.wordSet()).toBeNull();
    http.expectOne((request) => request.url === `${root}/collections`).flush(envelope({ items: [], page: 0, size: 20, totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false }));
    http.verify();
  });

  it('cancels switched word-set reads and clears its editor on source change and destroy', async () => {
    const { page, http, fixture } = await setup();
    page.openWordSet(9);
    const old = http.expectOne(`${root}/content/word-sets/9/metadata`);
    page.openCollection(1); expect(old.cancelled).toBe(true);
    http.expectOne(`${root}/content/collections/1/metadata`).flush(envelope(collectionContent()));
    page.openWordSet(9); expect(page.collection()).toBeNull();
    http.expectOne(`${root}/content/word-sets/9/metadata`).flush(envelope(wordSetContent()));
    page.browseWords(2); expect(page.wordSet()).toBeNull();
    http.expectOne((request) => request.url === `${root}/content/collections/2/words`).flush(envelope({ items: [], page: 0, size: 20, totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false }));
    page.openWordSet(9);
    const last = http.expectOne(`${root}/content/word-sets/9/metadata`);
    fixture.destroy(); expect(last.cancelled).toBe(true);
    http.verify();
  });

  it('rejects blank word-set names locally but keeps known rejected writes editable', async () => {
    const { page, http } = await setup();
    page.openWordSet(9);
    http.expectOne(`${root}/content/word-sets/9/metadata`).flush(envelope(wordSetContent()));
    page.wordSet()!.draft.name = ' ';
    page.saveWordSet(); http.expectNone(`${root}/content/word-sets/9/metadata`);
    page.wordSet()!.draft.name = 'Valid';
    for (const [status, headers] of [[503, { 'X-Domain-Code': 'WRITES_DISABLED' }], [422, {}]] as const) {
      page.saveWordSet();
      http.expectOne(`${root}/content/word-sets/9/metadata`).flush({}, { status, statusText: 'Rejected', headers });
      expect(page.conflict()).toBe(false); expect(page.saving()).toBe(false);
      expect(page.wordSet()?.draft.expectedCollectionVersion).toBe(3);
    }
    http.verify();
  });

  it('cancels obsolete editor reads and unsubscribes on destroy', async () => {
    const { page, http, fixture } = await setup();
    page.openWord(7);
    const old = http.expectOne(`${root}/content/words/7`);
    page.openWord(8);
    expect(old.cancelled).toBe(true);
    const replacement = http.expectOne(`${root}/content/words/8`);
    fixture.destroy();
    expect(replacement.cancelled).toBe(true);
    http.verify();
  });
});

async function openCollectionCreation(fixture: import('@angular/core/testing').ComponentFixture<AdminVocabularyPage>) {
  fixture.detectChanges();
  const button = fixture.nativeElement.querySelector('[data-admin-new-collection]') as HTMLButtonElement;
  expect(button).not.toBeNull(); expect(button.classList.contains('p-button')).toBe(true); button.click();
  fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
}
async function fillCollectionCreation(fixture: import('@angular/core/testing').ComponentFixture<AdminVocabularyPage>, name: string) {
  const input = fixture.nativeElement.querySelector('#admin-create-collection-name') as HTMLInputElement;
  expect(input).not.toBeNull(); expect(input.classList.contains('p-inputtext')).toBe(true);
  expect(input.maxLength).toBe(200); expect(input.closest('.field')).toBeNull();
  input.value = name; input.dispatchEvent(new Event('input', { bubbles: true }));
  fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
}

async function fillCreateSet(fixture: import('@angular/core/testing').ComponentFixture<AdminVocabularyPage>, name: string, description: string) {
  fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
  const host = fixture.nativeElement as HTMLElement;
  const input = host.querySelector<HTMLInputElement>('#admin-create-set-name');
  const detail = host.querySelector<HTMLTextAreaElement>('#admin-create-set-description');
  expect(input).not.toBeNull(); expect(detail).not.toBeNull();
  expect(input!.classList.contains('p-inputtext')).toBe(true); expect(input!.closest('.field')).toBeNull();
  expect(detail!.classList.contains('p-textarea')).toBe(true); expect(detail!.maxLength).toBe(500);
  input!.value = name; input!.dispatchEvent(new Event('input', { bubbles: true }));
  detail!.value = description; detail!.dispatchEvent(new Event('input', { bubbles: true }));
  fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
}

async function fillCreateWord(fixture: import('@angular/core/testing').ComponentFixture<AdminVocabularyPage>, word: string, meaning: string) {
  fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
  const host = fixture.nativeElement as HTMLElement;
  const input = host.querySelector<HTMLInputElement>('#admin-create-word');
  const translation = host.querySelector<HTMLInputElement>('#admin-create-meaning');
  expect(input).not.toBeNull(); expect(translation).not.toBeNull();
  expect(input!.classList.contains('p-inputtext')).toBe(true);
  expect(input!.closest('.field')).toBeNull();
  input!.value = word; input!.dispatchEvent(new Event('input', { bubbles: true }));
  translation!.value = meaning; translation!.dispatchEvent(new Event('input', { bubbles: true }));
  fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
}

async function setup() {
  const authRevision = signal(0);
  const isAuthenticated = signal(true);
  await TestBed.configureTestingModule({ imports: [AdminVocabularyPage], providers: [
    { provide: AuthService, useValue: { authRevision, isAuthenticated } },
    provideHttpClient(), provideHttpClientTesting(), provideTransloco({
      config: { availableLangs: ['en'], defaultLang: 'en', prodMode: true }, loader: Loader,
    }),
  ] }).compileComponents();
  const fixture = TestBed.createComponent(AdminVocabularyPage);
  fixture.detectChanges();
  const http = TestBed.inject(HttpTestingController);
  http.expectOne((request) => request.url === `${root}/collections`).flush(envelope({
    items: [], page: 0, size: 20, totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false,
  }));
  fixture.detectChanges();
  return { page: fixture.componentInstance, http, fixture, authRevision, isAuthenticated };
}
function wordSetContent(expectedCollectionVersion = 3) {
  return { id: 9, collectionId: 1, draft: { expectedCollectionVersion, name: 'Unit', description: null } };
}
function collectionContent(expectedVersion = 3) {
  return { id: 1, draft: { expectedVersion, name: 'Original', description: null, thumbnailUrl: null } };
}
function envelope<T>(data: T) { return { code: 200, message: 'ok', data }; }
