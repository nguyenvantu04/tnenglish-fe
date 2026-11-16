import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { provideRouter, TitleStrategy } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideTransloco, TranslocoLoader, TranslocoService } from '@jsverse/transloco';
import { defer, of, ReplaySubject, throwError } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { TranslocoTitleStrategy } from './transloco-title.strategy';

@Component({ template: '' })
class Page {}

const vi = { vocabNext: { routeTitles: { reading: 'Bài đọc — TN English', review: 'Ôn tập — TN English' } } };
const en = { vocabNext: { routeTitles: { reading: 'Reading — TN English', review: 'Review — TN English' } } };

async function setup(failFirstEnglishLoad = false) {
  const english = new ReplaySubject<typeof en>(1);
  let englishAttempts = 0;
  class Loader implements TranslocoLoader {
    getTranslation(lang: string) {
      return lang === 'en' ? defer(() => failFirstEnglishLoad && englishAttempts++ === 0
        ? throwError(() => new Error('Translation temporarily unavailable')) : english) : of(vi);
    }
  }
  await TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'reading', component: Page, data: { titleKey: 'vocabNext.routeTitles.reading' } },
        { path: 'review', component: Page, data: { titleKey: 'vocabNext.routeTitles.review' } },
        { path: 'static', component: Page, title: 'Static — TN English' },
        { path: 'untitled', component: Page },
        { path: 'parent', data: { titleKey: 'vocabNext.routeTitles.reading' }, children: [
          { path: 'child', component: Page, data: { titleKey: 'vocabNext.routeTitles.review' } },
        ] },
      ]),
      { provide: TitleStrategy, useClass: TranslocoTitleStrategy },
      provideTransloco({ config: {
        availableLangs: ['vi', 'en'], defaultLang: 'vi', reRenderOnLangChange: true, prodMode: true,
        failedRetries: 0, fallbackLang: [],
      }, loader: Loader }),
    ],
  }).compileComponents();
  const transloco = TestBed.inject(TranslocoService);
  await new Promise<void>((resolve) => transloco.load('vi').subscribe(() => resolve()));
  const harness = await RouterTestingHarness.create('/reading');
  return { harness, transloco, english, title: TestBed.inject(Title) };
}

describe('Translated route titles with asynchronous language loading', () => {
  it('retains the last title on translation load failure and recovers on a later language selection', async () => {
    const { transloco, english, title } = await setup(true);
    expect(title.getTitle()).toBe('Bài đọc — TN English');
    transloco.setActiveLang('en');
    expect(title.getTitle()).toBe('Bài đọc — TN English');
    transloco.setActiveLang('vi');
    expect(title.getTitle()).toBe('Bài đọc — TN English');
    transloco.setActiveLang('en');
    english.next(en); english.complete();
    expect(title.getTitle()).toBe('Reading — TN English');
  });

  it('recovers the current route after a load failure without replacing a later static title', async () => {
    const { harness, transloco, english, title } = await setup(true);
    transloco.setActiveLang('en');
    expect(title.getTitle()).toBe('Bài đọc — TN English');
    transloco.setActiveLang('vi');
    await harness.navigateByUrl('/review');
    expect(title.getTitle()).toBe('Ôn tập — TN English');
    transloco.setActiveLang('en');
    await harness.navigateByUrl('/static');
    english.next(en); english.complete();
    expect(title.getTitle()).toBe('Static — TN English');
    await harness.navigateByUrl('/review');
    expect(title.getTitle()).toBe('Review — TN English');
  });
  it('updates the vocabulary title when a newly selected language finishes loading', async () => {
    const { transloco, english, title } = await setup();
    expect(title.getTitle()).toBe('Bài đọc — TN English');
    transloco.setActiveLang('en');
    // Simulate the same delayed load that the page Transloco directive initiates.
    transloco.load('en').subscribe();
    english.next(en);
    english.complete();
    expect(title.getTitle()).toBe('Reading — TN English');
  });

  it('uses the current route, not an obsolete reading title, when loading completes after navigation', async () => {
    const { harness, transloco, english, title } = await setup();
    transloco.setActiveLang('en');
    transloco.load('en').subscribe();
    await harness.navigateByUrl('/review');
    english.next(en);
    english.complete();
    expect(title.getTitle()).toBe('Review — TN English');
  });

  it('does not let a delayed English load replace the newly reselected Vietnamese title', async () => {
    const { transloco, english, title } = await setup();
    transloco.setActiveLang('en');
    transloco.load('en').subscribe();
    expect(title.getTitle()).toBe('Bài đọc — TN English');
    transloco.setActiveLang('vi');
    english.next(en);
    english.complete();
    expect(title.getTitle()).toBe('Bài đọc — TN English');
    transloco.setActiveLang('en');
    expect(title.getTitle()).toBe('Reading — TN English');
  });

  it('retains static fallback titles and cancels pending translations on routes without title keys', async () => {
    const { harness, transloco, english, title } = await setup();
    transloco.setActiveLang('en');
    transloco.load('en').subscribe();
    await harness.navigateByUrl('/static');
    expect(title.getTitle()).toBe('Static — TN English');
    english.next(en);
    english.complete();
    expect(title.getTitle()).toBe('Static — TN English');
    transloco.setActiveLang('vi');
    expect(title.getTitle()).toBe('Static — TN English');
    await harness.navigateByUrl('/untitled');
    expect(title.getTitle()).toBe('Static — TN English');
  });

  it('prefers the deepest route title key and keeps it reactive', async () => {
    const { harness, transloco, english, title } = await setup();
    await harness.navigateByUrl('/parent/child');
    expect(title.getTitle()).toBe('Ôn tập — TN English');
    transloco.setActiveLang('en');
    english.next(en);
    english.complete();
    expect(title.getTitle()).toBe('Review — TN English');
  });

  it('does not update document title after the strategy injector is destroyed', async () => {
    const { transloco, english, title } = await setup();
    transloco.setActiveLang('en');
    transloco.load('en').subscribe();
    expect(title.getTitle()).toBe('Bài đọc — TN English');
    TestBed.resetTestingModule();
    title.setTitle('Destination outside destroyed app');
    english.next(en);
    english.complete();
    expect(title.getTitle()).toBe('Destination outside destroyed app');
  });
});
