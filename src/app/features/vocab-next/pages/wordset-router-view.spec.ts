import { signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { API_CONFIG } from '../../../core/config/api.config';
import { StudyIdentity } from '../auth/study-identity';
import { StudyAudio } from '../audio/study-audio';
import { VOCAB_NEXT_ROUTES } from '../vocab-next.routes';
import { WordsetPage } from './wordset-page';

class Loader implements TranslocoLoader {
  getTranslation() {
    return of({ vocabNext: { common: {}, wordset: { cards: 'Cards', table: 'Table' }, hub: {}, games: {}, reading: {} } });
  }
}

const root = `${API_CONFIG.baseUrl}/vocabulary`;

describe('Wordset actual Router view navigation', () => {
  it('keeps the active tab focused after keyboard view navigation and any catalog reload settles', async () => {
    const route = VOCAB_NEXT_ROUTES[0].children!.find((candidate) => candidate.path === ':slug/:wordSetId')!;
    await TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'vocab', children: [route] }]),
        provideHttpClient(), provideHttpClientTesting(),
        { provide: StudyIdentity, useValue: { userId: signal('user-a') } },
        { provide: StudyAudio, useValue: { stop: vi.fn(), play: vi.fn(), speak: vi.fn() } },
        provideTransloco({
          config: { availableLangs: ['en'], defaultLang: 'en', prodMode: true }, loader: Loader,
        }),
      ],
    }).compileComponents();
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/vocab/collection-a/7?page=2', WordsetPage);
    const http = TestBed.inject(HttpTestingController);
    flushCatalog(http);
    harness.detectChanges();
    const card = harness.routeNativeElement!.querySelector<HTMLButtonElement>('#wordset-view-card-tab')!;
    card.focus();
    expect(document.activeElement).toBe(card);
    card.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    await vi.waitFor(() => {
      harness.detectChanges();
      expect(TestBed.inject(Router).url).toBe('/vocab/collection-a/7?page=2&view=table');
    });
    // Both cached projection and refetch are acceptable; neither may lose keyboard focus.
    flushCatalog(http, false);
    harness.detectChanges();
    expect(harness.routeDebugElement!.componentInstance).toBe(page);
    expect(page.view()).toBe('table');
    const table = harness.routeNativeElement!.querySelector<HTMLButtonElement>('#wordset-view-table-tab')!;
    expect(table.getAttribute('aria-selected')).toBe('true');
    expect(table.tabIndex).toBe(0);
    expect(harness.routeNativeElement!.querySelector('[role="tabpanel"]')?.getAttribute('aria-labelledby')).toBe(table.id);
    expect(document.activeElement).toBe(table);
    http.verify();
  });
});

function flushCatalog(http: HttpTestingController, required = true) {
  const sets = http.match(`${root}/word-sets/7`);
  const words = http.match((request) => request.url === `${root}/words`);
  if (required) { expect(sets).toHaveLength(1); expect(words).toHaveLength(1); }
  for (const request of sets) request.flush(envelope({ id: 7, name: 'Unit one', wordCount: 10 }));
  for (const request of words) {
    expect(request.request.params.get('page')).toBe('2');
    request.flush(envelope({ items: [], page: 2, size: 20, totalElements: 50, totalPages: 3, hasPrevious: true, hasNext: false }));
  }
}

function envelope<T>(data: T) { return { code: 200, message: 'ok', data }; }
