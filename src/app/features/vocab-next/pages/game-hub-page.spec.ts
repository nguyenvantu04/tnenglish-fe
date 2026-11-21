import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter, convertToParamMap, Router } from '@angular/router';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { BehaviorSubject, of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { API_CONFIG } from '../../../core/config/api.config';
import { GameHubPage } from './game-hub-page';

class Loader implements TranslocoLoader {
  getTranslation() {
    return of({
      vocabNext: {
        gameHub: {
          eyebrow: 'Khu trò chơi',
          title: 'Trò chơi',
          subtitle: 'Chọn một bộ từ để chơi.',
          search: 'Tìm',
          searchPlaceholder: 'Tìm',
          categoryLabel: 'Danh mục',
          play: 'Chơi bộ này',
          emptyTitle: 'Trống',
          empty: 'Không có',
          pagination: 'Trang',
        },
        hub: { all: 'Tất cả', unitCount: '{{count}} bộ', wordCount: '{{count}} từ' },
        common: { prev: 'Trước', next: 'Sau' },
        player: { retry: 'Thử lại' },
        errors: { dependency: 'Lỗi' },
      },
      recommendations: { vocabFallback: 'Bộ từ' },
    });
  }
}

function page(items: unknown[]) {
  return {
    message: 'ok',
    code: 200,
    data: {
      items,
      page: 0,
      size: 12,
      totalElements: items.length,
      totalPages: 1,
      hasNext: false,
      hasPrevious: false,
    },
  };
}

describe('GameHubPage', () => {
  it('lists collections and links each one into the existing games route', async () => {
    const query = new BehaviorSubject(convertToParamMap({ page: '0' }));
    const { fixture, http } = await render(query);
    http
      .expectOne((req) => req.url.includes('/vocabulary/categories'))
      .flush(page([{ id: 1, slug: 'travel', name: 'Từ vựng Travel' }]));
    http
      .expectOne((req) => req.url === `${API_CONFIG.baseUrl}/vocabulary/collections`)
      .flush(
        page([
          {
            id: 7,
            name: 'Travel',
            slug: 'travel',
            description: null,
            thumbnailUrl: null,
            level: 'A1',
            plan: 'FREE',
            categories: [],
            displayOrder: 1,
            isPublished: true,
            wordSetCount: 2,
            totalWords: 40,
            groupingMode: null,
          },
        ]),
      );
    fixture.detectChanges();
    await fixture.whenStable();
    const link = fixture.nativeElement.querySelector('a') as HTMLAnchorElement | null;
    expect(link?.getAttribute('href')).toBe('/vocab/travel/games');
    expect(fixture.nativeElement.textContent).toContain('Travel');
    const filters = fixture.nativeElement.querySelector('[role="group"]');
    expect(filters).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[role="tablist"]')).toBeNull();
    const category = [...filters.querySelectorAll('button')].find(
      (button) => (button as HTMLButtonElement).textContent?.trim() === 'Travel',
    ) as HTMLButtonElement;
    expect(category.classList.contains('p-button')).toBe(true);
    expect(category.getAttribute('aria-pressed')).toBe('false');
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    category.click();
    expect(navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({
        queryParams: { category: 'travel', page: 0 },
        queryParamsHandling: 'merge',
      }),
    );
    http.verify();
  });

  it('keeps visual category selection aligned with URL, pressed state and filtered requests', async () => {
    const query = new BehaviorSubject(convertToParamMap({ page: '0' }));
    const { fixture, http } = await render(query);
    http
      .expectOne((req) => req.url.includes('/vocabulary/categories'))
      .flush(page([{ id: 1, slug: 'travel', name: 'Từ vựng Travel' }]));
    http.expectOne((req) => req.url.endsWith('/vocabulary/collections')).flush(page([]));
    fixture.detectChanges();
    await fixture.whenStable();
    const filters = Array.from(
      fixture.nativeElement.querySelectorAll('[role="group"] button'),
    ) as HTMLButtonElement[];
    const all = filters.find((button) => button.textContent?.trim() === 'Tất cả')!;
    const category = filters.find((button) => button.textContent?.trim() === 'Travel')!;
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    category.click();
    expect(navigate).toHaveBeenLastCalledWith(
      [],
      expect.objectContaining({
        queryParams: { category: 'travel', page: 0 },
        queryParamsHandling: 'merge',
      }),
    );
    query.next(convertToParamMap({ page: '0', category: 'travel' }));
    const filtered = http.expectOne((req) => req.url.endsWith('/vocabulary/collections'));
    expect(filtered.request.params.get('categorySlug')).toBe('travel');
    filtered.flush(page([]));
    fixture.detectChanges();
    expect(category.getAttribute('aria-pressed')).toBe('true');
    expect(category.classList.contains('p-button-outlined')).toBe(false);
    expect(all.getAttribute('aria-pressed')).toBe('false');
    expect(all.classList.contains('p-button-outlined')).toBe(true);

    all.click();
    expect(navigate).toHaveBeenLastCalledWith(
      [],
      expect.objectContaining({
        queryParams: { category: null, page: 0 },
        queryParamsHandling: 'merge',
      }),
    );
    query.next(convertToParamMap({ page: '0' }));
    const unfiltered = http.expectOne((req) => req.url.endsWith('/vocabulary/collections'));
    expect(unfiltered.request.params.has('categorySlug')).toBe(false);
    unfiltered.flush(page([]));
    fixture.detectChanges();
    expect(all.getAttribute('aria-pressed')).toBe('true');
    expect(all.classList.contains('p-button-outlined')).toBe(false);
    expect(category.getAttribute('aria-pressed')).toBe('false');
    expect(category.classList.contains('p-button-outlined')).toBe(true);
    http.verify();
  });

  it.each(['-1', '1.5', 'NaN', 'Infinity', '9007199254740992'])(
    'normalizes invalid URL page %s independently of filter rendering',
    async (value) => {
      const { fixture, http } = await render(
        new BehaviorSubject(convertToParamMap({ page: value })),
      );
      http.expectOne((req) => req.url.includes('/vocabulary/categories')).flush(page([]));
      const request = http.expectOne(`${API_CONFIG.baseUrl}/vocabulary/collections?page=0&size=12`);
      expect(request.request.params.get('page')).toBe('0');
      request.flush(page([]));
      expect(fixture.componentInstance.page()).toBe(0);
      http.verify();
    },
  );

  it('cancels obsolete catalog requests and retries a failed query without losing its filters', async () => {
    const query = new BehaviorSubject(convertToParamMap({ page: '0' }));
    const { fixture, http } = await render(query);
    http.expectOne((req) => req.url.includes('/vocabulary/categories')).flush(page([]));
    const first = http.expectOne((req) => req.url.endsWith('/vocabulary/collections'));
    query.next(convertToParamMap({ keyword: 'sea', category: 'travel', topic: '17', page: '2' }));
    expect(first.cancelled).toBe(true);
    const second = http.expectOne((req) => req.url.endsWith('/vocabulary/collections'));
    expect(second.request.params.get('keyword')).toBe('sea');
    expect(second.request.params.get('categorySlug')).toBe('travel');
    expect(second.request.params.get('topicId')).toBe('17');
    expect(second.request.params.get('page')).toBe('2');
    second.flush({}, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    const retry = fixture.nativeElement.querySelector('[role="alert"] button') as HTMLButtonElement;
    expect(retry.classList.contains('p-button')).toBe(true);
    retry.click();
    const repeated = http.expectOne((req) => req.url.endsWith('/vocabulary/collections'));
    expect(repeated.request.params.toString()).toBe(second.request.params.toString());
    repeated.flush(page([]));
    fixture.detectChanges();
    expect(fixture.componentInstance.error()).toBeNull();
    expect(fixture.componentInstance.loading()).toBe(false);
    http.verify();
  });
});

async function render(query: BehaviorSubject<ReturnType<typeof convertToParamMap>>) {
  await TestBed.configureTestingModule({
    imports: [GameHubPage],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
      {
        provide: ActivatedRoute,
        useValue: {
          queryParamMap: query.asObservable(),
          get snapshot() {
            return { queryParamMap: query.value };
          },
        },
      },
      provideTransloco({
        config: { availableLangs: ['vi'], defaultLang: 'vi', prodMode: true },
        loader: Loader,
      }),
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(GameHubPage);
  const http = TestBed.inject(HttpTestingController);
  fixture.detectChanges();
  http.expectOne((req) => req.url.endsWith('/vocabulary/topics')).flush(page([]));
  return { fixture, http };
}
