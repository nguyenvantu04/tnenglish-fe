import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminAudioQuality } from './admin-audio-quality';
import { AuthService } from '../../../../core/services/auth.service';
import { API_CONFIG } from '../../../../core/config/api.config';

class Loader implements TranslocoLoader {
  getTranslation() { return of({ audioQuality: {
    title: 'Audio review', scope: 'Local inspection', loading: 'Loading', unverified: 'Unverified',
    pass: 'Screened', review: 'Needs review', preview: 'Preview', recheck: 'Recheck stored',
    running: 'Comparing audio', unavailable: 'Server unsupported', conflict: 'Reload changed lesson',
    error: 'Inspection failed', proposal: 'Proposal', notApplied: 'Not applied', listen: 'Listen',
    stop: 'Stop', proposalPass: 'Screened proposal', proposalReview: 'Review proposal',
  } }); }
}
class LocalAudio extends EventTarget {
  currentTime = 0;
  play = vi.fn().mockResolvedValue(undefined);
  pause = vi.fn();
  load = vi.fn();
  constructor(readonly src: string) { super(); }
}
const review = { status: 'NEEDS_REVIEW', issues: [] };
const row = { orderIndex: 0, startTime: 55.8, endTime: 59.09, transcript: 'The fertilizer costs about $10.' };

describe('Admin audio review without live backend or media requests', () => {
  let http: HttpTestingController;
  let revision: ReturnType<typeof signal<number>>;
  let audio: LocalAudio[];
  beforeEach(async () => {
    revision = signal(0); audio = [];
    vi.stubGlobal('Audio', class extends LocalAudio {
      constructor(src: string) { super(src); audio.push(this); }
    });
    await TestBed.configureTestingModule({
      imports: [AdminAudioQuality],
      providers: [provideHttpClient(), provideHttpClientTesting(),
        { provide: AuthService, useValue: { authRevision: revision } },
        provideTransloco({ config: { availableLangs: ['en'], defaultLang: 'en', prodMode: true }, loader: Loader }),
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => { http.verify({ ignoreCancelled: true }); vi.unstubAllGlobals(); });
  const endpoint = (module = 'dictation', id = 49) => API_CONFIG.baseUrl
    + (module === 'dictation' ? '/admin/dictation-lessons/' : '/shadowing/admin/lessons/') + id + '/audio-quality';
  function render(module: 'dictation' | 'shadowing' = 'dictation') {
    const fixture = TestBed.createComponent(AdminAudioQuality);
    fixture.componentRef.setInput('module', module);
    fixture.componentRef.setInput('id', 49);
    fixture.componentRef.setInput('editable', true);
    fixture.componentRef.setInput('version', 3);
    fixture.componentRef.setInput('mediaUrl', module === 'dictation' ? 'dictation/49/full.mp3' : '/shadowing/catalog-media/lesson-49/full.mp3');
    fixture.detectChanges();
    return fixture;
  }
  function flushReport(module = 'dictation') { http.expectOne(endpoint(module)).flush({ data: review }); }

  it('shows loading and disables commands until the read-only report resolves', () => {
    const f = render();
    expect(f.componentInstance.loading()).toBe(true);
    expect(Array.from(f.nativeElement.querySelectorAll('button')).every(b => (b as HTMLButtonElement).disabled)).toBe(true);
    const request = http.expectOne(endpoint()); expect(request.request.method).toBe('GET');
    request.flush({ data: review }); f.detectChanges();
    expect(f.componentInstance.loading()).toBe(false);
    expect(f.componentInstance.report()).toEqual(review);
    f.destroy();
  });
  it.each([404, 501, 409, 500])('keeps HTTP %s actionable without a false passing report', status => {
    const f = render(); http.expectOne(endpoint()).flush({}, { status, statusText: 'error' });
    expect(f.componentInstance.errorKey()).toBe(status === 409 ? 'audioQuality.conflict' : status === 500 ? 'audioQuality.error' : 'audioQuality.unavailable');
    expect(f.componentInstance.report()).toBeNull(); expect(f.componentInstance.loading()).toBe(false); f.destroy();
  });
  it('preview only presents a proposal and never rechecks or publishes', () => {
    const f = render(); flushReport(); f.componentInstance.preview();
    const request = http.expectOne(endpoint() + '/preview'); expect(request.request.method).toBe('POST');
    request.flush({ data: { sentences: [row], quality: review } }); f.detectChanges();
    expect(f.componentInstance.proposal()?.sentences).toEqual([row]);
    expect(f.componentInstance.report()).toEqual(review); expect(f.componentInstance.busy()).toBe(false);
    http.expectNone(endpoint() + '/recheck'); http.expectNone(API_CONFIG.baseUrl + '/admin/dictation-lessons/49/status'); f.destroy();
  });
  it('rechecks only an editable draft and includes the Shadowing expected version', () => {
    const f = render('shadowing'); flushReport('shadowing');
    f.componentRef.setInput('editable', false); f.detectChanges(); f.componentInstance.recheck();
    http.expectNone(endpoint('shadowing') + '/recheck');
    f.componentRef.setInput('editable', true); f.detectChanges(); f.componentInstance.recheck();
    const request = http.expectOne(endpoint('shadowing') + '/recheck'); expect(request.request.body).toEqual({ expectedVersion: 3 });
    request.flush({ data: review }); expect(f.componentInstance.report()).toEqual(review); f.destroy();
  });
  it('blocked edits cancel loading and prevent both inference commands', () => {
    const f = render(); const pending = http.expectOne(endpoint());
    f.componentRef.setInput('blocked', true); f.detectChanges();
    expect(pending.cancelled).toBe(true); expect(f.componentInstance.loading()).toBe(false);
    f.componentInstance.preview(); f.componentInstance.recheck();
    http.expectNone(endpoint() + '/preview'); http.expectNone(endpoint() + '/recheck'); f.destroy();
  });
  it('same-ID content revision reloads the report and ignores an old proposal response', () => {
    const f = render(); flushReport(); f.componentInstance.preview(); const old = http.expectOne(endpoint() + '/preview');
    f.componentRef.setInput('contentRevision', 'changed'); f.detectChanges();
    flushReport(); old.flush({ data: { sentences: [row], quality: { status: 'PASS', issues: [] } } });
    expect(f.componentInstance.proposal()).toBeNull(); expect(f.componentInstance.report()).toEqual(review); f.destroy();
  });
  it('an authentication revision clears previous-account diagnostics', () => {
    const f = render(); flushReport(); f.componentInstance.preview();
    http.expectOne(endpoint() + '/preview').flush({ data: { sentences: [row], quality: review } });
    revision.update(n => n + 1); f.detectChanges();
    expect(f.componentInstance.proposal()).toBeNull(); expect(f.componentInstance.report()).toBeNull();
    http.expectOne(endpoint()).flush({ data: null }); f.destroy();
  });
  it('rejects external diagnostic media before constructing an audio object', () => {
    const f = render(); flushReport(); f.componentRef.setInput('mediaUrl', 'https://example.com/private.mp3'); f.detectChanges(); flushReport();
    f.componentInstance.play(row); expect(audio).toHaveLength(0); expect(f.componentInstance.error()).toBe(true); f.destroy();
  });
  it('uses approved gateway media and isolates old ended/error callbacks from current playback', async () => {
    const f = render(); flushReport(); f.componentInstance.play(row);
    const first = audio[0]; expect(first.src).toBe(API_CONFIG.baseUrl + '/uploads/dictation/49/full.mp3');
    first.dispatchEvent(new Event('loadedmetadata')); expect(first.currentTime).toBe(row.startTime); expect(first.play).toHaveBeenCalledTimes(1);
    f.componentInstance.play(row); const current = audio[1]; current.dispatchEvent(new Event('loadedmetadata'));
    first.dispatchEvent(new Event('ended')); first.dispatchEvent(new Event('error'));
    expect(current.pause).not.toHaveBeenCalled();
    f.componentInstance.stop(); expect(current.pause).toHaveBeenCalledTimes(1); await Promise.resolve(); f.destroy();
  });
  it('stops at the proposal end without issuing any server write', async () => {
    const f = render(); flushReport(); f.componentInstance.play(row);
    const current = audio[0]; current.dispatchEvent(new Event('loadedmetadata')); current.currentTime = row.endTime;
    await vi.waitFor(() => expect(current.pause).toHaveBeenCalled(), { timeout: 500 }); f.destroy();
  });
  it('cleans up a play rejection and presents a generic media error', async () => {
    const f = render(); flushReport(); f.componentInstance.play(row);
    const current = audio[0]; current.play.mockRejectedValueOnce(new Error('blocked'));
    current.dispatchEvent(new Event('loadedmetadata')); await Promise.resolve(); await Promise.resolve();
    expect(current.pause).toHaveBeenCalled(); expect(f.componentInstance.errorKey()).toBe('audioQuality.error');
    expect(f.componentInstance.error()).toBe(true); f.destroy();
  });
  it('stops playback when blocking edits or component destruction occurs', () => {
    const f = render(); flushReport(); f.componentInstance.play(row); audio[0].dispatchEvent(new Event('loadedmetadata'));
    f.componentRef.setInput('blocked', true); f.detectChanges(); expect(audio[0].pause).toHaveBeenCalled();
    f.componentRef.setInput('blocked', false); f.detectChanges(); flushReport(); f.componentInstance.play(row);
    f.destroy(); expect(audio[1].pause).toHaveBeenCalled();
  });
});
