import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { Observable, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../../core/services/auth.service';
import { PlanAccessStore } from '../../premium/services/plan-access.store';
import { WordlistApi } from '../api/wordlist.api';
import { WordAiPanel } from './word-ai-panel';
import { WordAiSuggestionDto } from '../api/wordlist.models';

class Loader implements TranslocoLoader {
  getTranslation() {
    return of({});
  }
}
async function setup() {
  const explainWord = vi.fn(
    (): Observable<WordAiSuggestionDto> =>
      throwError(() => ({ status: 429, domainCode: 'WORD_LOOKUP_AI_BUSY' })),
  );
  const refreshUsage = vi.fn();
  await TestBed.configureTestingModule({
    imports: [WordAiPanel],
    providers: [
      provideRouter([]),
      { provide: WordlistApi, useValue: { explainWord } },
      {
        provide: AuthService,
        useValue: { isAuthenticated: signal(true), authRevision: signal(0) },
      },
      {
        provide: PlanAccessStore,
        useValue: {
          ensure: vi.fn(),
          loading: signal(false),
          state: () => 'unknown',
          row: () => undefined,
          canUpgrade: () => false,
          refreshUsage,
        },
      },
      provideTransloco({
        config: { availableLangs: ['en'], defaultLang: 'en', prodMode: true },
        loader: Loader,
      }),
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(WordAiPanel);
  fixture.componentRef.setInput('word', 'journey');
  fixture.componentRef.setInput('context', 'Enjoy the journey.');
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, component: fixture.componentInstance, explainWord, refreshUsage };
}
describe('Word AI usage recovery', () => {
  it('refreshes once after an immediate AI response even if the busy state is never rendered', async () => {
    const { fixture, component, explainWord, refreshUsage } = await setup();
    explainWord.mockReturnValue(
      of({
        word: 'journey',
        recognized: true,
        explanation: 'A trip.',
        meaning: 'chuyến đi',
        pronunciation: '',
        partOfSpeech: 'noun',
        exampleSentence: '',
        exampleTranslation: '',
        synonyms: [],
        antonyms: [],
      }),
    );
    component.ask();
    fixture.detectChanges();
    expect(component.result()?.explanation).toBe('A trip.');
    expect(refreshUsage).toHaveBeenCalledTimes(1);
    expect(explainWord).toHaveBeenCalledTimes(1);
    expect(component.sentence()).toBe('Enjoy the journey.');
  });
  it('distinguishes a busy provider from an exhausted daily allowance', async () => {
    const { component, explainWord } = await setup();
    component.ask();
    expect(component.errorKey()).toBe('learnerUsage.busy');
    explainWord.mockReturnValue(
      throwError(() => ({ status: 429, domainCode: 'WORD_LOOKUP_AI_LIMIT' })),
    );
    component.ask();
    expect(component.errorKey()).toBe('wordlist.ai.limit');
  });
  it('does not treat an unknown 429 as a paid-upgrade requirement', async () => {
    const { component, explainWord } = await setup();
    explainWord.mockReturnValue(throwError(() => ({ status: 429, domainCode: 'RATE_LIMITED' })));
    component.ask();
    expect(component.errorKey()).toBe('learnerUsage.busy');
  });
  it('refreshes usage without clearing context or issuing another AI request', async () => {
    const { fixture, component, explainWord, refreshUsage } = await setup();
    component.ask();
    fixture.detectChanges();
    const draft = component.sentence();
    expect(refreshUsage).toHaveBeenCalledTimes(1);
    fixture.nativeElement.querySelector('app-feature-allowance button').click();
    expect(refreshUsage).toHaveBeenCalledTimes(2);
    expect(explainWord).toHaveBeenCalledTimes(1);
    expect(component.sentence()).toBe(draft);
    expect(draft).toBe('Enjoy the journey.');
    expect(fixture.nativeElement.querySelector('app-feature-allowance a').target).toBe('_blank');
  });
});
