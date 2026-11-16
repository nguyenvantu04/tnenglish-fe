import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { BehaviorSubject, of } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { API_CONFIG } from '../../../core/config/api.config';
import { AuthService } from '../../../core/services/auth.service';
import { StudyIdentity } from '../auth/study-identity';
import { ReadingExerciseDto } from '../api/vocabulary-next.models';
import { ReadingPage } from './reading-page';

class Loader implements TranslocoLoader {
  getTranslation() { return of({}); }
}
const root = `${API_CONFIG.baseUrl}/vocabulary/me`;
const exercise: ReadingExerciseDto = {
  id: 'private-exercise', title: 'Private passage', topic: 'Context', cefrLevel: 'B1',
  passage: 'An [___1___] a day.', blanks: [{ id: 'blank_1', index: 1, vocabularyId: 1, hint: 'fruit' }],
  wordBank: ['apple'], status: 'READY',
};
const envelope = (data: unknown) => ({ code: 200, message: 'ok', data });

async function render(initialUser: string | null = 'user-a') {
  const userId = signal<string | null>(initialUser);
  const authRevision = signal(0);
  const isAuthenticated = signal(!!initialUser);
  const params = new BehaviorSubject(convertToParamMap({ slug: 'first', wordSetId: '10' }));
  await TestBed.configureTestingModule({
    imports: [ReadingPage],
    providers: [
      provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
      { provide: StudyIdentity, useValue: { userId, status: signal(initialUser ? 'ready' : 'guest') } },
      { provide: AuthService, useValue: { authRevision, isAuthenticated } },
      { provide: ActivatedRoute, useValue: {
        paramMap: params.asObservable(),
        get snapshot() { return { paramMap: params.value }; },
      } },
      provideTransloco({ config: { availableLangs: ['en'], defaultLang: 'en', prodMode: true }, loader: Loader }),
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(ReadingPage);
  const http = TestBed.inject(HttpTestingController);
  fixture.detectChanges();
  return { fixture, http, userId, authRevision, isAuthenticated, params, component: fixture.componentInstance };
}

function expectCleared(component: ReadingPage) {
  expect(component.exercise()).toBeNull();
  expect(component.segments()).toEqual([]);
  expect(component.gradeResult()).toBeNull();
  expect(component.userAnswers).toEqual({});
  expect(component.revealedBlankIds).toEqual([]);
  expect(component.showHints()).toBe(false);
  expect(component.showWordBank()).toBe(false);
  expect(component.checking()).toBe(false);
  expect(component.phase()).toBe('INTRO');
}

describe('Reading identity and route lifecycle with actual HTTP adapter', () => {
  it('does not create a reading job for a guest', async () => {
    const { component, http } = await render(null);
    component.generatePassage();
    http.expectNone(`${root}/reading-jobs`);
    expectCleared(component);
    http.verify();
  });

  it('offers guests a sign-in link retaining the current reading source instead of a dead generation action', async () => {
    const { component, fixture, http, params } = await render(null);
    const login = fixture.nativeElement.querySelector('a[href^="/auth"]') as HTMLAnchorElement | null;
    expect(login).not.toBeNull();
    const url = new URL(login!.getAttribute('href')!, 'https://tnenglish.test');
    expect(url.pathname).toBe('/auth');
    expect(url.searchParams.get('next')).toBe('/vocab/first/10/reading');
    expect(login!.classList.contains('p-button')).toBe(true);
    expect(login!.textContent).toContain('vocabNext.errors.login');
    expect(Array.from(fixture.nativeElement.querySelectorAll('button')).some(
      button => (button as HTMLButtonElement).textContent?.includes('vocabNext.reading.start'),
    )).toBe(false);
    params.next(convertToParamMap({ slug: 'second', wordSetId: '20' }));
    fixture.detectChanges();
    const updated = fixture.nativeElement.querySelector('a[href^="/auth"]') as HTMLAnchorElement;
    expect(new URL(updated.getAttribute('href')!, 'https://tnenglish.test').searchParams.get('next'))
      .toBe('/vocab/second/20/reading');
    component.generatePassage();
    http.expectNone(`${root}/reading-jobs`);
    expectCleared(component);
    http.verify();
  });

  it('cancels pending generation on account replacement before accepting a new job', async () => {
    const { component, fixture, http, userId } = await render();
    component.generatePassage();
    const old = http.expectOne(`${root}/reading-jobs`);
    userId.set('user-b');
    fixture.detectChanges();
    expect(old.cancelled).toBe(true);
    expectCleared(component);
    component.generatePassage();
    const current = http.expectOne(`${root}/reading-jobs`);
    expect(current.request.body.wordSetId).toBe(10);
    current.flush(envelope({ ...exercise, id: 'user-b-exercise' }));
    expect(component.exercise()?.id).toBe('user-b-exercise');
    http.verify();
  });

  it('clears loaded answers, reveals and private presentation on logout', async () => {
    const { component, fixture, http, userId } = await render();
    component.generatePassage();
    http.expectOne(`${root}/reading-jobs`).flush(envelope(exercise));
    component.userAnswers['blank_1'] = 'apple';
    component.revealBlank('blank_1');
    component.showHints.set(true);
    component.showWordBank.set(true);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Private passage');
    userId.set(null);
    fixture.detectChanges();
    expectCleared(component);
    expect(fixture.nativeElement.textContent).not.toContain('Private passage');
    component.submitGrade();
    http.expectNone(`${root}/reading-exercises/${exercise.id}/grade`);
    http.verify();
  });

  it('cancels a grade when the reused route changes and generates only for the new source', async () => {
    const { component, fixture, http, params } = await render();
    component.generatePassage();
    http.expectOne(`${root}/reading-jobs`).flush(envelope(exercise));
    component.userAnswers['blank_1'] = 'apple';
    component.submitGrade();
    const grade = http.expectOne(`${root}/reading-exercises/${exercise.id}/grade`);
    params.next(convertToParamMap({ slug: 'second', wordSetId: '20' }));
    fixture.detectChanges();
    expect(grade.cancelled).toBe(true);
    expectCleared(component);
    component.generatePassage();
    const current = http.expectOne(`${root}/reading-jobs`);
    expect(current.request.body.wordSetId).toBe(20);
    current.flush(envelope({ ...exercise, id: 'new-source' }));
    expect(component.exercise()?.id).toBe('new-source');
    http.verify();
  });

  it('blocks a stale command on auth revision change even while identity still resolves the old user', async () => {
    const { component, fixture, http, authRevision } = await render();
    component.generatePassage();
    http.expectOne(`${root}/reading-jobs`).flush(envelope(exercise));
    authRevision.update((revision) => revision + 1);
    component.submitGrade();
    http.expectNone(`${root}/reading-exercises/${exercise.id}/grade`);
    expectCleared(component);
    fixture.detectChanges();
    component.generatePassage();
    http.expectOne(`${root}/reading-jobs`).flush(envelope({ ...exercise, id: 'new-auth-session' }));
    expect(component.exercise()?.id).toBe('new-auth-session');
    http.verify();
  });

  it.each(['success', 'error'] as const)('ignores a generation %s received after auth change before effects run', async (outcome) => {
    const { component, fixture, http, authRevision } = await render();
    component.generatePassage();
    const old = http.expectOne(`${root}/reading-jobs`);
    authRevision.update((revision) => revision + 1);
    if (outcome === 'success') old.flush(envelope(exercise));
    else old.flush({}, { status: 503, statusText: 'Unavailable' });
    expectCleared(component);
    expect(component.error()).toBeNull();
    fixture.detectChanges();
    component.generatePassage();
    http.expectOne(`${root}/reading-jobs`).flush(envelope({ ...exercise, id: 'current' }));
    expect(component.exercise()?.id).toBe('current');
    http.verify();
  });

  it('ignores a grade response after source replacement before effects run', async () => {
    const { component, fixture, http, params } = await render();
    component.generatePassage();
    http.expectOne(`${root}/reading-jobs`).flush(envelope(exercise));
    component.submitGrade();
    const grade = http.expectOne(`${root}/reading-exercises/${exercise.id}/grade`);
    params.next(convertToParamMap({ slug: 'second', wordSetId: '20' }));
    grade.flush(envelope({ exerciseId: exercise.id, score: 1, total: 1, accuracy: 100, results: [] }));
    expectCleared(component);
    fixture.detectChanges();
    component.generatePassage();
    const current = http.expectOne(`${root}/reading-jobs`);
    expect(current.request.body.wordSetId).toBe(20);
    current.flush(envelope({ ...exercise, id: 'new-source' }));
    expect(component.gradeResult()).toBeNull();
    http.verify();
  });

  it('cancels pending HTTP and blocks commands after destruction', async () => {
    const { component, fixture, http } = await render();
    component.generatePassage();
    const pending = http.expectOne(`${root}/reading-jobs`);
    fixture.destroy();
    expect(pending.cancelled).toBe(true);
    expectCleared(component);
    component.generatePassage();
    component.submitGrade();
    http.expectNone(`${root}/reading-jobs`);
    http.verify();
  });

  it('blocks stale grade commands immediately after logout before effects run', async () => {
    const { component, http, userId } = await render();
    component.generatePassage();
    http.expectOne(`${root}/reading-jobs`).flush(envelope(exercise));
    userId.set(null);
    component.submitGrade();
    http.expectNone(`${root}/reading-exercises/${exercise.id}/grade`);
    http.verify();
  });
});
