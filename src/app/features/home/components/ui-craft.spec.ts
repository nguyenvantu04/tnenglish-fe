import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { RecommendationSectionComponent } from './recommendation-section/recommendation-section';
import { ThisWeekComponent } from './this-week/this-week';
import { VocabularyNextApi } from '../../vocab-next/api/vocabulary-next.api';
import { DictationService } from '../../dictation/services/dictation.service';
import { HomeOverviewService } from '../services/home-overview.service';
import { DailyActivityService } from '../services/daily-activity.service';
import { ToastService } from '../../../shared/services/toast.service';

class Loader implements TranslocoLoader { getTranslation() { return of({}); } }
const translations = () => provideTransloco({ config: { availableLangs: ['en'], defaultLang: 'en', prodMode: true }, loader: Loader });

describe('Truthful study overview presentation', () => {
  it('shows actual collection counts without fabricated progress or unverified lesson status', async () => {
    const createSession = vi.fn();
    await TestBed.configureTestingModule({
      imports: [RecommendationSectionComponent],
      providers: [provideRouter([]), translations(),
        { provide: VocabularyNextApi, useValue: { collections: () => of({ items: [{ id: 1, slug: 'oxford', name: 'Oxford', wordSetCount: 9, totalWords: 167, plan: 'FREE' }] }), createSession } },
        { provide: DictationService, useValue: { getAll: () => of({ data: { items: [{ id: 2, title: 'Listening', sentenceCount: 13 }] } }) } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(RecommendationSectionComponent);
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('167');
    expect(fixture.nativeElement.querySelector('.w-1\\/4')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('recommendations.notStarted');
    expect(fixture.nativeElement.querySelector('a[href="/vocab/oxford"]')).not.toBeNull();
    expect(createSession).not.toHaveBeenCalled();
  });

  it('renders seven day labels once and keeps check-in behind the real daily goal', async () => {
    const checkInToday = vi.fn();
    await TestBed.configureTestingModule({
      imports: [ThisWeekComponent],
      providers: [translations(),
        { provide: HomeOverviewService, useValue: { getOverview: () => of({ history: [], today: { studyMinutes: 0, dailyGoalMinutes: 15, checkedIn: false } }) } },
        { provide: DailyActivityService, useValue: { checkInToday } },
        { provide: ToastService, useValue: { success: vi.fn(), error: vi.fn() } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(ThisWeekComponent);
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.h-7.w-7')).toHaveLength(7);
    expect(fixture.nativeElement.querySelectorAll('button')).toHaveLength(0);
    expect(fixture.nativeElement.textContent).toContain('0/15');
    fixture.componentInstance.checkInToday();
    expect(checkInToday).not.toHaveBeenCalled();
  });
});
