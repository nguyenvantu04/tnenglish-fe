import { signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { of } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { StudyIdentity } from '../auth/study-identity';
import { CollectionPage } from './collection-page';

class Loader implements TranslocoLoader { getTranslation() { return of({}); } }

describe('Collection-first study entry', () => {
  it('links nonempty lessons to setup without creating a session or claiming personal progress', async () => {
    const query = convertToParamMap({ topic: '70', category: 'book', level: 'A2', browsePage: '2' });
    const params = convertToParamMap({ slug: 'travel' });
    await TestBed.configureTestingModule({ imports: [CollectionPage], providers: [
      provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
      { provide: StudyIdentity, useValue: { userId: signal('learner') } },
      { provide: ActivatedRoute, useValue: { paramMap: of(params), queryParamMap: of(query), snapshot: { paramMap: params, queryParamMap: query } } },
      provideTransloco({ config: { availableLangs: ['en'], defaultLang: 'en', prodMode: true }, loader: Loader }),
    ] }).compileComponents();
    const fixture = TestBed.createComponent(CollectionPage);
    const http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    http.expectOne(req => req.url.endsWith('/collections/slug/travel')).flush({ data: {
      id: 4, slug: 'travel', name: 'Travel', plan: 'FREE', level: 'A2', categories: [], wordSetCount: 2, totalWords: 10,
    } });
    http.expectOne(req => req.url.endsWith('/word-sets')).flush({ data: {
      items: [ { id: 7, name: 'Empty', wordCount: 0, displayOrder: 1 }, { id: 8, name: 'Airport', wordCount: 10, displayOrder: 2 } ],
      page: 0, hasNext: false, hasPrevious: false,
    } });
    fixture.detectChanges();
    expect(fixture.componentInstance.startSet()?.id).toBe(8);
    expect(fixture.nativeElement.querySelector('a[href="/vocab/travel/8/setup"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('a[href="/vocab/travel/7/setup"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('a[href="/vocab/travel/7"]')).not.toBeNull();
    expect(fixture.componentInstance.browseContext()).toEqual({ keyword: null, category: 'book', topic: '70', level: 'A2', page: 2 });
    http.expectNone(req => req.url.includes('/sessions'));
    http.verify();
  });
});
