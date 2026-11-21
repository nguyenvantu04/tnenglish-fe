import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AdminTopicsApi } from './admin-topics.api';
import { API_CONFIG } from '../../../core/config/api.config';

describe('AdminTopicsApi', () => {
  let api: AdminTopicsApi; let http: HttpTestingController;
  const root = API_CONFIG.baseUrl;
  beforeEach(() => { TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] }); api = TestBed.inject(AdminTopicsApi); http = TestBed.inject(HttpTestingController); });
  afterEach(() => http.verify());
  it('loads every topic page including retired rows rather than truncating assignments', () => {
    let result: unknown;
    api.all().subscribe(v => result = v);
    const first = http.expectOne(r => r.url === `${root}/admin/topics` && r.params.get('page') === '0');
    expect(first.request.params.get('activeOnly')).toBe('false');
    first.flush({ data: { items: [{ id: 1, active: false }], page: 0, hasNext: true } });
    http.expectOne(r => r.params.get('page') === '1').flush({ data: { items: [{ id: 2, active: true }], page: 1, hasNext: false } });
    expect(result).toEqual([{ id: 1, active: false }, { id: 2, active: true }]);
  });
  it('sends canonical topic IDs and content version without legacy category replacement', () => {
    api.saveCollection({ id: 7, expectedVersion: 4, topicIds: [2] }, [2, 3]).subscribe();
    const req = http.expectOne(`${root}/vocabulary/admin/topics/collections/7`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ expectedVersion: 4, topicIds: [2, 3] });
    req.flush({ data: { id: 7, expectedVersion: 5, topicIds: [2, 3] } });
  });
  it('supports explicit clearing of the primary listening topic', () => {
    api.saveLesson({ id: 8, topicId: 2, expectedVersion: 1 }, null).subscribe();
    const req = http.expectOne(`${root}/admin/dictation-lessons/topics/8`);
    expect(req.request.body).toEqual({ expectedVersion: 1, topicId: null });
    req.flush({ data: { id: 8, topicId: null, expectedVersion: 2 } });
  });
  it('fails malformed envelopes instead of presenting them as empty data', () => {
    let failed = false;
    api.list().subscribe({ error: () => failed = true });
    http.expectOne(r => r.url === `${root}/admin/topics`).flush({ code: 200 });
    expect(failed).toBe(true);
  });
});
