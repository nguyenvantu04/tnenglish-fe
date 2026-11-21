import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { of } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { AdminTopicsPage } from './admin-topics-page';
import { API_CONFIG } from '../../../../core/config/api.config';
class Loader implements TranslocoLoader { getTranslation() { return of({ adminTopics: { title: 'Content topics', loadError: 'Load failed' } }); } }

describe('AdminTopicsPage', () => {
  async function setup() {
    await TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
      provideTransloco({ config: { availableLangs: ['en'], defaultLang: 'en', reRenderOnLangChange: true, prodMode: true }, loader: Loader })] }).compileComponents();
    const fixture = TestBed.createComponent(AdminTopicsPage); fixture.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    for (const req of http.match(r => r.url.endsWith('/sync'))) req.flush({ data: { enabled: false, projection: { revision: -1, lastSuccess: null }, lastError: null } });
    return { fixture, page: fixture.componentInstance, http };
  }
  it('distinguishes unavailable data from a true empty list', async () => {
    const { fixture, page, http } = await setup();
    http.expectOne(r => r.url.endsWith('/admin/topics')).flush({}, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(page.listFailed()).toBe(true);
    expect(fixture.nativeElement.textContent).not.toContain('adminTopics.emptyTitle');
    expect(fixture.nativeElement.querySelector('[role=alert]')).not.toBeNull();
    http.verify();
  });
  it('keeps an edited draft and reports a version conflict without blind retry', async () => {
    const { fixture, page, http } = await setup();
    http.expectOne(r => r.url.endsWith('/admin/topics')).flush({ data: { items: [], page: 0, size: 20, totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false } });
    page.open({ id: 1, name: 'Travel', nameEn: null, description: null, slug: 'travel', active: true, version: 3 });
    page.name = 'Travel edited'; page.save();
    const req = http.expectOne(`${API_CONFIG.baseUrl}/admin/topics/1`);
    expect(req.request.body.expectedVersion).toBe(3);
    req.flush({}, { status: 409, statusText: 'Conflict' }); fixture.detectChanges();
    expect(page.showEditor()).toBe(true); expect(page.name).toBe('Travel edited');
    expect(page.error()).toBe('adminTopics.conflict'); expect(page.busy()).toBe(false);
    http.verify();
  });
});
