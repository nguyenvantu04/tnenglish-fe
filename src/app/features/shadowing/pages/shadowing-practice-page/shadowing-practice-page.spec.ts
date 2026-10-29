import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { TranslocoService } from '@jsverse/transloco';
import { of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ShadowingPracticePageComponent } from './shadowing-practice-page';
import { ShadowingService } from '../../services/shadowing.service';
import { ShadowingNotificationService } from '../../services/shadowing-notification.service';
import { DictationSentenceResponse } from '../../../dictation/dto/dictation-lesson.dto';

/** Unit tests for selection/authorization UX. Backend separately enforces Premium. */
describe('Shadowing scoring selection', () => {
  let page: ShadowingPracticePageComponent;
  let service: {
    getScoringOptions: ReturnType<typeof vi.fn>;
    submitAttempt: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    service = {
      getScoringOptions: vi.fn().mockReturnValue(
        of({
          data: {
            premium: false,
            whisperAvailable: true,
            azureAvailable: true,
          },
        }),
      ),
      submitAttempt: vi.fn().mockReturnValue(of({ data: null })),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: ShadowingService, useValue: service },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => '3' } } } },
        { provide: Router, useValue: { navigate: vi.fn() } },
        { provide: Title, useValue: { setTitle: vi.fn() } },
        {
          provide: TranslocoService,
          useValue: {
            getActiveLang: () => 'en',
            translate: (key: string) => key,
            langChanges$: of('en'),
          },
        },
        {
          provide: ShadowingNotificationService,
          useValue: {
            notifications$: new Subject(),
            disconnect: vi.fn(),
            connect: vi.fn(),
          },
        },
      ],
    }).overrideComponent(ShadowingPracticePageComponent, { set: { template: '', imports: [] } });
    page = TestBed.createComponent(ShadowingPracticePageComponent).componentInstance;
    page.sentences.set([{ id: 7, transcript: 'the cat' } as DictationSentenceResponse]);
    page.recording.set({ blob: new Blob(['voice']), mimeType: 'audio/webm', durationMs: 2500 });
  });

  it('does not submit before scoring access is loaded', () => {
    page.submitAttempt();
    expect(service.submitAttempt).not.toHaveBeenCalled();
  });

  it('free accounts remain Whisper-only even if Azure is configured', () => {
    page.loadScoringOptions();
    expect(page.selectedScorer()).toBe('whisper');
    page.selectedScorer.set('azure');
    expect(page.canSubmit()).toBe(false);
    page.submitAttempt();
    expect(service.submitAttempt).not.toHaveBeenCalled();
  });

  it('sends the explicit Premium choice', () => {
    page.scoringOptions.set({ premium: true, whisperAvailable: true, azureAvailable: true });
    page.selectedScorer.set('azure');
    page.submitAttempt();
    expect(service.submitAttempt).toHaveBeenCalledWith(
      expect.objectContaining({ scorer: 'azure' }),
    );
  });

  it('does not silently select Azure when Whisper is unavailable', () => {
    page.scoringOptions.set({ premium: true, whisperAvailable: false, azureAvailable: true });
    expect(page.selectedScorer()).toBe('whisper');
    expect(page.canSubmit()).toBe(false);
    page.selectedScorer.set('azure');
    expect(page.canSubmit()).toBe(true);
  });

  it('access load failures disable submission and can be retried', () => {
    service.getScoringOptions.mockReturnValueOnce(throwError(() => new Error('offline')));
    page.loadScoringOptions();
    expect(page.scoringOptionsError()).toBe(true);
    expect(page.canSubmit()).toBe(false);
    page.loadScoringOptions();
    expect(page.scoringOptionsError()).toBe(false);
    expect(page.canSubmit()).toBe(true);
  });
});
