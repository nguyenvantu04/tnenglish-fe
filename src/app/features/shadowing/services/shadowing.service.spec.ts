import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, beforeEach } from 'vitest';

import { ShadowingService } from './shadowing.service';
import { API_CONFIG } from '../../../core/config/api.config';

/** Kiểm tra shadowing.service gọi đúng endpoint microservice (qua gateway). */
describe('ShadowingService', () => {
  let service: ShadowingService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(ShadowingService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  it('getShadowingContent gọi api endpoint chế độ shadowing', () => {
    service.getShadowingContent(3).subscribe();

    const req = httpMock.expectOne(
      `${API_CONFIG.baseUrl}/dictation-lessons/3/shadowing-content`,
    );
    expect(req.request.method).toBe('GET');
    req.flush({ message: 'ok', data: null, code: 200 });
  });

  it('submitAttempt gửi FormData đúng các trường', () => {
    const blob = new Blob([new Uint8Array([1, 2])], { type: 'audio/webm' });

    service
      .submitAttempt({ sentenceId: 7, lessonId: 3, blob, durationMs: 2500 })
      .subscribe();

    const req = httpMock.expectOne(`${API_CONFIG.baseUrl}/shadowing/attempts`);
    expect(req.request.method).toBe('POST');

    const form = req.request.body as FormData;
    expect(form.get('sentenceId')).toBe('7');
    expect(form.get('lessonId')).toBe('3');
    expect(form.get('durationMs')).toBe('2500');
    expect((form.get('audio') as File).name).toBe('recording.webm');

    req.flush({ message: 'ok', data: null, code: 201 });
  });

  it('getHistory gửi sentenceId + limit qua query params', () => {
    service.getHistory(7, 5).subscribe();

    const req = httpMock.expectOne(
      (r) => r.url === `${API_CONFIG.baseUrl}/shadowing/attempts`,
    );
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('sentenceId')).toBe('7');
    expect(req.request.params.get('limit')).toBe('5');
    req.flush({ message: 'ok', data: [], code: 200 });
  });

  it('deleteAttempt gọi DELETE đúng id', () => {
    service.deleteAttempt(9).subscribe();

    const req = httpMock.expectOne(`${API_CONFIG.baseUrl}/shadowing/attempts/9`);
    expect(req.request.method).toBe('DELETE');
    req.flush({ message: 'ok', data: null, code: 200 });
  });

  it('recordingUrl nối qua gateway cho đường dẫn tương đối', () => {
    expect(service.recordingUrl('/shadowing/audio/x.mp3')).toBe(
      `${API_CONFIG.baseUrl}/shadowing/audio/x.mp3`,
    );
    expect(service.recordingUrl('http://cdn/x.mp3')).toBe('http://cdn/x.mp3');
  });
});
