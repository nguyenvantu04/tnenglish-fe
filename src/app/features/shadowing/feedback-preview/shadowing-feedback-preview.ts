import {
  ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked, viewChild,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { EMPTY, of } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { UserService } from '../../user/services/user-service';
import { WordlistStore } from '../../wordlist/services/wordlist-store';
import { WordlistApi } from '../../wordlist/api/wordlist.api';
import { SaveWordRequest, SavedWordDto } from '../../wordlist/api/wordlist.models';
import { WordCaptureService } from '../../wordlist/capture/word-capture.service';
import { WordCapturePopover } from '../../wordlist/capture/word-capture-popover';
import { ShadowingPracticePageComponent } from '../pages/shadowing-practice-page/shadowing-practice-page';
import { ShadowingService } from '../services/shadowing.service';
import { ShadowingNotificationService } from '../services/shadowing-notification.service';
import { ShadowingScorer } from '../dto/shadowing.dto';
import { SHADOWING_FEEDBACK_PREVIEW } from '../utils/shadowing-presentation';
import { ShadowingFeedbackPreviewService } from './shadowing-feedback-preview.service';
import { SHADOWING_FEEDBACK_PREVIEW_EN, SHADOWING_FEEDBACK_PREVIEW_VI } from './shadowing-feedback-preview.i18n';

/** Local vocabulary adapter, scoped with the preview's own capture popover. */
class PreviewWordlistStore {
  private readonly words = signal<SavedWordDto[]>([]);
  readonly learningCount = computed(() => this.words().length);
  isSavedLocally(word: string) {
    return this.words().some((row) => row.word.toLowerCase() === word.toLowerCase());
  }
  save(request: SaveWordRequest) {
    const existing = this.words().find((row) => row.word.toLowerCase() === request.word.toLowerCase());
    if (existing) return of({ created: false, word: existing });
    const now = new Date().toISOString();
    const word: SavedWordDto = {
      id: this.words().length + 1, word: request.word, meaning: request.meaning ?? null,
      pronunciation: request.pronunciation ?? null, partOfSpeech: null, audioUrl: null,
      note: request.note ?? null, contextSentence: request.contextSentence ?? null,
      source: request.source ?? 'SHADOWING', sourceRef: request.sourceRef ?? null,
      vocabularyId: null, mastered: false, reviewCount: 0, correctStreak: 0,
      lastReviewedAt: null, createdAt: now, updatedAt: now,
    };
    this.words.update((rows) => [...rows, word]);
    return of({ created: true, word });
  }
}

/** Reuses the complete practice page; only its data/services and presentation are isolated. */
@Component({
  selector: 'app-shadowing-feedback-preview',
  imports: [TranslocoDirective, ShadowingPracticePageComponent, WordCapturePopover],
  providers: [
    { provide: SHADOWING_FEEDBACK_PREVIEW, useValue: true },
    ShadowingFeedbackPreviewService,
    { provide: ShadowingService, useExisting: ShadowingFeedbackPreviewService },
    { provide: ShadowingNotificationService, useValue: {
      notifications$: EMPTY, connect: () => undefined, disconnect: () => undefined,
    } },
    { provide: UserService, useFactory: () => {
      const preview = inject(ShadowingFeedbackPreviewService);
      return { getMe: () => of({ data: { userName: 'Minh Anh', email: 'preview@tnenglish.com',
        role: 'USER', premiumActive: preview.premium } }) };
    } },
    { provide: WordlistStore, useFactory: () => new PreviewWordlistStore() },
    { provide: WordlistApi, useValue: { lookup: (word: string) => of({ word, saved: false, savedId: null, catalog: null }) } },
    WordCaptureService,
    { provide: AuthService, useValue: {
      logout: () => of(null), isAuthenticated: () => true, authRevision: () => 0,
    } },
    provideTranslocoScope({
      scope: 'shadowing-feedback-preview', alias: 'shadowingFeedbackPreview',
      loader: { vi: () => Promise.resolve(SHADOWING_FEEDBACK_PREVIEW_VI),
        en: () => Promise.resolve(SHADOWING_FEEDBACK_PREVIEW_EN) },
    }),
  ],
  templateUrl: './shadowing-feedback-preview.html',
  styleUrl: './shadowing-feedback-preview.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShadowingFeedbackPreviewComponent {
  readonly page = viewChild(ShadowingPracticePageComponent);
  readonly preview = inject(ShadowingFeedbackPreviewService);
  private readonly route = inject(ActivatedRoute);

  constructor() {
    let initialized = false;
    effect(() => {
      const page = this.page();
      if (initialized || !page?.currentSentence()) return;
      initialized = true;
      untracked(() => this.showExample(
        this.route.snapshot.queryParamMap.get('mode') === 'advanced' ? 'azure' : 'whisper',
      ));
    });
  }

  showExample(scorer: ShadowingScorer): void {
    const page = this.page();
    if (!page || page.navigationLocked() || page.recording() || !page.currentSentence()) return;
    if (scorer === 'azure' && !this.preview.premium) {
      page.chooseScorer('azure');
      return;
    }
    const attempt = this.preview.makeAttempt(page.currentSentence()!.id, scorer);
    page.reloadHistory();
    page.selectedScorer.set(scorer);
    page.showAttempt(attempt);
  }
}
