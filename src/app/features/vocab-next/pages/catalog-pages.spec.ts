import { Type, signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { BehaviorSubject, of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { API_CONFIG } from '../../../core/config/api.config';
import { CollectionCardDto, PageDto, WordDto, WordSetDto } from '../api/vocabulary-next.models';
import { StudyIdentity } from '../auth/study-identity';
import { StudyAudio } from '../audio/study-audio';
import { CollectionPage } from './collection-page';
import { WordsetPage } from './wordset-page';

const root = `${API_CONFIG.baseUrl}/vocabulary`;
const collection: CollectionCardDto = {
  id: 10, slug: 'collection-a', name: 'Private collection A', description: null,
  thumbnailUrl: null, level: 'A1', plan: 'FREE', categories: [], displayOrder: 1,
  isPublished: true, wordSetCount: 2, totalWords: 20, groupingMode: null,
};
const wordSet: WordSetDto = {
  id: 7, name: 'Unit one', description: null, vocabularySetId: 10,
  vocabularySetName: collection.name, displayOrder: 1, wordCount: 10,
  groupKey: null, groupLabel: null, groupSortOrder: null, cefrLevel: 'A1',
};

class Loader implements TranslocoLoader {
  getTranslation() {
    return of({ common: { login: 'Login' }, vocabNext: {
      common: { loading: 'Loading' }, errors: {}, player: {}, games: {}, hub: {}, wordset: {},
      collection: { mastered: 'Mastered', learning: 'Learning', newWords: 'New words', missingGroup: 'Other', groupFilter: 'Lesson groups' },
    } });
  }
}

describe('Catalog page authority and query boundaries', () => {
  it.each(['-1', '1.5', 'NaN', 'Infinity', '9007199254740992'])(
    'normalizes collection page %s before requesting the server', async (page) => {
      const { http } = await render(CollectionPage, page);
      http.expectOne(`${root}/collections/slug/collection-a`).flush(envelope(collection));
      const request = http.expectOne((req) => req.url === `${root}/word-sets`);
      const value = request.request.params.get('page');
      request.flush(envelope(emptyPage()));
      http.verify();
      expect(value).toBe('0');
    },
  );

  it.each(['-1', '1.5', 'NaN', 'Infinity', '9007199254740992'])(
    'normalizes wordset page %s before requesting the server', async (page) => {
      const { http } = await render(WordsetPage, page);
      http.expectOne(`${root}/word-sets/7`).flush(envelope(wordSet));
      const request = http.expectOne((req) => req.url === `${root}/words`);
      const value = request.request.params.get('page');
      request.flush(envelope(emptyPage()));
      http.verify();
      expect(value).toBe('0');
    },
  );

  it('clears the old collection and pagination immediately on account change, including while the replacement fails', async () => {
    const { fixture, http, userId } = await render(CollectionPage, '2');
    http.expectOne(`${root}/collections/slug/collection-a`).flush(envelope(collection));
    http.expectOne((req) => req.url === `${root}/word-sets`).flush(envelope({
      ...emptyPage(), items: [wordSet], page: 2, hasPrevious: true, hasNext: true,
    }));
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain(collection.name);
    userId.set('user-b');
    fixture.detectChanges();
    const replacement = http.expectOne(`${root}/collections/slug/collection-a`);
    const clearedDuringLoading = fixture.componentInstance.collection();
    const pageDuringLoading = fixture.componentInstance.page();
    const nextDuringLoading = fixture.componentInstance.hasNext();
    const previousDuringLoading = fixture.componentInstance.hasPrevious();
    const loadingText = fixture.nativeElement.textContent;
    replacement.flush({}, { status: 403, statusText: 'Forbidden' });
    fixture.detectChanges();
    http.verify();
    expect(clearedDuringLoading).toBeNull();
    expect(pageDuringLoading).toBe(0);
    expect(nextDuringLoading).toBe(false);
    expect(previousDuringLoading).toBe(false);
    expect(loadingText).not.toContain(collection.name);
    expect(fixture.componentInstance.collection()).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain(collection.name);
  });

  it('uses library toggle filters without fabricated collection progress and clears a stale group on reload', async () => {
    const { fixture, http } = await render(CollectionPage, '0');
    http.expectOne(`${root}/collections/slug/collection-a`).flush(envelope(collection));
    http.expectOne((req) => req.url === `${root}/word-sets`).flush(envelope({
      ...emptyPage(), items: [
        { ...wordSet, id: 1, name: 'A one', groupKey: 'a', groupLabel: 'Group A' },
        { ...wordSet, id: 2, name: 'A two', groupKey: 'a', groupLabel: 'Group A' },
        { ...wordSet, id: 3, name: 'B one', groupKey: 'b', groupLabel: 'Group B' },
      ],
    }));
    fixture.detectChanges();
    const group = fixture.nativeElement.querySelector('[role="group"][aria-label="Lesson groups"]') as HTMLElement;
    expect(group).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[role="tablist"]')).toBeNull();
    const filters = Array.from(group.querySelectorAll<HTMLButtonElement>('button'));
    expect(filters.every((button) => button.classList.contains('p-button'))).toBe(true);
    expect(filters[0].getAttribute('aria-pressed')).toBe('true');
    const selected = filters.find((button) => button.textContent?.trim() === 'Group B')!;
    selected.click();
    fixture.detectChanges();
    expect(selected.getAttribute('aria-pressed')).toBe('true');
    expect(selected.classList.contains('p-button-outlined')).toBe(false);
    expect(filters[0].getAttribute('aria-pressed')).toBe('false');
    expect(filters[0].classList.contains('p-button-outlined')).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('B one');
    expect(fixture.nativeElement.textContent).not.toContain('A one');
    expect(fixture.nativeElement.textContent).not.toContain('Mastered');
    expect(fixture.nativeElement.textContent).not.toContain('Learning');
    expect(fixture.nativeElement.textContent).not.toContain('New words');
    const open = fixture.nativeElement.querySelector('a[href="/vocab/collection-a/3"]') as HTMLAnchorElement;
    expect(open.classList.contains('p-button')).toBe(true);
    filters[0].click();
    fixture.detectChanges();
    expect(filters[0].getAttribute('aria-pressed')).toBe('true');
    expect(filters[0].classList.contains('p-button-outlined')).toBe(false);
    expect(selected.getAttribute('aria-pressed')).toBe('false');
    expect(selected.classList.contains('p-button-outlined')).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('A one');
    selected.click();
    fixture.detectChanges();
    expect(selected.classList.contains('p-button-outlined')).toBe(false);
    fixture.componentInstance.reload();
    http.expectOne(`${root}/collections/slug/collection-a`).flush(envelope(collection));
    http.expectOne((req) => req.url === `${root}/word-sets`).flush(envelope({ ...emptyPage(), items: [wordSet] }));
    fixture.detectChanges();
    expect(fixture.componentInstance.activeGroup()).toBeNull();
    expect(fixture.nativeElement.textContent).toContain(wordSet.name);
    http.verify();
  });

  it.each([CollectionPage, WordsetPage])('preserves a valid page and cancels private reads on logout', async (type) => {
    const { fixture, http, userId } = await render<CollectionPage | WordsetPage>(type, '3');
    const pending = type === CollectionPage
      ? (() => {
        http.expectOne(`${root}/collections/slug/collection-a`).flush(envelope(collection));
        return [http.expectOne((req) => req.url === `${root}/word-sets`)];
      })()
      : [http.expectOne(`${root}/word-sets/7`), http.expectOne((req) => req.url === `${root}/words`)];
    expect(pending.at(-1)!.request.params.get('page')).toBe('3');
    userId.set(null);
    fixture.detectChanges();
    expect(pending.every((request) => request.cancelled)).toBe(true);
    expect(fixture.componentInstance.loading()).toBe(false);
    expect(fixture.componentInstance.error()?.status).toBe(401);
    expect(fixture.componentInstance.page()).toBe(0);
    expect(fixture.componentInstance.hasNext()).toBe(false);
    expect(fixture.componentInstance.hasPrevious()).toBe(false);
    http.expectNone((request) => request.url.startsWith(root));
    http.verify();
  });

  it('retains an in-flight wordset read across view-only changes but still reloads and cancels on identity changes', async () => {
    const { fixture, http, query, userId } = await render(WordsetPage, '2');
    const setRequest = http.expectOne(`${root}/word-sets/7`);
    const wordsRequest = http.expectOne((req) => req.url === `${root}/words`);
    query.next(convertToParamMap({ page: '2', view: 'table' }));
    fixture.detectChanges();
    expect(fixture.componentInstance.view()).toBe('table');
    expect(setRequest.cancelled).toBe(false);
    expect(wordsRequest.cancelled).toBe(false);
    http.expectNone((request) => request.url.startsWith(root));
    setRequest.flush(envelope(wordSet));
    wordsRequest.flush(envelope({ ...emptyPage(), page: 2 }));
    fixture.detectChanges();
    expect(fixture.componentInstance.set()?.name).toBe(wordSet.name);

    // Explicit Retry must bypass the unchanged source/page key.
    fixture.componentInstance.reload();
    fixture.detectChanges();
    expect(fixture.componentInstance.set()).toBeNull();
    expect(fixture.componentInstance.loading()).toBe(true);
    const retrySet = http.expectOne(`${root}/word-sets/7`);
    const retryWords = http.expectOne((req) => req.url === `${root}/words`);
    expect(retryWords.request.params.get('page')).toBe('2');
    retrySet.flush(envelope(wordSet));
    retryWords.flush(envelope({ ...emptyPage(), page: 2 }));
    fixture.detectChanges();

    query.next(convertToParamMap({ page: '3', view: 'table' }));
    fixture.detectChanges();
    const oldSet = http.expectOne(`${root}/word-sets/7`);
    const oldWords = http.expectOne((req) => req.url === `${root}/words`);
    expect(oldWords.request.params.get('page')).toBe('3');
    expect(fixture.componentInstance.set()).toBeNull();
    userId.set('user-b');
    fixture.detectChanges();
    expect(oldSet.cancelled).toBe(true);
    expect(oldWords.cancelled).toBe(true);
    const replacementSet = http.expectOne(`${root}/word-sets/7`);
    const replacementWords = http.expectOne((req) => req.url === `${root}/words`);
    expect(replacementWords.request.params.get('page')).toBe('3');
    replacementSet.flush(envelope({ ...wordSet, name: 'User B unit' }));
    replacementWords.flush(envelope({ ...emptyPage(), page: 3 }));
    fixture.detectChanges();
    expect(fixture.componentInstance.set()?.name).toBe('User B unit');
    expect(fixture.componentInstance.view()).toBe('table');
    http.verify();
  });

  it('renders wordset library actions and preserves tab keyboard/view and pagination queries', async () => {
    const { fixture, http } = await render(WordsetPage, '2');
    http.expectOne(`${root}/word-sets/7`).flush(envelope(wordSet));
    http.expectOne((req) => req.url === `${root}/words`).flush(envelope({
      ...emptyPage(), page: 2, hasNext: true, hasPrevious: true,
    }));
    fixture.detectChanges();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const tabs = Array.from(fixture.nativeElement.querySelectorAll('[role="tab"]')) as HTMLButtonElement[];
    expect(tabs).toHaveLength(2);
    expect(tabs.every((tab) => tab.classList.contains('p-button'))).toBe(true);
    const setup = fixture.nativeElement.querySelector('a[href="/vocab/collection-a/7/setup"]') as HTMLAnchorElement;
    expect(setup.classList.contains('p-button')).toBe(true);
    tabs[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(fixture.componentInstance.view()).toBe('table');
    expect(tabs[1].getAttribute('aria-selected')).toBe('true');
    expect(tabs[1].getAttribute('tabindex')).toBe('0');
    expect(document.activeElement).toBe(tabs[1]);
    expect(fixture.nativeElement.querySelector('[role="tabpanel"]')?.getAttribute('aria-labelledby')).toBe(tabs[1].id);
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({
      queryParams: { view: 'table' }, queryParamsHandling: 'merge',
    }));
    const next = (Array.from(fixture.nativeElement.querySelectorAll('button')) as HTMLButtonElement[])
      .find((button) => button.textContent?.includes('vocabNext.common.next'))!;
    expect(next.classList.contains('p-button')).toBe(true);
    next.click();
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({
      queryParams: { page: 3 }, queryParamsHandling: 'merge',
    }));
    http.verify();
  });

  it('keeps US media and UK speech fallback through rendered audio buttons and stops on destroy', async () => {
    const { fixture, http } = await render(WordsetPage, '0');
    const word: WordDto = {
      id: 1, word: 'apple', meaning: 'fruit', pronunciation: '/apple/', exampleSentence: null,
      audioUrl: null, imageUrl: null, partOfSpeech: null, level: 'A1', wordSetId: 7,
      pronunciationUs: null, pronunciationUk: null, audioUsUrl: 'https://example.com/apple.mp3',
      audioUkUrl: null, definitionEn: null,
    };
    http.expectOne(`${root}/word-sets/7`).flush(envelope(wordSet));
    http.expectOne((req) => req.url === `${root}/words`).flush(envelope({ ...emptyPage(), items: [word] }));
    fixture.detectChanges();
    const audio = TestBed.inject(StudyAudio);
    const buttons = Array.from(fixture.nativeElement.querySelectorAll('button')) as HTMLButtonElement[];
    buttons.find((button) => button.textContent?.trim() === 'US')!.click();
    buttons.find((button) => button.textContent?.trim() === 'UK')!.click();
    expect(audio.play).toHaveBeenCalledWith(word.audioUsUrl);
    expect(audio.speak).toHaveBeenCalledWith('apple', 'en-GB');
    vi.mocked(audio.stop).mockClear();
    fixture.destroy();
    expect(audio.stop).toHaveBeenCalled();
    http.verify();
  });

  it('does not invent learned/mastered/new progress from wordset catalog metadata', async () => {
    const { fixture, http } = await render(WordsetPage, '0');
    http.expectOne(`${root}/word-sets/7`).flush(envelope(wordSet));
    http.expectOne((req) => req.url === `${root}/words`).flush(envelope(emptyPage()));
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent;
    http.verify();
    expect(text).toContain(wordSet.name);
    expect(text).not.toContain('Mastered');
    expect(text).not.toContain('Learning');
    expect(text).not.toContain('New words');
  });
});

async function render<C extends CollectionPage | WordsetPage>(type: Type<C>, page: string) {
  const userId = signal<string | null>('user-a');
  const params = new BehaviorSubject(convertToParamMap({ slug: collection.slug, wordSetId: '7' }));
  const query = new BehaviorSubject(convertToParamMap({ page }));
  const route = {
    paramMap: params.asObservable(), queryParamMap: query.asObservable(),
    get snapshot() { return { paramMap: params.value, queryParamMap: query.value }; },
  };
  await TestBed.configureTestingModule({
    imports: [type],
    providers: [
      provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
      { provide: ActivatedRoute, useValue: route },
      { provide: StudyIdentity, useValue: { userId } },
      { provide: StudyAudio, useValue: { stop: vi.fn(), play: vi.fn(), speak: vi.fn() } },
      provideTransloco({
        config: { availableLangs: ['en'], defaultLang: 'en', prodMode: true }, loader: Loader,
      }),
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(type);
  fixture.detectChanges();
  return { fixture, http: TestBed.inject(HttpTestingController), userId, params, query };
}

function envelope<T>(data: T) { return { message: 'ok', code: 200, data }; }
function emptyPage<T>(): PageDto<T> {
  return { items: [], page: 0, size: 20, totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false };
}
