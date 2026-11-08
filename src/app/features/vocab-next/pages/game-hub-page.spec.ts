import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter, convertToParamMap } from '@angular/router';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { BehaviorSubject, of } from 'rxjs';
import { describe, expect, it } from 'vitest';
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
    await TestBed.configureTestingModule({
      imports: [GameHubPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: {
            queryParamMap: query.asObservable(),
            get snapshot() {
              return { queryParamMap: query.value };
            },
          },
        },
        provideRouter([]),
        provideTransloco({
          config: { availableLangs: ['vi'], defaultLang: 'vi', prodMode: true },
          loader: Loader,
        }),
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(GameHubPage);
    const http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    http.expectOne((req) => req.url.includes('/vocabulary/categories')).flush(page([]));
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
    http.verify();
  });
});
