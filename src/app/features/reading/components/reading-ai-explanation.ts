import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Injectable,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { provideTranslocoScope, TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { ReadingApi, readingError } from '../api/reading.api';
import {
  Paragraph,
  ReadingAiEvidence,
  ReadingAiExplanation as ExplanationData,
} from '../api/reading.models';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import { READING_AI_EN, READING_AI_VI } from './reading-ai.i18n';
import { FeatureAllowance } from '../../premium/components/feature-allowance';
import { PlanAccessStore } from '../../premium/services/plan-access.store';

export interface ReadingAiEntry {
  state: 'loading' | 'ready' | 'error';
  data?: ExplanationData;
  error?: string;
  feedback?: 'HELPFUL' | 'UNCLEAR';
  feedbackBusy?: boolean;
  feedbackError?: boolean;
}

/** Optional page-scoped cache so switching questions or viewports keeps loaded AI explanations. */
@Injectable()
export class ReadingAiCache {
  readonly destroy = inject(DestroyRef);
  readonly entries = signal<Partial<Record<string, ReadingAiEntry>>>({});
  readonly opened = signal<Record<string, boolean>>({});
}

@Component({
  selector: 'app-reading-ai-explanation',
  standalone: true,
  imports: [TranslocoDirective, StrokeIcon, FeatureAllowance],
  providers: [
    provideTranslocoScope({
      scope: 'reading-ai',
      alias: 'readingAi',
      loader: {
        vi: () => Promise.resolve(READING_AI_VI),
        en: () => Promise.resolve(READING_AI_EN),
      },
    }),
  ],
  templateUrl: './reading-ai-explanation.html',
  styleUrl: './reading-ai-explanation.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReadingAiExplanation {
  readonly attemptId = input.required<string>();
  readonly slotId = input.required<string>();
  readonly paragraphs = input<Paragraph[]>([]);
  readonly evidence = output<ReadingAiEvidence & { triggerId: string }>();
  private readonly api = inject(ReadingApi);
  private readonly access = inject(PlanAccessStore);
  private readonly destroy = inject(DestroyRef);
  private readonly i18n = inject(TranslocoService);
  private readonly cache = inject(ReadingAiCache, { optional: true });
  private readonly activeLanguage = signal(this.i18n.getActiveLang());
  readonly language = computed(() => (this.activeLanguage() === 'en' ? 'en' : 'vi'));
  private readonly localEntries = signal<Partial<Record<string, ReadingAiEntry>>>({});
  private readonly localOpened = signal<Record<string, boolean>>({});
  readonly entries = computed(() => (this.cache ? this.cache.entries() : this.localEntries()));
  readonly slotKey = computed(() => `${this.attemptId()}:${this.slotId()}`);
  readonly opened = computed(() => {
    const map = this.cache ? this.cache.opened() : this.localOpened();
    return !!map[this.slotKey()];
  });
  readonly key = computed(() => `${this.attemptId()}:${this.slotId()}:${this.language()}`);
  readonly entry = computed(() => this.entries()[this.key()]);
  readonly triggerId = computed(() => `reading-ai-${this.slotId()}`);

  constructor() {
    this.i18n.langChanges$.pipe(takeUntilDestroyed(this.destroy)).subscribe((language) => {
      this.activeLanguage.set(language);
    });
    effect(() => {
      const opened = this.opened();
      this.key();
      untracked(() => {
        if (opened && !this.entry()) this.request();
      });
    });
  }

  private updateEntries(
    updater: (
      values: Partial<Record<string, ReadingAiEntry>>,
    ) => Partial<Record<string, ReadingAiEntry>>,
  ) {
    if (this.cache) this.cache.entries.update(updater);
    else this.localEntries.update(updater);
  }

  private setOpened(value: boolean) {
    const slotKey = this.slotKey();
    const updater = (values: Record<string, boolean>) => ({ ...values, [slotKey]: value });
    if (this.cache) this.cache.opened.update(updater);
    else this.localOpened.update(updater);
  }

  toggle() {
    const next = !this.opened();
    this.setOpened(next);
    if (next && !this.entry()) this.request();
  }

  request() {
    if (this.entry()?.state === 'loading' || this.entry()?.state === 'ready') return;
    const key = this.key();
    const language = this.language();
    this.updateEntries((values) => ({ ...values, [key]: { state: 'loading' } }));
    this.api
      .explain(this.attemptId(), this.slotId(), language)
      .pipe(takeUntilDestroyed(this.cache?.destroy ?? this.destroy))
      .subscribe({
        next: (data) => {
          this.access.refreshUsage();
          this.updateEntries((values) => ({
            ...values,
            [key]: { state: 'ready', data, feedback: data.feedback ?? undefined },
          }));
        },
        error: (error) => {
          this.access.refreshUsage();
          this.updateEntries((values) => ({
            ...values,
            [key]: { state: 'error', error: readingError(error) },
          }));
        },
      });
  }

  errorKey() {
    switch (this.entry()?.error) {
      case 'READING_AI_LIMIT':
        return 'limit';
      case 'READING_AI_BUSY':
        return 'busy';
      case 'READING_AI_INVALID_OUTPUT':
      case 'READING_AI_CONTENT_TOO_LARGE':
        return 'invalid';
      case 'AUTH_REQUIRED':
      case 'READING_NOT_FOUND':
      case 'READING_CONTENT_BLOCKED':
      case 'READING_AI_SUBMITTED_REQUIRED':
        return 'access';
      default:
        return 'unavailable';
    }
  }

  label(id: string) {
    const index = this.paragraphs().findIndex((paragraph) => paragraph.id === id);
    return index >= 0 ? String.fromCharCode(65 + index) : '—';
  }

  jump(item: ReadingAiEvidence) {
    this.evidence.emit({ ...item, triggerId: this.triggerId() });
  }

  feedback(value: 'HELPFUL' | 'UNCLEAR') {
    const entry = this.entry();
    if (entry?.state !== 'ready' || entry.feedbackBusy) return;
    const key = this.key();
    const language = this.language();
    this.updateEntries((values) => ({
      ...values,
      [key]: { ...entry, feedbackBusy: true, feedbackError: false },
    }));
    this.api
      .explanationFeedback(this.attemptId(), this.slotId(), language, value)
      .pipe(takeUntilDestroyed(this.cache?.destroy ?? this.destroy))
      .subscribe({
        next: () =>
          this.updateEntries((values) => ({
            ...values,
            [key]: { ...entry, feedback: value, feedbackBusy: false },
          })),
        error: () =>
          this.updateEntries((values) => ({
            ...values,
            [key]: { ...entry, feedbackBusy: false, feedbackError: true },
          })),
      });
  }
}
