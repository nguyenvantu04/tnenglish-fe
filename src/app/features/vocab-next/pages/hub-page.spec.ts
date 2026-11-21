import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { BehaviorSubject, of } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { API_CONFIG } from '../../../core/config/api.config';
import { HubPage } from './hub-page';

class Loader implements TranslocoLoader {
  getTranslation() {
    return of({});
  }
}

describe('HubPage catalog stream', () => {
  it('retries the same URL after 503 and cancels a stale filter', async () => {
    const query = new BehaviorSubject(convertToParamMap({ page: '0' }));
    const route = {
      queryParamMap: query.asObservable(),
      get snapshot() {
        return { queryParamMap: query.value };
      },
    };
    await TestBed.configureTestingModule({
      imports: [HubPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: route },
        {
          provide: Router,
          useValue: {
            navigate: (_: unknown, extras: { queryParams: Record<string, string | null> }) => {
              query.next(
                convertToParamMap({
                  ...Object.fromEntries(query.value.keys.map((key) => [key, query.value.get(key)])),
                  ...extras.queryParams,
                }),
              );
              return Promise.resolve(true);
            },
          },
        },
        provideTransloco({
          config: { availableLangs: ['en'], defaultLang: 'en', prodMode: true },
          loader: Loader,
        }),
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(HubPage);
    const http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    http.expectOne((req) => req.url.endsWith('/vocabulary/topics')).flush(page([]));
    http.expectOne((req) => req.url.includes('/vocabulary/categories')).flush(page([]));
    http
      .expectOne((req) => req.url.includes('/vocabulary/me/progress/stats'))
      .flush({ data: { wordsLearned: 5, dueToday: 2, mastered: 1 } });
    const failed = http.expectOne(
      (req) => req.url === `${API_CONFIG.baseUrl}/vocabulary/collections`,
    );
    failed.flush(
      { message: 'down' },
      { status: 503, statusText: 'down', headers: { 'X-Domain-Code': 'DEPENDENCY_UNAVAILABLE' } },
    );
    fixture.detectChanges();
    expect(fixture.componentInstance.error()?.domainCode).toBe('DEPENDENCY_UNAVAILABLE');
    fixture.componentInstance.reload();
    const retried = http.expectOne(
      (req) => req.url === `${API_CONFIG.baseUrl}/vocabulary/collections`,
    );
    retried.flush(
      page([
        {
          id: 1,
          name: 'Travel',
          slug: 'travel',
          plan: 'FREE',
          categories: [],
          wordSetCount: 1,
          totalWords: 2,
          isPublished: true,
        },
      ]),
    );
    fixture.detectChanges();
    expect(fixture.componentInstance.collections().map((item) => item.slug)).toEqual(['travel']);

    fixture.componentInstance.setCategory('travel');
    const firstFilter = http.expectOne((req) => req.params.get('categorySlug') === 'travel');
    fixture.componentInstance.setCategory('food');
    expect(firstFilter.cancelled).toBe(true);
    http.expectOne((req) => req.params.get('categorySlug') === 'food').flush(page([]));
    http.verify();
  });
});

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
