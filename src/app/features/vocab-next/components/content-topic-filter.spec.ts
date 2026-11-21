import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { BehaviorSubject, of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { ContentTopicFilter, parseTopicId } from './content-topic-filter';
class Loader implements TranslocoLoader { getTranslation() { return of({}); } }
async function render(source: 'vocabulary' | 'dictation' = 'vocabulary') {
  const query = new BehaviorSubject(convertToParamMap({ category: 'book', topic: '7' }));
  const navigate = vi.fn().mockResolvedValue(true);
  await TestBed.configureTestingModule({
    imports: [ContentTopicFilter], providers: [provideHttpClient(), provideHttpClientTesting(),
      { provide: ActivatedRoute, useValue: { queryParamMap: query.asObservable() } },
      { provide: Router, useValue: { navigate } },
      provideTransloco({ config: { availableLangs: ['vi'], defaultLang: 'vi', prodMode: true }, loader: Loader }),
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(ContentTopicFilter);
  fixture.componentRef.setInput('source', source);
  fixture.detectChanges();
  return { fixture, http: TestBed.inject(HttpTestingController), navigate, query };
}
describe('ContentTopicFilter', () => {
  it('loads every page and preserves the legacy category when choosing or clearing', async () => {
    const { fixture, http, navigate, query } = await render();
    http.expectOne(r => r.url.endsWith('/vocabulary/topics') && r.params.get('page') === '0')
      .flush({ data: { items: [{ id: 7, name: 'Travel' }], hasNext: true } });
    http.expectOne(r => r.url.endsWith('/vocabulary/topics') && r.params.get('page') === '1')
      .flush({ data: { items: [{ id: 8, name: 'Work' }], hasNext: false } });
    expect(fixture.componentInstance.topics()).toHaveLength(2);
    expect(fixture.componentInstance.selected()).toBe(7);
    fixture.componentInstance.choose(8);
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { topic: 8, page: 0 }, queryParamsHandling: 'merge' }));
    query.next(convertToParamMap({ category: 'book', topic: '8' }));
    fixture.componentInstance.choose(null);
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { topic: null, page: 0 }, queryParamsHandling: 'merge' }));
    http.verify();
  });
  it('uses source-local metadata and reports failures without resetting the selected topic', async () => {
    const { fixture, http } = await render('dictation');
    http.expectOne(r => r.url.endsWith('/dictation-lessons/topics')).flush({}, { status: 503, statusText: 'Unavailable' });
    expect(fixture.componentInstance.failed()).toBe(true);
    expect(fixture.componentInstance.selected()).toBe(7);
    expect(fixture.componentInstance.loading()).toBe(false);
    http.verify();
  });
  it.each(['0', '-1', '1.5', 'Infinity', '9007199254740992', '2e3', 'text'])('rejects invalid topic %s', value => {
    expect(parseTopicId(value)).toBeNull();
  });
});
