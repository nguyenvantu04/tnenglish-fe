import { DestroyRef, Injectable, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import {
  Observable,
  ReplaySubject,
  Subject,
  catchError,
  concatMap,
  forkJoin,
  map,
  of,
  tap,
  throwError,
} from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { ApiResponse } from '../../core/dto/api-response.dto';
import { DictationService } from '../dictation/services/dictation.service';
import { DictationLessonResponse } from '../dictation/dto/dictation-lesson.dto';
import {
  DictationSubmitRequest,
  DictationSubmitResponse,
} from '../dictation/dto/dictation-submit.dto';
import { tokenizeForDisplay } from '../dictation/utils/word-normalization';
import { ShadowingService } from '../shadowing/services/shadowing.service';
import { extensionForMime } from '../shadowing/utils/recorder-mime';
import { ShadowingAttempt, ShadowingScorer } from '../shadowing/dto/shadowing.dto';
import {
  PersonalAttempt,
  PersonalDetail,
  PersonalHistory,
  PersonalMediaApi,
  PersonalResult,
} from './personal-media.api';

const response = <T>(data: T): ApiResponse<T> => ({ data, message: 'OK', code: 200 });
/** Component-scoped adapter. Numeric IDs below are UI handles ONLY, never catalog IDs or DB identities. */
@Injectable()
export class PersonalPracticeData {
  readonly api = inject(PersonalMediaApi);
  private readonly route = inject(ActivatedRoute);
  private readonly destroy = inject(DestroyRef);
  readonly invalidated = signal(false);
  private readonly auth = inject(AuthService);
  private readonly initialAuthRevision = this.auth.authRevision();
  private readonly progressQueue = new Subject<
    | { item: PersonalDetail; index: number; completed: number[]; sequence: number; epoch: number }
    | { item: PersonalDetail; epoch: number; reset: ReplaySubject<ApiResponse<void>> }
  >();
  private progressEpoch = 0;
  constructor() {
    effect(() => {
      if (this.auth.authRevision() !== this.initialAuthRevision)
        untracked(() => {
          this.invalidated.set(true);
          this.detail.set(null);
          this.videoUrl.set(null);
          this.audioUrl.set(null);
          this.completed.set([]);
          ++this.progressEpoch;
          this.progressQueue.complete();
        });
    });
    this.progressQueue
      .pipe(
        concatMap((job) => {
          if (this.invalidated() || job.epoch !== this.progressEpoch) {
            if ('reset' in job) job.reset.error(new Error('PERSONAL_STATE_CHANGED'));
            return of(null);
          }
          if ('reset' in job) {
            return this.api.resetDictation(job.item.id, job.item.version).pipe(
              tap(() => {
                if (
                  this.invalidated() ||
                  job.epoch !== this.progressEpoch ||
                  this.detail()?.id !== job.item.id ||
                  this.detail()?.version !== job.item.version
                )
                  throw new Error('PERSONAL_STATE_CHANGED');
                this.completed.set([]);
                this.savedProgress = '';
                this.progressError.set(false);
                job.reset.next(response<void>(undefined));
                job.reset.complete();
              }),
              catchError((error: unknown) => {
                job.reset.error(error);
                return of(null);
              }),
            );
          }
          return this.api
            .progress(job.item.id, job.item.version, this.mode, job.index, job.completed)
            .pipe(
              tap(() => {
                if (job.sequence === this.latestProgress && job.epoch === this.progressEpoch)
                  this.progressError.set(false);
              }),
              catchError(() => {
                if (job.epoch === this.progressEpoch) this.progressError.set(true);
                return of(null);
              }),
            );
        }),
        takeUntilDestroyed(this.destroy),
      )
      .subscribe();
  }
  readonly detail = signal<PersonalDetail | null>(null);
  readonly videoUrl = signal<string | null>(null);
  readonly audioUrl = signal<string | null>(null);
  readonly refreshingPlayback = signal(false);
  readonly progressError = signal(false);
  readonly resumeIndex = signal(0);
  readonly completed = signal<number[]>([]);
  private readonly attempts = new Map<string, number>();
  private readonly attemptIds = new Map<number, string>();
  private nextAttempt = 1;
  private answerKey = crypto.randomUUID();
  private answerSignature = '';
  private scoreKey = crypto.randomUUID();
  private scoreBlob: Blob | null = null;
  private scoreSignature = '';
  private latestProgress = 0;
  private readonly mode = this.route.snapshot.data['personalMode'] as 'DICTATION' | 'SHADOWING';
  get id() {
    return this.route.snapshot.paramMap.get('id') ?? '';
  }
  load(): Observable<ApiResponse<DictationLessonResponse>> {
    if (this.invalidated()) return throwError(() => new Error('PERSONAL_AUTH_CHANGED'));
    const requestedId = this.id;
    return forkJoin({ detail: this.api.get(this.id), playback: this.api.playback(this.id) }).pipe(
      map(({ detail, playback }) => {
        if (this.invalidated() || requestedId !== this.id) throw new Error('PERSONAL_AUTH_CHANGED');
        if (detail.state !== 'READY') throw new Error('PERSONAL_NOT_READY');
        if (this.detail()?.id !== detail.id || this.detail()?.version !== detail.version) {
          this.attempts.clear();
          this.attemptIds.clear();
          this.nextAttempt = 1;
          this.answerSignature = '';
          this.scoreBlob = null;
          this.scoreSignature = '';
          ++this.progressEpoch;
          this.savedProgress = '';
          this.progressError.set(false);
        }
        this.detail.set(detail);
        this.videoUrl.set(this.api.media(playback.videoUrl));
        this.audioUrl.set(this.api.media(playback.audioUrl));
        const progress = detail.progress.find((p) => p.mode === this.mode);
        this.resumeIndex.set(progress?.sentenceIndex ?? 0);
        this.completed.set(progress?.completed ?? []);
        const sentences = detail.sentences.map((s, index) => {
          const tokens = tokenizeForDisplay(s.transcript)
            .map((t) => t.normalized)
            .filter(Boolean);
          return {
            id: index + 1,
            orderIndex: index,
            startTime: s.startTime,
            endTime: s.endTime,
            audioUrl: null,
            transcript:
              this.mode === 'SHADOWING' || this.completed().includes(index) ? s.transcript : null,
            answerWords: tokens,
            wordCount: tokens.length,
            wordLengths: tokens.map((w) => w.length),
            wordTimings: [],
            createdAt: detail.createdAt,
          };
        });
        return response({
          id: 1,
          title: detail.title,
          description: null,
          youtubeUrl: detail.youtubeId
            ? 'https://www.youtube.com/watch?v=' + detail.youtubeId
            : null,
          audioUrl: this.api.media(playback.audioUrl),
          thumbnailUrl: null,
          level: null,
          status: 'PUBLISHED',
          sentenceCount: sentences.length,
          sentences,
          createdAt: detail.createdAt,
          updatedAt: detail.updatedAt,
        });
      }),
    );
  }
  refreshPlayback(): void {
    const item = this.detail();
    if (!item || this.invalidated() || this.refreshingPlayback()) return;
    this.refreshingPlayback.set(true);
    this.api
      .playback(item.id)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (playback) => {
          if (
            !this.invalidated() &&
            this.id === item.id &&
            this.detail()?.version === item.version
          ) {
            this.videoUrl.set(this.api.media(playback.videoUrl));
            this.audioUrl.set(this.api.media(playback.audioUrl));
          }
          this.refreshingPlayback.set(false);
        },
        error: () => this.refreshingPlayback.set(false),
      });
  }
  reference(sentenceId: number): string {
    return this.detail()?.sentences[sentenceId - 1]?.transcript ?? '';
  }
  private savedProgress = '';
  progress(index: number, mark = false): void {
    const item = this.detail();
    if (!item || index < 0 || index >= item.sentences.length) return;
    const completed = mark ? [...new Set([...this.completed(), index])] : this.completed();
    const signature = JSON.stringify([item.id, item.version, index, completed]);
    if (signature === this.savedProgress && !this.progressError()) return;
    this.savedProgress = signature;
    const sequence = ++this.latestProgress;
    this.completed.set(completed);
    this.progressQueue.next({ item, index, completed, sequence, epoch: this.progressEpoch });
  }
  answer(sentenceId: number, body: DictationSubmitRequest) {
    const item = this.detail();
    if (!item) return throwError(() => new Error('PERSONAL_NOT_READY'));
    const signature = JSON.stringify([item.id, item.version, sentenceId, body]);
    if (signature !== this.answerSignature) {
      this.answerKey = crypto.randomUUID();
      this.answerSignature = signature;
    }
    return this.api
      .answer(item.id, item.version, sentenceId - 1, body.userAnswer, this.answerKey)
      .pipe(
        map((r) => {
          if (
            this.invalidated() ||
            this.detail()?.id !== item.id ||
            this.detail()?.version !== item.version
          )
            throw new Error('PERSONAL_AUTH_CHANGED');
          const words = r.result.words ?? [];
          const differences: DictationSubmitResponse['differences'] = words.map((w, position) => ({
            word: w.word,
            position,
            type: w.status.toUpperCase() as 'CORRECT' | 'MISSING' | 'EXTRA' | 'SUBSTITUTED',
          }));
          const accuracy = r.result.score ?? 0;
          if (accuracy >= 100 && !body.assisted) this.progress(sentenceId - 1, true);
          return response({
            accuracy,
            correctTranscript: r.result.reference ?? this.reference(sentenceId),
            differences,
            breakdown: {
              correct: words.filter((w) => w.status === 'correct').length,
              missing: words.filter((w) => w.status === 'missing').length,
              extra: words.filter((w) => w.status === 'extra').length,
              substituted: words.filter((w) => w.status === 'substituted').length,
            },
            wordTimings: [],
          });
        }),
      );
  }
  reset() {
    const item = this.detail();
    if (!item) return throwError(() => new Error('PERSONAL_NOT_READY'));
    if (this.invalidated()) return throwError(() => new Error('PERSONAL_AUTH_CHANGED'));
    const reset = new ReplaySubject<ApiResponse<void>>(1);
    // Wait for an in-flight progress write before resetting; invalidate queued old writes.
    this.progressQueue.next({ item, epoch: ++this.progressEpoch, reset });
    return reset.asObservable();
  }
  private handle(uuid: string): number {
    const existing = this.attempts.get(uuid);
    if (existing) return existing;
    const handle = this.nextAttempt++;
    this.attempts.set(uuid, handle);
    this.attemptIds.set(handle, uuid);
    return handle;
  }
  private present(
    row: PersonalHistory | PersonalAttempt,
    createdAt = '',
    durationMs: number | null = null,
  ): ShadowingAttempt {
    const r: PersonalResult = row.result ?? {};
    return {
      id: this.handle(row.id),
      lessonId: 1,
      sentenceId: row.sentenceIndex + 1,
      audioUrl: '',
      mimeType: null,
      durationMs,
      status: ['RUNNING', 'PENDING'].includes(row.state) ? 'PENDING' : row.state,
      scorer: r.scorer ?? null,
      accuracyScore: r.accuracyScore ?? null,
      fluencyScore: r.fluencyScore ?? null,
      completenessScore: r.completenessScore ?? null,
      prosodyScore: r.prosodyScore ?? null,
      transcribedText: r.transcribedText ?? null,
      wordDetails: r.wordDetails ?? null,
      errorMessage: row.state === 'FAILED' ? 'PERSONAL_SCORING_FAILED' : null,
      createdAt: 'createdAt' in row ? row.createdAt : createdAt,
      scoredAt: null,
    };
  }
  history(sentenceId: number, limit: number) {
    const item = this.detail();
    if (!item || this.invalidated()) return throwError(() => new Error('PERSONAL_NOT_READY'));
    return this.api.get(item.id).pipe(
      map((detail) => {
        if (
          this.invalidated() ||
          this.detail()?.id !== item.id ||
          this.detail()?.version !== item.version
        )
          throw new Error('PERSONAL_AUTH_CHANGED');
        return response(
          detail.history
            .filter(
              (h) =>
                h.version === item.version &&
                h.mode === 'SHADOWING' &&
                h.sentenceIndex === sentenceId - 1,
            )
            .slice(0, limit)
            .map((h) => this.present(h)),
        );
      }),
    );
  }
  attempt(handle: number) {
    const uuid = this.attemptIds.get(handle);
    if (!uuid) return throwError(() => new Error('PERSONAL_NOT_FOUND'));
    const mediaId = this.id;
    const version = this.detail()?.version;
    return this.api.attempt(mediaId, uuid).pipe(
      map((row) => {
        if (
          this.invalidated() ||
          this.id !== mediaId ||
          this.detail()?.version !== version ||
          row.version !== version
        )
          throw new Error('PERSONAL_STATE_CHANGED');
        return this.present(row);
      }),
      tap((row) => {
        if (row.status === 'COMPLETED') this.progress(row.sentenceId - 1, true);
      }),
      map((row) => response(row)),
    );
  }
  submit(params: { sentenceId: number; blob: Blob; durationMs: number; scorer: ShadowingScorer }) {
    const item = this.detail();
    if (!item) return throwError(() => new Error('PERSONAL_NOT_READY'));
    const signature = JSON.stringify([item.id, item.version, params.sentenceId, params.scorer]);
    if (this.scoreBlob !== params.blob || this.scoreSignature !== signature) {
      this.scoreKey = crypto.randomUUID();
      this.scoreBlob = params.blob;
      this.scoreSignature = signature;
    }
    const form = new FormData();
    form.append('version', String(item.version));
    form.append('sentenceIndex', String(params.sentenceId - 1));
    form.append('scorer', params.scorer);
    form.append(
      'audio',
      params.blob,
      'recording.' + extensionForMime(params.blob.type || 'audio/webm'),
    );
    return this.api.score(item.id, form, this.scoreKey).pipe(
      map((r) => {
        if (
          this.invalidated() ||
          this.detail()?.id !== item.id ||
          this.detail()?.version !== item.version
        )
          throw new Error('PERSONAL_AUTH_CHANGED');
        return response(
          this.present(
            {
              id: r.id,
              state: r.state,
              version: item.version,
              sentenceIndex: params.sentenceId - 1,
              result: null,
            },
            new Date().toISOString(),
            params.durationMs,
          ),
        );
      }),
    );
  }
  deleteAttempt(handle: number) {
    const uuid = this.attemptIds.get(handle);
    if (!uuid) return throwError(() => new Error('PERSONAL_NOT_FOUND'));
    return this.api.deleteAttempt(this.id, uuid).pipe(map(() => response<void>(undefined)));
  }
}
@Injectable()
export class PersonalDictationAdapter extends DictationService {
  private readonly personal = inject(PersonalPracticeData);
  override getById(_id: number) {
    return this.personal.load();
  }
  override getRelatedLessons(_id: number) {
    return of(response([]));
  }
  override submitSentence(id: number, body: DictationSubmitRequest) {
    return this.personal.answer(id, body);
  }
  override resetProgress(_id: number) {
    return this.personal.reset();
  }
}
@Injectable()
export class PersonalShadowingAdapter extends ShadowingService {
  private readonly personal = inject(PersonalPracticeData);
  override getShadowingContent(_id: number) {
    return this.personal.load();
  }
  override getScoringOptions() {
    return forkJoin({
      options: super.getScoringOptions(),
      overview: this.personal.api.overview(),
    }).pipe(
      map(({ options, overview }) =>
        response({
          premium: overview.premium,
          whisperAvailable: overview.premium && !!options.data?.whisperAvailable,
          azureAvailable: overview.premium && !!options.data?.azureAvailable,
        }),
      ),
    );
  }
  override getHistory(id: number, limit = 10) {
    return this.personal.history(id, limit);
  }
  override getAttempt(id: number) {
    return this.personal.attempt(id);
  }
  override submitAttempt(params: {
    sentenceId: number;
    lessonId: number;
    blob: Blob;
    durationMs: number;
    scorer: ShadowingScorer;
  }) {
    return this.personal.submit(params);
  }
  override deleteAttempt(id: number) {
    return this.personal.deleteAttempt(id);
  }
}
