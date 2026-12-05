import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Subscription, timeout } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthService } from '../../../core/services/auth.service';
import { StrokeIcon } from '../../../shared/components/stroke-icon/stroke-icon';
import { VocabularyApiError } from '../../vocab-next/api/vocabulary-next.models';
import { WordlistApi } from '../api/wordlist.api';
import { WordAiSuggestionDto } from '../api/wordlist.models';
import { FeatureAllowance } from '../../premium/components/feature-allowance';
import { PlanAccessStore } from '../../premium/services/plan-access.store';

/** Gợi ý tạm thời; chỉ bấm mới gọi provider, không tự lưu hoặc sửa dữ liệu cha. */
@Component({
  selector: 'app-word-ai-panel',
  standalone: true,
  imports: [FormsModule, TranslocoDirective, StrokeIcon, FeatureAllowance],
  templateUrl: './word-ai-panel.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WordAiPanel {
  readonly word = input.required<string>();
  readonly context = input('');
  readonly useSuggestion = output<WordAiSuggestionDto>();
  readonly login = output<void>();
  private readonly api = inject(WordlistApi);
  private readonly access = inject(PlanAccessStore);
  private readonly auth = inject(AuthService);
  private readonly transloco = inject(TranslocoService);
  private readonly destroyRef = inject(DestroyRef);
  readonly authenticated = this.auth.isAuthenticated;
  readonly sentence = signal('');
  readonly busy = signal(false);
  readonly result = signal<WordAiSuggestionDto | null>(null);
  readonly errorKey = signal('');
  readonly invalidWord = computed(() => !this.word().trim() || this.word().length > 100);
  private request?: Subscription;
  private generation = 0;

  constructor() {
    effect(() => {
      const word = this.word();
      const context = this.context();
      this.auth.authRevision();
      untracked(() => {
        this.reset();
        this.sentence.set(context.slice(0, 1000));
        if (!word) this.sentence.set('');
      });
    });
    this.transloco.langChanges$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: () => this.reset() });
    this.destroyRef.onDestroy(() => this.reset());
  }

  changeContext(value: string): void {
    this.reset();
    this.sentence.set(value);
  }

  ask(): void {
    if (this.busy() || this.invalidWord()) return;
    if (!this.authenticated()) {
      this.login.emit();
      return;
    }
    this.reset();
    const generation = this.generation;
    const word = this.word().trim();
    this.busy.set(true);
    this.request = this.api
      .explainWord(
        word,
        this.sentence().trim(),
        this.transloco.getActiveLang() === 'en' ? 'en' : 'vi',
      )
      .pipe(timeout(60000))
      .subscribe({
        next: (result) => {
          if (generation !== this.generation) return;
          this.busy.set(false);
          this.access.refreshUsage();
          if (
            result?.word !== word ||
            typeof result.recognized !== 'boolean' ||
            !result.explanation
          ) {
            this.errorKey.set('wordlist.ai.invalid');
            return;
          }
          this.result.set(result);
        },
        error: (error: VocabularyApiError) => {
          if (generation !== this.generation) return;
          this.busy.set(false);
          this.access.refreshUsage();
          const code = error.domainCode;
          this.errorKey.set(
            error.status === 401
              ? 'wordlist.errors.auth'
              : code === 'WORD_LOOKUP_AI_DISABLED'
                ? 'wordlist.ai.disabled'
                : code === 'WORD_LOOKUP_AI_LIMIT'
                  ? 'wordlist.ai.limit'
                  : error.status === 429
                    ? 'learnerUsage.busy'
                    : error.status === 422
                      ? 'wordlist.ai.inputError'
                      : error.status === 502
                        ? 'wordlist.ai.invalid'
                        : 'wordlist.ai.unavailable',
          );
        },
      });
  }

  apply(): void {
    const result = this.result();
    if (result?.recognized && result.word === this.word().trim()) this.useSuggestion.emit(result);
  }

  private reset(): void {
    this.generation++;
    this.request?.unsubscribe();
    this.busy.set(false);
    this.result.set(null);
    this.errorKey.set('');
  }
}
