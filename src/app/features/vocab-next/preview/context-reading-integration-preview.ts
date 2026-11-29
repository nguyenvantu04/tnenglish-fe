import { Component, inject, signal } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';
import { delay, of, throwError } from 'rxjs';
import { ContextReadingDialog } from '../components/context-reading-dialog/context-reading-dialog';
import {
  ContextAction,
  ContextOperation,
  ContextReadingApi,
  ContextReadingExercise,
} from '../api/context-reading.api';
import { StudyIdentity } from '../auth/study-identity';
import { WordSetDto } from '../api/vocabulary-next.models';
import { CONTEXT_PASSAGES, CONTEXT_WORDS } from './vocabulary-reading-preview.data';

/** Explicit offline UI adapter, ONLY imported by the standalone preview host. No HTTP/account/AI calls. */
class OfflineContextReadingApi {
  private selectedCount = 4;
  private selectedLevel: 'A2' | 'B1' = 'B1';
  private current: ContextReadingExercise | null = null;
  private polls = 0;
  private cancelled = false;
  private readonly simulation = new URLSearchParams(location.search).get('simulate');
  private simulated = false;
  latest() {
    return of(
      this.current ? { id: 'offline-ui-only', status: 'READY' as const, failureCode: null } : null,
    ).pipe(delay(200));
  }
  create(_set: number, count: number, level: string) {
    this.selectedCount = count;
    this.selectedLevel = level === 'A2' ? 'A2' : 'B1';
    this.current = null;
    this.polls = 0;
    this.cancelled = false;
    return of({ id: 'offline-ui-only', status: 'QUEUED' as const, failureCode: null }).pipe(
      delay(300),
    );
  }
  job() {
    this.polls++;
    return of({
      id: 'offline-ui-only',
      status: this.cancelled
        ? ('CANCELLED' as const)
        : this.polls < 3
          ? ('RUNNING' as const)
          : ('READY' as const),
      failureCode: null,
    }).pipe(delay(100));
  }
  cancel() {
    this.cancelled = true;
    return of({ id: 'offline-ui-only', status: 'CANCELLED' as const, failureCode: null }).pipe(
      delay(150),
    );
  }
  exercise() {
    if (!this.current) {
      const sample = CONTEXT_PASSAGES[this.selectedLevel];
      const passage = sample.paragraphs
        .join('\n\n')
        .replace(/\[(\d+)\]/g, (_, id: string) =>
          Number(id) <= this.selectedCount ? `[___${id}___]` : CONTEXT_WORDS[Number(id) - 1].word,
        );
      this.current = {
        id: 'offline-ui-only',
        wordSetId: 1,
        title: sample.title,
        level: this.selectedLevel,
        passage,
        wordCount: sample.paragraphs.join(' ').split(/\s+/).length,
        gaps: CONTEXT_WORDS.slice(0, this.selectedCount).map((word) => ({
          id: `gap_${word.id}`,
          index: word.id,
          hint: null,
        })),
        revision: 0,
        answers: {},
        wordBank: [],
        assisted: false,
        firstScore: null,
        firstAssisted: null,
        latestScore: null,
        results: [],
        revealed: false,
        completePassage: null,
        explanations: [],
        expiresAt: new Date(Date.now() + 7 * 86400000).toISOString(),
      };
    }
    return of(structuredClone(this.current)).pipe(delay(150));
  }
  action(_id: string, operation: ContextOperation, body: ContextAction) {
    const current = this.current!;
    // Manual-review fault injection only; this adapter is never provided by the production app.
    if (
      !this.simulated &&
      operation === 'draft' &&
      ['draft-once', 'conflict-once'].includes(this.simulation ?? '')
    ) {
      this.simulated = true;
      if (this.simulation === 'conflict-once') current.revision++;
      return throwError(() => ({
        status: this.simulation === 'conflict-once' ? 409 : 0,
        domainCode: this.simulation === 'conflict-once' ? 'REVISION_CONFLICT' : 'NETWORK_ERROR',
        message: '',
      }));
    }
    if (body.revision !== current.revision)
      return throwError(() => ({ status: 409, domainCode: 'REVISION_CONFLICT', message: '' }));
    current.answers = { ...body.answers };
    current.revision++;
    if (operation === 'assistance') {
      current.assisted = true;
      if (body.assistance === 'BANK')
        current.wordBank = CONTEXT_WORDS.slice(0, this.selectedCount)
          .map((word) => word.word)
          .reverse();
      else
        current.gaps = current.gaps.map((gap) => ({
          ...gap,
          hint: CONTEXT_WORDS[gap.index - 1].meaningVi,
        }));
    }
    if (operation === 'check') {
      current.results = current.gaps.map((gap) => {
        const answer = current.answers[gap.id]?.trim() ?? '';
        const correct =
          answer.normalize('NFKC').replace(/\s+/g, ' ').toLowerCase() ===
          CONTEXT_WORDS[gap.index - 1].word;
        return {
          gapId: gap.id,
          userAnswer: answer,
          status: correct ? 'correct' : answer ? 'incorrect' : 'unanswered',
        };
      });
      current.latestScore = current.results.filter((result) => result.status === 'correct').length;
      if (current.firstScore === null) {
        current.firstScore = current.latestScore;
        current.firstAssisted = current.assisted;
      }
    }
    if (operation === 'reveal') {
      current.revealed = true;
      current.completePassage = CONTEXT_PASSAGES[this.selectedLevel].paragraphs
        .join('\n\n')
        .replace(/\[(\d+)\]/g, (_, id: string) => CONTEXT_WORDS[Number(id) - 1].word);
      current.explanations = CONTEXT_WORDS.slice(0, this.selectedCount).map((word) => ({
        gapId: `gap_${word.id}`,
        word: word.word,
        meaning: word.meaningVi,
        explanationVi: word.explanationVi,
        explanationEn: word.explanationEn,
      }));
    }
    return of(structuredClone(current)).pipe(delay(350));
  }
}

@Component({
  standalone: true,
  imports: [ContextReadingDialog],
  providers: [
    { provide: ContextReadingApi, useClass: OfflineContextReadingApi },
    { provide: StudyIdentity, useValue: { userId: signal('offline-preview-only') } },
  ],
  template: `<main class="learner-page space-y-6">
    <p class="banner-info" role="status">
      Offline UI review · static samples, no AI or backend calls / Duyệt UI ngoại tuyến · bài mẫu,
      không gọi AI/backend.
    </p>
    <div class="flex gap-3">
      <button
        type="button"
        class="btn-secondary btn-secondary-compact"
        (click)="language.setActiveLang('vi')"
        lang="vi"
      >
        Tiếng Việt</button
      ><button
        type="button"
        class="btn-secondary btn-secondary-compact"
        (click)="language.setActiveLang('en')"
        lang="en"
      >
        English
      </button>
    </div>
    <h1 class="font-display text-3xl font-semibold">Travel essentials</h1>
    <app-context-reading-dialog [unit]="unit" />
  </main>`,
})
export class ContextReadingIntegrationPreview {
  readonly language = inject(TranslocoService);
  readonly unit: WordSetDto = {
    id: 1,
    name: 'Travel essentials',
    description: null,
    vocabularySetId: 1,
    vocabularySetName: 'Travel',
    displayOrder: 1,
    wordCount: 6,
    groupKey: null,
    groupLabel: null,
    groupSortOrder: null,
    cefrLevel: 'B1',
  };
}
