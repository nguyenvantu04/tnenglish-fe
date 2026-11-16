import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { StudyIdentity } from '../auth/study-identity';
import { SessionStudyStore } from '../session/session-study.store';
import { SetupPage } from './setup-page';

class Loader implements TranslocoLoader {
  getTranslation() { return of({}); }
}

async function render(source = 'WORD_SET', userId: string | null = 'user-1') {
  const store = { state: signal({ phase: 'IDLE' }), create: vi.fn(), retry: vi.fn() };
  await TestBed.configureTestingModule({
    imports: [SetupPage],
    providers: [
      provideRouter([]),
      { provide: ActivatedRoute, useValue: { snapshot: {
        data: { source }, paramMap: convertToParamMap({ slug: 'basics', wordSetId: '12' }),
      } } },
      { provide: StudyIdentity, useValue: { userId: () => userId } },
      { provide: SessionStudyStore, useValue: store },
      provideTransloco({ config: { availableLangs: ['en'], defaultLang: 'en', prodMode: true }, loader: Loader }),
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(SetupPage);
  fixture.detectChanges();
  return { fixture, component: fixture.componentInstance, store };
}

describe('SetupPage', () => {
  it('uses PrimeNG controls to select reverse, free practice and a longer batch', async () => {
    const { fixture, component, store } = await render();
    await fixture.whenStable();
    fixture.detectChanges();
    const reverse = fixture.nativeElement.querySelectorAll('p-radiobutton input')[1] as HTMLInputElement;
    reverse.click();
    fixture.detectChanges();
    const selectors = fixture.nativeElement.querySelectorAll('p-selectbutton');
    const practice = selectors[0].querySelectorAll('[role="button"]')[1] as HTMLElement;
    const longer = selectors[1].querySelectorAll('[role="button"]')[1] as HTMLElement;
    practice.click();
    longer.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(component.selectedMode).toBe('REVERSE');
    expect(component.intent).toBe('CRAM');
    expect(component.batchSize).toBe(20);
    expect(practice.getAttribute('aria-pressed')).toBe('true');
    expect(longer.getAttribute('aria-pressed')).toBe('true');
    const start = fixture.nativeElement.querySelector('button[pButton]') as HTMLButtonElement;
    start.click();
    expect(store.create).toHaveBeenCalledWith(expect.objectContaining({ mode: 'REVERSE', intent: 'CRAM', limit: 20 }));
  });

  it('defaults to a short scheduled session and keeps the word-set source', async () => {
    const { component, store } = await render();
    component.start();
    expect(store.create).toHaveBeenCalledWith(expect.objectContaining({
      source: 'WORD_SET', sourceId: 12, mode: 'FLASHCARD', intent: 'SRS', limit: 10,
    }));
  });

  it('offers a longer batch without changing the daily review source', async () => {
    const { component, store } = await render('DAILY_DUE');
    component.batchSize = 20;
    component.intent = 'CRAM';
    component.selectedMode = 'REVERSE';
    component.start();
    expect(store.create).toHaveBeenCalledWith(expect.objectContaining({
      source: 'DAILY_DUE', sourceId: null, mode: 'REVERSE', intent: 'CRAM', limit: 20,
    }));
  });

  it('does not create unsupported modes or duplicate an in-flight request', async () => {
    const { component, store } = await render();
    component.selectedMode = 'TYPING';
    component.start();
    expect(store.create).not.toHaveBeenCalled();
    component.selectedMode = 'FLASHCARD';
    store.state.set({ phase: 'SUBMITTING' });
    component.start();
    expect(store.create).not.toHaveBeenCalled();
  });

  it('shows a sign-in action before a guest attempts to start', async () => {
    const { fixture, component, store } = await render('WORD_SET', null);
    await fixture.whenStable();
    fixture.detectChanges();
    const login = fixture.nativeElement.querySelector('a[href^="/auth?"]') as HTMLAnchorElement | null;
    expect(login).not.toBeNull();
    expect(new URL(login!.href).searchParams.get('next')).toBe('/vocab/basics/12/setup');
    component.start();
    expect(store.create).not.toHaveBeenCalled();
  });
});
